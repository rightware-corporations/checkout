"""Before/after visual comparison of two capture directories (same harness, same disposable DB copy).
Files are matched by name without the run label prefix. Reports changed-pixel ratio and size changes.
Usage: pixel_diff.py <before_dir> <before_label> <after_dir> <after_label> [diff_out_dir] [--tolerance N]"""
import json
import os
import sys
from PIL import Image, ImageChops

args = [a for a in sys.argv[1:] if not a.startswith("--")]
tol = int(sys.argv[sys.argv.index("--tolerance") + 1]) if "--tolerance" in sys.argv else 8
if "--tolerance" in sys.argv:
    args.remove(sys.argv[sys.argv.index("--tolerance") + 1])
bdir, blabel, adir, alabel = args[:4]
out = args[4] if len(args) > 4 else None
if out:
    os.makedirs(out, exist_ok=True)
strip = lambda name, label: name[len(label) + 1:] if name.startswith(label + "-") else None
before = {strip(f, blabel): f for f in os.listdir(bdir) if f.endswith(".png") and strip(f, blabel)}
after = {strip(f, alabel): f for f in os.listdir(adir) if f.endswith(".png") and strip(f, alabel)}
rows = []
for key in sorted(set(before) | set(after)):
    if key not in before or key not in after:
        rows.append({"shot": key, "status": "missing-before" if key not in before else "missing-after"}); continue
    a = Image.open(os.path.join(bdir, before[key])).convert("RGB"); b = Image.open(os.path.join(adir, after[key])).convert("RGB")
    if a.size != b.size:
        rows.append({"shot": key, "status": "size", "before": a.size, "after": b.size}); continue
    d = ImageChops.difference(a, b).convert("L").point(lambda v: 255 if v > tol else 0)
    changed = d.histogram()[255] / (a.size[0] * a.size[1])
    if changed:
        rows.append({"shot": key, "status": "pixels", "changed": round(changed, 5), "bbox": d.getbbox()})
        if out:
            Image.composite(Image.new("RGB", a.size, (255, 0, 64)), b, d).save(os.path.join(out, key))
summary = {"compared": len(set(before) & set(after)), "identical": len(set(before) & set(after)) - len([r for r in rows if r["status"] in ("pixels", "size")]),
           "differences": rows}
print(json.dumps(summary, indent=1))
