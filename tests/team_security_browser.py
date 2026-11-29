"""FULL-QA-08: identity, team invitations and authorization over HTTP/Chromium.

DISPOSABLE DB ONLY. The server must run with NODE_ENV=production, SELLER_PASSWORD (legacy),
ORDERX_ENABLE_STOCK_MANAGEMENT=1 and ORDERX_ENABLE_COLLECTIONS=1 so that every private form exists
and can be captured. Owner credentials are random, live only in this process and are passed to
scripts/configure-owner.mjs through its environment (never argv, never logged).
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB, NODE_BIN.
"""
import json
import os
import re
import secrets
import sqlite3
import subprocess
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
node = os.environ.get("NODE_BIN", "node")
legacy = os.environ["SELLER_PASSWORD"]
owner_user, owner_pass = "dona.qa", secrets.token_urlsafe(24)
errors, checks, findings, quiet = [], [], [], []
VOLATILE = {"sessions", "team_sessions", "identity_attempts", "team_attempts"}


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def q(sql, *args):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute(sql, args).fetchall()


def business():
    tables = [r[0] for r in q("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    return {t: q(f"SELECT * FROM {t} ORDER BY rowid") for t in tables if t not in VOLATILE}


def configure(mode, password):
    env = {**os.environ, "ORDERX_OWNER_USERNAME": owner_user, "ORDERX_OWNER_PASSWORD": password}
    r = subprocess.run([node, "scripts/configure-owner.mjs", mode], env=env, capture_output=True, text=True, timeout=60)
    assert r.returncode == 0 and "ok" in r.stdout, (r.returncode, r.stdout[-200:], r.stderr[-200:])


def track(page):
    page.on("console", lambda m: (quiet or errors).append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: (quiet or errors).append(str(e)))
    return page


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    owner_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    owner = track(owner_ctx.new_page())

    def cookie(ctx, name):
        return next((c["value"] for c in ctx.cookies() if c["name"] == name), None)

    def capture(page, action):
        """Perform the real UI action but abort its server-action POST; return it for replay."""
        got = {}
        def handler(route, request):
            if request.method == "POST" and "next-action" in request.headers and not got:
                got.update(url=request.url, headers=dict(request.headers), body=request.post_data_buffer)
                return route.abort()
            route.continue_()
        page.route("**/*", handler); quiet.append(1)
        try:
            action(); page.wait_for_timeout(700)
        finally:
            page.unroute("**/*"); page.goto("about:blank"); quiet.clear()
        assert got, "no server action captured"
        return got

    def replay(req, cookies=None):
        headers = {k: v for k, v in req["headers"].items() if k.lower() not in ("cookie", "content-length", "host")}
        if cookies: headers["cookie"] = "; ".join(f"{k}={v}" for k, v in cookies.items())
        ctx = p.request.new_context()
        r = ctx.post(req["url"], headers=headers, data=req["body"], max_redirects=0)
        body = r.text(); ctx.dispose(); return r.status, body

    def get(path, cookies=None):
        ctx = p.request.new_context(extra_http_headers={"cookie": "; ".join(f"{k}={v}" for k, v in (cookies or {}).items())} if cookies else None)
        r = ctx.get(base + path, max_redirects=0); out = (r.status, r.headers.get("location", ""), r.text()); ctx.dispose(); return out

    def owner_login(user, password):
        owner.goto(base + "/gestao")
        if user is not None: owner.get_by_label("Utilizador").fill(user)
        owner.get_by_label("Palavra-passe").fill(password)
        owner.get_by_role("button", name="Entrar", exact=True).click()
        owner.wait_for_load_state("networkidle")
        return owner.get_by_role("heading", name="Visão geral de vendas", exact=True).count() == 1

    # ---------- 2. Legacy login ----------
    owner.goto(base + "/gestao"); expect(owner.get_by_label("Palavra-passe")).to_be_visible()
    expect(owner.get_by_label("Utilizador")).to_have_count(0)
    assert q("SELECT COUNT(*) FROM identity_owner")[0][0] == 0
    assert owner_login(None, legacy), "legacy login"
    legacy_cookie = cookie(owner_ctx, "seller")
    owner.goto(base + "/gestao/equipa")
    expect(owner.get_by_text("O acesso legado não pode gerir colaboradores.")).to_be_visible()
    expect(owner.get_by_role("button", name="Criar convite")).to_have_count(0)
    ok("legacy SELLER_PASSWORD login works; team management refused in legacy mode")

    # Seed real data through the UI as legacy seller: product, stock, enrolment, checkout, orders.
    owner.goto(base + "/gestao/produtos/novo")
    owner.get_by_label("Nome do produto").fill("Creme QA08"); owner.get_by_label("Preço base (MT)").fill("870")
    owner.get_by_role("button", name="Guardar produto").click()
    expect(owner.get_by_role("heading", name="Creme QA08", exact=True)).to_be_visible()
    product_url = owner.url.split("?")[0].split("#")[0]
    s = owner.locator("section#stock"); s.locator('input[name="quantity"]').fill("12"); s.locator('input[name="reason"]').fill("Contagem")
    s.get_by_role("button").filter(has_text="Registar").click(); owner.wait_for_load_state("networkidle")
    owner.goto(product_url); owner.get_by_label("Confirmo o saldo e autorizo a reserva automática").check()
    owner.get_by_role("button", name="Activar reservas").click(); expect(owner.get_by_text("Reservas activadas para este produto.")).to_be_visible()
    owner.goto(product_url); owner.get_by_role("link", name="Criar checkout", exact=True).click()
    owner.get_by_label("Entrega fixa (MT)").fill("90"); owner.get_by_label("Quantidade máxima").fill("3")
    owner.get_by_role("button", name="Publicar link", exact=True).click()
    expect(owner).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$")); slug = owner.url.split("publicado=")[1]
    buyer = track(browser.new_context(viewport={"width": 390, "height": 844}).new_page())
    refs = []
    for name in ("Cliente Secreta QA", "Outro Cliente QA"):
        buyer.goto(base + "/c/" + slug)
        for k, v in {"name": name, "phone": "849876543", "province": "Maputo", "city": "Matola", "address": "Rua Confidencial 77"}.items():
            buyer.locator(f'[name="{k}"]').fill(v)
        buyer.get_by_role("button", name="Encomendar agora").click()
        expect(buyer.get_by_role("heading", name="Encomenda recebida")).to_be_visible(); refs.append(buyer.locator("small").inner_text())
    ok("seed: managed product, checkout and 2 orders via real UI")

    # ---------- 2/3. Transition to individual owner; old sessions revoked ----------
    owner.goto(base + "/gestao/equipa")
    configure("create", owner_pass)
    st, loc, body = get("/gestao/encomendas", {"seller": legacy_cookie})
    assert st in (303, 307) and "/gestao" in loc, (st, loc)
    assert q("SELECT COUNT(*) FROM sessions")[0][0] == 0
    owner.goto(base + "/gestao"); expect(owner.get_by_label("Utilizador")).to_be_visible()
    assert not owner_login(owner_user, legacy), "legacy password must stop working"
    assert not owner_login(None or "outra.pessoa", owner_pass)
    assert owner_login("  DONA.QA ", owner_pass), "owner login (normalised username)"
    owner_cookie = cookie(owner_ctx, "seller")
    ok("owner created offline; legacy session revoked; legacy password refused; owner login with normalised username")

    # ---------- 4. Invitations ----------
    def invite(user, role):
        owner.goto(base + "/gestao/equipa")
        owner.get_by_label("Utilizador").fill(user); owner.get_by_label("Permissão").select_option(role)
        owner.get_by_role("button", name="Criar convite").click()
        code = owner.get_by_label("Código").input_value(); assert re.fullmatch(r"[0-9a-f]{64}", code); return code
    codes = {u: invite(u, r) for u, r in [("ana.atend", "atendimento"), ("beto.stock", "stock"), ("carla.exp", "atendimento"), ("dina.dup", "stock")]}
    assert "code" not in owner.url and not any(c in owner.url for c in codes.values())
    stored = dict(q("SELECT username,invite_digest FROM team_members"))
    assert all(stored[u] != c for u, c in codes.items()), "invite stored as digest only"
    owner.goto(base + "/gestao/equipa"); owner.get_by_label("Utilizador").fill("ana.atend"); owner.get_by_role("button", name="Criar convite").click()
    expect(owner.get_by_text("Não foi possível criar o convite (conflict).")).to_be_visible()
    owner.goto(base + "/gestao/equipa"); owner.get_by_label("Utilizador").fill(owner_user); owner.get_by_role("button", name="Criar convite").click()
    expect(owner.get_by_text("Não foi possível criar o convite (conflict).")).to_be_visible()
    ok("4 invites; codes only in the authenticated response (not URL, digest at rest); duplicate and owner username refused")

    team_ctx = {}
    def colab(user, code=None, password=None, expect_ok=True):
        ctx = browser.new_context(viewport={"width": 390, "height": 844}); pg = track(ctx.new_page()); pg.goto(base + "/colaborador")
        if code:
            pg.locator("summary").filter(has_text="Activar convite").click()
            f = pg.locator("form").filter(has=pg.get_by_role("button", name="Activar e entrar"))
            f.get_by_label("Utilizador").fill(user); f.get_by_label("Código de convite").fill(code); f.get_by_label("Nova palavra-passe").fill(password)
            f.get_by_role("button", name="Activar e entrar").click()
        else:
            f = pg.locator("form").filter(has=pg.get_by_role("button", name="Entrar", exact=True))
            f.get_by_label("Utilizador").fill(user); f.get_by_label("Palavra-passe").fill(password); f.get_by_role("button", name="Entrar", exact=True).click()
        pg.wait_for_load_state("networkidle")
        success = pg.get_by_role("heading", name=re.compile(r"^Consulta de (encomendas|stock)$")).count() == 1
        assert success == expect_ok, (user, pg.url)
        if success: team_ctx[user] = (ctx, pg)
        else: ctx.close()
        return pg

    pw = {u: secrets.token_urlsafe(18) for u in codes}
    colab("ana.atend", codes["ana.atend"], pw["ana.atend"])
    colab("beto.stock", codes["beto.stock"], pw["beto.stock"])
    colab("dina.dup", codes["dina.dup"], pw["dina.dup"])
    ok("atendimento and stock invites activated; session issued")

    # ---------- 5. Expired / reused / wrong invites ----------
    colab("ana.atend", codes["ana.atend"], secrets.token_urlsafe(18), expect_ok=False)
    colab("beto.stock", codes["ana.atend"], secrets.token_urlsafe(18), expect_ok=False)
    # Simulate the 24 h validity elapsing on the disposable DB only (the server clock cannot be advanced).
    with sqlite3.connect(db_path) as c: c.execute("UPDATE team_members SET invite_expires=? WHERE username='carla.exp'", (1,))
    colab("carla.exp", codes["carla.exp"], pw["carla.exp"], expect_ok=False)
    assert q("SELECT state FROM team_members WHERE username='carla.exp'")[0][0] == "pending"
    owner.goto(base + "/gestao/equipa"); expect(owner.get_by_text("Convite expirado")).to_be_visible()
    ok("reused, cross-user and expired invites rejected; owner sees 'Convite expirado'")

    # ---------- 6. Profile authentication and read models ----------
    ana_ctx, ana = team_ctx["ana.atend"]; beto_ctx, beto = team_ctx["beto.stock"]
    ana.context.close(); team_ctx.pop("ana.atend")
    ana = colab("ana.atend", password=pw["ana.atend"]); ana_ctx = ana.context
    colab("ana.atend", password="password-errada-123", expect_ok=False)
    expect(ana.get_by_role("heading", name="Consulta de encomendas")).to_be_visible()
    text = ana.locator("main").inner_text()
    for r in refs: assert r in text
    leaks = [w for w in ("Cliente Secreta", "849876543", "Rua Confidencial", "Matola", "MT", "870,00", "960,00") if w in ana.content()]
    assert not leaks, leaks
    beto.goto(base + "/colaborador"); expect(beto.get_by_role("heading", name="Consulta de stock")).to_be_visible()
    btext = beto.locator("main").inner_text(); assert "Creme QA08" in btext and "Físico: 12" in btext and "Reservado: 2" in btext, btext
    leaks = [w for w in ("Cliente Secreta", "849876543", "Rua Confidencial", "MT", "870,00") + tuple(refs) if w in beto.content()]
    assert not leaks, leaks
    ok("atendimento sees ref/title/qty/state only; stock sees product/physical/reserved only; no PII or prices in HTML")

    # ---------- 7. Direct access to private routes with team, forged and no cookies ----------
    ana_tok, beto_tok = cookie(ana_ctx, "orderx_team"), cookie(beto_ctx, "orderx_team")
    private = ["/gestao/produtos", "/gestao/produtos/novo", product_url.replace(base, ""), "/gestao/publicar", "/gestao/checkouts", f"/gestao/checkouts/{slug}",
               "/gestao/encomendas", f"/gestao/encomendas/{refs[0]}", "/gestao/clientes", f"/gestao/clientes/{refs[0]}", "/gestao/cobrancas",
               "/gestao/notificacoes", "/gestao/definicoes", "/gestao/equipa", "/gestao/stock", "/gestao/entregas", "/gestao/revisao"]
    jars = {"team-atendimento": {"orderx_team": ana_tok}, "team-stock": {"orderx_team": beto_tok},
            "team-token-as-seller": {"seller": ana_tok}, "owner-token-as-team": {"orderx_team": owner_cookie},
            "forged-random": {"seller": secrets.token_hex(32), "orderx_team": secrets.token_hex(32)}, "none": None}
    for label, jar in jars.items():
        for path in private:
            st, loc, body = get(path, jar)
            assert st in (303, 307, 404) or "Palavra-passe" in body, (label, path, st)
            assert not any(w in body for w in ("Cliente Secreta", "849876543", "Rua Confidencial", "870,00")), (label, path)
        st, _, body = get("/gestao/encomendas/exportar", jar)
        assert st == 401 and "Cliente" not in body, (label, st)
        st, _, body = get("/gestao", jar)
        assert "Visão geral de vendas" not in body, label
    assert "Consulta de encomendas" not in get("/colaborador", {"orderx_team": owner_cookie})[2]
    assert "Visão geral de vendas" in get("/gestao", {"seller": owner_cookie})[2]
    ok(f"{len(private) + 2} private routes × {len(jars)} cookie jars (team, swapped, forged, none): all denied, no data")

    # ---------- F1. Receipt is private to the submitting browser ----------
    receipt = "/recebido?ref=" + refs[-1]
    buyer.goto(base + receipt)
    expect(buyer.get_by_text("960,00 MT")).to_be_visible()
    receipt_cookie = next(c for c in buyer.context.cookies(base + receipt) if c["name"] == "orderx_receipt")
    assert receipt_cookie["httpOnly"] and receipt_cookie["secure"] and receipt_cookie["path"] == "/recebido"
    assert receipt_cookie["value"] not in buyer.url and receipt_cookie["value"] not in buyer.content()
    for label, jar in {**jars, "owner": {"seller": owner_cookie}, "forged-receipt": {"orderx_receipt": refs[-1] + ":00000000-0000-4000-8000-000000000000"}}.items():
        st, _, body = get(receipt, jar)
        assert "Total encomendado" not in body and "960,00 MT" not in body, (label, st)
    st, _, body = get("/recebido?ref=" + refs[0], {"orderx_receipt": receipt_cookie["value"]})
    assert "Total encomendado" not in body and "960,00 MT" not in body, ("cross-order receipt", st)
    ok("F1: buyer receipt works; reference, team and owner cookies, forged and wrong-order receipt cannot expose totals")

    # ---------- 8. Server actions replayed without authorization ----------
    def capture_ui(name, action):
        req = capture(owner, action); return name, req
    owner_page = owner
    def at(path): owner.goto(base + path)
    actions = [
        capture_ui("createInvite", lambda: (at("/gestao/equipa"), owner.get_by_label("Utilizador").fill("intruso.qa"), owner.get_by_role("button", name="Criar convite").click())),
        capture_ui("removeMember", lambda: (at("/gestao/equipa"), owner.locator("article").filter(has_text="dina.dup").locator('input[name="confirm"]').check(), owner.locator("article").filter(has_text="dina.dup").get_by_role("button", name="Revogar acesso").click())),
        capture_ui("createCatalogProduct", lambda: (at("/gestao/produtos/novo"), owner.get_by_label("Nome do produto").fill("Intruso"), owner.get_by_label("Preço base (MT)").fill("1"), owner.get_by_role("button", name="Guardar produto").click())),
        capture_ui("saveInventory", lambda: (at(product_url.replace(base, "")), owner.locator("section#stock input[name=quantity]").fill("-5"), owner.locator("section#stock input[name=reason]").fill("x"), owner.locator("section#stock").get_by_role("button").filter(has_text="Registar").click())),
        capture_ui("publishFromCatalog", lambda: (at(product_url.replace(base, "")), owner.get_by_role("link", name="Criar checkout", exact=True).click(), owner.get_by_label("Entrega fixa (MT)").fill("1"), owner.get_by_role("button", name="Publicar link", exact=True).click())),
        capture_ui("changeCheckoutState", lambda: (at(f"/gestao/checkouts/{slug}"), owner.locator('input[name="confirm"]').check(), owner.get_by_role("button", name="Pausar checkout").click())),
        capture_ui("editCheckout", lambda: (at(f"/gestao/checkouts/{slug}"), owner.get_by_label("Título de destaque (opcional)").fill("Invadido"), owner.get_by_role("button", name="Guardar texto público").click())),
        capture_ui("changeCustody", lambda: (at(f"/gestao/encomendas/{refs[0]}"), owner.locator("form").filter(has=owner.get_by_role("button", name="Cancelar na loja", exact=True)).locator('input[name="confirm"]').check(), owner.get_by_role("button", name="Cancelar na loja", exact=True).click())),
        capture_ui("updateStoreSettings", lambda: (at("/gestao/definicoes"), owner.get_by_label("Nome da loja").fill("Loja Invadida"), owner.get_by_role("button", name="Guardar definições").click())),
    ]
    # Deliver the second order through custody so the (flag-enabled) collection form exists.
    for label in ("Confirmar expedição", "Confirmar entrega"):
        at(f"/gestao/encomendas/{refs[1]}")
        f = owner.locator("form").filter(has=owner.get_by_role("button", name=label, exact=True))
        f.locator('input[name="confirm"]').check(); f.get_by_role("button", name=label, exact=True).click()
        expect(owner.get_by_role("status").filter(has_text="Evento guardado.")).to_be_visible()
    def declare():
        at(f"/gestao/encomendas/{refs[1]}")
        f = owner.locator("section#collection form").first
        f.get_by_label("Montante (MT)").fill("960"); f.get_by_label("Motivo ou referência da conferência").fill("QA")
        f.locator('input[name="confirm"]').check(); f.get_by_role("button").click()
    actions.append(capture_ui("saveCollection", declare))
    owner.goto(base + "/gestao/notificacoes")
    if owner.get_by_role("button", name="Marcar como lida").count():
        actions.append(capture_ui("readNotification", lambda: (at("/gestao/notificacoes"), owner.get_by_role("button", name="Marcar como lida").first.click())))
    owner.goto(base + f"/gestao/encomendas/{refs[1]}")
    before = business()
    replayed = []
    for name, req in actions:
        for label, jar in {"atendimento": {"orderx_team": ana_tok}, "stock": {"orderx_team": beto_tok}, "team-as-seller": {"seller": ana_tok}, "none": None}.items():
            st, body = replay(req, jar)
            assert not re.search(r"[0-9a-f]{64}", body) or name != "createInvite", "invite code leaked to " + label
            assert business() == before, (name, label)
        replayed.append(name)
    assert q("SELECT COUNT(*) FROM team_members WHERE username='intruso.qa'")[0][0] == 0
    ok(f"{len(replayed)} server actions × 4 unauthorised identities: zero business changes ({', '.join(replayed)})")

    # ---------- 8b. Staff stock proposals need the stock role; only the owner decides ----------
    def propose(page, delta, reason):
        page.goto(base + "/colaborador")
        f = page.locator("article").filter(has_text="Creme QA08").locator("form")
        f.get_by_label("Correcção em unidades (+ ou −)").fill(str(delta)); f.get_by_label("Motivo").fill(reason)
        f.locator('input[name="confirm"]').check(); f.get_by_role("button", name="Propor correcção").click()
    quiet.append(1); got = {}
    def grab(route, request):
        if request.method == "POST" and "next-action" in request.headers and not got:
            got.update(url=request.url, headers=dict(request.headers), body=request.post_data_buffer); return route.abort()
        route.continue_()
    beto.route("**/*", grab); propose(beto, 3, "Recontagem QA"); beto.wait_for_timeout(700); beto.unroute("**/*"); quiet.clear()
    assert got, "proposeStock not captured"
    before = business()
    for label, jar in {"atendimento": {"orderx_team": ana_tok}, "owner-only": {"seller": owner_cookie}, "owner-token-as-team": {"orderx_team": owner_cookie}, "none": None}.items():
        replay(got, jar); assert business() == before, ("proposeStock", label)
    propose(beto, 3, "Recontagem QA"); expect(beto.get_by_role("status")).to_contain_text("Aguarda aprovação")
    assert q("SELECT state,delta FROM stock_correction_requests")[0] == ("pending", 3)
    start = q("SELECT balance FROM inventory_movements ORDER BY id DESC LIMIT 1")[0][0]
    decision = capture(owner, lambda: (owner.goto(base + "/gestao/equipa/correccoes"), owner.locator("form").filter(has=owner.get_by_role("button", name="Aprovar movimento")).get_by_label("Motivo da decisão").fill("ok"), owner.locator("form").filter(has=owner.get_by_role("button", name="Aprovar movimento")).locator('input[name="confirm"]').check(), owner.get_by_role("button", name="Aprovar movimento").click()))
    before = business()
    for label, jar in {"stock-self-approval": {"orderx_team": beto_tok}, "atendimento": {"orderx_team": ana_tok}, "team-as-seller": {"seller": beto_tok}, "none": None}.items():
        replay(decision, jar); assert business() == before, ("reviewStock", label)
    assert "Revisão" not in get("/gestao/equipa/correccoes", {"orderx_team": beto_tok})[2]
    owner.goto(base + "/gestao/equipa/correccoes")
    f = owner.locator("form").filter(has=owner.get_by_role("button", name="Aprovar movimento"))
    f.get_by_label("Motivo da decisão").fill("Confirmado"); f.locator('input[name="confirm"]').check(); f.get_by_role("button", name="Aprovar movimento").click()
    owner.wait_for_load_state("networkidle")
    assert q("SELECT state FROM stock_correction_requests")[0][0] == "approved"
    assert q("SELECT balance FROM inventory_movements ORDER BY id DESC LIMIT 1")[0][0] == start + 3
    moves = q("SELECT COUNT(*) FROM inventory_movements")[0][0]
    replay(decision, {"seller": cookie(owner_ctx, "seller")})
    assert q("SELECT COUNT(*) FROM inventory_movements")[0][0] == moves, "approval replay must not move stock twice"
    assert q("SELECT COUNT(*) FROM stock_correction_requests WHERE state='approved'")[0][0] == 1
    ok("stock proposal: only stock role can propose; atendimento/owner-cookie/none refused; self-approval and team approval refused; owner approval moves stock +3 exactly once")

    # ---------- 9. Revocation with active session ----------
    beto.goto(base + "/colaborador"); expect(beto.get_by_role("heading", name="Consulta de stock")).to_be_visible()
    owner.goto(base + "/gestao/equipa")
    art = owner.locator("article").filter(has_text="beto.stock"); art.locator('input[name="confirm"]').check(); art.get_by_role("button", name="Revogar acesso").click()
    expect(owner.get_by_text("Acesso revogado.")).to_be_visible()
    beto.reload(); expect(beto.get_by_role("heading", name="Consulta de stock")).to_have_count(0); expect(beto.get_by_role("heading", name="Entrar")).to_be_visible()
    assert get("/colaborador", {"orderx_team": beto_tok})[2].count("Consulta de stock") == 0
    assert q("SELECT COUNT(*) FROM team_sessions WHERE username='beto.stock'")[0][0] == 0
    colab("beto.stock", password=pw["beto.stock"], expect_ok=False)
    owner.goto(base + "/gestao/equipa"); owner.get_by_label("Utilizador").fill("beto.stock"); owner.get_by_role("button", name="Criar convite").click()
    expect(owner.get_by_text("Não foi possível criar o convite (conflict).")).to_be_visible()
    ok("revocation kills the live stock session immediately; revoked user cannot log in or be re-invited")

    # ---------- 3 bis. Owner rotation and logout revoke every session ----------
    new_pass = secrets.token_urlsafe(24)
    configure("rotate", new_pass)
    assert "Consulta de encomendas" not in get("/colaborador", {"orderx_team": ana_tok})[2]
    assert get("/gestao/encomendas", {"seller": owner_cookie})[0] in (303, 307)
    assert not owner_login(owner_user, owner_pass) and owner_login(owner_user, new_pass)
    ana = colab("ana.atend", password=pw["ana.atend"])
    ok("owner rotation revokes owner and team sessions; old password refused; members keep their own credentials")
    oc = cookie(owner_ctx, "seller")
    owner.goto(base + "/gestao"); owner.get_by_role("button", name="Sair").first.click(); owner.wait_for_load_state("networkidle")
    assert get("/gestao/encomendas", {"seller": oc})[0] in (303, 307)
    tok = cookie(ana.context, "orderx_team"); ana.get_by_role("button", name="Sair").click(); ana.wait_for_load_state("networkidle")
    assert "Consulta de encomendas" not in get("/colaborador", {"orderx_team": tok})[2]
    ok("owner and collaborator logout invalidate their tokens server-side")

    # ---------- 11. Navigation to deliveries ----------
    assert owner_login(owner_user, new_pass)
    owner.get_by_role("link", name="Entregas").first.click()
    expect(owner).to_have_url(base + "/gestao/entregas")
    expect(owner.get_by_role("heading", name="Central de entregas")).to_be_visible()
    assert owner.locator('a[aria-current="page"]').filter(has_text=re.compile(r"^\s*Entregas\s*$")).count() >= 1, "menu entry marked active"
    owner.set_viewport_size({"width": 390, "height": 844}); owner.goto(base + "/gestao")
    owner.get_by_text("Menu de navegação").click(); owner.get_by_role("link", name="Entregas").first.click()
    expect(owner.get_by_role("heading", name="Central de entregas")).to_be_visible()
    assert owner.evaluate("document.documentElement.scrollWidth <= innerWidth")
    ok("'Entregas' menu entry opens the delivery board on desktop and mobile")
    browser.close()

assert not errors, errors
print(json.dumps({"checks": len(checks), "findings": findings}, ensure_ascii=False))
print(f"PASS: {len(checks)} checks")
