"""FULL-QA-09: finance collaborator, owner approval and security history over HTTP/Chromium.
DISPOSABLE DB ONLY. Phase "on" needs ORDERX_ENABLE_COLLECTIONS=1; phase "off" re-runs replays
after the server restarts with the flag disabled (state in ORDERX_QA09_STATE).
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB, NODE_BIN, ORDERX_QA09_STATE, ORDERX_SERVER_LOG.
"""
import base64
import json
import os
import re
import secrets
import sqlite3
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
state_file = Path(os.environ["ORDERX_QA09_STATE"])
phase = sys.argv[1] if len(sys.argv) > 1 else "on"
checks, quiet, errors = [], [], []
PII = ("Cliente Financeiro", "847778889", "Rua Reservada 9", "Nampula")


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def q(sql, *a):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute(sql, a).fetchall()


def finance_state():
    return [q("SELECT * FROM finance_requests ORDER BY rowid"), q("SELECT * FROM collection_events ORDER BY rowid")]


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])

    def track(page):
        page.on("console", lambda m: (quiet or errors).append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: (quiet or errors).append(str(e)))
        return page

    def capture(page, action):
        got = {}
        def handler(route, request):
            if request.method == "POST" and "next-action" in request.headers and not got:
                got.update(url=request.url, headers=dict(request.headers), body=base64.b64encode(request.post_data_buffer).decode()); return route.abort()
            route.continue_()
        page.route("**/*", handler); quiet.append(1)
        try: action(); page.wait_for_timeout(700)
        finally: page.unroute("**/*"); page.goto("about:blank"); quiet.clear()
        assert got; return got

    def replay(req, jar=None):
        h = {k: v for k, v in req["headers"].items() if k.lower() not in ("cookie", "content-length", "host")}
        if jar: h["cookie"] = "; ".join(f"{k}={v}" for k, v in jar.items())
        ctx = p.request.new_context(); r = ctx.post(req["url"], headers=h, data=base64.b64decode(req["body"]), max_redirects=0)
        loc = r.headers.get("x-action-redirect", "") + r.headers.get("location", ""); ctx.dispose(); return loc

    def get(path, jar=None):
        ctx = p.request.new_context(extra_http_headers={"cookie": "; ".join(f"{k}={v}" for k, v in jar.items())} if jar else None)
        r = ctx.get(base + path, max_redirects=0); out = (r.status, r.text()); ctx.dispose(); return out

    if phase == "on":
        o_ctx = browser.new_context(viewport={"width": 1440, "height": 900}); owner = track(o_ctx.new_page())
        owner.goto(base + "/gestao"); owner.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
        owner.get_by_role("button", name="Entrar", exact=True).click(); expect(owner.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
        owner.goto(base + "/gestao/produtos/novo"); owner.get_by_label("Nome do produto").fill("Creme Finanças"); owner.get_by_label("Preço base (MT)").fill("450")
        owner.get_by_role("button", name="Guardar produto").click(); expect(owner.get_by_role("heading", name="Creme Finanças", exact=True)).to_be_visible()
        owner.get_by_role("link", name="Criar checkout", exact=True).click(); owner.get_by_label("Entrega fixa (MT)").fill("50")
        owner.get_by_role("button", name="Publicar link", exact=True).click(); expect(owner).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$")); slug = owner.url.split("publicado=")[1]
        refs = []
        for i in range(4):
            b = browser.new_context().new_page(); b.goto(base + "/c/" + slug)
            for k, v in {"name": PII[0], "phone": PII[1], "province": PII[3], "city": PII[3], "address": PII[2]}.items(): b.locator(f'[name="{k}"]').fill(v)
            b.get_by_role("button", name="Encomendar agora").click(); expect(b.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
            refs.append(b.locator("small").inner_text()); b.context.close()
        for ref in refs[:3]:
            owner.goto(base + "/gestao/encomendas/" + ref); owner.get_by_label("Estado", exact=True).select_option("Entregue")
            owner.get_by_role("button", name="Guardar estado").click(); owner.wait_for_url(base + "/gestao/encomendas")
        owner_user, owner_pass = "dona.financas", secrets.token_urlsafe(24)
        env = {**os.environ, "ORDERX_OWNER_USERNAME": owner_user, "ORDERX_OWNER_PASSWORD": owner_pass}
        assert subprocess.run([os.environ.get("NODE_BIN", "node"), "scripts/configure-owner.mjs", "create"], env=env, capture_output=True, timeout=60).returncode == 0
        owner.goto(base + "/gestao"); owner.get_by_label("Utilizador").fill(owner_user); owner.get_by_label("Palavra-passe").fill(owner_pass)
        owner.get_by_role("button", name="Entrar", exact=True).click(); expect(owner.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
        owner_tok = next(c["value"] for c in o_ctx.cookies() if c["name"] == "seller")
        secrets_seen = [owner_pass, os.environ["SELLER_PASSWORD"]]

        members = {}
        for user, role in (("fin.um", "financeiro"), ("fin.dois", "financeiro"), ("ana.atend", "atendimento"), ("caio.stock", "stock")):
            owner.goto(base + "/gestao/equipa"); owner.get_by_label("Utilizador").fill(user); owner.get_by_label("Permissão").select_option(role)
            owner.get_by_role("button", name="Criar convite").click(); code = owner.get_by_label("Código").input_value(); password = secrets.token_urlsafe(18)
            ctx = browser.new_context(viewport={"width": 390, "height": 844}); pg = track(ctx.new_page()); pg.goto(base + "/colaborador")
            pg.locator("summary").filter(has_text="Activar convite").click(); f = pg.locator("form").filter(has=pg.get_by_role("button", name="Activar e entrar"))
            f.get_by_label("Utilizador").fill(user); f.get_by_label("Código de convite").fill(code); f.get_by_label("Nova palavra-passe").fill(password)
            f.get_by_role("button", name="Activar e entrar").click(); pg.wait_for_load_state("networkidle")
            members[user] = (pg, next(c["value"] for c in ctx.cookies() if c["name"] == "orderx_team")); secrets_seen += [code, password]
        fin, fin2 = members["fin.um"][0], members["fin.dois"][0]
        expect(fin.get_by_role("heading", name="Declarações de numerário")).to_be_visible()
        ok("owner configured; financeiro ×2, atendimento and stock activated from invites")

        # Isolation of profiles.
        fin.goto(base + "/colaborador"); html = fin.content()
        for ref in refs[:3]: assert ref in html
        assert refs[3] not in html and not [w for w in PII if w in html], "finance sees only delivered refs and amounts, no PII"
        for user in ("ana.atend", "caio.stock"):
            pg = members[user][0]; pg.goto(base + "/colaborador")
            assert "Declarações de numerário" not in pg.content() and "Esperado" not in pg.content() and "500,00" not in pg.content(), user
        for path in ("/gestao/equipa/financeiro", "/gestao/cobrancas", f"/gestao/encomendas/{refs[0]}", "/gestao/relatorios", "/gestao/actividade/seguranca", "/gestao/clientes"):
            st, body = get(path, {"orderx_team": members["fin.um"][1]}); assert st in (303, 307) and not [w for w in PII + ("500,00",) if w in body], path
        ok("finance sees delivered refs with expected/declared amounts only (no PII, no undelivered order); atendimento/stock see no finance; finance denied all owner routes")

        def propose(pg, ref, amount, reason="Contagem QA"):
            pg.goto(base + "/colaborador"); f = pg.locator("article").filter(has_text=ref).locator("form")
            f.get_by_label("Numerário declarado (MT)").fill(amount); f.get_by_label("Motivo").fill(reason); f.locator('input[name="confirm"]').check()
            return f.get_by_role("button", name="Propor declaração")

        # Unauthorised proposals.
        prop = capture(fin, lambda: propose(fin, refs[0], "500").click())
        before = finance_state()
        for label, jar in {"atendimento": {"orderx_team": members["ana.atend"][1]}, "stock": {"orderx_team": members["caio.stock"][1]},
                           "owner-seller": {"seller": owner_tok}, "owner-as-team": {"orderx_team": owner_tok}, "none": None}.items():
            replay(prop, jar); assert finance_state() == before, label
        ok("proposeCash replayed by atendimento, stock, owner cookies and none: no request created")

        # Concurrent proposals by two finance members on the same order.
        b1, b2 = propose(fin, refs[0], "500"), propose(fin2, refs[0], "480")
        b1.click(no_wait_after=True); b2.click(no_wait_after=True)
        fin.wait_for_url(re.compile("finance=")); fin2.wait_for_url(re.compile("finance="))
        outcomes = sorted([fin.url.split("finance=")[1], fin2.url.split("finance=")[1]])
        pend = q("SELECT username,amount,state FROM finance_requests WHERE ref=?", refs[0])
        assert outcomes[0] == "ok" and outcomes[1] in ("pending", "stale") and len(pend) == 1 and pend[0][2] == "pending", (outcomes, pend)
        ok(f"simultaneous proposals on one order: {outcomes} → a single pending request")

        # Owner decision: unauthorised replays, then approval that does not reconcile.
        owner.goto(base + "/gestao/equipa/financeiro")
        def decide(page, ref, label, reason="Decisão QA"):
            page.goto(base + "/gestao/equipa/financeiro"); art = page.locator("article").filter(has_text=ref).filter(has=page.get_by_role("button", name=label))
            f = art.locator("form").filter(has=page.get_by_role("button", name=label)); f.get_by_label("Motivo da decisão").fill(reason); f.locator('input[name="confirm"]').check()
            return f.get_by_role("button", name=label)
        approve = capture(owner, lambda: decide(owner, refs[0], "Aprovar declaração").click())
        before = finance_state()
        for label, jar in {"finance-self": {"orderx_team": members[pend[0][0]][1]}, "atendimento": {"orderx_team": members["ana.atend"][1]},
                           "team-as-seller": {"seller": members["fin.um"][1]}, "none": None}.items():
            replay(approve, jar); assert finance_state() == before, label
        decide(owner, refs[0], "Aprovar declaração").click(); owner.wait_for_url(re.compile("result=ok"))
        ev = q("SELECT kind,status,declared,counted FROM collection_events WHERE ref=?", refs[0])
        assert q("SELECT state FROM finance_requests WHERE ref=?", refs[0])[0][0] == "approved" and len(ev) == 1 and ev[0][:2] == ("declare", "declared") and ev[0][3] is None, ev
        assert q("SELECT COUNT(*) FROM collection_events WHERE status='settled'")[0][0] == 0
        fin.goto(base + "/colaborador"); expect(fin.locator("article").filter(has_text=refs[0]).first).to_contain_text("Declarado:")
        owner.goto(base + "/gestao/encomendas/" + refs[0]); expect(owner.locator("section#collection")).to_contain_text("Por conferir")
        expect(owner.locator("section#collection")).to_contain_text("Recebido confirmado: 0,00 MT")
        assert replay(approve, {"seller": next(c["value"] for c in o_ctx.cookies() if c["name"] == "seller")}) and len(q("SELECT 1 FROM collection_events WHERE ref=?", refs[0])) == 1
        ok("self/other approvals refused; owner approval records a declaration only (status declared, received 0, not settled); approval replay not duplicated")

        # Rejection.
        propose(fin, refs[1], "500").click(); fin.wait_for_url(re.compile("finance=ok"))
        decide(owner, refs[1], "Rejeitar proposta").click(); owner.wait_for_url(re.compile("result=ok"))
        assert q("SELECT state FROM finance_requests WHERE ref=?", refs[1]) == [("rejected",)] and not q("SELECT 1 FROM collection_events WHERE ref=?", refs[1])
        ok("rejection closes the request without any collection event")

        # Concurrent approve vs reject on the same request (two owner tabs).
        propose(fin2, refs[2], "500").click(); fin2.wait_for_url(re.compile("finance=ok"))
        tab2 = track(o_ctx.new_page())
        a, r = decide(owner, refs[2], "Aprovar declaração"), decide(tab2, refs[2], "Rejeitar proposta")
        a.click(no_wait_after=True); r.click(no_wait_after=True)
        owner.wait_for_url(re.compile("result=")); tab2.wait_for_url(re.compile("result="))
        results = sorted([owner.url.split("result=")[1], tab2.url.split("result=")[1]])
        state = q("SELECT state FROM finance_requests WHERE ref=?", refs[2])[0][0]
        events = len(q("SELECT 1 FROM collection_events WHERE ref=?", refs[2]))
        assert results == ["closed", "ok"] and ((state == "approved") == (events == 1)) and events <= 1, (results, state, events)
        ok(f"simultaneous approve/reject: {results}, final {state}, {events} collection event(s)")

        # Revocation with a pending proposal and a live session.
        propose(fin, refs[1], "490", "Segunda contagem").click(); fin.wait_for_url(re.compile("finance=ok"))
        owner.goto(base + "/gestao/equipa"); art = owner.locator("article").filter(has_text="fin.um")
        art.locator('input[name="confirm"]').check(); art.get_by_role("button", name="Revogar acesso").click(); expect(owner.get_by_text("Acesso revogado.")).to_be_visible()
        fin.goto(base + "/colaborador"); expect(fin.get_by_role("heading", name="Declarações de numerário")).to_have_count(0)
        decide(owner, refs[1], "Aprovar declaração").click(); owner.wait_for_url(re.compile("result="))
        assert owner.url.endswith("result=inactive") and q("SELECT state FROM finance_requests WHERE ref=? ORDER BY created DESC LIMIT 1", refs[1]) == [("pending",)]
        assert not q("SELECT 1 FROM collection_events WHERE ref=?", refs[1])
        ok("revoked finance member loses access at once; approving its pending proposal is refused (inactive), nothing recorded")

        # Security history: access control and filters; then unknown login noise for the credential scan.
        owner.goto(base + "/gestao/actividade/seguranca")
        body = owner.locator("main").inner_text()
        for label in ("Convite criado", "Convite activado", "Colaborador revogado", "Entrada autenticada", "Proprietário configurado"): assert label in body, label
        owner.goto(base + "/gestao/actividade/seguranca?scope=hack"); expect(owner.locator("main").get_by_role("alert")).to_have_text("Filtros inválidos.")
        for jar in ({"orderx_team": members["fin.dois"][1]}, {"seller": members["fin.dois"][1]}, None):
            st, body = get("/gestao/actividade/seguranca", jar); assert st in (303, 307) and "Convite criado" not in body
        typed = ["fantasma.qa09", "SenhaErrada-QA09-" + secrets.token_hex(4)]
        g = browser.new_context().new_page(); g.goto(base + "/gestao"); g.get_by_label("Utilizador").fill(typed[0]); g.get_by_label("Palavra-passe").fill(typed[1])
        g.get_by_role("button", name="Entrar", exact=True).click(); g.wait_for_load_state("networkidle"); g.context.close()
        ok("security history lists auth/admin events, rejects invalid filters, closed to team cookies and guests")

        state_file.write_text(json.dumps({"prop": prop, "approve": approve, "fin2": members["fin.dois"][1], "owner": next(c["value"] for c in o_ctx.cookies() if c["name"] == "seller"),
                                          "secrets": secrets_seen + typed, "refs": refs}))
    else:
        s = json.loads(state_file.read_text())
        before = finance_state()
        assert "finance=disabled" in replay(s["prop"], {"orderx_team": s["fin2"]})
        assert "result=disabled" in replay(s["approve"], {"seller": s["owner"]})
        assert finance_state() == before
        fin2 = track(browser.new_context(viewport={"width": 390, "height": 844}, extra_http_headers={"cookie": "orderx_team=" + s["fin2"]}).new_page())
        fin2.goto(base + "/colaborador"); expect(fin2.get_by_text("Registo de cobranças desactivado.")).to_be_visible()
        expect(fin2.get_by_role("button", name="Propor declaração")).to_have_count(0)
        owner = track(browser.new_context(extra_http_headers={"cookie": "seller=" + s["owner"]}).new_page()); owner.goto(base + "/gestao/equipa/financeiro")
        expect(owner.get_by_text("Registo de cobranças desactivado.")).to_be_visible(); expect(owner.get_by_role("button", name="Aprovar declaração")).to_have_count(0)
        ok("flag off: proposal and approval server actions answer 'disabled' and change nothing; forms hidden for finance and owner")

        # No credentials in the database or the server log.
        with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
            dump = "\n".join(c.iterdump())
        log = Path(os.environ["ORDERX_SERVER_LOG"]).read_text(errors="replace") if os.environ.get("ORDERX_SERVER_LOG") else ""
        leaked = [i for i, v in enumerate(s["secrets"]) if v in dump or v in log]
        assert not leaked, leaked
        ok(f"{len(s['secrets'])} secrets (owner/legacy passwords, invite codes, member passwords, typed unknown username and password) absent from DB dump and server log")
    browser.close()

assert not errors, errors
print(f"PASS {phase}: {len(checks)} checks")
