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
OVERFLOW_JS = """() => { const w = document.documentElement.clientWidth; const bad = [];
  for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect();
    if (r.width && (r.right > w + 1) && getComputedStyle(el).position !== 'fixed') {
      let p = el.parentElement, clipped = false;
      while (p) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') { clipped = true; break; } p = p.parentElement; }
      if (!clipped) bad.push((el.tagName + '.' + (el.className || '')).slice(0, 80)); } }
  return {scroll: document.documentElement.scrollWidth > w + 1, offenders: [...new Set(bad)].slice(0, 6)}; }"""

ref0 = demo["refs"][0]
pid = demo["products"][0]["id"]
slug = demo["products"][0]["slug"]
owner_routes = ["/gestao", "/gestao/actividade", "/gestao/actividade/seguranca", "/gestao/checkouts", f"/gestao/checkouts/{slug}",
                "/gestao/checkouts/novo", "/gestao/clientes", "CUSTOMER", "/gestao/cobrancas", "/gestao/definicoes", "/gestao/encomendas",
                f"/gestao/encomendas/{ref0}", "/gestao/entregas", "/gestao/equipa", "/gestao/equipa/atendimento", "/gestao/equipa/correccoes",
                "/gestao/equipa/estafetas", "/gestao/equipa/financeiro", "/gestao/instancia", "/gestao/notificacoes", "/gestao/produtos",
                f"/gestao/produtos/{pid}", f"/gestao/produtos/{pid}/editar", "/gestao/produtos/novo", "/gestao/publicar", "/gestao/relatorios",
                "/gestao/stock", f"/gestao/stock/{pid}"]
public_routes = [("anon", "/"), ("anon", "/gestao"), ("anon", "/colaborador"), ("anon", f"/c/{slug}"), ("anon", f"/c/{demo['paused_slug']}"),
                 ("anon", "/c/naoexiste000000000"), ("anon", "/recebido")]
team = [(u, m) for u, m in demo["members"].items()]


def slugify(path):
    return re.sub(r"[^a-z0-9]+", "-", path.lower()).strip("-") or "root"


results = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])

    def visit(profile, cookie, path, width):
        ctx = browser.new_context(viewport={"width": width, "height": HEIGHTS[width]}, device_scale_factor=1)
        if cookie:
            ctx.add_cookies([{"name": cookie[0], "value": cookie[1], "url": base}])
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)[:200]))
        resp = page.goto(base + path, wait_until="networkidle")
        page.evaluate("document.fonts.ready")
        ov = page.evaluate(OVERFLOW_JS)
        shot = f"{out}/{label}-{profile}-{slugify(path)}-{width}.png"
        page.screenshot(path=shot, full_page=True)
        row = {"profile": profile, "path": path, "width": width, "status": resp.status if resp else None, "final_url": page.url.replace(base, ""),
               "h_scroll": ov["scroll"], "overflow": ov["offenders"], "errors": errors,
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
    for profile, path in public_routes:
        for w in WIDTHS:
            visit(profile, None, path, w)
    for user, m in team:
        for w in WIDTHS:
            visit(m["role"], ("orderx_team", m["token"]), "/colaborador", w)
    browser.close()

summary = {"label": label, "rows": len(results),
           "non_200": [(r["profile"], r["path"], r["width"], r["status"]) for r in results if r["status"] != 200],
           "h_scroll": [(r["profile"], r["path"], r["width"], r["overflow"]) for r in results if r["h_scroll"]],
           "errors": [(r["profile"], r["path"], r["width"], r["errors"]) for r in results if r["errors"]],
           "hydration": [(r["profile"], r["path"], r["width"]) for r in results if r["hydration"]]}
json.dump({"summary": summary, "rows": results}, open(f"{out}/{label}-matrix.json", "w"), indent=1, ensure_ascii=False)
print(json.dumps(summary, indent=1, ensure_ascii=False))
