"""FULL-OPS-03: inventory board in Chromium. DISPOSABLE DB ONLY.
Server: NODE_ENV=production, SELLER_PASSWORD, ORDERX_ENABLE_STOCK_MANAGEMENT=1.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB (read-only), NODE_BIN, ORDERX_OPS03_EVIDENCE_DIR.
"""
import os
import re
import secrets
import sqlite3
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
out = Path(os.environ.get("ORDERX_OPS03_EVIDENCE_DIR", "ops03-evidence")); out.mkdir(parents=True, exist_ok=True)
errors, checks = [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def q(sql, *a):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute(sql, a).fetchall()


def snapshot():
    return [q(f"SELECT * FROM {t} ORDER BY rowid") for t in ("inventory_movements", "stock_reservations", "orders", "stock_correction_requests")]


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True); page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    anon = p.request.new_context()
    for path in ("/gestao/stock", "/gestao/stock/qualquer"):
        assert anon.get(base + path, max_redirects=0).status in (303, 307)
    assert anon.get(base + "/gestao/stock/exportar?tipo=saldos", max_redirects=0).status == 401
    ok("guest: board and history redirect to login; CSV 401")

    page.goto(base + "/gestao"); page.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    page.get_by_role("button", name="Entrar", exact=True).click(); expect(page.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()

    def product(name, stock=None, enrol=False, checkout=False):
        page.goto(base + "/gestao/produtos/novo"); page.get_by_label("Nome do produto").fill(name); page.get_by_label("Preço base (MT)").fill("100")
        page.get_by_role("button", name="Guardar produto").click(); expect(page.get_by_role("heading", name=name, exact=True)).to_be_visible()
        url = page.url.split("?")[0].split("#")[0]
        if stock is not None:
            s = page.locator("section#stock"); s.locator('input[name="quantity"]').fill(str(stock)); s.locator('input[name="reason"]').fill("Contagem inicial")
            s.get_by_role("button").filter(has_text="Registar").click(); page.wait_for_load_state("networkidle")
        if enrol:
            page.goto(url); page.get_by_label("Confirmo o saldo e autorizo a reserva automática").check(); page.get_by_role("button", name="Activar reservas").click()
            expect(page.get_by_text("Reservas activadas para este produto.")).to_be_visible()
        slug = None
        if checkout:
            page.goto(url); page.get_by_role("link", name="Criar checkout", exact=True).click(); page.get_by_label("Entrega fixa (MT)").fill("0")
            page.get_by_label("Quantidade máxima").fill("5"); page.get_by_role("button", name="Publicar link", exact=True).click()
            expect(page).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$")); slug = page.url.split("publicado=")[1]
        return url, url.rsplit("/", 1)[1], slug

    def buy(slug, qty):
        b = browser.new_context().new_page(); b.goto(base + "/c/" + slug); b.get_by_label("Quantidade").select_option(str(qty))
        for k, v in {"name": "Cliente", "phone": "841234567", "province": "Maputo", "city": "Matola", "address": "Rua"}.items(): b.locator(f'[name="{k}"]').fill(v)
        b.get_by_role("button", name="Encomendar agora").click(); expect(b.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
        ref = b.locator("small").inner_text(); b.context.close(); return ref

    creme_url, creme, creme_slug = product("Creme Inventário", 5, enrol=True, checkout=True)
    sabao_url, sabao, sabao_slug = product("Sabão Inventário", 3, checkout=True)
    oleo_url, oleo, _ = product("Óleo Sem Contagem")
    r1 = buy(creme_slug, 3); buy(creme_slug, 2); buy(sabao_slug, 1)
    for label in ("Confirmar expedição", "Confirmar entrega"):
        page.goto(base + "/gestao/encomendas/" + r1); f = page.locator("form").filter(has=page.get_by_role("button", name=label, exact=True))
        f.locator('input[name="confirm"]').check(); f.get_by_role("button", name=label, exact=True).click()
        expect(page.get_by_role("status").filter(has_text="Evento guardado.")).to_be_visible()

    # Owner + stock collaborator: one approved and one pending correction through the real flow.
    owner_user, owner_pass = "dona.inventario", secrets.token_urlsafe(24)
    env = {**os.environ, "ORDERX_OWNER_USERNAME": owner_user, "ORDERX_OWNER_PASSWORD": owner_pass}
    assert subprocess.run([os.environ.get("NODE_BIN", "node"), "scripts/configure-owner.mjs", "create"], env=env, capture_output=True, timeout=60).returncode == 0
    page.goto(base + "/gestao"); page.get_by_label("Utilizador").fill(owner_user); page.get_by_label("Palavra-passe").fill(owner_pass)
    page.get_by_role("button", name="Entrar", exact=True).click(); expect(page.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    page.goto(base + "/gestao/equipa"); page.get_by_label("Utilizador").fill("caio.stock"); page.get_by_label("Permissão").select_option("stock")
    page.get_by_role("button", name="Criar convite").click(); code = page.get_by_label("Código").input_value()
    staff = browser.new_context(viewport={"width": 390, "height": 844}).new_page(); staff.goto(base + "/colaborador"); staff.locator("summary").filter(has_text="Activar convite").click()
    f = staff.locator("form").filter(has=staff.get_by_role("button", name="Activar e entrar"))
    f.get_by_label("Utilizador").fill("caio.stock"); f.get_by_label("Código de convite").fill(code); f.get_by_label("Nova palavra-passe").fill(secrets.token_urlsafe(18))
    f.get_by_role("button", name="Activar e entrar").click(); expect(staff.get_by_role("heading", name="Consulta de stock")).to_be_visible()
    def propose(name, delta, reason):
        staff.goto(base + "/colaborador"); f = staff.locator("article").filter(has_text=name).locator("form")
        f.get_by_label("Correcção em unidades (+ ou −)").fill(str(delta)); f.get_by_label("Motivo").fill(reason); f.locator('input[name="confirm"]').check()
        f.get_by_role("button", name="Propor correcção").click(); expect(staff.get_by_role("status")).to_contain_text("Aguarda aprovação")
    propose("Sabão Inventário", 4, "Recontagem armazém")
    page.goto(base + "/gestao/equipa/correccoes"); f = page.locator("form").filter(has=page.get_by_role("button", name="Aprovar movimento"))
    f.get_by_label("Motivo da decisão").fill("Confirmado"); f.locator('input[name="confirm"]').check(); f.get_by_role("button", name="Aprovar movimento").click(); page.wait_for_load_state("networkidle")
    propose("Creme Inventário", 1, "Unidade encontrada")
    ok("seeded via real UI: managed product sold out, manual product, product without count, delivery write-off, approved and pending staff corrections")

    before = snapshot()
    page.goto(base + "/gestao/stock")
    metrics = {m.locator("small").first.inner_text(): m.locator("strong").inner_text() for m in page.locator(".ox-metric").all()}
    assert metrics == {"Produtos": "3", "Sem saldo inicial": "1", "Esgotados": "1", "Com disponibilidade": "1", "Propostas pendentes": "1"}, metrics
    row = lambda pid: page.locator(f'tr[data-product="{pid}"]')
    cells = lambda pid: [c.inner_text() for c in row(pid).locator("td").all()]
    assert cells(creme)[:5] == ["2", "2", "0", "0 (+5 inicial)", "3"], cells(creme)
    assert cells(sabao)[:5] == ["7", "0", "7", "4 (+3 inicial)", "0"], cells(sabao)
    assert cells(oleo)[:3] == ["—", "—", "—"], cells(oleo)
    assert row(creme).get_attribute("data-situation") == "esgotado" and row(oleo).get_attribute("data-situation") == "sem_saldo"
    expect(row(creme)).to_contain_text("1 proposta pendente"); expect(row(creme)).to_contain_text("Reservas activas"); expect(row(sabao)).to_contain_text("Modo manual")
    assert [int(x) for x in q("SELECT balance FROM inventory_movements WHERE product_id=? ORDER BY id DESC LIMIT 1", creme)[0]] == [2]
    ok("physical/reserved/available, entries/exits, situations, modes and pending proposals match the engine")

    def visible(): return sorted(r.get_attribute("data-product") for r in page.locator("tr[data-product]").all())
    for situation, expected in (("Esgotados", [creme]), ("Sem saldo inicial", [oleo]), ("Com disponibilidade", [sabao]), ("Todos", sorted([creme, sabao, oleo]))):
        page.locator(".ox-delivery-tabs a").filter(has_text=situation).click(); assert visible() == sorted(expected), situation
    page.goto(base + "/gestao/stock?modo=gerido"); assert visible() == [creme]
    page.goto(base + "/gestao/stock?q=sab%C3%A3o"); assert visible() == [sabao]
    page.goto(base + "/gestao/stock?de=2020-01-01&ate=2020-01-31"); assert cells(sabao)[3:5] == ["0", "0"]; expect(page.get_by_text("Não há movimentos registados no período.")).to_be_visible()
    for bad in ("de=2026-13-01", "de=2026-02-30", "de=2026-03-02&ate=2026-03-01"):
        page.goto(base + "/gestao/stock?" + bad); expect(page.locator("main").get_by_role("alert")).to_be_visible()
    assert anon.get(base + "/gestao/relatorios?de=2026-13-01", max_redirects=0).status in (303, 307)
    page.goto(base + "/gestao/relatorios?de=2026-13-01"); expect(page.locator("main").get_by_role("alert")).to_contain_text("Indica datas válidas.")
    ok("tabs, mode, name and period filters; impossible dates rejected without errors (board and reports)")

    page.goto(base + "/gestao/stock"); row(sabao).get_by_role("link", name="Histórico").click()
    expect(page.get_by_role("heading", name="Sabão Inventário")).to_be_visible()
    hist = [[c.inner_text() for c in r.locator("th,td").all()] for r in page.locator("tbody tr").all()]
    assert [h[1:4] for h in hist] == [["Entrada", "+4", "7"], ["Saldo inicial", "+3", "3"]], hist
    assert "Proposta aprovada de caio.stock" in hist[0][4]
    page.goto(base + "/gestao/stock"); row(creme).get_by_role("link", name="Histórico").click()
    expect(page.locator("tbody tr").first).to_contain_text("Entrega confirmada: " + r1)
    page.get_by_role("link", name="Registar movimento na ficha").click(); expect(page).to_have_url(creme_url + "#stock")
    page.goto(base + "/gestao/stock"); row(creme).get_by_role("link", name="Creme Inventário").click(); expect(page).to_have_url(creme_url)
    page.goto(base + "/gestao/stock"); page.get_by_role("link", name="Propostas de correcção").click(); expect(page.get_by_role("heading", name="Propostas de correcção")).to_be_visible()
    assert page.request.get(base + "/gestao/stock/nao-existe").status == 404
    ok("product history with approved-proposal origin and delivery write-off; links to product page, movement form and proposals; unknown product 404")

    page.goto(base + "/gestao/stock")
    with page.expect_download() as dl: page.locator("section[aria-labelledby=inv-saldos]").get_by_role("link", name="Exportar CSV").click()
    saldos = open(dl.value.path(), encoding="utf-8-sig").read()
    assert '"Creme Inventário";"Activo";"Activas";"2";"2";"0";"esgotado";"5";"3";"1"' in saldos, saldos
    mov = page.request.get(base + "/gestao/stock/exportar?tipo=movimentos")
    assert mov.status == 200 and "no-store" in mov.headers["cache-control"] and mov.text().count("\r\n") == 1 + len(q("SELECT id FROM inventory_movements"))
    one = page.request.get(base + f"/gestao/stock/exportar?tipo=movimentos&produto={q('SELECT id FROM products WHERE name=?', 'Sabão Inventário')[0][0]}")
    assert "caio.stock" in one.text() and one.text().count("\r\n") == 3
    assert page.request.get(base + "/gestao/stock/exportar?tipo=outro").status == 400
    for query in ("tipo=saldos&tipo=movimentos", "tipo=movimentos&produto=a&produto=b", "tipo=saldos&de=2026-12-01&de=2026-12-02", "tipo=saldos&modo=manual&modo=gerido"):
        resp = page.request.get(base + "/gestao/stock/exportar?" + query)
        assert resp.status == 400 and "no-store" in resp.headers["cache-control"], query
        assert "content-disposition" not in resp.headers, query
    assert anon.get(base + "/gestao/stock/exportar?tipo=saldos&tipo=movimentos", max_redirects=0).status == 401
    assert snapshot() == before
    ok("CSV: balances (filters applied), all movements, per-product history; no-store; invalid type 400; browsing wrote nothing")

    for width in (1440, 390):
        page.set_viewport_size({"width": width, "height": 900})
        for path, name in (("/gestao/stock", "inventario"), (f"/gestao/stock/{sabao}", "historico")):
            page.goto(base + path); page.wait_for_load_state("networkidle")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (name, width)
            page.screenshot(path=str(out / f"{name}-{width}.png"), full_page=True, animations="disabled")
    ok("desktop 1440 and mobile 390 without page-level horizontal overflow")
    browser.close()

assert not errors, errors
print(f"PASS: {len(checks)} checks")
