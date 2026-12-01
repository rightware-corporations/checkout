"""Static accessibility probe over the visual harness routes (disposable demo DB).
Checks per page: squeezed text (long text in a <48px column), unlabeled form controls, unnamed buttons/links, images without alt, duplicate ids,
heading level skips, missing <main>/<h1>, and interactive targets smaller than 24x24 CSS px (WCAG 2.5.8).
Usage: a11y_probe.py <base_url> <demo.json> <out.json>"""
import json, os, sys
from playwright.sync_api import sync_playwright
base, demo_path, out = sys.argv[1:4]; d = json.load(open(demo_path))
slug, pid, ref = d["products"][0]["slug"], d["products"][0]["id"], d["refs"][0]
owner = ["/gestao", "/gestao/actividade", "/gestao/actividade/seguranca", "/gestao/checkouts", f"/gestao/checkouts/{slug}", "/gestao/checkouts/novo",
         "/gestao/clientes", "/gestao/cobrancas", "/gestao/definicoes", "/gestao/encomendas", f"/gestao/encomendas/{ref}", "/gestao/entregas", "/gestao/equipa",
         "/gestao/equipa/atendimento", "/gestao/equipa/correccoes", "/gestao/equipa/estafetas", "/gestao/equipa/financeiro", "/gestao/instancia",
         "/gestao/notificacoes", "/gestao/produtos", f"/gestao/produtos/{pid}", f"/gestao/produtos/{pid}/editar", "/gestao/produtos/novo", "/gestao/publicar",
         "/gestao/relatorios", "/gestao/stock", f"/gestao/stock/{pid}"]
cases = [("owner", p) for p in owner] + [("anon", p) for p in ["/", "/gestao", "/colaborador", f"/c/{slug}", f"/c/{d['paused_slug']}"]] + \
        [(m["role"], "/colaborador") for m in d["members"].values()]
JS = r"""() => { const r = {squeezed: [], unlabeled: [], unnamed: [], noalt: [], dupids: [], skips: [], small: [], h1: document.querySelectorAll('h1').length, main: document.querySelectorAll('main').length};
  const name = e => (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || e.value || (e.querySelector('img[alt]')||{}).alt || '').trim();
  for (const e of document.querySelectorAll('input:not([type=hidden]),select,textarea')) { const id = e.id; const lab = e.closest('label') || (id && document.querySelector(`label[for="${id}"]`)) || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby'); if (!lab) r.unlabeled.push(e.outerHTML.slice(0, 80)); }
  const shown = e => e.checkVisibility({contentVisibilityAuto: true, visibilityProperty: true});
  for (const e of document.querySelectorAll('button,a[href]')) if (shown(e) && !name(e)) r.unnamed.push(e.outerHTML.slice(0, 80));
  for (const e of document.querySelectorAll('img')) if (!e.hasAttribute('alt')) r.noalt.push(e.outerHTML.slice(0, 80));
  const ids = {}; for (const e of document.querySelectorAll('[id]')) ids[e.id] = (ids[e.id] || 0) + 1; r.dupids = Object.keys(ids).filter(k => ids[k] > 1);
  let prev = 0; for (const h of document.querySelectorAll('main h1,main h2,main h3,main h4')) { const l = +h.tagName[1]; if (prev && l > prev + 1) r.skips.push(h.tagName + ' ' + h.innerText.slice(0, 40)); prev = l; }
  for (const e of document.querySelectorAll('button,a[href],input:not([type=hidden]),select,summary')) { const b = e.getBoundingClientRect(); const inline = e.tagName === 'A' && getComputedStyle(e).display === 'inline'; const lab = e.closest('label'); const viaLabel = lab && lab.getBoundingClientRect().height >= 24;
    if (b.width && b.height && !inline && !viaLabel && (b.width < 24 || b.height < 24)) r.small.push(e.tagName + ' ' + name(e).slice(0, 30) + ` ${Math.round(b.width)}x${Math.round(b.height)}`); }
  for (const e of document.querySelectorAll('main a, main p, main h2, main h3, main strong, main span, main small, main td')) { const b = e.getBoundingClientRect();
    if (b.width > 0 && b.width < 48 && b.height > 120 && (e.innerText || '').length > 12) r.squeezed.push(e.tagName + ' ' + e.innerText.slice(0, 30).replace(/\n/g, ' ') + ` ${Math.round(b.width)}x${Math.round(b.height)}`); }
  return r; }"""
res = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ["CHROMIUM_PATH"], args=["--no-sandbox"])
    for role, path in cases:
        for w in (390, 1440):
            ctx = b.new_context(viewport={"width": w, "height": 900})
            if role == "owner": ctx.add_cookies([{"name": "seller", "value": d["owner"]["token"], "url": base}])
            elif role != "anon": ctx.add_cookies([{"name": "orderx_team", "value": next(m["token"] for m in d["members"].values() if m["role"] == role), "url": base}])
            pg = ctx.new_page(); pg.goto(base + path, wait_until="networkidle"); r = pg.evaluate(JS); ctx.close()
            issues = {k: v for k, v in r.items() if (v if isinstance(v, list) else (k == "h1" and v != 1) or (k == "main" and v != 1))}
            if issues: res[f"{role} {path} {w}"] = issues
    b.close()
json.dump(res, open(out, "w"), indent=1, ensure_ascii=False)
print(json.dumps({"pages_checked": len(cases) * 2, "pages_with_issues": len(res)}))
for k, v in res.items(): print(k, json.dumps(v, ensure_ascii=False)[:400])
