"""FULL-QA-09: Stock/Relatórios/Actividade navigation and activity centre. DISPOSABLE DB ONLY.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH.
"""
import os
import re
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
checks, errors = [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    anon = p.request.new_context()
    for path in ("/gestao/actividade", "/gestao/actividade/seguranca", "/gestao/stock", "/gestao/relatorios"):
        assert anon.get(base + path, max_redirects=0).status in (303, 307), path
    ok("guest redirected from activity, security history, stock and reports")

    page.goto(base + "/gestao"); page.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    page.get_by_role("button", name="Entrar", exact=True).click(); expect(page.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    page.goto(base + "/gestao/produtos/novo"); page.get_by_label("Nome do produto").fill("Produto Integração"); page.get_by_label("Preço base (MT)").fill("120")
    page.get_by_role("button", name="Guardar produto").click(); expect(page.get_by_role("heading", name="Produto Integração", exact=True)).to_be_visible()
    s = page.locator("section#stock"); s.locator('input[name="quantity"]').fill("6"); s.locator('input[name="reason"]').fill("Contagem")
    s.get_by_role("button").filter(has_text="Registar").click(); page.wait_for_load_state("networkidle")
    page.get_by_role("link", name="Criar checkout", exact=True).click(); page.get_by_label("Entrega fixa (MT)").fill("30")
    page.get_by_role("button", name="Publicar link", exact=True).click(); expect(page).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$")); slug = page.url.split("publicado=")[1]
    b = browser.new_context().new_page(); b.goto(base + "/c/" + slug)
    for k, v in {"name": "Cliente Integração", "phone": "841234567", "province": "Maputo", "city": "Matola", "address": "Rua"}.items(): b.locator(f'[name="{k}"]').fill(v)
    b.get_by_role("button", name="Encomendar agora").click(); expect(b.get_by_role("heading", name="Encomenda recebida")).to_be_visible(); ref = b.locator("small").inner_text(); b.context.close()
    page.goto(base + "/gestao/encomendas/" + ref); page.get_by_label("Estado", exact=True).select_option("Em processamento"); page.get_by_role("button", name="Guardar estado").click(); page.wait_for_url(base + "/gestao/encomendas")

    for label, heading, path in (("Stock", "Central de inventário", "/gestao/stock"), ("Relatórios", "Central de relatórios", "/gestao/relatorios"),
                                 ("Actividade", "Actividade operacional", "/gestao/actividade"), ("Entregas", "Central de entregas", "/gestao/entregas")):
        page.goto(base + "/gestao"); page.get_by_role("link", name=label, exact=True).first.click()
        expect(page).to_have_url(base + path); expect(page.get_by_role("heading", name=heading)).to_be_visible()
        assert page.locator('a[aria-current="page"]').filter(has_text=re.compile(rf"^\s*{label}\s*$")).count() >= 1, label
    page.set_viewport_size({"width": 390, "height": 844})
    for label, heading in (("Stock", "Central de inventário"), ("Relatórios", "Central de relatórios"), ("Actividade", "Actividade operacional")):
        page.goto(base + "/gestao"); page.get_by_text("Menu de navegação").click(); page.get_by_role("link", name=label, exact=True).first.click()
        expect(page.get_by_role("heading", name=heading)).to_be_visible(); assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), label
    page.set_viewport_size({"width": 1440, "height": 900})
    ok("menu entries Stock, Relatórios, Actividade, Entregas open their pages and are marked active (desktop and mobile)")

    page.goto(base + "/gestao/actividade")
    main = page.locator("main")
    for label in ("Pedido recebido", "Mudança de estado", "Saldo inicial"): expect(main.get_by_text(label).first).to_be_visible()
    page.goto(base + "/gestao/actividade?category=order"); expect(main.locator("article").first).to_contain_text("Pedido recebido")
    assert all("Encomendas" in a.inner_text() for a in main.locator("article").all())
    page.goto(base + "/gestao/actividade?target=" + ref); arts = main.locator("article"); assert arts.count() >= 2 and all(ref in a.inner_text() for a in arts.all())
    arts.first.get_by_role("link", name=ref).click(); expect(page).to_have_url(base + "/gestao/encomendas/" + ref)
    for bad in ("category=hack", "from=2026-13-01", "to=2026-02-30", "from=2026-03-02&to=2026-03-01"):
        r = page.request.get(base + "/gestao/actividade?" + bad); assert r.status == 200, (bad, r.status)
        page.goto(base + "/gestao/actividade?" + bad); expect(main.get_by_role("alert")).to_have_text("Filtros inválidos.")
    page.goto(base + "/gestao/actividade"); page.get_by_role("link", name="Histórico de segurança").click(); expect(page.get_by_role("heading", name="Histórico de segurança")).to_be_visible()
    for bad in ("scope=hack", "action=drop", "page=-1"):
        assert page.request.get(base + "/gestao/actividade/seguranca?" + bad).status == 200, bad
    ok("activity: order/state/stock facts with links, category and exact-reference filters, invalid filters and impossible dates answered without errors; security history reachable")
    browser.close()

assert not errors, errors
print(f"PASS: {len(checks)} checks")
