"""FULL-C03.B: checkout pause/reactivation, editorial copy and revisions in Chromium.

Disposable DB only. Desktop seller (1440) and mobile buyers (390).
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB (read-only), ORDERX_C03B_EVIDENCE_DIR.
"""
import os
import re
import sqlite3
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
out = Path(os.environ.get("ORDERX_C03B_EVIDENCE_DIR", "c03b-evidence")); out.mkdir(parents=True, exist_ok=True)
errors, checks, quiet = [], [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def one(sql, *args):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        row = c.execute(sql, args).fetchone()
        return row[0] if row else None


def snapshot():
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return {t: c.execute(f"SELECT * FROM {t} ORDER BY rowid").fetchall() for t in ("links", "orders", "offer_settings", "offer_events")}


def track(page):
    page.on("console", lambda m: (quiet or errors).append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: (quiet or errors).append(str(e)))
    return page


def shot(page, name):
    page.wait_for_load_state("networkidle")
    w = page.viewport_size["width"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"overflow {name}@{w}"
    page.screenshot(path=str(out / f"{name}-{w}.png"), full_page=True, animations="disabled")


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    seller = track(browser.new_context(viewport={"width": 1440, "height": 900}).new_page())
    mobile = lambda: track(browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page())
    anon = p.request.new_context()

    def intercept(page, action, abort=True):
        captured = {}
        def handler(route, request):
            if request.method == "POST" and "next-action" in request.headers and not captured:
                captured.update(url=request.url, headers=dict(request.headers), body=request.post_data_buffer)
                return route.abort() if abort else route.continue_()
            route.continue_()
        page.route("**/*", handler)
        if abort: quiet.append(1)
        try:
            action(); page.wait_for_timeout(800)
        finally:
            page.unroute("**/*")
            if abort: page.goto("about:blank"); quiet.clear()
        assert captured
        return captured

    def replay(captured, ctx):
        headers = {k: v for k, v in captured["headers"].items() if k.lower() not in ("cookie", "content-length", "host")}
        return ctx.post(captured["url"], headers=headers, data=captured["body"], max_redirects=0)

    def fill(page, slug, who):
        page.goto(base + "/c/" + slug)
        for key, value in {"name": who, "phone": "841234567", "province": "Maputo", "city": "Matola", "address": "Rua QA"}.items():
            page.locator(f'[name="{key}"]').fill(value)

    def manage(slug):
        seller.goto(base + "/gestao/checkouts/" + slug)
        return seller

    def toggle(page, button):
        page.locator('input[name="confirm"]').check()
        page.get_by_role("button", name=button, exact=True).click()

    # Seller publishes a checkout.
    seller.goto(base + "/gestao")
    seller.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    seller.get_by_role("button", name="Entrar", exact=True).click()
    expect(seller.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    seller.goto(base + "/gestao/produtos/novo")
    seller.get_by_label("Nome do produto").fill("Óleo C03B")
    seller.get_by_label("Preço base (MT)").fill("640")
    seller.get_by_role("button", name="Guardar produto").click()
    expect(seller.get_by_role("heading", name="Óleo C03B", exact=True)).to_be_visible()
    seller.get_by_role("link", name="Criar checkout", exact=True).click()
    seller.get_by_label("Entrega fixa (MT)").fill("80")
    seller.get_by_label("Quantidade máxima").fill("3")
    seller.get_by_role("button", name="Publicar link", exact=True).click()
    expect(seller).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$"))
    slug = seller.url.split("publicado=")[1]
    expect(seller.locator(f'[data-checkout="{slug}"]')).to_contain_text("Publicado")
    assert one("SELECT state||':'||revision FROM offer_settings WHERE slug=?", slug) == "published:1"
    ok("new checkout persisted as published, revision 1")

    # Editorial copy.
    manage(slug)
    seller.get_by_label("Título de destaque (opcional)").fill("Óleo para pele seca")
    seller.get_by_label("Descrição pública (opcional)").fill("Frasco de 100 ml.\nEntrega combinada com a loja.")
    seller.get_by_role("button", name="Guardar texto público").click()
    expect(seller.get_by_role("status").filter(has_text="Texto público guardado.")).to_be_visible()
    buyer = mobile(); buyer.goto(base + "/c/" + slug)
    expect(buyer.get_by_role("heading", level=1)).to_have_text("Óleo para pele seca")
    expect(buyer.locator(".product-name")).to_have_text("Óleo C03B")
    expect(buyer.locator(".offer-description")).to_have_text("Frasco de 100 ml.\nEntrega combinada com a loja.")
    shot(buyer, "D01-headline")
    assert one("SELECT title FROM links WHERE slug=?", slug) == "Óleo C03B"
    ok("headline and public description shown; published title unchanged")

    # Accepted order before any pause; keep its POST for a later replay.
    fill(buyer, slug, "Cliente antes da pausa")
    accepted = intercept(buyer, lambda: buyer.get_by_role("button", name="Encomendar agora").click(), abort=False)
    expect(buyer.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
    ref = buyer.locator("small").inner_text()
    total = one("SELECT total FROM orders WHERE ref=?", ref)
    assert total == 64000 + 8000, total
    ok("order accepted while published (720 MT)")

    # Buyer has the form open; seller pauses; the submit is rejected without a row.
    late = mobile(); fill(late, slug, "Cliente com formulário aberto")
    manage(slug)
    shot(seller, "C03b-published")
    toggle(seller, "Pausar checkout")
    expect(seller.get_by_role("status").filter(has_text="Estado do checkout actualizado.")).to_be_visible()
    expect(seller.locator("#estado-oferta")).to_contain_text("Pausado")
    orders = one("SELECT COUNT(*) FROM orders WHERE slug=?", slug)
    late.get_by_role("button", name="Encomendar agora").click()
    expect(late.locator("main").get_by_role("alert")).to_contain_text("Nenhum pedido foi criado.")
    expect(late.get_by_role("heading", name="Checkout temporariamente pausado")).to_be_visible()
    expect(late.get_by_role("button", name="Encomendar agora")).to_have_count(0)
    assert one("SELECT COUNT(*) FROM orders WHERE slug=?", slug) == orders
    shot(late, "D03-paused")
    ok("open form submitted after pause: rejected, buyer informed, no order")

    # Replay of the accepted order after the pause returns the original reference.
    before = snapshot()
    r = replay(accepted, anon)
    assert ref in (r.headers.get("x-action-redirect", "") + r.headers.get("location", "")), r.headers
    assert snapshot() == before
    receipt_url = base + "/recebido?ref=" + ref
    assert "orderx_receipt" in r.headers.get("set-cookie", "")
    replay_receipt = anon.get(receipt_url)
    assert replay_receipt.ok and "720,00 MT" in replay_receipt.text()
    buyer.goto(receipt_url)
    expect(buyer.get_by_text("720,00 MT")).to_be_visible()
    guest_ctx = p.request.new_context()
    denied = guest_ctx.get(receipt_url)
    assert "720,00 MT" not in denied.text() and "Total encomendado" not in denied.text()
    guest_ctx.dispose()
    ok("replay after pause returns same ref and private receipt, no new row; reference alone denied")

    # List shows paused, managed order keeps product title and total.
    seller.goto(base + "/gestao/checkouts")
    expect(seller.locator(f'[data-checkout="{slug}"]')).to_contain_text("Pausado")
    seller.goto(base + "/gestao/encomendas/" + ref)
    expect(seller.get_by_text("Óleo C03B").first).to_be_visible()
    assert "Óleo para pele seca" not in seller.locator("main").inner_text()
    ok("list shows Pausado; order detail keeps original product title")

    # Concurrent revision: two seller tabs on the same revision.
    other = track(seller.context.new_page()); other.set_viewport_size({"width": 1440, "height": 900})
    manage(slug); other.goto(base + "/gestao/checkouts/" + slug)
    other.get_by_label("Título de destaque (opcional)").fill("Texto de outro separador")
    toggle(seller, "Reactivar checkout")
    expect(seller.get_by_role("status").filter(has_text="Estado do checkout actualizado.")).to_be_visible()
    other.get_by_role("button", name="Guardar texto público").click()
    expect(other.locator("main").get_by_role("alert")).to_contain_text("As tuas alterações não foram guardadas")
    assert one("SELECT headline FROM offer_settings WHERE slug=?", slug) == "Óleo para pele seca"
    stale_pause = intercept(other, lambda: (other.goto(base + "/gestao/checkouts/" + slug), other.locator('input[name="confirm"]').check(), other.get_by_role("button", name="Pausar checkout").click()))
    manage(slug); seller.get_by_label("Título de destaque (opcional)").fill("Óleo para pele seca e normal")
    seller.get_by_role("button", name="Guardar texto público").click()
    expect(seller.get_by_role("status").filter(has_text="Texto público guardado.")).to_be_visible()
    before = snapshot(); replay(stale_pause, seller.context.request); assert snapshot() == before
    ok("stale editorial save and stale pause form refused without overwriting")

    # Guests cannot pause or edit.
    guest_pause = intercept(seller, lambda: (manage(slug), seller.locator('input[name="confirm"]').check(), seller.get_by_role("button", name="Pausar checkout").click()))
    guest_edit = intercept(seller, lambda: (manage(slug), seller.get_by_label("Título de destaque (opcional)").fill("Convidado"), seller.get_by_role("button", name="Guardar texto público").click()))
    before = snapshot(); replay(guest_pause, anon); replay(guest_edit, anon); assert snapshot() == before
    g = mobile(); g.goto(base + "/gestao/checkouts/" + slug); expect(g.get_by_label("Palavra-passe")).to_be_visible()
    ok("guest replays of pause/edit change nothing; management page requires login")

    # Reactivated: new order accepted, history recorded.
    again = mobile(); fill(again, slug, "Cliente após reactivação")
    again.get_by_role("button", name="Encomendar agora").click()
    expect(again.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
    manage(slug)
    events = [li.inner_text().split(" · ")[0] for li in seller.locator("ol li").all()]
    assert events == ["Texto público editado", "Checkout reactivado", "Checkout pausado", "Texto público editado"], events
    assert one("SELECT state||':'||revision FROM offer_settings WHERE slug=?", slug) == "published:5"
    shot(seller, "C03b-history")
    seller.set_viewport_size({"width": 390, "height": 844}); shot(seller, "C03b-history")
    seller.goto(base + "/gestao/checkouts"); shot(seller, "C03-list")
    seller.set_viewport_size({"width": 1440, "height": 900}); shot(seller, "C03-list")
    buyer.set_viewport_size({"width": 1440, "height": 900}); buyer.goto(base + "/c/" + slug); shot(buyer, "D01-headline")
    ok("reactivation accepts orders; history pause/resume/edit; revision 5")

    # Simultaneous pause and order (independent contexts): consistent either way.
    race = mobile(); fill(race, slug, "Cliente em corrida")
    manage(slug); seller.locator('input[name="confirm"]').check()
    n0 = one("SELECT COUNT(*) FROM orders WHERE slug=?", slug)
    race.get_by_role("button", name="Encomendar agora").click(no_wait_after=True)
    seller.get_by_role("button", name="Pausar checkout").click()
    expect(seller.get_by_role("status").filter(has_text="Estado do checkout actualizado.")).to_be_visible()
    race.wait_for_url(re.compile(r"/recebido\?ref=|erro=pausado"), timeout=20000)
    n1 = one("SELECT COUNT(*) FROM orders WHERE slug=?", slug)
    assert one("SELECT state FROM offer_settings WHERE slug=?", slug) == "paused"
    assert (n1 == n0 + 1) == ("/recebido" in race.url), (n0, n1, race.url)
    after = mobile(); after.goto(base + "/c/" + slug)
    expect(after.get_by_role("heading", name="Checkout temporariamente pausado")).to_be_visible()
    expect(after.get_by_role("button", name="Encomendar agora")).to_have_count(0)
    assert one("SELECT COUNT(*) FROM orders WHERE slug=?", slug) == n1
    ok(f"simultaneous pause + order: {'accepted before pause' if n1 > n0 else 'rejected'}; DB consistent; next order refused")

    browser.close()

assert not errors, errors
print(f"PASS: {len(checks)} checks")
