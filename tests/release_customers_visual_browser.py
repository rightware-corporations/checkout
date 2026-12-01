"""OX-REL-02: customer-record regressions and final visual pass (mobile 390 / desktop 1440).

Disposable DB only. Creates its own product, link and orders; then screenshots the main
commercial pages and asserts no horizontal overflow and no console errors.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB (read-only), ORDERX_RELEASE_EVIDENCE_DIR.
"""
import os
import re
import sqlite3
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
out = Path(os.environ.get("ORDERX_RELEASE_EVIDENCE_DIR", "release-evidence"))
out.mkdir(parents=True, exist_ok=True)
db_path = os.environ["CHECKOUT_DB"]
errors, shots = [], []


def one(sql, *args):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        row = c.execute(sql, args).fetchone()
        return row[0] if row else None


def track(page):
    page.on("console", lambda m: errors.append((page.url, m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append((page.url, str(e))))
    return page


def shot(page, name):
    page.wait_for_load_state("networkidle")
    page.evaluate("document.fonts.ready")
    w = page.viewport_size["width"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"horizontal overflow {name}@{w}"
    page.screenshot(path=str(out / f"{name}-{w}.png"), full_page=True, animations="disabled")
    shots.append(f"{name}-{w}")


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    seller = track(browser.new_context(viewport={"width": 1440, "height": 900}).new_page())
    guest = track(browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page())

    seller.goto(base + "/gestao")
    seller.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    seller.get_by_role("button", name="Entrar", exact=True).click()
    expect(seller.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    seller.goto(base + "/gestao/produtos/novo")
    seller.get_by_label("Nome do produto").fill("Sérum REL-02")
    seller.get_by_label("Preço base (MT)").fill("750")
    seller.get_by_role("button", name="Guardar produto").click()
    expect(seller.get_by_role("heading", name="Sérum REL-02", exact=True)).to_be_visible()
    product_url = seller.url.split("?")[0]
    seller.get_by_role("link", name="Criar checkout", exact=True).click()
    seller.get_by_label("Entrega fixa (MT)").fill("100")
    seller.get_by_label("Quantidade máxima").fill("3")
    seller.get_by_role("button", name="Publicar link", exact=True).click()
    expect(seller).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$"))
    slug = seller.url.split("publicado=")[1]

    def buy(name, phone, qty=1, capture=None):
        guest.goto(base + "/c/" + slug)
        if capture: shot(guest, capture + "-checkout")
        guest.get_by_label("Quantidade").select_option(str(qty))
        for key, value in {"name": name, "phone": phone, "province": "Maputo", "city": "Maputo", "address": "Av. QA"}.items():
            guest.locator(f'[name="{key}"]').fill(value)
        guest.get_by_role("button", name="Encomendar agora").click()
        expect(guest.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
        if capture: shot(guest, capture + "-recebido")
        return guest.locator("small").inner_text()

    # Same person in three accepted phone formats, one other name on the same phone, one other person.
    r1 = buy("Ana Mussa", "841111111", 1, capture="buyer")
    r2 = buy("Ana Mussa", "+258 84 111 1111", 2)
    r3 = buy("Ana Mussa", "258-841111111", 1)
    r4 = buy("Carlos Mussa", "841111111", 1)
    r5 = buy("Beatriz Tembe", "829999999", 3)

    seller.goto(base + "/gestao/clientes")
    rows = seller.locator("article.ox-order-row")
    expect(rows).to_have_count(3)
    ana = rows.filter(has_text="Ana Mussa")
    expect(ana).to_contain_text("3 encomendas")
    expect(ana).to_contain_text("Telefone partilhado por nomes diferentes")
    expect(rows.filter(has_text="Carlos Mussa")).to_contain_text("1 encomenda")
    expect(rows.filter(has_text="Beatriz Tembe")).not_to_contain_text("Telefone partilhado")
    print("  ok: list groups 3 formats of one phone+name, separates other name, flags shared phone")
    ana.get_by_role("link", name="Abrir ficha").click()
    expect(seller.get_by_role("heading", name="Ana Mussa")).to_be_visible()
    history = seller.locator("article.ox-order-row")
    expect(history).to_have_count(3)
    for ref in (r1, r2, r3):
        expect(seller.get_by_role("link", name=ref, exact=True)).to_be_visible()
    expect(seller.get_by_role("link", name=r4, exact=True)).to_have_count(0)
    expect(seller.get_by_text("Telefone partilhado. Os pedidos com outros nomes têm fichas separadas.")).to_be_visible()
    total_ana = one("SELECT SUM(total) FROM orders WHERE ref IN (?,?,?)", r1, r2, r3)
    assert total_ana == 750 * 4 * 100 + 3 * 10000, total_ana
    ficha_url = seller.url
    print("  ok: record shows only the 3 orders of Ana Mussa, not Carlos on the shared phone")
    seller.get_by_role("link", name=r2, exact=True).click()
    expect(seller.get_by_role("heading", name="Ana Mussa", exact=True)).to_be_visible()
    print("  ok: record links to order detail")
    # Browser navigation uses the real Secure session cookie on loopback.
    missing = seller.context.new_page()
    response = missing.goto(base + "/gestao/clientes/ENC-inexistente")
    assert response.status == 404, (response.status, missing.url)
    missing.close()
    print("  ok: unknown record 404")

    anon = p.request.new_context()
    for path in ("/gestao/clientes", ficha_url.replace(base, "")):
        r = anon.get(base + path, max_redirects=0)
        body = r.text()
        assert r.status in (303, 307, 308) or "Palavra-passe" in body, (path, r.status)
        assert "Ana Mussa" not in body and "841111111" not in body, path
    guest.goto(ficha_url)
    expect(guest.get_by_label("Palavra-passe")).to_be_visible()
    assert "Ana Mussa" not in guest.content()
    print("  ok: guest cannot read customer list or record")

    # Visual pass of the main commercial pages, desktop then mobile.
    pages = {"landing": "/", "resumo": "/gestao", "produtos": "/gestao/produtos", "produto": product_url.replace(base, ""),
             "checkouts": "/gestao/checkouts", "encomendas": "/gestao/encomendas", "encomenda": "/gestao/encomendas/" + r5,
             "clientes": "/gestao/clientes", "ficha": ficha_url.replace(base, ""), "stock": "/gestao/stock"}
    for width, height in ((1440, 900), (390, 844)):
        seller.set_viewport_size({"width": width, "height": height})
        for name, path in pages.items():
            seller.goto(base + path)
            shot(seller, name)
    login = track(browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True).new_page())
    login.goto(base + "/gestao"); shot(login, "login")
    login.goto(base + "/"); shot(login, "landing-guest")
    browser.close()

assert not errors, errors
print(f"PASS: customer regressions, {len(shots)} screenshots without horizontal overflow or console errors")
