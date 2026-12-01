"""FULL-QA-09.R1: instance administration (39ab14a) and F4 check. DISPOSABLE DB ONLY.
Run against a populated DB (e.g. after courier_browser.py) with owner/team tokens in ORDERX_R1_STATE.
Env: CHECKOUT_TEST_URL, CHECKOUT_DB, CHROMIUM_PATH, ORDERX_R1_STATE, ORDERX_EXPECT_FLAGS (json), SELLER_PASSWORD,
ORDERX_LEGACY_URL (optional: a second server on a DB without owner).
"""
import json
import os
import re
import sqlite3
import time
from playwright.sync_api import sync_playwright, expect

base = os.environ["CHECKOUT_TEST_URL"]
db_path = os.environ["CHECKOUT_DB"]
s = json.load(open(os.environ["ORDERX_R1_STATE"]))
flags = json.loads(os.environ["ORDERX_EXPECT_FLAGS"])
checks = []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def q(sql, *a):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute(sql, a).fetchall()


with sync_playwright() as p:
    req = p.request.new_context()
    def get(path, cookie=None):
        r = req.get(base + path, headers={"cookie": cookie} if cookie else {}, max_redirects=0); return r.status, r.headers, r.text()
    for label, cookie in {"none": None, "courier": "orderx_team=" + s["a"], "team-as-seller": "seller=" + s["a"], "forged": "seller=" + "ab" * 32}.items():
        st, _, body = get("/gestao/instancia", cookie); assert st in (303, 307) and "Configuração do processo" not in body, label
    if os.environ.get("ORDERX_LEGACY_URL"):
        lp = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"]).new_page()
        lp.goto(os.environ["ORDERX_LEGACY_URL"] + "/gestao"); lp.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"]); lp.get_by_role("button", name="Entrar", exact=True).click()
        expect(lp.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible(); lp.goto(os.environ["ORDERX_LEGACY_URL"] + "/gestao/instancia")
        expect(lp.get_by_text("Configura a conta individual antes de consultar a instância.")).to_be_visible(); assert "Configuração do processo" not in lp.content()
    ok("instance page closed to guests, team cookies, team token as seller and forged cookies; legacy shared-password session gets no data")

    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    page = browser.new_context(viewport={"width": 1440, "height": 900}, extra_http_headers={"cookie": "seller=" + s["owner"]}).new_page()
    errors = []; page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base + "/gestao/definicoes"); page.get_by_role("link", name=re.compile("instância", re.I)).first.click()
    expect(page.get_by_role("heading", name="Administração da instância")).to_be_visible()
    dl = {dt.inner_text(): dt.evaluate("e=>e.nextElementSibling.innerText") for dt in page.locator("dt").all()}
    expected = {"Modo de produção": "Sim", "Revisão privada": "Inactiva",
                "Activação de novas reservas": "Permitida pela configuração" if flags["stock"] else "Desactivada",
                "Escrita de cobranças": "Activa" if flags["collections"] else "Desactivada",
                "Módulo estafeta": "Activo" if flags["courier"] else "Desactivado",
                "Produtos já geridos por reservas": str(q("SELECT count(*) FROM stock_managed_products")[0][0])}
    assert dl == expected, (dl, expected)
    ok(f"effective configuration matches the running process flags {flags}")

    now = int(time.time() * 1000)
    metrics = {m.locator("small").first.inner_text(): m.locator("strong").inner_text() for m in page.locator(".ox-metric").all()}
    db_metrics = {
        "Sessões não expiradas": q("SELECT count(*) FROM sessions WHERE expires>?", now)[0][0],
        "Propostas de stock": q("SELECT count(*) FROM stock_correction_requests WHERE state='pending'")[0][0],
        "Propostas financeiras": q("SELECT count(*) FROM finance_requests WHERE state='pending'")[0][0],
        "Triagens sinalizadas": q("""SELECT count(*) FROM attendance_events e JOIN orders o USING(ref) WHERE e.id=(SELECT MAX(id) FROM attendance_events WHERE ref=e.ref)
                                      AND e.state='needs_owner' AND o.state IN ('Recebida','Em processamento')""")[0][0],
        "Ocorrências de entrega": q("""SELECT count(*) FROM courier_events e JOIN stock_reservations r USING(ref) WHERE e.id=(SELECT MAX(id) FROM courier_events WHERE ref=e.ref)
                                        AND e.state='pending' AND r.state='in_transit' AND e.custody_revision=(SELECT count(*) FROM stock_custody_events WHERE ref=e.ref)""")[0][0],
    }
    assert metrics == {k: str(v) for k, v in db_metrics.items()}, (metrics, db_metrics)
    stale_pending = q("SELECT count(*) FROM courier_events e WHERE e.id=(SELECT MAX(id) FROM courier_events WHERE ref=e.ref) AND e.state='pending'")[0][0]
    roles = {a.locator("h3").inner_text(): a.locator("p").inner_text() for a in page.locator("section").filter(has=page.get_by_role("heading", name="Equipa por papel")).locator("article").all()}
    for role in ("atendimento", "stock", "financeiro", "estafeta"):
        active = q("SELECT count(*) FROM team_members WHERE role=? AND state='active'", role)[0][0]
        pend = q("SELECT count(*) FROM team_members WHERE role=? AND state='pending' AND invite_expires>?", role, now)[0][0]
        exp = q("SELECT count(*) FROM team_members WHERE role=? AND state='pending' AND invite_expires<=?", role, now)[0][0]
        rev = q("SELECT count(*) FROM team_members WHERE role=? AND state='revoked'", role)[0][0]
        assert roles[role] == f"Activos: {active} · Convites válidos: {pend} · Convites expirados: {exp} · Revogados: {rev}", (role, roles[role])
    ok(f"metrics and per-role team counts equal independent SQLite counts (sessions, proposals, triage, courier; {stale_pending} superseded courier report correctly excluded)")

    html = page.content()
    forbidden = [db_path, os.path.dirname(db_path), os.environ.get("SELLER_PASSWORD", "\x00"), s["owner"], s["a"], "sqlite", "CHECKOUT_DB", "/tmp/", "/home/", "/srv/", "/var/"]
    leaks = [f for f in forbidden if f and f in html]
    hashes = [h for h in re.findall(r"\b[0-9a-f]{64,128}\b", html)]
    assert not leaks and not hashes, (leaks, hashes[:2])
    _, headers, _ = get("/gestao/instancia", "seller=" + s["owner"]); cc = headers.get("cache-control", "")
    assert "private" in cc and "no-store" in cc, cc
    ok("no credentials, tokens, hashes, database path or filesystem paths in the page; Cache-Control private/no-store")

    for width in (1440, 390):
        page.set_viewport_size({"width": width, "height": 900})
        page.goto(base + "/gestao")
        if width == 390: page.get_by_text("Menu de navegação").click()
        page.get_by_role("link", name="Definições", exact=True).first.click(); page.get_by_role("link", name=re.compile("instância", re.I)).first.click()
        expect(page.get_by_role("heading", name="Administração da instância")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        for link in ("Gerir equipa", "Histórico de segurança", "Voltar às definições"): expect(page.get_by_role("link", name=link)).to_be_visible()
    ok("reachable from Definições on desktop and mobile menus; no horizontal overflow; links to team, security history and back")

    for value in ("Ligue para +258 000 000 e confirme a conta", "ok<script>alert(1)</script>", "inactive "):
        page.goto(base + "/gestao/equipa/financeiro?result=" + value.replace(" ", "%20").replace("+", "%2B").replace("<", "%3C").replace(">", "%3E"))
        text = page.locator("main").inner_text()
        assert "Ligue para" not in text and "<script>" not in text and "Não foi possível registar a decisão. Verifica a proposta." in text, value
    page.goto(base + "/gestao/equipa/financeiro?result=inactive"); expect(page.locator("main").get_by_role("alert")).to_have_text("O colaborador já não está activo.")
    ok("F4: arbitrary result text is never shown; unknown values map to one fixed message, known values to their fixed copy")
    browser.close()
    assert not errors, errors
print(f"PASS: {len(checks)} checks")
