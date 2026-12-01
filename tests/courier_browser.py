"""FULL-QA-09.R1: courier module (10a20a5) over HTTP/Chromium. DISPOSABLE DB ONLY.
Phase "on": server with ORDERX_ENABLE_STOCK_MANAGEMENT=1 and ORDERX_ENABLE_COURIER=1.
Phase "off": same DB, server restarted with ORDERX_ENABLE_COURIER=0 (state in ORDERX_R1_STATE).
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB, NODE_BIN, ORDERX_R1_STATE.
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
state_file = Path(os.environ["ORDERX_R1_STATE"])
phase = sys.argv[1] if len(sys.argv) > 1 else "on"
checks, quiet, errors = [], [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def q(sql, *a):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute(sql, a).fetchall()


def state():
    return [q(f"SELECT * FROM {t} ORDER BY rowid") for t in ("courier_events", "stock_custody_events", "stock_reservations", "inventory_movements")]


def custody(ref): return q("SELECT state FROM stock_reservations WHERE ref=?", ref)[0][0]
def last_courier(ref):
    r = q("SELECT state,assignee,outcome FROM courier_events WHERE ref=? ORDER BY id DESC LIMIT 1", ref); return r[0] if r else None
def writeoffs(ref): return len(q("SELECT 1 FROM inventory_movements WHERE reason=?", "Entrega confirmada: " + ref))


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
        r = ctx.get(base + path, max_redirects=0); out = (r.status, r.headers, r.text()); ctx.dispose(); return out

    if phase == "on":
        octx = browser.new_context(viewport={"width": 1440, "height": 900}); owner = track(octx.new_page())
        owner.goto(base + "/gestao"); owner.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
        owner.get_by_role("button", name="Entrar", exact=True).click(); expect(owner.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
        owner.goto(base + "/gestao/produtos/novo"); owner.get_by_label("Nome do produto").fill("Creme Estafeta"); owner.get_by_label("Preço base (MT)").fill("300")
        owner.get_by_role("button", name="Guardar produto").click(); expect(owner.get_by_role("heading", name="Creme Estafeta", exact=True)).to_be_visible()
        purl = owner.url.split("?")[0].split("#")[0]
        s = owner.locator("section#stock"); s.locator('input[name="quantity"]').fill("10"); s.locator('input[name="reason"]').fill("Contagem")
        s.get_by_role("button").filter(has_text="Registar").click(); owner.wait_for_load_state("networkidle")
        owner.goto(purl); owner.get_by_label("Confirmo o saldo e autorizo a reserva automática").check(); owner.get_by_role("button", name="Activar reservas").click()
        expect(owner.get_by_text("Reservas activadas para este produto.")).to_be_visible()
        owner.goto(purl); owner.get_by_role("link", name="Criar checkout", exact=True).click(); owner.get_by_label("Entrega fixa (MT)").fill("40")
        owner.get_by_role("button", name="Publicar link", exact=True).click(); expect(owner).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$")); slug = owner.url.split("publicado=")[1]
        buyers = {}
        for i in range(6):
            name = f"Destinatario{i} " + secrets.token_hex(3); phone = f"84{i}{secrets.randbelow(10**6):06d}"
            b = browser.new_context().new_page(); b.goto(base + "/c/" + slug)
            for k, v in {"name": name, "phone": phone, "province": "Maputo", "city": f"Cidade{i}", "address": f"Rua Privada {i}"}.items(): b.locator(f'[name="{k}"]').fill(v)
            b.get_by_role("button", name="Encomendar agora").click(); expect(b.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
            buyers[b.locator("small").inner_text()] = (name, phone, f"Rua Privada {i}"); b.context.close()
        refs = list(buyers)

        def owner_custody(ref, label):
            owner.goto(base + "/gestao/encomendas/" + ref); f = owner.locator("form").filter(has=owner.get_by_role("button", name=label, exact=True))
            f.locator('input[name="confirm"]').check(); f.get_by_role("button", name=label, exact=True).click()
            expect(owner.get_by_role("status").filter(has_text="Evento guardado.")).to_be_visible()
        for ref in refs[:5]: owner_custody(ref, "Confirmar expedição")

        owner_user, owner_pass = "dona.estafetas", secrets.token_urlsafe(24)
        env = {**os.environ, "ORDERX_OWNER_USERNAME": owner_user, "ORDERX_OWNER_PASSWORD": owner_pass}
        assert subprocess.run([os.environ.get("NODE_BIN", "node"), "scripts/configure-owner.mjs", "create"], env=env, capture_output=True, timeout=60).returncode == 0
        owner.goto(base + "/gestao"); owner.get_by_label("Utilizador").fill(owner_user); owner.get_by_label("Palavra-passe").fill(owner_pass)
        owner.get_by_role("button", name="Entrar", exact=True).click(); expect(owner.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
        cookie = lambda ctx, n: next(c["value"] for c in ctx.cookies() if c["name"] == n)
        team = {}
        for user, role in (("est.a", "estafeta"), ("est.b", "estafeta"), ("ana.atend", "atendimento")):
            owner.goto(base + "/gestao/equipa"); owner.get_by_label("Utilizador").fill(user); owner.get_by_label("Permissão").select_option(role)
            owner.get_by_role("button", name="Criar convite").click(); code = owner.get_by_label("Código").input_value()
            ctx = browser.new_context(viewport={"width": 390, "height": 844}); pg = track(ctx.new_page()); pg.goto(base + "/colaborador")
            pg.locator("summary").filter(has_text="Activar convite").click(); f = pg.locator("form").filter(has=pg.get_by_role("button", name="Activar e entrar"))
            f.get_by_label("Utilizador").fill(user); f.get_by_label("Código de convite").fill(code); f.get_by_label("Nova palavra-passe").fill(secrets.token_urlsafe(18))
            f.get_by_role("button", name="Activar e entrar").click(); pg.wait_for_load_state("networkidle"); team[user] = (pg, cookie(ctx, "orderx_team"))
        A, B, ana = team["est.a"][0], team["est.b"][0], team["ana.atend"][0]
        A.goto(base + "/colaborador"); expect(A.get_by_role("heading", name="Entregas atribuídas")).to_be_visible(); expect(A.get_by_text("Sem entregas atribuídas.")).to_be_visible()
        ok("5 managed orders in transit; owner, two couriers and one atendimento active; courier starts with no assignment")

        def manage(page, ref, label, reason="QA", assignee=None):
            page.goto(base + "/gestao/equipa/estafetas")
            f = page.locator("article").filter(has_text=ref).locator("form").filter(has=page.get_by_role("button", name=label))
            if assignee: f.get_by_label("Estafeta").select_option(assignee)
            f.get_by_label("Motivo").fill(reason); f.locator('input[name="confirm"]').check(); return f.get_by_role("button", name=label)

        def report(page, ref, label):
            page.goto(base + "/colaborador"); f = page.locator("article").filter(has_text=ref).locator("form").filter(has=page.get_by_role("button", name=label))
            f.get_by_label("Motivo").fill("Ocorrência QA"); f.locator('input[name="confirm"]').check(); return f.get_by_role("button", name=label)

        def done(page, key):
            page.wait_for_url(re.compile(key + "=")); return page.url.split(key + "=")[1]

        manage(owner, refs[0], "Atribuir", assignee="est.a").click(); assert done(owner, "result") == "ok"
        manage(owner, refs[1], "Atribuir", assignee="est.b").click(); assert done(owner, "result") == "ok"
        tab2 = track(octx.new_page())
        b1, b2 = manage(owner, refs[2], "Atribuir", assignee="est.a"), manage(tab2, refs[2], "Atribuir", assignee="est.b")
        b1.click(no_wait_after=True); b2.click(no_wait_after=True)
        res = sorted([done(owner, "result"), done(tab2, "result")])
        assert res[0] == "ok" and res[1] in ("stale", "conflict") and len(q("SELECT 1 FROM courier_events WHERE ref=?", refs[2])) == 1, res
        holder2 = last_courier(refs[2])[1]
        ok(f"exclusive assignment: two owner tabs assign the same delivery at once → {res}, one assignment event ({holder2})")

        def sees(page, ref):
            page.goto(base + "/colaborador"); html = page.content(); n, ph, addr = buyers[ref]
            return any(x in html for x in (n, ph, addr))
        assert sees(A, refs[0]) and not sees(A, refs[1]) and sees(B, refs[1]) and not sees(B, refs[0])
        assert sees(A, refs[2]) == (holder2 == "est.a") and sees(B, refs[2]) == (holder2 == "est.b")
        assert not any(sees(A, r) or sees(B, r) for r in refs[3:])
        assert not any(sees(ana, r) for r in refs)
        st, _, body = get("/gestao/equipa/estafetas", {"orderx_team": team["est.a"][1]}); assert st in (303, 307) and not any(buyers[r][0] in body for r in refs)
        ok("each courier sees recipient details only for its own current assignments; unassigned orders, atendimento and owner page stay closed")

        rep = capture(A, lambda: report(A, refs[0], "Comunicar entrega").click())
        before = state()
        for label, jar in {"other-courier": {"orderx_team": team["est.b"][1]}, "atendimento": {"orderx_team": team["ana.atend"][1]},
                           "owner-seller": {"seller": cookie(octx, "seller")}, "owner-as-team": {"orderx_team": cookie(octx, "seller")}, "none": None}.items():
            replay(rep, jar); assert state() == before, label
        assign_req = capture(owner, lambda: manage(owner, refs[3], "Atribuir", assignee="est.a").click())
        for label, jar in {"courier": {"orderx_team": team["est.a"][1]}, "courier-as-seller": {"seller": team["est.a"][1]}, "atendimento": {"orderx_team": team["ana.atend"][1]}, "none": None}.items():
            replay(assign_req, jar); assert state() == before, label
        ok("courier report replayed by other courier, atendimento, owner cookies and none → nothing; owner assignment replayed by team/none → nothing")

        report(A, refs[0], "Comunicar entrega").click(); assert done(A, "courier") == "ok"
        assert last_courier(refs[0])[0] == "pending" and custody(refs[0]) == "in_transit" and writeoffs(refs[0]) == 0
        A.goto(base + "/colaborador"); expect(A.get_by_text("Ocorrência aguarda confirmação: Entrega")).to_be_visible()
        approve0 = capture(owner, lambda: manage(owner, refs[0], "Confirmar ocorrência").click())
        replay(approve0, {"orderx_team": team["est.a"][1]}); assert custody(refs[0]) == "in_transit"
        manage(owner, refs[0], "Confirmar ocorrência").click(); assert done(owner, "result") == "ok"
        assert custody(refs[0]) == "consumed" and writeoffs(refs[0]) == 1 and q("SELECT state FROM orders WHERE ref=?", refs[0])[0][0] == "Entregue"
        replay(approve0, {"seller": cookie(octx, "seller")}); assert writeoffs(refs[0]) == 1
        assert not sees(A, refs[0])
        ok("delivery report stays pending until the owner confirms; confirmation writes stock off once (replay inert); courier loses recipient data afterwards")

        report(B, refs[1], "Comunicar entrega").click(); assert done(B, "courier") == "ok"
        a1, a2 = manage(owner, refs[1], "Confirmar ocorrência"), manage(tab2, refs[1], "Confirmar ocorrência")
        a1.click(no_wait_after=True); a2.click(no_wait_after=True)
        res = sorted([done(owner, "result"), done(tab2, "result")])
        assert res[0] == "ok" and res[1] != "ok" and writeoffs(refs[1]) == 1 and custody(refs[1]) == "consumed", res
        ok(f"concurrent approvals of one report → {res}; a single stock write-off")

        holder_page = A if holder2 == "est.a" else B
        report(holder_page, refs[2], "Comunicar retorno à loja").click(); assert done(holder_page, "courier") == "ok"
        moves = len(q("SELECT 1 FROM inventory_movements"))
        manage(owner, refs[2], "Confirmar ocorrência").click(); assert done(owner, "result") == "ok"
        assert custody(refs[2]) == "reserved" and len(q("SELECT 1 FROM inventory_movements")) == moves and not sees(holder_page, refs[2])
        owner_custody(refs[2], "Confirmar expedição")
        assert not sees(holder_page, refs[2])
        owner.goto(base + "/gestao/equipa/estafetas"); expect(owner.locator("article").filter(has_text=refs[2]).first).to_contain_text("Sem atribuição")
        ok("return report confirmed: back in store, no stock movement; after re-dispatch the old assignment is not current and data stays hidden")

        manage(owner, refs[3], "Atribuir", assignee="est.a").click(); assert done(owner, "result") == "ok"
        report(A, refs[3], "Comunicar entrega").click(); assert done(A, "courier") == "ok"
        approve3 = capture(owner, lambda: manage(owner, refs[3], "Confirmar ocorrência").click())
        owner_custody(refs[3], "Confirmar entrega")
        outcome = replay(approve3, {"seller": cookie(octx, "seller")})
        assert "result=ok" not in outcome, outcome
        assert writeoffs(refs[3]) == 1 and custody(refs[3]) == "consumed" and last_courier(refs[3])[0] == "pending"
        ok("owner confirmed delivery directly while a courier report was pending: the courier report can no longer be approved; one write-off")

        manage(owner, refs[4], "Atribuir", assignee="est.b").click(); assert done(owner, "result") == "ok"
        report(B, refs[4], "Comunicar entrega").click(); assert done(B, "courier") == "ok"
        owner.goto(base + "/gestao/equipa"); a = owner.locator("article").filter(has_text="est.b"); a.locator('input[name="confirm"]').check(); a.get_by_role("button", name="Revogar acesso").click()
        expect(owner.get_by_text("Acesso revogado.")).to_be_visible()
        B.goto(base + "/colaborador"); expect(B.get_by_role("heading", name="Entregas atribuídas")).to_have_count(0); assert not any(buyers[refs[4]][0] in B.content() for _ in [0])
        manage(owner, refs[4], "Confirmar ocorrência").click(); assert done(owner, "result") == "inactive" and custody(refs[4]) == "in_transit" and writeoffs(refs[4]) == 0
        manage(owner, refs[4], "Retirar atribuição").click(); assert done(owner, "result") == "ok"
        manage(owner, refs[4], "Atribuir", assignee="est.a").click(); assert done(owner, "result") == "ok"
        assert sees(A, refs[4])
        ok("revoked courier loses access with a pending report; its report cannot be approved (inactive); owner releases and reassigns to another courier")

        for path, jar in (("/colaborador", {"orderx_team": team["est.a"][1]}), ("/gestao/equipa/estafetas", {"seller": cookie(octx, "seller")}), (f"/gestao/encomendas/{refs[4]}", {"seller": cookie(octx, "seller")})):
            st, headers, _ = get(path, jar); cc = headers.get("cache-control", "")
            assert st == 200 and "private" in cc and "no-store" in cc and "public" not in cc, (path, cc)
        ok("private courier and owner pages answer Cache-Control: private, no-store")
        state_file.write_text(json.dumps({"report": rep, "assign": assign_req, "a": team["est.a"][1], "owner": cookie(octx, "seller"), "ref": refs[4], "name": buyers[refs[4]][0]}))
    else:
        s = json.loads(state_file.read_text()); before = state()
        assert "courier=disabled" in replay(s["report"], {"orderx_team": s["a"]})
        assert "result=disabled" in replay(s["assign"], {"seller": s["owner"]})
        assert state() == before
        _, _, body = get("/colaborador", {"orderx_team": s["a"]}); assert "Área indisponível." in body and s["name"] not in body
        _, _, body = get("/gestao/equipa/estafetas", {"seller": s["owner"]}); assert "Disponível apenas ao proprietário individual com o módulo activo." in body
        ok("ORDERX_ENABLE_COURIER=0: report and assignment actions answer disabled with no change; courier sees no recipient data; owner board unavailable")
    browser.close()

assert not errors, errors
print(f"PASS {phase}: {len(checks)} checks")
