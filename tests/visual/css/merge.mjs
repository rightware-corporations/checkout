// Conservative same-file CSS consolidation (cascade-preserving). Usage: node css_merge.mjs <in.css> <out.css>
// 1) within a rule, keep only the last occurrence of a property (unless an earlier one is !important);
// 2) for rules with identical selector list and identical @media context, move earlier declarations into the
//    LAST occurrence when no rule in between (any context) has the same specificity and sets a conflicting property;
//    declarations overridden by the final rule are dropped; 3) remove empty rules/at-rules; pretty-print.
import postcss from "postcss";  // locked transitive dependency of next (package-lock.json); dev tool only
import { fileURLToPath } from "node:url";
const REPO = fileURLToPath(new URL("../../..", import.meta.url));
import { readFileSync, writeFileSync } from "node:fs";
const [inp, out] = process.argv.slice(2);
const root = postcss.parse(readFileSync(inp, "utf8"));
const groups = { inset: ["top", "right", "bottom", "left"], "place-items": ["align-items", "justify-items"], "place-content": ["align-content", "justify-content"],
  "place-self": ["align-self", "justify-self"], gap: ["row-gap", "column-gap"], all: ["*"] };
const fam = p => p.replace(/^-(webkit|moz|ms)-/, "").split("-")[0];
const conflicts = (a, b) => { if (a === b || fam(a) === fam(b)) return true;
  for (const [k, v] of Object.entries(groups)) if ((a === k && (v.includes(b) || v[0] === "*")) || (b === k && (v.includes(a) || v[0] === "*"))) return true; return false; };
function specificity(sel) { // [ids, classes/attrs/pseudo-classes, types/pseudo-elements]
  let s = sel.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, "");
  const sp = [0, 0, 0];
  s = s.replace(/:(not|is|has)\(((?:[^()]|\([^()]*\))*)\)/g, (_, f, inner) => { const best = inner.split(",").map(specificity).sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]).pop(); sp[0] += best[0]; sp[1] += best[1]; sp[2] += best[2]; return " "; });
  sp[0] += (s.match(/#[\w-]+/g) || []).length;
  sp[1] += (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+(\([^)]*\))?/g) || []).length;
  sp[2] += (s.match(/::[\w-]+|(^|[\s>+~(])[a-zA-Z][\w-]*/g) || []).length;
  return sp; }
const key = sp => sp.join(",");
// Class co-occurrence on one element, from every className={...}/className="..." expression in src.
import { execSync } from "node:child_process";
const src = execSync("git ls-files 'src/**/*.js' 'src/*.js' | xargs cat", { cwd: REPO, maxBuffer: 1 << 26 }).toString();
const together = new Map(); const link = (a, b) => { (together.get(a) || together.set(a, new Set()).get(a)).add(b); };
for (const m of src.matchAll(/className=(?:"([^"]*)"|\{((?:[^{}]|\{[^{}]*\})*)\})/g)) {
  const cls = [...(m[1] ?? m[2]).matchAll(/[A-Za-z][\w-]*/g)].map(x => x[0]);
  for (const a of cls) for (const b of cls) link(a, b); }
const lastClasses = sel => { const parts = sel.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/); const last = parts[parts.length - 1].replace(/:(not|has|is|where)\((?:[^()]|\([^()]*\))*\)/g, "");
  return [...last.matchAll(/\.([\w-]+)/g)].map(x => x[1]); };
// Two selectors can match one element unless both end in classes that never share an element.
const lastType = sel => { const parts = sel.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/); const m2 = parts[parts.length - 1].match(/^([a-zA-Z][\w-]*)/); return m2 ? m2[1].toLowerCase() : null; };
// Verified JSX nesting (OX-VISUAL-MASTER-02): these component containers never nest, except topbar ⊃ context-panel.
const LEAF = ["ox-section-heading","ox-metric","ox-focus","ox-order-row","ox-context-panel","ox-topbar","ox-progress","ox-total-line","ox-stock-values","ox-orders-table","ox-state-list","ox-priority-item","ox-empty","ox-focus-meta","ox-metric-top"];
const NESTS = { "ox-topbar": ["ox-context-panel"], "ox-focus": ["ox-focus-meta"], "ox-metric": ["ox-metric-top"] };
const container = sel => { const parts = sel.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/); if (parts.length < 2) return null; const cls = parts[parts.length - 2].match(/\.([\w-]+)/g); return cls ? cls[cls.length - 1].slice(1) : null; };
const disjointContainers = (a, b) => { const x = container(a), y = container(b); if (!x || !y || x === y || !LEAF.includes(x) || !LEAF.includes(y)) return false; return !(NESTS[x]?.includes(y) || NESTS[y]?.includes(x)); };
const mayOverlap = (s1, s2) => { if (disjointContainers(s1, s2)) return false; { const ta = lastType(s1), tb = lastType(s2); if (ta && tb && ta !== tb) return false; } const a = lastClasses(s1), b = lastClasses(s2); if (!a.length || !b.length) return true;
  return a.some(x => b.some(y => x === y || together.get(x)?.has(y))); };
const ctxOf = r => { const p = []; let n = r.parent; while (n && n.type === "atrule") { p.unshift("@" + n.name + " " + n.params); n = n.parent; } return p.join(" "); };
// 0) split grouped selectors (a,b{X} ≡ a{X} b{X} at the same position)
root.walkRules(r => { if (r.parent.type === "atrule" && /keyframes/.test(r.parent.name)) return; if (r.selectors.length < 2) return;
  for (const sel of r.selectors) r.cloneBefore({ selector: sel.trim() }); r.remove(); });
const rules = []; root.walkRules(r => { if (r.parent.type === "atrule" && /keyframes/.test(r.parent.name)) return; rules.push(r); });
// 1) intra-rule duplicates
for (const r of rules) { const seen = new Map(); r.each(d => { if (d.type !== "decl") return; const prev = seen.get(d.prop); if (prev && !(prev.important && !d.important)) prev.remove(); seen.set(d.prop, d); }); }
// 2) cross-rule merge
const sig = r => ctxOf(r) + " | " + r.selectors.map(s => s.trim()).join(",");
const specs = r => new Set(r.selectors.map(s => key(specificity(s))));
let moved = 0, dropped = 0, kept = 0;
for (let j = rules.length - 1; j >= 0; j--) {
  const last = rules[j]; if (!last.parent) continue;
  for (let i = j - 1; i >= 0; i--) {
    const early = rules[i]; if (!early.parent || sig(early) !== sig(last)) continue;
    const mySpecs = specs(last);
    const between = rules.slice(i + 1, j).filter(r => r.parent && r.selectors.some(s2 => mySpecs.has(key(specificity(s2))) && last.selectors.some(s1 => mayOverlap(s1, s2))));
    const lastProps = new Set(last.nodes.filter(d => d.type === "decl").map(d => d.prop));
    const firstOwn = last.first;
    for (const d of early.nodes.filter(n => n.type === "decl")) {
      if (lastProps.has(d.prop) && !(d.important && !last.nodes.find(x => x.prop === d.prop).important)) { d.remove(); dropped++; continue; }
      const blocked = between.some(r => r.nodes.some(x => x.type === "decl" && conflicts(x.prop, d.prop)));
      if (blocked) { kept++; continue; }
      d.remove(); last.insertBefore(firstOwn, d); moved++;
    }
    if (!early.nodes.length) early.remove();
  }
}
root.walkAtRules(a => { if (a.nodes && !a.nodes.length) a.remove(); });
// 3) regroup adjacent rules (same parent) whose declarations are identical
const body = r => r.nodes.filter(d => d.type === "decl").map(d => d.prop + ":" + d.value + (d.important ? "!" : "")).join(";");
root.walk(c => { if (!c.nodes) return; let prev = null;
  for (const n of [...c.nodes]) { if (n.type !== "rule") { prev = null; continue; }
    if (prev && body(prev) === body(n) && body(n)) { prev.selectors = [...prev.selectors, ...n.selectors]; n.remove(); } else prev = n; } });
root.walkComments(c => { if (!c.next() || (c.next().type === "comment")) c.remove(); });
// Readable output: one declaration per line, two-space indentation per nesting level.
const NL = String.fromCharCode(10);
const depth = n => { let d = 0, p = n.parent; while (p && p.type !== "root") { d++; p = p.parent; } return d; };
root.walk(n => { const ind = "  ".repeat(depth(n));
  if (n.type === "decl") { n.raws.before = NL + ind; n.raws.between = ": "; }
  else if (n.type === "rule" || n.type === "atrule") { n.raws.before = (depth(n) ? NL : NL + NL) + ind; n.raws.between = " "; n.raws.after = NL + ind;
    if (n.type === "rule") { n.raws.semicolon = true; n.selector = n.selectors.map(x => x.trim()).join("," + NL + ind); }
    if (n.type === "atrule" && !n.nodes) n.raws.between = ""; }
  else if (n.type === "comment") n.raws.before = (depth(n) ? NL : NL + NL) + ind; });
root.raws.after = NL; if (root.first) root.first.raws.before = "";
writeFileSync(out, root.toString());
console.error(JSON.stringify({ moved, dropped, kept }));
