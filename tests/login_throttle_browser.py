"""FULL-SEC-01.A validation over HTTP (real forms, production server). DISPOSABLE DB ONLY.
Owner created with scripts/configure-owner.mjs; random credentials live only in this process.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, CHECKOUT_DB, NODE_BIN.
F2 regression: public failure URL and message must be uniform; internal lockouts remain enforced.
"""
import os
import re
import secrets
import sqlite3
import subprocess
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
db_path = os.environ["CHECKOUT_DB"]
owner_user, owner_pass = "dona.limite", secrets.token_urlsafe(24)
checks, findings = [], []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def q(sql, *a):
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute(sql, a).fetchall()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    page = browser.new_page()
    page.goto(base + "/gestao"); page.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    page.get_by_role("button", name="Entrar", exact=True).click(); expect(page.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    env = {**os.environ, "ORDERX_OWNER_USERNAME": owner_user, "ORDERX_OWNER_PASSWORD": owner_pass}
    assert subprocess.run([os.environ.get("NODE_BIN", "node"), "scripts/configure-owner.mjs", "create"], env=env, capture_output=True, timeout=60).returncode == 0

    def owner_try(user, password):
        ctx = browser.new_context(); pg = ctx.new_page(); pg.goto(base + "/gestao")
        pg.get_by_label("Utilizador").fill(user); pg.get_by_label("Palavra-passe").fill(password)
        pg.get_by_role("button", name="Entrar", exact=True).click(); pg.wait_for_load_state("networkidle")
        url = pg.url
        if "erro=" in url: expect(pg.locator("main").get_by_role("alert")).to_have_text("Credenciais inválidas ou acesso temporariamente bloqueado.")
        ctx.close()
        return "ok" if url.rstrip("/").endswith("/gestao") and "erro" not in url else url.split("erro=")[-1]

    def team_try(user, password):
        ctx = browser.new_context(); pg = ctx.new_page(); pg.goto(base + "/colaborador")
        f = pg.locator("form").filter(has=pg.get_by_role("button", name="Entrar", exact=True))
        f.get_by_label("Utilizador").fill(user); f.get_by_label("Palavra-passe").fill(password)
        f.get_by_role("button", name="Entrar", exact=True).click(); pg.wait_for_load_state("networkidle")
        url = pg.url
        if "erro=" in url: expect(pg.locator("main").get_by_role("alert")).to_have_text("Credenciais inválidas ou acesso temporariamente bloqueado.")
        ctx.close()
        return "ok" if "erro=" not in url else url.split("erro=")[-1]

    assert owner_try(owner_user, owner_pass) == "ok"
    # Owner page to invite two members.
    octx = browser.new_context(); o = octx.new_page(); o.goto(base + "/gestao")
    o.get_by_label("Utilizador").fill(owner_user); o.get_by_label("Palavra-passe").fill(owner_pass); o.get_by_role("button", name="Entrar", exact=True).click()
    expect(o.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    pw = {}
    for user in ("ana.limite", "bia.limite", "rui.limite"):
        o.goto(base + "/gestao/equipa"); o.get_by_label("Utilizador").fill(user); o.get_by_role("button", name="Criar convite").click()
        code = o.get_by_label("Código").input_value(); pw[user] = secrets.token_urlsafe(18)
        ctx = browser.new_context(); pg = ctx.new_page(); pg.goto(base + "/colaborador"); pg.locator("summary").filter(has_text="Activar convite").click()
        f = pg.locator("form").filter(has=pg.get_by_role("button", name="Activar e entrar"))
        f.get_by_label("Utilizador").fill(user); f.get_by_label("Código de convite").fill(code); f.get_by_label("Nova palavra-passe").fill(pw[user])
        f.get_by_role("button", name="Activar e entrar").click(); expect(pg.get_by_role("heading", name=re.compile("^Consulta de"))).to_be_visible(); ctx.close()
    ok("owner and three collaborators active")

    # 1. Targeted collaborator account: 8 failures lock only that account.
    results = [team_try("ana.limite", "errada-" + secrets.token_hex(6)) for _ in range(8)]
    assert results == ["acesso"] * 8, results
    assert team_try("ana.limite", pw["ana.limite"]) == "acesso"
    assert q("SELECT failures FROM login_throttles WHERE scope='team' AND subject='account:ana.limite'") == [(8,)]
    assert team_try("bia.limite", pw["bia.limite"]) == "ok"
    assert owner_try(owner_user, owner_pass) == "ok"
    ok("8 failures on ana lock ana (even with the right password); bia and the owner unaffected")

    # 2. Unknown usernames share one bucket and do not lock known accounts.
    results = [team_try(f"fantasma{i}.qa", "errada-" + secrets.token_hex(6)) for i in range(8)]
    assert results == ["acesso"] * 8, results
    assert team_try("outro.fantasma", "qualquer-coisa-123") == "acesso"
    assert team_try("bia.limite", pw["bia.limite"]) == "ok"
    rows = q("SELECT scope,subject,failures FROM login_throttles ORDER BY scope,subject")
    assert ("team", "unknown", 8) in rows and not any("fantasma" in r[1] for r in rows), rows
    ok("8 unknown names fill one shared bucket (no row per arbitrary name); known accounts still log in")

    # 3. Enumeration probe while the unknown bucket is saturated.
    unknown_reply = team_try("talvez.exista", "errada-123456789")
    known_reply = team_try("rui.limite", "errada-123456789")
    print(f"  probe: unknown -> {unknown_reply}, known wrong password -> {known_reply}")
    assert unknown_reply == known_reply == "acesso", (unknown_reply, known_reply)
    assert team_try("rui.limite", pw["rui.limite"]) == "ok"
    ok("success clears only the member's own bucket")

    # 4. Owner scope: unknown names do not lock the owner; the owner's own bucket does.
    results = [owner_try(f"intruso{i}", "errada-" + secrets.token_hex(6)) for i in range(8)]
    assert results == ["acesso"] * 8, results
    assert owner_try("mais.um", "errada-123456") == "acesso"
    assert owner_try(owner_user, owner_pass) == "ok"
    o_unknown, o_known = owner_try("nao.existe", "errada-1234567"), owner_try(owner_user, "errada-1234567")
    print(f"  probe owner: unknown -> {o_unknown}, owner wrong password -> {o_known}")
    assert o_unknown == o_known == "acesso", (o_unknown, o_known)
    for _ in range(7): owner_try(owner_user, "errada-" + secrets.token_hex(6))
    assert owner_try(owner_user, owner_pass) == "acesso"
    assert q("SELECT failures FROM login_throttles WHERE scope='owner' AND subject=?", "account:"+owner_user) == [(8,)]
    assert team_try("bia.limite", pw["bia.limite"]) == "ok"
    ok("owner: unknown names don't block the owner; 8 failures on the owner lock the owner only; team unaffected")

    # 5. Revocation removes the member bucket; a revoked name then falls into the unknown bucket.
    o.goto(base + "/gestao/equipa")
    for _ in range(3): team_try("rui.limite", "errada-" + secrets.token_hex(6))
    assert q("SELECT failures FROM login_throttles WHERE scope='team' AND subject='account:rui.limite'")[0][0] == 3
    owner_session = browser.new_context(storage_state=octx.storage_state()).new_page()
    owner_session.goto(base + "/gestao/equipa")
    if owner_session.get_by_text("Configura primeiro").count() == 0 and owner_session.locator("article").filter(has_text="rui.limite").count():
        a = owner_session.locator("article").filter(has_text="rui.limite"); a.locator('input[name="confirm"]').check(); a.get_by_role("button", name="Revogar acesso").click()
        owner_session.wait_for_load_state("networkidle")
        assert not q("SELECT 1 FROM login_throttles WHERE subject='account:rui.limite'")
        ok("revocation deletes the revoked member's throttle bucket")
    else:
        findings.append("Owner session was revoked by the owner lockout test sequence; revocation-bucket check skipped.")
    browser.close()

assert not findings, findings
print("FINDINGS:", findings if findings else "none")
print(f"PASS: {len(checks)} checks")
