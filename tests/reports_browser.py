"""FULL-OPS-02: reports centre in Chromium. DISPOSABLE DB ONLY.
Server: NODE_ENV=production, SELLER_PASSWORD, ORDERX_ENABLE_STOCK_MANAGEMENT=1, ORDERX_ENABLE_COLLECTIONS=1.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB (read-only), ORDERX_OPS02_EVIDENCE_DIR.
"""
import os
import re
import sqlite3
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
out = Path(os.environ.get("ORDERX_OPS02_EVIDENCE_DIR", "ops02-evidence")); out.mkdir(parents=True, exist_ok=True)
errors, checks = [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def q(sql, *args):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute(sql, args).fetchall()


def mt(cents):
    whole, frac = divmod(cents, 100)
    return f"{whole},{frac:02d} MT"


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True); page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    anon = p.request.new_context()
    r = anon.get(base + "/gestao/relatorios", max_redirects=0); assert r.status in (303, 307), r.status
    r = anon.get(base + "/gestao/relatorios/exportar?secao=resumo", max_redirects=0); assert r.status == 401
    r = anon.get(base + "/gestao/relatorios/exportar?secao=resumo", headers={"cookie": "seller=" + "ab" * 32, "orderx_team": "x"}, max_redirects=0); assert r.status == 401
    ok("guest and forged cookie: page redirects to login, CSV 401")

    page.goto(base + "/gestao"); page.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    page.get_by_role("button", name="Entrar", exact=True).click()
    expect(page.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    page.goto(base + "/gestao/relatorios"); expect(page.get_by_text("Sem encomendas").first).to_be_visible()
    ok("empty database shows empty states, no invented figures")

    def product(name, price, stock):
        page.goto(base + "/gestao/produtos/novo"); page.get_by_label("Nome do produto").fill(name); page.get_by_label("Preço base (MT)").fill(price)
        page.get_by_role("button", name="Guardar produto").click(); expect(page.get_by_role("heading", name=name, exact=True)).to_be_visible()
        url = page.url.split("?")[0].split("#")[0]
        s = page.locator("section#stock"); s.locator('input[name="quantity"]').fill(stock); s.locator('input[name="reason"]').fill("Contagem")
        s.get_by_role("button").filter(has_text="Registar").click(); page.wait_for_load_state("networkidle")
        page.goto(url); page.get_by_label("Confirmo o saldo e autorizo a reserva automática").check(); page.get_by_role("button", name="Activar reservas").click()
        expect(page.get_by_text("Reservas activadas para este produto.")).to_be_visible()
        page.goto(url); page.get_by_role("link", name="Criar checkout", exact=True).click()
        page.get_by_label("Entrega fixa (MT)").fill("100"); page.get_by_label("Quantidade máxima").fill("3")
        page.get_by_role("button", name="Publicar link", exact=True).click(); expect(page).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$"))
        return page.url.split("publicado=")[1]

    creme, sabao = product("Creme Relatório", "999", "10"), product("Sabão Relatório", "200", "10")

    def buy(slug, qty, province):
        b = browser.new_context(viewport={"width": 390, "height": 844}).new_page(); b.goto(base + "/c/" + slug)
        b.get_by_label("Quantidade").select_option(str(qty))
        for k, v in {"name": "=CMD|calc", "phone": "841234567", "province": province, "city": province, "address": "Rua"}.items(): b.locator(f'[name="{k}"]').fill(v)
        b.get_by_role("button", name="Encomendar agora").click(); expect(b.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
        ref = b.locator("small").inner_text(); b.context.close(); return ref

    a, bb, c, d = buy(creme, 2, "Maputo"), buy(creme, 1, "Gaza"), buy(sabao, 3, "Maputo"), buy(sabao, 1, "Sofala")

    def custody(ref, label):
        page.goto(base + "/gestao/encomendas/" + ref); f = page.locator("form").filter(has=page.get_by_role("button", name=label, exact=True))
        f.locator('input[name="confirm"]').check(); f.get_by_role("button", name=label, exact=True).click()
        expect(page.get_by_role("status").filter(has_text="Evento guardado.")).to_be_visible()

    def collect(ref, amount, check=None):
        for kind, value in (("Guardar declaração", amount), ("Guardar conferência", check)):
            if value is None: continue
            page.goto(base + "/gestao/encomendas/" + ref)
            f = page.locator("section#collection form").filter(has=page.get_by_role("button", name=kind))
            f.get_by_label("Montante (MT)").fill(value); f.get_by_label("Motivo ou referência da conferência").fill("QA")
            f.locator('input[name="confirm"]').check(); f.get_by_role("button", name=kind).click(); page.wait_for_load_state("networkidle")

    custody(a, "Confirmar expedição"); custody(a, "Confirmar entrega"); collect(a, "2098", "2098")
    custody(c, "Confirmar expedição"); custody(c, "Confirmar entrega"); collect(c, "700", "650")
    custody(bb, "Confirmar expedição"); custody(bb, "Confirmar retorno à loja")
    custody(d, "Cancelar na loja")
    assert q("SELECT status FROM collection_events WHERE ref=? ORDER BY id DESC LIMIT 1", a)[0][0] == "settled"
    ok("seeded via real UI: 2 products, 4 orders, deliveries, return, cancellation, 1 settled and 1 divergent collection")

    page.goto(base + "/gestao/relatorios")
    metrics = {m.locator("small").first.inner_text(): m.locator("strong").inner_text() for m in page.locator(".ox-metric").all()}
    total = q("SELECT SUM(total) FROM orders")[0][0]
    expected = {"Encomendas": "4", "Encomendado": mt(total), "Cancelado": mt(30000), "Entregue": mt(209800 + 70000),
                "Entregue e conciliado": mt(209800), "Entregue por conciliar": mt(70000)}
    assert metrics == expected, (metrics, expected)
    expect(page.locator(".ox-metric").filter(has_text="Entregue por conciliar")).to_contain_text("1 com declaração · 1 com divergência")
    ok("values: ordered, cancelled, delivered, delivered+reconciled and delivered-not-reconciled shown separately and match DB")

    rows = {r.locator("th").inner_text(): [c.inner_text() for c in r.locator("td").all()] for r in page.locator("section[aria-labelledby=rel-produtos] tbody tr").all()}
    assert rows["Creme Relatório"][:3] == ["1", "2", "3"] and rows["Sabão Relatório"][:3] == ["1", "2", "4"], rows
    geo = [r.locator("th").inner_text() for r in page.locator("section[aria-labelledby=rel-geo] tbody tr").all()]
    assert geo[0] == "Maputo" and sorted(geo) == ["Gaza", "Maputo", "Sofala"], geo
    pairs = {d.locator("dt").inner_text(): d.locator("dd").inner_text() for d in page.locator(".ox-report-pairs div").all()}
    assert pairs["Entregues"] == "2" and pairs["Canceladas"] == "1" and pairs["Com retorno à loja"] == "1" and pairs["Expedições"] == "3" and pairs["Retornos à loja"] == "1", pairs
    inv = {r.locator("th").inner_text(): [c.inner_text() for c in r.locator("td").all()] for r in page.locator("section[aria-labelledby=rel-inventario] tbody tr").all()}
    assert inv["Creme Relatório"] == ["10", "0", "2", "2", "8"] and inv["Sabão Relatório"] == ["10", "0", "3", "2", "7"], inv
    ok("product, province, delivery/return and inventory sections match the real records")

    today = q("SELECT date('now','+2 hours')")[0][0]
    for grouping in ("dia", "semana", "mes"):
        page.goto(f"{base}/gestao/relatorios?de={today}&ate={today}&agrupar={grouping}")
        expect(page.locator("section[aria-labelledby=rel-evolucao] tbody tr")).to_have_count(1)
    page.goto(base + "/gestao/relatorios?de=2020-01-01&ate=2020-01-31")
    expect(page.locator(".ox-metric").filter(has_text="Encomendado").locator("strong")).to_have_text("0,00 MT")
    page.goto(base + "/gestao/relatorios?de=2026-02-30"); expect(page.locator("main").get_by_role("alert")).to_contain_text("Indica datas válidas.")
    ok("time filters: today by day/week/month, empty past period at zero, invalid date rejected")

    page.goto(f"{base}/gestao/relatorios?de={today}&ate={today}")
    with page.expect_download() as dl: page.locator("section[aria-labelledby=rel-valores]").get_by_role("link", name="Exportar CSV").click()
    text = open(dl.value.path(), encoding="utf-8-sig").read()
    assert dl.value.suggested_filename == f"orderx-relatorio-resumo-{today}-{today}.csv"
    assert '"Entregue e conciliado (MT)";"2098,00"' in text and '"Entregue por conciliar (MT)";"700,00"' in text, text
    for section in ("periodo", "produtos", "provincias", "entregas", "inventario"):
        resp = page.request.get(f"{base}/gestao/relatorios/exportar?secao={section}")
        assert resp.status == 200 and "no-store" in resp.headers["cache-control"] and resp.headers["content-type"].startswith("text/csv"), section
        assert "=CMD" not in resp.text()
    assert page.request.get(base + "/gestao/relatorios/exportar?secao=clientes").status == 400
    for query in ("secao=resumo&secao=resumo", "secao=resumo&de=2026-12-01&de=2026-12-02", "secao=resumo&agrupar=dia&agrupar=mes", "secao=resumo&ate=2026-12-01&%61te=2026-12-02"):
        resp = page.request.get(base + "/gestao/relatorios/exportar?" + query)
        assert resp.status == 400 and "no-store" in resp.headers["cache-control"], query
        assert "content-disposition" not in resp.headers, query
    assert anon.get(base + "/gestao/relatorios/exportar?secao=resumo&secao=resumo", max_redirects=0).status == 401
    ok("authenticated CSV for 6 sections (no-store, CSV type, no customer PII column); unknown section 400")

    page.goto(base + "/gestao/relatorios"); page.wait_for_load_state("networkidle")
    for width in (1440, 390):
        page.set_viewport_size({"width": width, "height": 900}); page.reload(); page.wait_for_load_state("networkidle")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        page.screenshot(path=str(out / f"relatorios-{width}.png"), full_page=True, animations="disabled")
    ok("desktop 1440 and mobile 390 without page-level horizontal overflow")
    browser.close()

assert not errors, errors
print(f"PASS: {len(checks)} checks")
