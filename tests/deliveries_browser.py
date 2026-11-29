"""FULL-OPS-01: delivery board in Chromium, driven by the real custody UI.

Disposable DB only; server started with ORDERX_ENABLE_STOCK_MANAGEMENT=1.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB (read-only), ORDERX_OPS01_EVIDENCE_DIR.
"""
import os
import re
import sqlite3
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
out = Path(os.environ.get("ORDERX_OPS01_EVIDENCE_DIR", "ops01-evidence")); out.mkdir(parents=True, exist_ok=True)
errors, checks = [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def snapshot():
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return [c.execute(f"SELECT * FROM {t} ORDER BY rowid").fetchall() for t in ("orders", "stock_reservations", "stock_custody_events", "inventory_movements")]


def track(page):
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    return page


def shot(page, name):
    page.wait_for_load_state("networkidle")
    w = page.viewport_size["width"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"overflow {name}@{w}"
    page.screenshot(path=str(out / f"{name}-{w}.png"), full_page=True, animations="disabled")


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    seller = track(browser.new_context(viewport={"width": 1440, "height": 900}).new_page())
    guest = track(browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True).new_page())

    guest.goto(base + "/gestao/entregas")
    expect(guest.get_by_label("Palavra-passe")).to_be_visible()
    assert "Central de entregas" not in guest.content()
    ok("guest is sent to login")

    seller.goto(base + "/gestao")
    seller.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    seller.get_by_role("button", name="Entrar", exact=True).click()
    expect(seller.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    seller.goto(base + "/gestao/entregas")
    expect(seller.get_by_role("heading", name="Central de entregas")).to_be_visible()
    expect(seller.get_by_text("Sem encomendas nesta etapa")).to_be_visible()
    expect(seller.get_by_text("Sem registos de custódia")).to_be_visible()
    ok("empty board and empty custody history")

    def product(name, stock=None, enrol=False, max_qty=3):
        seller.goto(base + "/gestao/produtos/novo")
        seller.get_by_label("Nome do produto").fill(name)
        seller.get_by_label("Preço base (MT)").fill("300")
        seller.get_by_role("button", name="Guardar produto").click()
        expect(seller.get_by_role("heading", name=name, exact=True)).to_be_visible()
        url = seller.url.split("?")[0].split("#")[0]
        if stock is not None:
            s = seller.locator("section#stock")
            s.locator('input[name="quantity"]').fill(str(stock)); s.locator('input[name="reason"]').fill("Contagem QA")
            s.get_by_role("button").filter(has_text="Registar").click(); seller.wait_for_load_state("networkidle")
        if enrol:
            seller.goto(url)
            seller.get_by_label("Confirmo o saldo e autorizo a reserva automática").check()
            seller.get_by_role("button", name="Activar reservas").click()
            expect(seller.get_by_text("Reservas activadas para este produto.")).to_be_visible()
        seller.goto(url)
        seller.get_by_role("link", name="Criar checkout", exact=True).click()
        seller.get_by_label("Entrega fixa (MT)").fill("50")
        seller.get_by_label("Quantidade máxima").fill(str(max_qty))
        seller.get_by_role("button", name="Publicar link", exact=True).click()
        expect(seller).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$"))
        return seller.url.split("publicado=")[1]

    def buy(slug, name, province="Maputo", city="Matola"):
        page = track(browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True).new_page())
        page.goto(base + "/c/" + slug)
        for key, value in {"name": name, "phone": "84 765 4321", "province": province, "city": city, "address": "Rua QA"}.items():
            page.locator(f'[name="{key}"]').fill(value)
        page.get_by_role("button", name="Encomendar agora").click()
        expect(page.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
        ref = page.locator("small").inner_text(); page.context.close(); return ref

    labels = {"dispatch": "Confirmar expedição", "return_confirmed": "Confirmar retorno à loja", "deliver": "Confirmar entrega", "cancel": "Cancelar na loja"}

    def custody(ref, event):
        seller.goto(base + "/gestao/encomendas/" + ref)
        form = seller.locator("form").filter(has=seller.get_by_role("button", name=labels[event], exact=True))
        form.locator('input[name="confirm"]').check()
        form.get_by_role("button", name=labels[event], exact=True).click()
        expect(seller.get_by_role("status").filter(has_text="Evento guardado.")).to_be_visible()

    managed = product("Creme OPS01", stock=20, enrol=True)
    manual = product("Sabão OPS01")
    o = {k: buy(managed, n, *loc) for k, n, *loc in [
        ("preparar", "Ana Preparar"), ("transito", "Beto Trânsito", "Gaza", "Xai-Xai"), ("entregue", "Carla Entregue"),
        ("retorno", "Dino Retorno"), ("cancelada", "Eva Cancelada")]}
    o["manual"] = buy(manual, "Filipe Manual", "Inhambane", "Maxixe")
    custody(o["transito"], "dispatch")
    custody(o["entregue"], "dispatch"); custody(o["entregue"], "deliver")
    custody(o["retorno"], "dispatch"); custody(o["retorno"], "return_confirmed")
    custody(o["cancelada"], "cancel")
    ok("6 orders and 6 custody events created through the real order UI")

    before = snapshot()
    seller.goto(base + "/gestao/entregas")
    tabs = {a.locator("span").inner_text(): a.locator("strong").inner_text() for a in seller.locator(".ox-delivery-tabs a").all()}
    assert tabs == {"Fila de entregas": "4", "Por preparar": "3", "Em trânsito": "1", "Entregues": "1", "Com retorno à loja": "1", "Canceladas": "1", "Todas": "6"}, tabs
    rows = seller.locator("[data-delivery]")
    expect(rows).to_have_count(4)
    assert rows.first.get_attribute("data-delivery") == o["transito"], "in-transit first"
    stages = {r.get_attribute("data-delivery"): r.get_attribute("data-stage") for r in rows.all()}
    assert stages == {o["transito"]: "em_transito", o["preparar"]: "por_preparar", o["retorno"]: "por_preparar", o["manual"]: "por_preparar"}, stages
    expect(seller.locator(f'[data-delivery="{o["manual"]}"]')).to_contain_text("Modo manual · Recebida")
    expect(seller.locator(f'[data-delivery="{o["retorno"]}"]')).to_contain_text("1 expedição · 1 retorno")
    shot(seller, "entregas-fila")
    ok("queue: counts per stage, in transit first, manual order labelled without transit")

    def tab(name, expected):
        seller.locator(".ox-delivery-tabs a").filter(has_text=name).click()
        expect(seller.locator(".ox-delivery-tabs a[aria-current=page]")).to_contain_text(name)
        got = sorted(r.get_attribute("data-delivery") for r in seller.locator("[data-delivery]").all())
        assert got == sorted(expected), (name, got)
    tab("Em trânsito", [o["transito"]])
    tab("Entregues", [o["entregue"]])
    tab("Com retorno à loja", [o["retorno"]])
    tab("Canceladas", [o["cancelada"]])
    tab("Por preparar", [o["preparar"], o["retorno"], o["manual"]])
    tab("Todas", list(o.values()))
    ok("each tab shows exactly its orders")

    seller.get_by_label("Pesquisar").fill("dino"); seller.get_by_role("button", name="Filtrar").click()
    expect(seller.locator("[data-delivery]")).to_have_count(1)
    seller.goto(base + "/gestao/entregas?etapa=todas&registo=manual")
    expect(seller.locator("[data-delivery]")).to_have_count(1)
    seller.goto(base + "/gestao/entregas?etapa=todas&provincia=Gaza")
    expect(seller.locator(f'[data-delivery="{o["transito"]}"]')).to_have_count(1)
    expect(seller.locator("[data-delivery]")).to_have_count(1)
    seller.goto(base + "/gestao/entregas?etapa=todas&q=" + o["entregue"][4:12])
    expect(seller.locator("[data-delivery]")).to_have_count(1)
    seller.goto(base + "/gestao/entregas?etapa=inventada&registo=estafeta")
    expect(seller.locator(".ox-delivery-tabs a[aria-current=page]")).to_contain_text("Fila de entregas")
    ok("search by name/ref, filters by tracking and province; unknown filters fall back to the queue")

    seller.goto(base + "/gestao/entregas")
    log = [li.locator("strong").inner_text() for li in seller.locator(".ox-delivery-log li").all()]
    assert log == ["Cancelada na loja", "Retorno à loja", "Expedição", "Entrega confirmada", "Expedição", "Expedição"], log
    expect(seller.locator(".ox-delivery-log li").nth(1)).to_contain_text(o["retorno"])
    ok("custody history lists dispatches, returns and outcomes newest first")

    seller.locator(f'[data-delivery="{o["transito"]}"] a').first.click()
    expect(seller).to_have_url(base + "/gestao/encomendas/" + o["transito"])
    expect(seller.get_by_text("Em trânsito").first).to_be_visible()
    seller.goto(base + "/gestao/entregas")
    seller.locator(".ox-delivery-log li").nth(1).get_by_role("link").click()
    expect(seller).to_have_url(base + "/gestao/encomendas/" + o["retorno"])
    assert snapshot() == before
    ok("links open the order detail; browsing changed no data")

    seller.goto(base + "/gestao/entregas?etapa=todas")
    shot(seller, "entregas-todas")
    seller.set_viewport_size({"width": 390, "height": 844})
    seller.goto(base + "/gestao/entregas"); shot(seller, "entregas-fila")
    seller.goto(base + "/gestao/entregas?etapa=todas"); shot(seller, "entregas-todas")
    ok("desktop 1440 and mobile 390 without horizontal overflow")
    browser.close()

assert not errors, errors
print(f"PASS: {len(checks)} checks")
