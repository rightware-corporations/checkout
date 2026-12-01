"""OX-VISUAL capture harness — DISPOSABLE demo instance only (see seed_demo.mjs).
Visits every operational route per profile at 390/820/1440, saves full-page captures and
records HTTP status, horizontal overflow, console/page errors and hydration warnings.
Usage: capture.py <base_url> <demo.json> <evidence_dir> [label]
Evidence (captures + matrix.json) is written ONLY to <evidence_dir> (never the repository)."""
import json
import os
import re
import sys
from playwright.sync_api import sync_playwright

base, demo_path, out = sys.argv[1:4]
label = sys.argv[4] if len(sys.argv) > 4 else "run"
demo = json.load(open(demo_path))
os.makedirs(out, exist_ok=True)
WIDTHS = [390, 820, 1440]
HEIGHTS = {390: 844, 820: 1180, 1440: 900}
OVERFLOW_JS = """() => { const w = document.documentElement.clientWidth; const bad = [], clipped = [];
  const name = el => (el.tagName + '.' + (typeof el.className === 'string' ? el.className : '')).slice(0, 80);
  for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect();
    if (!r.width || getComputedStyle(el).position === 'fixed') continue;
    let p = el.parentElement, scrolls = false, clip = null;
    while (p && p !== document.body) { const o = getComputedStyle(p).overflowX;
      if (o === 'auto' || o === 'scroll') { scrolls = true; break; }
      if ((o === 'hidden' || o === 'clip') && !clip) clip = p; p = p.parentElement; }
    if (scrolls) continue;
    if (clip && r.right > clip.getBoundingClientRect().right + 1 && getComputedStyle(el).textOverflow !== 'ellipsis' && el.tagName !== 'IMG') clipped.push(name(el));
    else if (!clip && r.right > w + 1) bad.push(name(el)); }
  return {scroll: document.documentElement.scrollWidth > w + 1, offenders: [...new Set(bad)].slice(0, 6), clipped: [...new Set(clipped)].slice(0, 6)}; }"""

EMPTY = not demo["products"]  # owner-only database: empty states of the static owner routes
ref0 = demo["refs"][0] if demo["refs"] else "ENC-inexistente"
pid = demo["products"][0]["id"] if demo["products"] else 0
slug = demo["products"][0]["slug"] if demo["products"] else "naoexiste000000000"
owner_routes = ["/gestao", "/gestao/actividade", "/gestao/actividade/seguranca", "/gestao/checkouts", f"/gestao/checkouts/{slug}",
                "/gestao/checkouts/novo", "/gestao/clientes", "CUSTOMER", "/gestao/cobrancas", "/gestao/definicoes", "/gestao/encomendas",
                f"/gestao/encomendas/{ref0}", "/gestao/entregas", "/gestao/equipa", "/gestao/equipa/atendimento", "/gestao/equipa/correccoes",
                "/gestao/equipa/estafetas", "/gestao/equipa/financeiro", "/gestao/instancia", "/gestao/notificacoes", "/gestao/produtos",
                f"/gestao/produtos/{pid}", f"/gestao/produtos/{pid}/editar", "/gestao/produtos/novo", "/gestao/publicar", "/gestao/relatorios",
                "/gestao/stock", f"/gestao/stock/{pid}"]
public_routes = [("anon", "/"), ("anon", "/gestao"), ("anon", "/colaborador"), ("anon", f"/c/{slug}"), ("anon", f"/c/{demo.get('paused_slug', slug)}"),
                 ("anon", "/c/naoexiste000000000"), ("anon", "/recebido"), ("anon", f"/c/{slug}?erro=stock"),
                 ("anon", f"/c/{demo.get('paused_slug', slug)}?erro=pausado")]
team = [(u, m) for u, m in demo["members"].items()]
if EMPTY:
    owner_routes = [r for r in owner_routes if r != "CUSTOMER" and not re.search(r"/(\d+|[0-9a-f]{18}|naoexiste0+|ENC-[^/]+)(/|$)", r)]
    public_routes = [("anon", "/"), ("anon", "/gestao"), ("anon", "/colaborador")]


def slugify(path):
    return re.sub(r"[^a-z0-9]+", "-", path.lower()).strip("-") or "root"


results = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])

    def visit(profile, cookie, path, width, opener=None, tag=None):
        ctx = browser.new_context(viewport={"width": width, "height": HEIGHTS[width]}, device_scale_factor=1)
        if cookie:
            ctx.add_cookies([{"name": cookie[0], "value": cookie[1], "url": base}])
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)[:200]))
        resp = page.goto(base + path, wait_until="networkidle")
        if opener:  # interactive state: open a disclosure before capturing
            page.locator("summary").filter(has_text=opener).first.click()
        page.evaluate("document.fonts.ready")
        ov = page.evaluate(OVERFLOW_JS)
        shot = f"{out}/{label}-{profile}-{slugify(path)}{'-' + tag if tag else ''}-{width}.png"
        page.screenshot(path=shot, full_page=True)
        row = {"profile": profile, "path": path, "width": width, "status": resp.status if resp else None, "final_url": page.url.replace(base, ""),
               "h_scroll": ov["scroll"], "overflow": ov["offenders"], "clipped": ov["clipped"], "errors": errors,
               "hydration": any("hydrat" in e.lower() for e in errors), "shot": os.path.basename(shot)}
        results.append(row)
        ctx.close()
        return row

    customer = None
    for path in owner_routes:
        if path == "CUSTOMER":
            ctx = browser.new_context(); ctx.add_cookies([{"name": "seller", "value": demo["owner"]["token"], "url": base}])
            pg = ctx.new_page(); pg.goto(base + "/gestao/clientes")
            href = pg.get_by_role("link", name="Abrir ficha").first.get_attribute("href"); ctx.close()
            path = customer = href
        for w in WIDTHS:
            visit("owner", ("seller", demo["owner"]["token"]), path, w)
    # Interactive and error states (disclosures open, uniform login errors).
    states = [("anon", None, "/colaborador", "Activar convite", "activar"), ("anon", None, "/gestao?erro=acesso", None, None),
              ("anon", None, "/colaborador?erro=acesso", None, None)]
    if not EMPTY:
        states.append(("owner", ("seller", demo["owner"]["token"]), "/gestao/encomendas", "Menu de navegação", "menu"))
    for profile, cookie, path, opener, tag in states:
        for w in WIDTHS:
            if opener == "Menu de navegação" and w != 390: continue
            visit(profile, cookie, path, w, opener, tag)
    for profile, path in public_routes:
        for w in WIDTHS:
            visit(profile, None, path, w)
    for user, m in team:
        for w in WIDTHS:
            visit(m["role"], ("orderx_team", m["token"]), "/colaborador", w)
    # Buyer: real submission through the public form, then the receipt (creates fictitious orders).
    for w in ([] if EMPTY else WIDTHS):
        ctx = browser.new_context(viewport={"width": w, "height": HEIGHTS[w]}, device_scale_factor=1)
        page = ctx.new_page(); errors = []
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        page.goto(base + f"/c/{demo['products'][3]['slug']}")  # unmanaged stock: repeatable submission
        for k, v in {"name": "Comprador Demonstração Com Nome Bastante Longo", "phone": "841234567", "province": "Maputo",
                     "city": "Matola", "address": "Avenida de Demonstração, número 1234, rés-do-chão"}.items():
            page.locator(f'[name="{k}"]').fill(v)
        page.get_by_role("button", name="Encomendar agora").click()
        page.get_by_role("heading", name="Encomenda recebida").wait_for()
        page.evaluate("document.fonts.ready"); ov = page.evaluate(OVERFLOW_JS)
        shot = f"{out}/{label}-buyer-recebido-{w}.png"; page.screenshot(path=shot, full_page=True)
        results.append({"profile": "buyer", "path": "/recebido", "width": w, "status": 200, "final_url": page.url.replace(base, ""),
                        "h_scroll": ov["scroll"], "overflow": ov["offenders"], "clipped": ov["clipped"], "errors": errors,
                        "hydration": any("hydrat" in e.lower() for e in errors), "shot": os.path.basename(shot)})
        ctx.close()
    browser.close()

summary = {"label": label, "rows": len(results),
           "non_200": [(r["profile"], r["path"], r["width"], r["status"]) for r in results if r["status"] != 200],
           "h_scroll": [(r["profile"], r["path"], r["width"], r["overflow"]) for r in results if r["h_scroll"] or r["overflow"]],
           "clipped": [(r["profile"], r["path"], r["width"], r["clipped"]) for r in results if r["clipped"]],
           # A 404 document reports its own status in the console: expected for the 404 contracts, not an error.
           "errors": [(r["profile"], r["path"], r["width"], r["errors"]) for r in results
                      if [e for e in r["errors"] if not (r["status"] == 404 and "status of 404" in e)]],
           "hydration": [(r["profile"], r["path"], r["width"]) for r in results if r["hydration"]]}
json.dump({"summary": summary, "rows": results}, open(f"{out}/{label}-matrix.json", "w"), indent=1, ensure_ascii=False)
print(json.dumps(summary, indent=1, ensure_ascii=False))
