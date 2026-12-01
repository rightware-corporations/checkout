"""RC01 drill helper: seed a running disposable instance through its real HTTP forms and print
JSON with owner/team cookies and row counts. Usage: drill_seed.py <base_url> <owner_user> <owner_pass>"""
import json
import re
import secrets
import sys
import os
from playwright.sync_api import sync_playwright, expect

base, user, password = sys.argv[1:4]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    oc = b.new_context(); o = oc.new_page()
    o.goto(base + "/gestao"); o.get_by_label("Utilizador").fill(user); o.get_by_label("Palavra-passe").fill(password)
    o.get_by_role("button", name="Entrar", exact=True).click(); expect(o.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    o.goto(base + "/gestao/produtos/novo"); o.get_by_label("Nome do produto").fill("Produto Ensaio"); o.get_by_label("Preço base (MT)").fill("250")
    o.get_by_role("button", name="Guardar produto").click(); expect(o.get_by_role("heading", name="Produto Ensaio", exact=True)).to_be_visible()
    o.get_by_role("link", name="Criar checkout", exact=True).click(); o.get_by_label("Entrega fixa (MT)").fill("30")
    o.get_by_role("button", name="Publicar link", exact=True).click(); expect(o).to_have_url(re.compile(r"publicado=[0-9a-f]{18}$")); slug = o.url.split("publicado=")[1]
    refs = []
    for i in range(3):
        g = b.new_context().new_page(); g.goto(base + "/c/" + slug)
        for k, v in {"name": f"Cliente Ensaio {i}", "phone": "841234567", "province": "Maputo", "city": "Matola", "address": "Rua Ensaio"}.items(): g.locator(f'[name="{k}"]').fill(v)
        g.get_by_role("button", name="Encomendar agora").click(); expect(g.get_by_role("heading", name="Encomenda recebida")).to_be_visible(); refs.append(g.locator("small").inner_text()); g.context.close()
    o.goto(base + "/gestao/equipa"); o.get_by_label("Utilizador").fill("ana.ensaio"); o.get_by_role("button", name="Criar convite").click(); code = o.get_by_label("Código").input_value()
    tc = b.new_context(); t = tc.new_page(); t.goto(base + "/colaborador"); t.locator("summary").filter(has_text="Activar convite").click()
    f = t.locator("form").filter(has=t.get_by_role("button", name="Activar e entrar")); f.get_by_label("Utilizador").fill("ana.ensaio"); f.get_by_label("Código de convite").fill(code)
    team_password = secrets.token_urlsafe(18); f.get_by_label("Nova palavra-passe").fill(team_password); f.get_by_role("button", name="Activar e entrar").click()
    expect(t.get_by_role("heading", name="Consulta de encomendas")).to_be_visible()
    out = {"owner_token": next(c["value"] for c in oc.cookies() if c["name"] == "seller"), "team_token": next(c["value"] for c in tc.cookies() if c["name"] == "orderx_team"),
           "team_password": team_password, "refs": refs}
    b.close()
print(json.dumps(out))
