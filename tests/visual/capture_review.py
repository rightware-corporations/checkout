"""Capture the private review routes (development only, ORDERX_REVIEW=1) for before/after CSS comparison.
Crawls links under /gestao/revisao from the index (bounded). Usage: capture_review.py <base_url> <demo.json> <out_dir> <label> (owner session required by the review guard)"""
import json
import os
import re
import sys
from playwright.sync_api import sync_playwright

base, demo_path, out, label = sys.argv[1:5]
token = json.load(open(demo_path))["owner"]["token"]
os.makedirs(out, exist_ok=True)
slug = lambda p: re.sub(r"[^a-z0-9]+", "-", p.lower()).strip("-")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_cookies([{"name": "seller", "value": token, "url": base}]); pg = ctx.new_page()
    queue, seen = ["/gestao/revisao"], []
    while queue and len(seen) < 70:
        path = queue.pop(0)
        if path in seen: continue
        seen.append(path); pg.goto(base + path, wait_until="networkidle")
        if pg.url.replace(base, "") != path and pg.url.replace(base, "") not in seen: queue.insert(0, pg.url.replace(base, ""))
        for href in pg.eval_on_selector_all("a[href^='/gestao/revisao']", "as => as.map(a => a.getAttribute('href'))"):
            href = href.split("#")[0]
            if href not in seen and href not in queue and "?" not in href: queue.append(href)
    rows = []
    for w in (390, 1440):
        pg.set_viewport_size({"width": w, "height": 900})
        for path in seen:
            r = pg.goto(base + path, wait_until="networkidle"); pg.evaluate("document.fonts.ready")
            pg.screenshot(path=f"{out}/{label}-{slug(path)}-{w}.png", full_page=True); rows.append((path, w, r.status))
    b.close()
print(json.dumps({"pages": len(seen), "shots": len(rows), "non_200": [r for r in rows if r[2] != 200]}))
