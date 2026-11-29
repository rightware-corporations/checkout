"""FULL-QA-08.F1: buyer receipt privacy probe (disposable DB, production server).

Two buyers in separate browsers; checks the legitimate receipt, uniform denial for the bare
reference and forged/cross-order credentials, cache headers, and that the credential never
reaches the URL, the HTML or the server log.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB (read-only), ORDERX_SERVER_LOG.
"""
import os
import re
import sqlite3
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
errors, checks = [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def submission(ref):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute("SELECT submission FROM orders WHERE ref=?", (ref,)).fetchone()[0]


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    seller = browser.new_page(viewport={"width": 1440, "height": 900})
    seller.on("pageerror", lambda e: errors.append(str(e)))
    seller.goto(base + "/gestao")
    seller.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    seller.get_by_role("button", name="Entrar", exact=True).click()
    expect(seller.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    seller.goto(base + "/gestao/produtos/novo")
    seller.get_by_label("Nome do produto").fill("Recibo F1"); seller.get_by_label("Preço base (MT)").fill("410")
    seller.get_by_role("button", name="Guardar produto").click()
    expect(seller.get_by_role("heading", name="Recibo F1", exact=True)).to_be_visible()
    seller.get_by_role("link", name="Criar checkout", exact=True).click()
    seller.get_by_label("Entrega fixa (MT)").fill("40"); seller.get_by_label("Quantidade máxima").fill("3")
    seller.get_by_role("button", name="Publicar link", exact=True).click()
    expect(seller).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$")); slug = seller.url.split("publicado=")[1]

    def buy(qty, name):
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True); pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(base + "/c/" + slug)
        form_html = pg.content()
        pg.get_by_label("Quantidade").select_option(str(qty))
        for k, v in {"name": name, "phone": "841112223", "province": "Maputo", "city": "Maputo", "address": "Av. F1"}.items():
            pg.locator(f'[name="{k}"]').fill(v)
        pg.get_by_role("button", name="Encomendar agora").click()
        expect(pg.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
        return ctx, pg, pg.locator("small").inner_text(), form_html

    a_ctx, a, ref_a, form_a = buy(2, "Comprador A")
    b_ctx, b, ref_b, _ = buy(1, "Comprador B")
    sub_a, sub_b = submission(ref_a), submission(ref_b)
    expect(a.get_by_text("Total encomendado")).to_contain_text("860,00 MT")
    expect(b.get_by_text("Total encomendado")).to_contain_text("450,00 MT")
    a.reload(); expect(a.get_by_text("860,00 MT")).to_be_visible()
    ok("legitimate buyers see their own confirmation and total, also after reload")

    cookie_a = next(c for c in a_ctx.cookies(base + "/recebido") if c["name"] == "orderx_receipt")
    assert cookie_a["httpOnly"] and cookie_a["secure"] and cookie_a["path"] == "/recebido" and cookie_a["sameSite"] == "Lax"
    assert not any(c["name"] == "orderx_receipt" for c in a_ctx.cookies(base + "/"))
    for where, text in {"url": a.url, "receipt html": a.content()}.items():
        assert sub_a not in text, where
    # Next.js does not encrypt .bind() arguments: the submission key is a plain hidden field in the
    # buyer's own checkout render. Safe only while every render is private and unique (checked below).
    assert sub_a in form_a, "expected: submission key travels in the buyer's own form"
    probe = p.request.new_context()
    r1, r2 = probe.get(base + "/c/" + slug), probe.get(base + "/c/" + slug)
    keys = [re.findall(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", r.text()) for r in (r1, r2)]
    assert keys[0] and keys[1] and not set(keys[0]) & set(keys[1]), "each checkout render must carry a fresh key"
    cc = r1.headers.get("cache-control", "")
    assert ("private" in cc or "no-store" in cc) and "public" not in cc and "s-maxage" not in cc, cc
    probe.dispose()
    ok(f"credential cookie HttpOnly/Secure/SameSite=Lax/Path=/recebido; key absent from URL and receipt; checkout render unique and not publicly cacheable ({cc})")

    url_a = base + "/recebido?ref=" + ref_a
    anon = p.request.new_context()
    def fetch(url, cookie=None):
        r = anon.get(url, headers={"cookie": "orderx_receipt=" + cookie} if cookie is not None else {}, max_redirects=0)
        return r.status, r.headers, r.text()
    legit = fetch(url_a, cookie_a["value"])
    assert legit[0] == 200 and "860,00 MT" in legit[2]
    cache = legit[1].get("cache-control", "")
    assert "private" in cache or "no-store" in cache, cache
    assert "public" not in cache and "s-maxage" not in cache, cache
    forged = {
        "none": None, "empty": "", "random-uuid": ref_a + ":3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f",
        "other-order-credential": ref_b + ":" + sub_b, "swapped-ref": ref_a + ":" + sub_b, "swapped-sub": ref_b + ":" + sub_a,
        "lowercase-ref": ref_a.lower() + ":" + sub_a, "extra-colon": ref_a + ":" + sub_a + ":x", "truncated": (ref_a + ":" + sub_a)[:-1],
        "sql": ref_a + ":' OR 1=1 --", "only-submission": sub_a,
    }
    statuses = set()
    for label, value in forged.items():
        st, headers, body = fetch(url_a, value)
        statuses.add(st)
        assert "Total encomendado" not in body and "860,00" not in body, label
        assert "public" not in headers.get("cache-control", ""), (label, headers.get("cache-control"))
    st, _, body = fetch(base + "/recebido?ref=" + ref_b, cookie_a["value"])
    assert "450,00" not in body and "Total encomendado" not in body
    st, _, body = fetch(base + "/recebido?ref=ENC-00000000-0000-4000-8000-000000000000", None)
    statuses.add(st)
    assert len(statuses) == 1, statuses
    ok(f"bare reference, {len(forged)} forged/cross-order credentials and unknown ref all denied with the same status {statuses.pop()}; no public cache")

    # A second order in the same browser replaces the private receipt (documented behaviour).
    a.goto(base + "/c/" + slug)
    for k, v in {"name": "Comprador A", "phone": "841112223", "province": "Maputo", "city": "Maputo", "address": "Av. F1, 2"}.items():
        a.locator(f'[name="{k}"]').fill(v)
    a.get_by_role("button", name="Encomendar agora").click()
    expect(a.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
    a.goto(url_a)
    assert "860,00 MT" not in a.content()
    ok("a later order in the same browser replaces the receipt credential; the earlier receipt is no longer viewable")

    log = open(os.environ["ORDERX_SERVER_LOG"], encoding="utf-8", errors="replace").read() if os.environ.get("ORDERX_SERVER_LOG") else ""
    assert sub_a not in log and sub_b not in log
    ok("submission keys absent from the server log")
    browser.close()

assert not errors, errors
print(f"PASS: {len(checks)} checks")
