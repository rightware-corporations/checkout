"""Compare computed styles element-by-element between two servers for the same page/session.
Usage: style_diff.py <baseA> <baseB> <demo.json> <role:owner|anon|team-role> <path> <width>"""
import json, os, sys
from playwright.sync_api import sync_playwright
A, B, demo_path, role, path, width = sys.argv[1:7]; demo = json.load(open(demo_path)); width = int(width)
PROPS = ["display","position","width","height","margin-top","margin-right","margin-bottom","margin-left","padding-top","padding-right","padding-bottom","padding-left",
 "font-size","font-weight","line-height","letter-spacing","color","background-color","background-image","border-top-width","border-top-color","border-left-width","border-radius",
 "box-shadow","justify-content","align-items","gap","grid-template-columns","flex-wrap","max-width","min-height","text-align","white-space","outline-style","text-decoration-line","opacity"]
JS = "(props) => [...document.querySelectorAll('body *')].map((e,i) => { const c = getComputedStyle(e); return [i, e.tagName + (e.className && typeof e.className==='string' ? '.'+e.className.trim().split(/\\s+/).join('.') : '') + ' ' + (e.innerText||'').trim().slice(0,30).replace(/\\n/g,' '), props.map(p => c.getPropertyValue(p))]; })"
def dump(base):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ["CHROMIUM_PATH"], args=["--no-sandbox"]); ctx = b.new_context(viewport={"width": width, "height": 900})
        if role == "owner": ctx.add_cookies([{"name": "seller", "value": demo["owner"]["token"], "url": base}])
        elif role != "anon": ctx.add_cookies([{"name": "orderx_team", "value": next(m["token"] for m in demo["members"].values() if m["role"] == role), "url": base}])
        pg = ctx.new_page(); pg.goto(base + path, wait_until="networkidle"); r = pg.evaluate(JS, PROPS); b.close(); return r
a, b = dump(A), dump(B)
if len(a) != len(b): print("element count differs", len(a), len(b))
for (i, na, va), (_, nb, vb) in zip(a, b):
    d = [(PROPS[k], va[k], vb[k]) for k in range(len(PROPS)) if va[k] != vb[k]]
    if d: print(na[:90], "|", d)
