"""FULL-QA-03: manual physical stock on the real app (production build, disposable DB).

Phase "write" (default): guest protection, opening 10, +5, -2, -14 rejected, guest replay rejected.
Phase "verify" (after restarting the server on the same CHECKOUT_DB): balance 13 and 3 movements persist.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB (read-only check), ORDERX_STOCK_STATE (file).
"""
import json
import os
import sqlite3
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
state_file = Path(os.environ.get("ORDERX_STOCK_STATE", "stock-qa-state.json"))
phase = sys.argv[1] if len(sys.argv) > 1 else "write"
errors = []


def track(page):
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    return page


def login(page):
    page.goto(base + "/gestao")
    page.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    page.get_by_role("button", name="Entrar", exact=True).click()
    expect(page.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()


def stock(page):
    return page.locator("section#stock")


def movements(page):
    return stock(page).locator(".ox-catalog-offers article")


def move(page, quantity, reason):
    s = stock(page)
    s.locator('input[name="quantity"]').fill(str(quantity))
    s.locator('input[name="reason"]').fill(reason)
    s.get_by_role("button").filter(has_text="Registar").click()
    page.wait_for_load_state("networkidle")


def db_rows(product_id):
    db = os.environ.get("CHECKOUT_DB")
    if not db:
        return None
    with sqlite3.connect(f"file:{db}?mode=ro", uri=True) as c:
        return c.execute("SELECT kind,delta,balance FROM inventory_movements WHERE product_id=? ORDER BY id", (product_id,)).fetchall()


def assert_balance(page, product_url, product_id, expected, count):
    page.goto(product_url)
    expect(stock(page).locator("p strong").first).to_have_text(f"{expected} unidades")
    expect(movements(page)).to_have_count(count)
    expect(movements(page).first).to_contain_text(f"Saldo: {expected} un.")
    rows = db_rows(product_id)
    if rows is not None:
        assert len(rows) == count and rows[-1][2] == expected, rows


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    guest = track(browser.new_context().new_page())
    seller = track(browser.new_context(viewport={"width": 1440, "height": 900}).new_page())

    if phase == "write":
        guest.goto(base + "/gestao/stock")
        expect(guest.get_by_label("Palavra-passe")).to_be_visible()
        assert "Stock físico" not in guest.content()

        login(seller)
        seller.goto(base + "/gestao/produtos/novo")
        seller.get_by_label("Nome do produto").fill("Stock QA 03")
        seller.get_by_label("Preço base (MT)").fill("500")
        seller.get_by_role("button", name="Guardar produto").click()
        expect(seller.get_by_role("heading", name="Stock QA 03", exact=True)).to_be_visible()
        product_url = seller.url.split("?")[0].split("#")[0]
        product_id = product_url.rsplit("/", 1)[1]
        expect(stock(seller)).to_contain_text("Saldo não registado")

        guest.goto(product_url)
        expect(guest.get_by_label("Palavra-passe")).to_be_visible()
        assert "Stock QA 03" not in guest.content()

        move(seller, 10, "Contagem inicial QA")
        expect(stock(seller).get_by_role("status")).to_have_text("Movimento guardado.")
        assert_balance(seller, product_url, product_id, 10, 1)
        move(seller, 5, "Entrada fornecedor QA")
        assert_balance(seller, product_url, product_id, 15, 2)

        # Capture the next server-action POST so it can be replayed without a session.
        captured = {}
        def capture(route, request):
            if request.method == "POST" and not captured:
                captured.update(url=request.url, headers=dict(request.headers), body=request.post_data_buffer)
            route.continue_()
        seller.route("**/gestao/produtos/**", capture)
        move(seller, -2, "Saída avaria QA")
        seller.unroute("**/gestao/produtos/**")
        assert_balance(seller, product_url, product_id, 13, 3)
        kinds = [movements(seller).nth(i).locator("strong").first.inner_text() for i in range(3)]
        assert kinds == ["Saída · -2 un.", "Entrada · +5 un.", "Saldo inicial · +10 un."], kinds

        move(seller, -14, "Saída excessiva QA")
        expect(stock(seller).get_by_role("alert")).to_have_text("Movimento fora dos limites de saldo.")
        assert_balance(seller, product_url, product_id, 13, 3)

        # Guest replays the captured action without the seller cookie: must not change stock.
        assert captured, "server action POST not captured"
        headers = {k: v for k, v in captured["headers"].items() if k.lower() not in ("cookie", "content-length")}
        anon = p.request.new_context()
        r = anon.post(captured["url"], headers=headers, data=captured["body"], max_redirects=0)
        print("guest action replay status:", r.status)
        assert_balance(seller, product_url, product_id, 13, 3)

        seller.goto(base + "/gestao/stock")
        expect(seller.locator("tr[data-product]").filter(has_text="Stock QA 03").locator("td").first).to_have_text("13")
        state_file.write_text(json.dumps({"url": product_url, "id": product_id}))
        print("PASS write: guest blocked, 10 +5 -2 = 13, three movements, -14 rejected, guest replay rejected")
    else:
        saved = json.loads(state_file.read_text())
        login(seller)
        assert_balance(seller, saved["url"], saved["id"], 13, 3)
        seller.goto(base + "/gestao/stock")
        expect(seller.locator("tr[data-product]").filter(has_text="Stock QA 03").locator("td").first).to_have_text("13")
        guest.goto(base + "/gestao/stock")
        expect(guest.get_by_label("Palavra-passe")).to_be_visible()
        print("PASS verify: after restart balance 13 and three movements persisted")
    browser.close()

assert not errors, errors
