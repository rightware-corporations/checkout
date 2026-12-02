"""RC03 two-portal acceptance on the integrated candidate (backend + UI), production build.
DISPOSABLE DB ONLY, fictitious data. The script provisions the administrator offline, starts and
restarts the server itself (NODE_ENV=production, no SELLER_PASSWORD: enrollment mode).
Env: CHROMIUM_PATH, NODE_BIN, RC03_DIR (empty scratch dir), PORT (default 3160).
Checks (incl. RC03-A01 products-only legacy DB and RC03-A02 logout failure path): preflight (enrollment), registration states, admin login/logout/throttle-uniform errors,
approval + one-time code, activation (wrong/replayed/expired-format), merchant sign-in, isolation in
both directions, one identity per browser, enrollment closed after activation, restart persistence,
no secrets in server logs or URLs, no console errors."""
import json, os, re, secrets, sqlite3, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
work = Path(os.environ["RC03_DIR"]); work.mkdir(parents=True, exist_ok=True)
port = int(os.environ.get("PORT", "3160")); base = f"http://127.0.0.1:{port}"
node = os.environ.get("NODE_BIN", "node")
db = work / "vol" / "checkout.sqlite"
admin_user, admin_pass = "rightware.ops", "Adm-" + secrets.token_urlsafe(18)
merchant_pass = "Loja-" + secrets.token_urlsafe(18)
env = {"PATH": os.environ["PATH"], "NODE_ENV": "production", "ORDERX_REVIEW": "0", "CHECKOUT_DB": str(db)}
checks, server, logs = [], None, []

def ok(label): checks.append(label); print("  ok:", label)
def start():
    global server
    log = open(work / f"server-{len(logs)}.log", "w"); logs.append(log.name)
    server = subprocess.Popen([node, "node_modules/next/dist/bin/next", "start", "-p", str(port), "-H", "127.0.0.1"], cwd=root, env=env, stdout=log, stderr=subprocess.STDOUT)
    for _ in range(90):
        try: urllib.request.urlopen(base + "/", timeout=2); return
        except Exception: time.sleep(1)
    raise SystemExit("server did not start")
def stop():
    server.terminate(); server.wait(timeout=30)
def q(sql, *a):
    c = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    try: return c.execute(sql, a).fetchall()
    finally: c.close()

# 1. Offline provisioning + preflight in enrollment mode (fresh volume, no legacy secret).
db.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
pre = subprocess.run([node, "scripts/preflight-production.mjs"], cwd=root, env=env, capture_output=True, text=True)
assert pre.returncode == 1 and "configure-admin" in pre.stderr, pre.stderr
r = subprocess.run([node, "scripts/configure-admin.mjs", "create"], cwd=root, capture_output=True, text=True,
                   env={**env, "ORDERX_ADMIN_USERNAME": admin_user, "ORDERX_ADMIN_PASSWORD": admin_pass})
assert r.returncode == 0 and admin_pass not in r.stdout + r.stderr, r.stderr
pre = subprocess.run([node, "scripts/preflight-production.mjs"], cwd=root, env=env, capture_output=True, text=True)
assert pre.returncode == 0 and "auth=enrollment" in pre.stdout, pre.stdout + pre.stderr
ok("preflight: enrollment mode fails without admin, passes after offline provisioning; no legacy fallback")

start()
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    def context():
        c = b.new_context(viewport={"width": 1280, "height": 900}); pg = c.new_page()
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" and "404" not in m.text else None)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        return c, pg
    adm_ctx, adm = context(); mer_ctx, mer = context(); anon_ctx, anon = context()

    # 2. Unauthenticated admin surface.
    anon.goto(base + "/admin"); expect(anon).to_have_url(re.compile(r"/admin/login$"))
    ok("anonymous /admin redirects to /admin/login")

    # 3. Registration: invalid, received, duplicate (same public reply), nothing echoed.
    def register(pg, data):
        pg.goto(base + "/registo")
        for k, v in data.items(): pg.locator(f'[name="{k}"]').fill(v)
        pg.get_by_role("button", name="Enviar pedido").click(); pg.wait_for_url(re.compile(r"estado="))
        return pg.url.split("estado=")[1]
    app = {"shopName": "Loja Fictícia Maputo", "contactName": "Responsável Fictício", "phone": "84 555 0101", "email": "loja.ficticia@exemplo.co.mz", "username": "loja.ficticia"}
    assert register(anon, {**app, "phone": "12"}) == "invalido"
    assert register(anon, app) == "recebido"
    assert register(anon, app) == "recebido" and q("SELECT count(*) FROM merchant_applications")[0][0] == 1
    assert "loja.ficticia" not in anon.url and "5550101" not in anon.url
    ok("registration: invalid / received / duplicate gives the same public state; no input in URL")

    # 4. Admin login: wrong credentials uniform; success; dashboard lists the request.
    def admin_login(pg, user, password):
        pg.goto(base + "/admin/login"); pg.get_by_label("Utilizador").fill(user); pg.get_by_label("Palavra-passe").fill(password)
        pg.get_by_role("button", name="Entrar", exact=True).click(); pg.wait_for_load_state("networkidle")
    admin_login(adm, admin_user, "errada-" + secrets.token_hex(6)); expect(adm).to_have_url(re.compile(r"/admin/login\?erro=acesso$"))
    admin_login(adm, "nao.existe", admin_pass); expect(adm).to_have_url(re.compile(r"/admin/login\?erro=acesso$"))
    admin_login(adm, admin_user, admin_pass); expect(adm).to_have_url(re.compile(r"/admin$"))
    card = adm.locator("article").filter(has_text="Loja Fictícia Maputo"); expect(card).to_contain_text("Pendente")
    assert "seller" not in {c["name"] for c in adm_ctx.cookies()}
    cookie = next(c for c in adm_ctx.cookies() if c["name"] == "orderx_admin")
    assert cookie["httpOnly"] and cookie["sameSite"] == "Strict"
    ok("admin login: uniform failures, success, httpOnly strict admin cookie, request listed")

    # 5. Admin cannot use merchant routes.
    adm.goto(base + "/gestao/encomendas"); expect(adm).to_have_url(re.compile(r"/gestao$"))
    expect(adm.get_by_role("heading", name="Entrar na loja")).to_be_visible()
    ok("admin session gives no access to merchant routes")

    # 6. Approval: one-time code shown once.
    adm.goto(base + "/admin"); adm.locator("article").filter(has_text="Loja Fictícia Maputo").get_by_role("button", name="Aprovar adesão").click()
    code_input = adm.get_by_label("Código de activação"); expect(code_input).to_be_visible()
    code = code_input.input_value(); assert re.fullmatch(r"[0-9a-f]{64}", code)
    assert q("SELECT status FROM merchant_applications")[0][0] == "approved"
    assert not any(code in str(r) for r in q("SELECT * FROM merchant_applications"))
    adm.reload(); expect(adm.locator("article").filter(has_text="Loja Fictícia Maputo")).to_contain_text("Aprovado")
    assert code not in adm.content()
    ok("approval: 64-hex code shown once, stored only as digest, gone after reload")

    # 7. Activation: wrong code, mismatch, then success; replay refused.
    def activate(pg, user, c, pw1, pw2):
        pg.goto(base + "/activar"); pg.get_by_label("Utilizador").fill(user); pg.get_by_label("Código de activação").fill(c)
        pg.get_by_label("Palavra-passe", exact=True).fill(pw1); pg.get_by_label("Confirmar palavra-passe").fill(pw2)
        pg.get_by_role("button", name="Activar e continuar").click(); pg.wait_for_load_state("networkidle"); return pg.url
    assert activate(mer, "loja.ficticia", "0" * 64, merchant_pass, merchant_pass).endswith("/activar?erro=acesso")
    assert activate(mer, "loja.ficticia", code, merchant_pass, merchant_pass + "x").endswith("/activar?erro=acesso")
    assert activate(mer, "outra.pessoa", code, merchant_pass, merchant_pass).endswith("/activar?erro=acesso")
    assert q("SELECT count(*) FROM identity_owner")[0][0] == 0
    assert activate(mer, "loja.ficticia", code, merchant_pass, merchant_pass).endswith("/gestao?estado=activado")
    expect(mer.get_by_role("status").filter(has_text="Conta activada")).to_be_visible()
    assert q("SELECT username FROM identity_owner")[0][0] == "loja.ficticia"
    assert q("SELECT name FROM store_settings")[0][0] == "Loja Fictícia Maputo"
    assert activate(anon, "loja.ficticia", code, merchant_pass, merchant_pass).endswith("/activar?erro=acesso")
    ok("activation: wrong/mismatch/other user refused; success creates the single owner and store name; replay refused")

    # 8. Merchant signs in with the chosen password; no admin access.
    mer.goto(base + "/gestao"); mer.get_by_label("Utilizador").fill("loja.ficticia"); mer.get_by_label("Palavra-passe").fill(merchant_pass)
    mer.get_by_role("button", name="Entrar", exact=True).click(); expect(mer.get_by_role("heading", name="Visão geral de vendas")).to_be_visible()
    mer.goto(base + "/admin"); expect(mer).to_have_url(re.compile(r"/admin/login$"))
    ok("merchant signs in to /gestao; merchant session gives no admin access")

    # 9. One identity per browser: owner sign-in in the admin browser ends the admin session.
    adm.goto(base + "/gestao"); adm.get_by_label("Utilizador").fill("loja.ficticia"); adm.get_by_label("Palavra-passe").fill(merchant_pass)
    adm.get_by_role("button", name="Entrar", exact=True).click(); expect(adm.get_by_role("heading", name="Visão geral de vendas")).to_be_visible()
    assert "orderx_admin" not in {c["name"] for c in adm_ctx.cookies()}
    adm.goto(base + "/admin"); expect(adm).to_have_url(re.compile(r"/admin/login$"))
    admin_login(adm, admin_user, admin_pass); expect(adm).to_have_url(re.compile(r"/admin$"))
    assert "seller" not in {c["name"] for c in adm_ctx.cookies()}
    adm.goto(base + "/gestao/encomendas"); expect(adm).to_have_url(re.compile(r"/gestao$"))
    ok("one identity per browser in both directions (owner ↔ admin)")

    # 10. Installation closed: new registration not stored; dashboard reports configured owner.
    assert register(anon, {**app, "username": "segunda.loja", "email": "segunda@exemplo.co.mz"}) == "recebido"
    assert q("SELECT count(*) FROM merchant_applications")[0][0] == 1
    adm.goto(base + "/admin"); expect(adm.get_by_text("Conta do comerciante configurada")).to_be_visible()
    expect(adm.locator("article").filter(has_text="Loja Fictícia Maputo")).to_contain_text("Activado")
    ok("after activation enrollment is closed (same public reply, nothing stored)")

    # 11. A02 — logout while the database is locked by another writer: no false success,
    # the admin cookie is still removed; then a normal logout succeeds.
    lock = sqlite3.connect(str(db), isolation_level=None, timeout=0); lock.execute("BEGIN EXCLUSIVE")
    try:
        adm.get_by_role("button", name="Sair").click(); adm.wait_for_url(re.compile(r"/admin/login"), timeout=30000)
    finally:
        lock.execute("ROLLBACK"); lock.close()
    expect(adm).to_have_url(re.compile(r"/admin/login\?erro=sessao$"))
    assert "orderx_admin" not in {c["name"] for c in adm_ctx.cookies()}
    adm.goto(base + "/admin"); expect(adm).to_have_url(re.compile(r"/admin/login$"))
    ok("A02: logout under a locked database reports failure (erro=sessao) and still clears the cookie")
    admin_login(adm, admin_user, admin_pass); expect(adm).to_have_url(re.compile(r"/admin$"))
    adm.get_by_role("button", name="Sair").click(); expect(adm).to_have_url(re.compile(r"/admin/login$"))
    adm.goto(base + "/admin"); expect(adm).to_have_url(re.compile(r"/admin/login$"))
    ok("admin logout revokes the session")
    b.close()

# 12. Restart persistence.
stop(); start()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"]); pg = b.new_page()
    pg.goto(base + "/gestao"); pg.get_by_label("Utilizador").fill("loja.ficticia"); pg.get_by_label("Palavra-passe").fill(merchant_pass)
    pg.get_by_role("button", name="Entrar", exact=True).click(); expect(pg.get_by_role("heading", name="Visão geral de vendas")).to_be_visible()
    pg2 = b.new_context().new_page(); pg2.goto(base + "/admin/login"); pg2.get_by_label("Utilizador").fill(admin_user); pg2.get_by_label("Palavra-passe").fill(admin_pass)
    pg2.get_by_role("button", name="Entrar", exact=True).click(); expect(pg2).to_have_url(re.compile(r"/admin$"))
    b.close()
stop()
ok("restart: merchant and admin sign in; state persisted")
pre = subprocess.run([node, "scripts/preflight-production.mjs"], cwd=root, env=env, capture_output=True, text=True)
assert pre.returncode == 0 and "auth=owner" in pre.stdout, pre.stdout + pre.stderr
ok("preflight after activation: owner mode")

# 13. No secrets or personal data in server logs; no console errors.
text = "".join(open(f).read() for f in logs)
for secret in (admin_pass, merchant_pass, code, "loja.ficticia@exemplo.co.mz", "5550101"):
    assert secret not in text, "secret or PII in server log"
assert not errors, errors
ok("server logs free of passwords, codes and contact data; no browser console errors")

# 14. A01 — preexisting installation with catalogue products only (no links, no orders).
db = work / "legacy" / "checkout.sqlite"; db.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
env["CHECKOUT_DB"] = str(db)
r = subprocess.run([node, "scripts/configure-admin.mjs", "create"], cwd=root, capture_output=True, text=True,
                   env={**env, "ORDERX_ADMIN_USERNAME": admin_user, "ORDERX_ADMIN_PASSWORD": admin_pass})
assert r.returncode == 0, r.stderr
start(); urllib.request.urlopen(base + "/gestao", timeout=30).read(); stop()  # first database access creates the full schema
seed = "import { DatabaseSync } from 'node:sqlite'; import { createProduct } from './src/backend/catalog/repository.mjs';" \
       "const c = new DatabaseSync(process.env.CHECKOUT_DB); createProduct(c, { name: 'Produto Antigo', description: 'Catálogo preexistente', price: 125000, image: '' }); c.close();"
subprocess.run([node, "--input-type=module", "-e", seed], cwd=root, env=env, check=True)
assert q("SELECT count(*) FROM links")[0][0] == 0 and q("SELECT count(*) FROM orders")[0][0] == 0
before = q("SELECT * FROM products")
pre = subprocess.run([node, "scripts/preflight-production.mjs"], cwd=root, env=env, capture_output=True, text=True)
assert pre.returncode == 1 and "preexisting store data" in pre.stderr and "products" in pre.stderr, pre.stdout + pre.stderr
start()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"]); pg = b.new_page()
    pg.goto(base + "/registo")
    for k, v in {"shopName": "Loja Nova", "contactName": "Pessoa Nova", "phone": "84 555 0202", "email": "nova@exemplo.co.mz", "username": "loja.nova"}.items(): pg.locator(f'[name="{k}"]').fill(v)
    pg.get_by_role("button", name="Enviar pedido").click(); expect(pg).to_have_url(re.compile(r"/registo\?estado=recebido$"))
    b.close()
stop(); start(); stop()
assert q("SELECT count(*) FROM merchant_applications")[0][0] == 0 and q("SELECT count(*) FROM identity_owner")[0][0] == 0
assert q("SELECT * FROM products") == before, "products changed"
ok("A01: products-only legacy database — preflight fails naming products, registration stores nothing, products preserved across restart")
print(f"PASS: {len(checks)} checks")
