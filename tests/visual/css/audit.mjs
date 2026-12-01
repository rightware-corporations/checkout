// Read-only CSS audit: duplicate selectors per file/context, cross-file overlaps, class usage in src JS.
import postcss from "postcss";  // locked transitive dependency of next (package-lock.json); dev tool only
import { fileURLToPath } from "node:url";
const REPO = fileURLToPath(new URL("../../..", import.meta.url));
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
const files = process.argv.slice(2);
const js = execSync("git ls-files 'src/**/*.js' 'src/*.js' | xargs cat", { cwd: REPO, maxBuffer: 1 << 26 }).toString();
const report = {};
const all = new Map();
for (const f of files) {
  const root = postcss.parse(readFileSync(f, "utf8"));
  const seen = new Map(); let rules = 0, decls = 0; const classes = new Set();
  root.walkRules(r => {
    if (r.parent.type === "atrule" && /keyframes/.test(r.parent.name)) return;
    rules++; decls += r.nodes.filter(n => n.type === "decl").length;
    const ctx = r.parent.type === "atrule" ? "@" + r.parent.name + " " + r.parent.params : "";
    for (const sel of r.selectors) {
      const k = ctx + " | " + sel.trim(); seen.set(k, (seen.get(k) || 0) + 1);
      (all.get(sel.trim()) || all.set(sel.trim(), new Set()).get(sel.trim())).add(f.split("/").pop());
      for (const m of sel.matchAll(/\.([A-Za-z_][\w-]*)/g)) classes.add(m[1]);
    }
  });
  const dead = [...classes].filter(c => !js.includes(c)).sort();
  report[f] = { rules, decls, duplicateSelectors: [...seen].filter(([, n]) => n > 1).length, classes: classes.size, unusedClasses: dead };
}
for (const [f, r] of Object.entries(report)) console.log(f.replace(/.*checkout\//, ""), JSON.stringify({ rules: r.rules, decls: r.decls, dupSel: r.duplicateSelectors, classes: r.classes, unused: r.unusedClasses.length }), "\n   unused:", r.unusedClasses.join(" "));
console.log("selectors defined in >1 file:", [...all].filter(([, s]) => s.size > 1).length);
