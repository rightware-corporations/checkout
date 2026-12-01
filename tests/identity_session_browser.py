"""FULL-QA-10: one identity per browser (AS-05) and paginated main consultation (AS-R02). DISPOSABLE DB ONLY.
Volume rows (250 orders, 130 products) are inserted directly into the disposable SQLite.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB, NODE_BIN.
"""
import os
import re
import secrets
import sqlite3
import subprocess
import uuid
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
checks, errors = [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    def ctx(track=True):
        c = browser.new_context(viewport={"width": 1440, "height": 900}); pg = c.new_page()
        if track: pg.on("pageerror", lambda e: errors.append(str(e)))
        return c, pg
    def cookies(c): return {k["name"]: k["value"] for k in c.cookies()}
    req = p.request.new_context()
    def owner_ok(token): return "Visão geral de vendas" in req.get(base + "/gestao", headers={"cookie": "seller=" + token}).text()
    def team_ok(token): return bool(re.search(r"Consulta de (encomendas|stock)", req.get(base + "/colaborador", headers={"cookie": "orderx_team=" + token}).text()))

    c0, setup = ctx()
    setup.goto(base + "/gestao"); setup.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"]); setup.get_by_role("button", name="Entrar", exact=True).click()
    expect(setup.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    setup.goto(base + "/gestao/produtos/novo"); setup.get_by_label("Nome do produto").fill("Creme Volume"); setup.get_by_label("Preço base (MT)").fill("100")
    setup.get_by_role("button", name="Guardar produto").click(); expect(setup.get_by_role("heading", name="Creme Volume", exact=True)).to_be_visible()
    setup.get_by_role("link", name="Criar checkout", exact=True).click(); setup.get_by_label("Entrega fixa (MT)").fill("10")
    setup.get_by_role("button", name="Publicar link", exact=True).click(); expect(setup).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$")); slug = setup.url.split("publicado=")[1]
    with sqlite3.connect(db_path) as c:
        for i in range(250):
            c.execute("INSERT INTO orders(ref,slug,submission,name,phone,province,city,bairro,address,qty,price,delivery,total,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                      (f"ENC-{uuid.uuid4()}", slug, str(uuid.uuid4()), "Cliente Volume Secreto", "849990000", "Maputo", "Matola", "", "Rua Volume", 1, 10000, 1000, 11000, f"2026-11-{1 + i // 24:02d} {i % 24:02d}:00:00"))
        for i in range(130):
            c.execute("INSERT INTO products(id,name,description,price,image,state) VALUES (?,?,?,?,?,?)", (str(uuid.uuid4()), f"Produto Volume {i:03d}", "", 5000, "", "archived" if i % 10 == 9 else "active"))
    owner_user, owner_pass = "dona.sessao", secrets.token_urlsafe(24)
    env = {**os.environ, "ORDERX_OWNER_USERNAME": owner_user, "ORDERX_OWNER_PASSWORD": owner_pass}
    assert subprocess.run([os.environ.get("NODE_BIN", "node"), "scripts/configure-owner.mjs", "create"], env=env, capture_output=True, timeout=60).returncode == 0

    def owner_login(pg, password=owner_pass, user=owner_user):
        pg.goto(base + "/gestao"); pg.get_by_label("Utilizador").fill(user); pg.get_by_label("Palavra-passe").fill(password)
        pg.get_by_role("button", name="Entrar", exact=True).click(); pg.wait_for_load_state("networkidle")
        return "erro=" not in pg.url
    def team_login(pg, user, password):
        pg.goto(base + "/colaborador"); f = pg.locator("form").filter(has=pg.get_by_role("button", name="Entrar", exact=True))
        f.get_by_label("Utilizador").fill(user); f.get_by_label("Palavra-passe").fill(password); f.get_by_role("button", name="Entrar", exact=True).click()
        pg.wait_for_load_state("networkidle"); return "erro=" not in pg.url
    def activate(pg, user, code, password):
        pg.goto(base + "/colaborador"); pg.locator("summary").filter(has_text="Activar convite").click()
        f = pg.locator("form").filter(has=pg.get_by_role("button", name="Activar e entrar")); f.get_by_label("Utilizador").fill(user)
        f.get_by_label("Código de convite").fill(code); f.get_by_label("Nova palavra-passe").fill(password); f.get_by_role("button", name="Activar e entrar").click()
        pg.wait_for_load_state("networkidle"); return "erro=" not in pg.url

    cY, devY = ctx(); assert owner_login(devY); tY = cookies(cY)["seller"]
    pw = {"ana.sessao": secrets.token_urlsafe(18), "caio.sessao": secrets.token_urlsafe(18)}
    codes = {}
    for user, role in (("ana.sessao", "atendimento"), ("caio.sessao", "stock")):
        devY.goto(base + "/gestao/equipa"); devY.get_by_label("Utilizador").fill(user); devY.get_by_label("Permissão").select_option(role)
        devY.get_by_role("button", name="Criar convite").click(); codes[user] = devY.get_by_label("Código").input_value()
    cZ, devZ = ctx()
    assert not activate(devZ, "ana.sessao", "0" * 64, pw["ana.sessao"]), "wrong code"
    assert activate(devZ, "ana.sessao", codes["ana.sessao"], pw["ana.sessao"]); tZ = cookies(cZ)["orderx_team"]
    cR, devR = ctx(); assert not activate(devR, "ana.sessao", codes["ana.sessao"], pw["ana.sessao"]) and team_ok(tZ), "reused code refused"
    ok("async login and invite activation work through the real forms; reused/wrong codes refused without touching the current session")

    cX, X = ctx()
    assert owner_login(X); t1 = cookies(cX)["seller"]
    assert team_login(X, "ana.sessao", pw["ana.sessao"]); jar = cookies(cX); t2 = jar["orderx_team"]
    assert "seller" not in jar and not owner_ok(t1) and team_ok(t2)
    ok("owner → collaborator in one browser: owner token revoked server-side, only the team cookie remains")
    assert owner_login(X); jar = cookies(cX); t3 = jar["seller"]
    assert "orderx_team" not in jar and not team_ok(t2) and owner_ok(t3)
    ok("collaborator → owner in one browser: team token revoked server-side, only the owner cookie remains")
    assert owner_ok(tY) and team_ok(tZ)
    ok("sessions of the same accounts on other devices (owner Y, collaborator Z) are preserved")

    # Failed attempts submitted FROM the authenticated browser: the real login/activation actions
    # are captured in an anonymous context and replayed with X's cookie (the forms are hidden when logged in).
    U_, P_, C_ = "u" * 24, "p" * 24, "c" * 64
    def capture(path, fill, button):
        got = {}; cc, pg = ctx(track=False)  # its POST is aborted on purpose
        def handler(route, request):
            if request.method == "POST" and "next-action" in request.headers and not got:
                got.update(url=request.url, headers=dict(request.headers), body=request.post_data_buffer); return route.abort()
            route.continue_()
        pg.route("**/*", handler); pg.goto(base + path); fill(pg); pg.get_by_role("button", name=button, exact=True).click(); pg.wait_for_timeout(600); cc.close()
        assert got; return got
    owner_form = capture("/gestao", lambda pg: (pg.get_by_label("Utilizador").fill(U_), pg.get_by_label("Palavra-passe").fill(P_)), "Entrar")
    def tfill(pg):
        f = pg.locator("form").filter(has=pg.get_by_role("button", name="Entrar", exact=True)); f.get_by_label("Utilizador").fill(U_); f.get_by_label("Palavra-passe").fill(P_)
    team_form = capture("/colaborador", tfill, "Entrar")
    def afill(pg):
        pg.locator("summary").filter(has_text="Activar convite").click(); f = pg.locator("form").filter(has=pg.get_by_role("button", name="Activar e entrar"))
        f.get_by_label("Utilizador").fill(U_); f.get_by_label("Código de convite").fill(C_); f.get_by_label("Nova palavra-passe").fill(P_)
    act_form = capture("/colaborador", afill, "Activar e entrar")
    def submit(form, user, password, code=None):
        body = form["body"].replace(U_.encode(), user.encode()).replace(P_.encode(), password.encode())
        if code: body = body.replace(C_.encode(), code.encode())
        h = {k: v for k, v in form["headers"].items() if k.lower() not in ("cookie", "content-length", "host")}
        h["cookie"] = "; ".join(f"{k}={v}" for k, v in cookies(cX).items())
        r = req.post(form["url"], headers=h, data=body, max_redirects=0)
        return (r.headers.get("x-action-redirect", "") + r.headers.get("location", "")), r.headers.get("set-cookie", "")
    for label, (form, user, password, code) in {
        "owner wrong password": (owner_form, owner_user, "errada-" + secrets.token_hex(8), None),
        "owner unknown user": (owner_form, "nao.existe", "errada-" + secrets.token_hex(8), None),
        "team wrong password": (team_form, "ana.sessao", "errada-" + secrets.token_hex(8), None),
        "team unknown user": (team_form, "ninguem.sessao", "errada-" + secrets.token_hex(8), None),
        "activation bad code": (act_form, "caio.sessao", "nova-senha-" + secrets.token_hex(8), "f" * 64)}.items():
        target, set_cookie = submit(form, user, password, code)
        assert "erro=acesso" in target, (label, target)
        assert "seller=" not in set_cookie and "orderx_team=" not in set_cookie, (label, set_cookie)
        assert owner_ok(t3), label
    ok("failed owner login, failed team login, failed activation and unknown user keep the valid session intact")

    cW, W = ctx(); assert team_login(W, "ana.sessao", pw["ana.sessao"]); t5 = cookies(cW)["orderx_team"]
    cX.add_cookies([{"name": "orderx_team", "value": t5, "url": base}])
    X.goto(base + "/gestao"); X.get_by_role("button", name="Sair").first.click(); X.wait_for_load_state("networkidle")
    assert not owner_ok(t3) and not team_ok(t5) and team_ok(tZ) and owner_ok(tY) and not cookies(cX)
    ok("owner logout in a browser holding both cookies (pre-fix state) revokes both; other devices unaffected")
    cV, V = ctx(); assert team_login(V, "ana.sessao", pw["ana.sessao"]); t6 = cookies(cV)["orderx_team"]
    assert owner_login(V); t7 = cookies(cV)["seller"]; cV.add_cookies([{"name": "orderx_team", "value": t6, "url": base}])
    V.goto(base + "/colaborador")  # stale team cookie from before; team token t6 was revoked at owner login
    assert not team_ok(t6)
    cU, U = ctx(); assert team_login(U, "ana.sessao", pw["ana.sessao"]); t8 = cookies(cU)["orderx_team"]
    cU.add_cookies([{"name": "seller", "value": t7, "url": base}])
    U.goto(base + "/colaborador"); U.get_by_role("button", name="Sair").first.click(); U.wait_for_load_state("networkidle")
    assert not team_ok(t8) and not owner_ok(t7) and not cookies(cU)
    ok("collaborator logout in a browser holding both cookies revokes both")

    # AS-R02: paginated main consultation, independent from the operational queue pagination.
    ana = devZ; ana.goto(base + "/colaborador")
    main_section = lambda: ana.locator("section").filter(has=ana.get_by_role("heading", name=re.compile(r"^Encomendas · 100 por página")))
    refs1 = main_section().locator("article h3").all_inner_texts()
    expect(main_section().get_by_role("navigation", name="Paginação da consulta")).to_contain_text("250 registos · Página 1 de 3")
    main_section().get_by_role("link", name="Seguinte").click(); expect(ana).to_have_url(re.compile(r"consulta=2"))
    refs2 = main_section().locator("article h3").all_inner_texts()
    ana.goto(base + "/colaborador?consulta=3"); refs3 = main_section().locator("article h3").all_inner_texts()
    assert (len(refs1), len(refs2), len(refs3)) == (100, 100, 50) and len(set(refs1 + refs2 + refs3)) == 250, (len(refs1), len(refs2), len(refs3))
    html = ana.content(); assert "Cliente Volume Secreto" not in html and "849990000" not in html and "110,00" not in html
    ana.goto(base + "/colaborador?consulta=2")
    queue_nav = ana.get_by_role("navigation", name="Paginação da fila").first
    expect(queue_nav).to_contain_text("Página 1 de 3"); queue_nav.get_by_role("link", name="Seguinte").click()
    expect(ana).to_have_url(re.compile(r"consulta=2")); expect(ana).to_have_url(re.compile(r"page=2"))
    assert main_section().locator("article h3").all_inner_texts() == refs2
    expect(ana.get_by_role("navigation", name="Paginação da fila").first).to_contain_text("Página 2 de 3")
    ok("atendimento: 250 orders in 3 pages (100/100/50, no overlap, no PII/prices); queue pagination moves independently and preserves the consultation page")

    cS, S = ctx(); assert activate(S, "caio.sessao", codes["caio.sessao"], pw["caio.sessao"])
    S.goto(base + "/colaborador"); nav = S.get_by_role("navigation", name="Paginação da consulta")
    expect(nav).to_contain_text("118 registos · Página 1 de 2")
    first = S.locator("section").filter(has=S.get_by_role("heading", name=re.compile("^Produtos activos"))).locator("article h3").all_inner_texts()
    S.goto(base + "/colaborador?consulta=2")
    second = S.locator("section").filter(has=S.get_by_role("heading", name=re.compile("^Produtos activos"))).locator("article h3").all_inner_texts()
    assert len(first) == 100 and len(second) == 18 and not set(first) & set(second) and not any(n.endswith("9") and n.startswith("Produto Volume") for n in first + second)
    assert "5000" not in S.content() and "50,00" not in S.content()
    ok("stock: 118 active products in 2 pages (archived excluded, no prices)")
    for path, cookie in (("/colaborador?consulta=2", "orderx_team=" + tZ), ("/gestao", "seller=" + tY)):
        cc = req.get(base + path, headers={"cookie": cookie}).headers.get("cache-control", ""); assert "private" in cc and "no-store" in cc, (path, cc)
    browser.close()

assert not errors, errors
print(f"PASS: {len(checks)} checks")
