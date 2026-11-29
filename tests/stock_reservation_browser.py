"""FULL-QA-04: controlled stock enrolment, reservations and custody on the real app.

Run ONLY against a disposable CHECKOUT_DB, server started with ORDERX_ENABLE_STOCK_MANAGEMENT=1
(phase "flag-on", default). Phase "flag-off" re-checks a server restarted without the flag.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB (read-only checks),
ORDERX_STOCK_QA_STATE (json handed between phases and to stock_concurrency_processes.mjs).
"""
import json
import os
import re
import sqlite3
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
state_file = Path(os.environ.get("ORDERX_STOCK_QA_STATE", "stock-qa04-state.json"))
phase = sys.argv[1] if len(sys.argv) > 1 else "flag-on"
db_path = os.environ["CHECKOUT_DB"]
errors = []
checks = []
intercepting = []  # console errors from deliberately aborted POSTs are expected


def ok(label):
    checks.append(label)
    print("  ok:", label, flush=True)


def q(sql, *args):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute(sql, args).fetchall()


def one(sql, *args):
    rows = q(sql, *args)
    return rows[0][0] if rows else None


def track(page):
    page.on("console", lambda m: (intercepting or errors).append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: (intercepting or errors).append(str(e)))
    return page


def position(pid):
    physical = one("SELECT balance FROM inventory_movements WHERE product_id=? ORDER BY id DESC LIMIT 1", pid)
    reserved = one("SELECT COALESCE(SUM(qty),0) FROM stock_reservations WHERE product_id=? AND state IN ('reserved','in_transit')", pid)
    return physical, reserved


def snapshot():
    tables = ["orders", "inventory_movements", "stock_reservations", "stock_custody_events", "stock_managed_products", "order_state_history"]
    return {t: q(f"SELECT * FROM {t} ORDER BY rowid") for t in tables}


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    seller = track(browser.new_context(viewport={"width": 1440, "height": 900}).new_page())
    anon = p.request.new_context()

    def login():
        seller.goto(base + "/gestao")
        seller.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
        seller.get_by_role("button", name="Entrar", exact=True).click()
        expect(seller.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()

    def intercept(action):
        """Run `action` but abort its server-action POST; return the captured request."""
        captured = {}
        def handler(route, request):
            if request.method == "POST" and "next-action" in request.headers and not captured:
                captured.update(url=request.url, headers=dict(request.headers), body=request.post_data_buffer)
                route.abort()
            else:
                route.continue_()
        seller.route("**/*", handler)
        intercepting.append("aborted")
        try:
            action()
            seller.wait_for_timeout(800)
        finally:
            seller.unroute("**/*")
            seller.goto("about:blank")
            intercepting.clear()
        assert captured, "server action POST not captured"
        return captured

    def replay(captured, as_seller=False, body=None):
        headers = {k: v for k, v in captured["headers"].items() if k.lower() not in ("cookie", "content-length", "host")}
        ctx = seller.context.request if as_seller else anon
        return ctx.post(captured["url"], headers=headers, data=body if body is not None else captured["body"], max_redirects=0).status

    def guest_replay_is_inert(captured, label):
        before = snapshot()
        status = replay(captured)
        assert snapshot() == before, label
        ok(f"guest replay of {label} (HTTP {status}) changed nothing")

    def create_product(name, price="999"):
        seller.goto(base + "/gestao/produtos/novo")
        seller.get_by_label("Nome do produto").fill(name)
        seller.get_by_label("Preço base (MT)").fill(price)
        seller.get_by_role("button", name="Guardar produto").click()
        expect(seller.get_by_role("heading", name=name, exact=True)).to_be_visible()
        url = seller.url.split("?")[0].split("#")[0]
        return url, one("SELECT id FROM products WHERE name=?", name)

    def fill_move(qty, reason):
        s = seller.locator("section#stock")
        s.locator('input[name="quantity"]').fill(str(qty))
        s.locator('input[name="reason"]').fill(reason)
        return lambda: s.get_by_role("button").filter(has_text="Registar").click()

    def move(url, qty, reason):
        seller.goto(url)
        fill_move(qty, reason)()
        seller.wait_for_load_state("networkidle")

    def create_link(url, max_qty):
        seller.goto(url)
        seller.get_by_role("link", name="Criar checkout", exact=True).click()
        seller.get_by_label("Entrega fixa (MT)").fill("100")
        seller.get_by_label("Quantidade máxima").fill(str(max_qty))
        seller.get_by_role("button", name="Publicar link", exact=True).click()
        expect(seller).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$"))
        return seller.url.split("publicado=")[1]

    def fill_order(page, slug, qty, who):
        page.goto(base + "/c/" + slug)
        page.get_by_label("Quantidade").select_option(str(qty))
        for key, value in {"name": who, "phone": "841234567", "province": "Maputo", "city": "Matola", "address": "Rua fictícia QA"}.items():
            page.locator(f'[name="{key}"]').fill(value)

    def wait_outcome(page):
        page.wait_for_url(re.compile(r"/recebido\?ref=|erro="), timeout=20000)
        if "erro=stock" in page.url:
            expect(page.get_by_text("A quantidade pedida já não está disponível")).to_be_visible()
            return "stock"
        expect(page.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
        return page.url.split("ref=")[1]

    def guest_order(slug, qty, who):
        page = track(browser.new_context(viewport={"width": 390, "height": 844}).new_page())
        fill_order(page, slug, qty, who)
        page.get_by_role("button", name="Encomendar agora").click()
        result = wait_outcome(page)
        page.context.close()
        return result

    def enrol_click(url):
        seller.goto(url)
        seller.get_by_label("Confirmo o saldo e autorizo a reserva automática").check()
        return lambda: seller.get_by_role("button", name="Activar reservas").click()

    def enrol(url, expected):
        enrol_click(url)()
        expect(seller.locator("section#stock").get_by_text(expected)).to_be_visible()

    custody_labels = {"dispatch": "Confirmar expedição", "return_confirmed": "Confirmar retorno à loja", "deliver": "Confirmar entrega", "cancel": "Cancelar na loja"}

    def custody_click(ref, event):
        seller.goto(base + "/gestao/encomendas/" + ref)
        form = seller.locator("form").filter(has=seller.get_by_role("button", name=custody_labels[event], exact=True))
        form.locator('input[name="confirm"]').check()
        return lambda: form.get_by_role("button", name=custody_labels[event], exact=True).click()

    def custody(ref, event, state):
        custody_click(ref, event)()
        expect(seller.get_by_role("status").filter(has_text="Evento guardado.")).to_be_visible()
        assert one("SELECT state FROM stock_reservations WHERE ref=?", ref) == state, (ref, event)

    def order_state(ref):
        return one("SELECT state FROM orders WHERE ref=?", ref)

    login()

    if phase == "flag-on":
        # 1. Enrolment needs a known balance; legacy open orders block it.
        a_url, a_id = create_product("Reserva QA A")
        expect(seller.get_by_role("button", name="Activar reservas")).to_have_count(0)
        ok("enrolment hidden while physical balance unknown")
        move(a_url, 5, "Contagem inicial QA")
        assert position(a_id) == (5, 0)
        ok("opening balance 5")
        guest_inventory = intercept(fill_move(1, "Tentativa convidado"))
        guest_replay_is_inert(guest_inventory, "saveInventory")
        link1 = create_link(a_url, 3)
        legacy = guest_order(link1, 1, "Cliente legado QA")
        assert legacy.startswith("ENC-") and one("SELECT COUNT(*) FROM stock_reservations") == 0
        ok("manual-mode order creates no reservation")
        guest_enrol = intercept(enrol_click(a_url))
        guest_replay_is_inert(guest_enrol, "enrollStock")
        enrol(a_url, "Resolve primeiro as encomendas antigas ainda abertas.")
        assert one("SELECT COUNT(*) FROM stock_managed_products") == 0
        ok("enrolment rejected while a legacy order is open")
        seller.goto(base + "/gestao/encomendas/" + legacy)
        manual_change = intercept(lambda: (seller.get_by_label("Estado", exact=True).select_option("Cancelada"),
                                           seller.get_by_role("button", name="Guardar estado").click()))
        guest_replay_is_inert(manual_change, "changeState")
        seller.goto(base + "/gestao/encomendas/" + legacy)
        seller.get_by_label("Estado", exact=True).select_option("Cancelada")
        seller.get_by_role("button", name="Guardar estado").click()
        seller.wait_for_url(base + "/gestao/encomendas")
        assert order_state(legacy) == "Cancelada"
        enrol(a_url, "Reservas activadas para este produto.")
        assert one("SELECT COUNT(*) FROM stock_managed_products WHERE product_id=?", a_id) == 1
        expect(seller.locator("section#stock")).to_contain_text("Reservado: 0 un. · Disponível: 5 un.")
        ok("individual enrolment of product A only")
        seller.goto(base + "/gestao/encomendas/" + legacy)
        expect(seller.get_by_text("Encomenda anterior à activação do stock")).to_be_visible()
        expect(seller.get_by_label("Estado", exact=True)).to_have_count(0)
        ok("legacy order kept historical, no retroactive reservation")

        # 2. Reservations across two independent links of the same product.
        link2 = create_link(a_url, 3)
        o1 = guest_order(link1, 2, "Cliente QA 1")
        assert position(a_id) == (5, 2)
        o2 = guest_order(link2, 2, "Cliente QA 2")
        assert position(a_id) == (5, 4)
        ok("two links reserve against the same stock: physical 5, reserved 4")
        orders_before = one("SELECT COUNT(*) FROM orders")
        assert guest_order(link1, 2, "Cliente QA sem stock") == "stock"
        assert one("SELECT COUNT(*) FROM orders") == orders_before and position(a_id) == (5, 4)
        ok("insufficient stock rejected, buyer told, no order row, no reservation")
        move(a_url, -2, "Retirada abaixo do reservado")
        expect(seller.locator("section#stock").get_by_role("alert")).to_have_text("Não podes retirar unidades já reservadas.")
        assert position(a_id) == (5, 4)
        ok("manual withdrawal below reserved units rejected")

        # 3. Managed orders cannot be changed directly, even by a seller replaying the old form.
        body = manual_change["body"].replace(legacy.encode(), o1.encode())
        assert body != manual_change["body"]
        before = snapshot()
        replay(manual_change, as_seller=True, body=body)
        assert snapshot() == before and order_state(o1) == "Recebida"
        ok("direct state change refused for managed order (seller replay)")

        # 4. Custody: dispatch, return, dispatch, deliver; cancel on the other order.
        guest_dispatch = intercept(custody_click(o1, "dispatch"))
        guest_replay_is_inert(guest_dispatch, "changeCustody")
        custody(o1, "dispatch", "in_transit")
        assert order_state(o1) == "Em processamento" and position(a_id) == (5, 4)
        ok("dispatch: in transit, still reserved, order Em processamento")
        custody(o1, "return_confirmed", "reserved")
        assert position(a_id) == (5, 4)
        ok("confirmed return back in store custody")
        custody(o1, "dispatch", "in_transit")
        custody(o1, "deliver", "consumed")
        assert order_state(o1) == "Entregue" and position(a_id) == (3, 2)
        assert one("SELECT reason FROM inventory_movements WHERE product_id=? ORDER BY id DESC LIMIT 1", a_id) == "Entrega confirmada: " + o1
        expect(seller.get_by_role("button", name="Confirmar entrega")).to_have_count(0)
        ok("delivery: single write-off, physical 3, reserved 2, order Entregue")
        stale = intercept(custody_click(o2, "cancel"))
        custody(o2, "cancel", "released")
        assert order_state(o2) == "Cancelada" and position(a_id) == (3, 0)
        ok("cancel in store: reservation released, order Cancelada, physical unchanged")
        before = snapshot()
        replay(stale, as_seller=True)
        assert snapshot() == before
        ok("stale custody form replay changes nothing")
        assert one("SELECT COUNT(*) FROM stock_custody_events WHERE ref=?", o1) == 4
        ok("custody history: 4 events for delivered order")

        # 5. Concurrency over HTTP: 10 independent browser contexts, stock 3.
        c_url, c_id = create_product("Reserva QA C")
        move(c_url, 3, "Contagem inicial QA")
        enrol(c_url, "Reservas activadas para este produto.")
        slug_c = create_link(c_url, 1)
        pages = []
        for i in range(10):
            page = track(browser.new_context().new_page())
            fill_order(page, slug_c, 1, f"Concorrente {i}")
            pages.append(page)
        buttons = [pg.get_by_role("button", name="Encomendar agora") for pg in pages]
        for b in buttons:
            b.click(no_wait_after=True)
        outcomes = [wait_outcome(pg) for pg in pages]
        created = [o for o in outcomes if o != "stock"]
        assert len(created) == 3 and outcomes.count("stock") == 7, outcomes
        assert position(c_id) == (3, 3) and one("SELECT COUNT(*) FROM orders o JOIN product_links l USING(slug) WHERE l.product_id=?", c_id) == 3
        ok("10 simultaneous HTTP orders on stock 3: 3 created, 7 rejected, no oversell")

        # 6. Product for the multi-process test and a manual product for regression.
        d_url, d_id = create_product("Reserva QA D")
        move(d_url, 4, "Contagem inicial QA")
        enrol(d_url, "Reservas activadas para este produto.")
        slug_d = create_link(d_url, 1)
        m_url, m_id = create_product("Manual QA M")
        move(m_url, 1, "Contagem inicial QA")
        slug_m = create_link(m_url, 3)
        assert guest_order(slug_m, 3, "Cliente manual QA").startswith("ENC-")
        assert position(m_id) == (1, 0) and one("SELECT COUNT(*) FROM stock_managed_products WHERE product_id=?", m_id) == 0
        ok("manual product sells beyond physical count without reservation (unchanged behaviour)")
        enrol_m = intercept(enrol_click(m_url))
        state_file.write_text(json.dumps({"slug_d": slug_d, "product_d": d_id, "m_url": m_url, "m_id": m_id,
                                          "enrol_m": {**enrol_m, "body": enrol_m["body"].decode("latin-1")}}))
    else:
        saved = json.loads(state_file.read_text())
        seller.goto(saved["m_url"])
        expect(seller.get_by_role("button", name="Activar reservas")).to_have_count(0)
        enrol_m = {**saved["enrol_m"], "body": saved["enrol_m"]["body"].encode("latin-1")}
        replay(enrol_m, as_seller=True)
        assert one("SELECT COUNT(*) FROM stock_managed_products WHERE product_id=?", saved["m_id"]) == 0
        ok("flag off: enrolment form hidden and seller POST refused")
        assert one("SELECT COUNT(*) FROM stock_managed_products") == 3
        ok("flag off: products enrolled earlier stay managed")

    browser.close()

assert not errors, errors
print(f"PASS {phase}: {len(checks)} checks")
