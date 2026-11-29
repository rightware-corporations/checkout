"""FULL-QA-09: verify the current release migrates a populated older database (seeded by
tests/team_migration_seed.mjs). Run with the server already started on CHECKOUT_DB.
Env: CHECKOUT_TEST_URL, CHECKOUT_DB, ORDERX_MIGRATION_BEFORE (copy taken before start), ORDERX_MIGRATION_SEED, CHROMIUM_PATH.
"""
import json
import os
import re
import secrets
import sqlite3
from playwright.sync_api import sync_playwright, expect

base = os.environ["CHECKOUT_TEST_URL"]
seed = json.load(open(os.environ["ORDERX_MIGRATION_SEED"]))
checks = []


def ok(label):
    checks.append(label); print("  ok:", label, flush=True)


def rows(path, table):
    with sqlite3.connect(f"file:{path}?mode=ro", uri=True) as c:
        if not c.execute("SELECT 1 FROM sqlite_schema WHERE name=?", (table,)).fetchone(): return None
        return c.execute(f"SELECT * FROM {table} ORDER BY rowid").fetchall()


before, after = os.environ["ORDERX_MIGRATION_BEFORE"], os.environ["CHECKOUT_DB"]
with sync_playwright() as p:
    req = p.request.new_context()
    assert req.get(base + "/gestao").status == 200  # first request runs db() and every ensure*

    with sqlite3.connect(f"file:{after}?mode=ro", uri=True) as c:
        assert c.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        assert c.execute("PRAGMA foreign_key_check").fetchall() == []
        sql = c.execute("SELECT sql FROM sqlite_schema WHERE name='team_members'").fetchone()[0]
        assert "'financeiro'" in sql and "'estafeta'" in sql, sql
        assert c.execute("SELECT name FROM sqlite_schema WHERE name='team_members_role_upgrade'").fetchone() is None
    preserved = ["team_members", "team_sessions", "sessions", "attendance_events", "stock_correction_requests", "finance_requests",
                 "identity_owner", "login_throttles", "orders", "inventory_movements", "collection_events"]
    changed = [t for t in preserved if rows(before, t) is not None and rows(before, t) != rows(after, t)]
    assert not changed, changed
    assert len(rows(after, "security_events")) >= len(rows(before, "security_events"))
    ok("integrity and FK checks clean; role CHECK upgraded to financeiro+estafeta; members, sessions, triage, proposals, finance, throttles, orders and stock rows byte-identical")

    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    for user, m in seed["members"].items():
        if "token" not in m: continue
        ctx = browser.new_context(extra_http_headers={"cookie": "orderx_team=" + m["token"]}); pg = ctx.new_page(); pg.goto(base + "/colaborador")
        expect(pg.get_by_role("heading", name=re.compile(r"^(Consulta de|Declarações)"))).to_be_visible(); ctx.close()
    owner = browser.new_context(extra_http_headers={"cookie": "seller=" + seed["owner"]["token"]}).new_page(); owner.goto(base + "/gestao")
    expect(owner.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    owner.goto(base + "/gestao/equipa"); expect(owner.locator("article").filter(has_text="eva.revogada")).to_contain_text("Revogado")
    ok("existing owner and team sessions survive the migration; revoked member still revoked")

    # The pending invite from the old release still activates once; the revoked user still cannot log in.
    pend = seed["members"]["rui.pendente"]
    pg = browser.new_context().new_page(); pg.goto(base + "/colaborador"); pg.locator("summary").filter(has_text="Activar convite").click()
    f = pg.locator("form").filter(has=pg.get_by_role("button", name="Activar e entrar"))
    f.get_by_label("Utilizador").fill("rui.pendente"); f.get_by_label("Código de convite").fill(pend["code"]); f.get_by_label("Nova palavra-passe").fill(secrets.token_urlsafe(18))
    f.get_by_role("button", name="Activar e entrar").click(); expect(pg.get_by_role("heading", name="Consulta de stock")).to_be_visible()
    pg = browser.new_context().new_page(); pg.goto(base + "/colaborador"); f = pg.locator("form").filter(has=pg.get_by_role("button", name="Entrar", exact=True))
    f.get_by_label("Utilizador").fill("eva.revogada"); f.get_by_label("Palavra-passe").fill(seed["members"]["eva.revogada"]["password"])
    f.get_by_role("button", name="Entrar", exact=True).click(); pg.wait_for_url(re.compile("erro=acesso"))
    ok("pre-migration pending invite activates; revoked member's old password still refused")

    # New roles usable after migration.
    owner.goto(base + "/gestao/equipa")
    for user, role in (("fin.pos", "financeiro"), ("est.pos", "estafeta")):
        owner.get_by_label("Utilizador").fill(user); owner.get_by_label("Permissão").select_option(role); owner.get_by_role("button", name="Criar convite").click()
        assert re.fullmatch(r"[0-9a-f]{64}", owner.get_by_label("Código").input_value()); owner.goto(base + "/gestao/equipa")
    ok("financeiro and estafeta invites can be created on the migrated database")
    browser.close()
print(f"PASS: {len(checks)} checks")
