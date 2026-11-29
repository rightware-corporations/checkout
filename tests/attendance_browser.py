"""Triage regression (FULL-BE-08.C.2) in Chromium/HTTP. DISPOSABLE DB ONLY.
Server: NODE_ENV=production with SELLER_PASSWORD (legacy) so the test can seed, then the
owner is created with scripts/configure-owner.mjs (random credentials, env only).
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB, NODE_BIN.
"""
import os
import re
import secrets
import sqlite3
import subprocess
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
owner_user, owner_pass = "dona.triagem", secrets.token_urlsafe(24)
errors, checks, quiet = [], [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def q(sql, *args):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute(sql, args).fetchall()


def triage(ref):
    row = q("SELECT id,state,assignee FROM attendance_events WHERE ref=? ORDER BY id DESC LIMIT 1", ref)
    return row[0] if row else (0, "open", None)


def track(page):
    page.on("console", lambda m: (quiet or errors).append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: (quiet or errors).append(str(e)))
    return page


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    octx = browser.new_context(viewport={"width": 1440, "height": 900}); owner = track(octx.new_page())

    def cookie(ctx, name): return next((c["value"] for c in ctx.cookies() if c["name"] == name), None)

    def capture(page, action):
        got = {}
        def handler(route, request):
            if request.method == "POST" and "next-action" in request.headers and not got:
                got.update(url=request.url, headers=dict(request.headers), body=request.post_data_buffer); return route.abort()
            route.continue_()
        page.route("**/*", handler); quiet.append(1)
        try: action(); page.wait_for_timeout(700)
        finally: page.unroute("**/*"); page.goto("about:blank"); quiet.clear()
        assert got; return got

    def replay(req, jar=None):
        h = {k: v for k, v in req["headers"].items() if k.lower() not in ("cookie", "content-length", "host")}
        if jar: h["cookie"] = "; ".join(f"{k}={v}" for k, v in jar.items())
        ctx = p.request.new_context(); ctx.post(req["url"], headers=h, data=req["body"], max_redirects=0); ctx.dispose()

    def events(): return q("SELECT * FROM attendance_events ORDER BY id")

    # Seed as legacy seller: one product, one checkout, three orders.
    owner.goto(base + "/gestao"); owner.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    owner.get_by_role("button", name="Entrar", exact=True).click()
    expect(owner.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    owner.goto(base + "/gestao/produtos/novo"); owner.get_by_label("Nome do produto").fill("Óleo Triagem"); owner.get_by_label("Preço base (MT)").fill("530")
    owner.get_by_role("button", name="Guardar produto").click(); expect(owner.get_by_role("heading", name="Óleo Triagem", exact=True)).to_be_visible()
    owner.get_by_role("link", name="Criar checkout", exact=True).click(); owner.get_by_label("Entrega fixa (MT)").fill("70")
    owner.get_by_role("button", name="Publicar link", exact=True).click(); expect(owner).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$"))
    slug = owner.url.split("publicado=")[1]
    refs = []
    for name in ("Cliente Triagem Um", "Cliente Triagem Dois", "Cliente Triagem Três"):
        b = track(browser.new_context().new_page()); b.goto(base + "/c/" + slug)
        for k, v in {"name": name, "phone": "843334445", "province": "Sofala", "city": "Beira", "address": "Rua Sigilosa 5"}.items(): b.locator(f'[name="{k}"]').fill(v)
        b.get_by_role("button", name="Encomendar agora").click(); expect(b.get_by_role("heading", name="Encomenda recebida")).to_be_visible()
        refs.append(b.locator("small").inner_text()); b.context.close()

    env = {**os.environ, "ORDERX_OWNER_USERNAME": owner_user, "ORDERX_OWNER_PASSWORD": owner_pass}
    r = subprocess.run([os.environ.get("NODE_BIN", "node"), "scripts/configure-owner.mjs", "create"], env=env, capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr[-200:]
    owner.goto(base + "/gestao"); owner.get_by_label("Utilizador").fill(owner_user); owner.get_by_label("Palavra-passe").fill(owner_pass)
    owner.get_by_role("button", name="Entrar", exact=True).click(); expect(owner.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    owner_tok = cookie(octx, "seller")

    def invite(user, role):
        owner.goto(base + "/gestao/equipa"); owner.get_by_label("Utilizador").fill(user); owner.get_by_label("Permissão").select_option(role)
        owner.get_by_role("button", name="Criar convite").click(); return owner.get_by_label("Código").input_value()

    def member(user, role):
        code, ctx = invite(user, role), browser.new_context(viewport={"width": 390, "height": 844}); pg = track(ctx.new_page())
        pg.goto(base + "/colaborador"); pg.locator("summary").filter(has_text="Activar convite").click()
        f = pg.locator("form").filter(has=pg.get_by_role("button", name="Activar e entrar"))
        f.get_by_label("Utilizador").fill(user); f.get_by_label("Código de convite").fill(code); f.get_by_label("Nova palavra-passe").fill(secrets.token_urlsafe(18))
        f.get_by_role("button", name="Activar e entrar").click(); expect(pg.get_by_role("heading", name=re.compile("^Consulta de"))).to_be_visible()
        return pg, cookie(ctx, "orderx_team")

    ana, ana_tok = member("ana.triagem", "atendimento")
    bia, bia_tok = member("bia.triagem", "atendimento")
    stock, stock_tok = member("caio.stock", "stock")
    ok("owner configured; two atendimento and one stock collaborator active")

    def card(page, ref): return page.locator("section").filter(has=page.get_by_role("heading", name="Fila de triagem")).locator("article").filter(has_text=ref)

    def arm(page, ref, label):
        page.goto(base + "/colaborador")
        f = card(page, ref).locator("form").filter(has=page.get_by_role("button", name=label))
        f.locator('input[name="confirm"]').check(); return f.get_by_role("button", name=label)

    # Queue content: no PII or prices.
    ana.goto(base + "/colaborador")
    for ref in refs: expect(card(ana, ref)).to_contain_text("Por triar")
    html = ana.content()
    assert not [w for w in ("Cliente Triagem", "843334445", "Rua Sigilosa", "Beira", "Sofala", "530,00", "600,00", "MT") if w in html]
    assert not any(row[0] in html for row in q("SELECT submission FROM orders"))
    stock.goto(base + "/colaborador"); expect(stock.get_by_role("heading", name="Fila de triagem")).to_have_count(0)
    ok("triage queue shows ref/title/qty/status only (no PII, prices or submission keys); stock role has no queue")

    # Exclusive claim: both members click at the same time on the same order.
    b1, b2 = arm(ana, refs[0], "Assumir triagem"), arm(bia, refs[0], "Assumir triagem")
    b1.click(no_wait_after=True); b2.click(no_wait_after=True)
    ana.wait_for_url(re.compile(r"attendance=")); bia.wait_for_url(re.compile(r"attendance="))
    outcome = sorted([ana.url.split("attendance=")[1], bia.url.split("attendance=")[1]])
    rev, state, assignee = triage(refs[0])
    assert outcome == ["ok", "stale"] and state == "claimed" and len([e for e in events() if e[2] == refs[0]]) == 1, (outcome, state)
    holder, holder_tok, other, other_tok = (ana, ana_tok, bia, bia_tok) if assignee == "ana.triagem" else (bia, bia_tok, ana, ana_tok)
    holder.goto(base + "/colaborador"); expect(card(holder, refs[0])).to_contain_text("Atribuída a mim")
    other.goto(base + "/colaborador"); expect(card(other, refs[0]).get_by_role("button")).to_have_count(0)
    ok(f"simultaneous claim by two browsers: one ok, one stale; single event; only {assignee} gets actions")

    # Unauthorised execution of the holder's actions and of the owner's reopen.
    conclude = capture(holder, lambda: arm(holder, refs[0], "Concluir triagem").click())
    before = events()
    for label, jar in {"other-atendimento": {"orderx_team": other_tok}, "stock": {"orderx_team": stock_tok}, "owner-seller": {"seller": owner_tok},
                       "owner-as-team": {"orderx_team": owner_tok}, "team-as-seller": {"seller": holder_tok}, "none": None}.items():
        replay(conclude, jar); assert events() == before, label
    owner.goto(base + "/gestao/equipa/atendimento")
    reopen = capture(owner, lambda: (owner.goto(base + "/gestao/equipa/atendimento"),
                                     owner.locator("article").filter(has_text=refs[0]).locator('input[name="confirm"]').check(),
                                     owner.locator("article").filter(has_text=refs[0]).get_by_role("button", name="Reabrir triagem").click()))
    for label, jar in {"holder": {"orderx_team": holder_tok}, "stock": {"orderx_team": stock_tok}, "team-as-seller": {"seller": holder_tok}, "none": None}.items():
        replay(reopen, jar); assert events() == before, label
    for path in ("/gestao/equipa/atendimento",):
        ctx = p.request.new_context(extra_http_headers={"cookie": "orderx_team=" + holder_tok}); r = ctx.get(base + path, max_redirects=0)
        assert r.status in (303, 307) and refs[0] not in r.text(); ctx.dispose()
    ok("holder's action replayed by other atendimento, stock, owner and forged/none: no event; owner reopen replayed by team/none: no event; owner page closed to team")

    # Revocation while holding the claim with a live session; owner recovers by reopening.
    owner.goto(base + "/gestao/equipa")
    a = owner.locator("article").filter(has_text=assignee); a.locator('input[name="confirm"]').check(); a.get_by_role("button", name="Revogar acesso").click()
    expect(owner.get_by_text("Acesso revogado.")).to_be_visible()
    holder.goto(base + "/colaborador"); expect(holder.get_by_role("heading", name="Fila de triagem")).to_have_count(0)
    replay(conclude, {"orderx_team": holder_tok}); assert events() == before
    owner.goto(base + "/gestao/equipa/atendimento"); expect(owner.locator("article").filter(has_text=refs[0]).first).to_contain_text(assignee)
    art = owner.locator("article").filter(has_text=refs[0]).filter(has=owner.get_by_role("button", name="Reabrir triagem"))
    art.locator('input[name="confirm"]').check(); art.get_by_role("button", name="Reabrir triagem").click()
    expect(owner.get_by_role("status").filter(has_text="Triagem reaberta.")).to_be_visible()
    assert triage(refs[0])[1:] == ("open", None)
    replay(reopen, {"seller": cookie(octx, "seller")}); assert triage(refs[0])[1:] == ("open", None) and len(events()) == len(before) + 1
    arm(other, refs[0], "Assumir triagem").click(); other.wait_for_url(re.compile("attendance=ok"))
    assert triage(refs[0])[1:] == ("claimed", other is ana and "ana.triagem" or "bia.triagem")
    ok("revoked holder loses queue and cannot act; owner reopens the orphaned claim (stale replay inert); other member claims it")

    # Flag to owner, owner reopens; terminal order leaves the collaborator queue.
    arm(other, refs[1], "Assumir triagem").click(); other.wait_for_url(re.compile("attendance=ok"))
    arm(other, refs[1], "Sinalizar ao proprietário").click(); other.wait_for_url(re.compile("attendance=ok"))
    owner.goto(base + "/gestao/equipa/atendimento"); expect(owner.locator("article").filter(has_text=refs[1]).first).to_contain_text("Requer proprietário")
    owner.goto(base + "/gestao/encomendas/" + refs[2]); owner.get_by_label("Estado", exact=True).select_option("Cancelada")
    owner.get_by_role("button", name="Guardar estado").click(); owner.wait_for_url(base + "/gestao/encomendas")
    other.goto(base + "/colaborador"); expect(card(other, refs[2])).to_have_count(0)
    assert q("SELECT state FROM orders WHERE ref=?", refs[0])[0][0] == "Recebida"
    ok("needs_owner reaches the owner; cancelled order leaves the queue; triage never changes the order state")
    browser.close()

assert not errors, errors
print(f"PASS: {len(checks)} checks")
