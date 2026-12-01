// Reorganise a layered CSS file by component while preserving every order-dependent pair.
// Usage: node css_organize.mjs <file> '<json section map: {"Section": ["class-prefix", ...]}>'
import postcss from "postcss";  // locked transitive dependency of next (package-lock.json); dev tool only
import { fileURLToPath } from "node:url";
const REPO = fileURLToPath(new URL("../../..", import.meta.url));
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const [file, mapJson] = process.argv.slice(2); const sections = JSON.parse(mapJson);
const src = execSync("git ls-files 'src/**/*.js' 'src/*.js' | xargs cat", { cwd: REPO, maxBuffer: 1 << 26 }).toString();
const together = new Map(); const link = (a, b) => { (together.get(a) || together.set(a, new Set()).get(a)).add(b); };
for (const m of src.matchAll(/className=(?:"([^"]*)"|\{((?:[^{}]|\{[^{}]*\})*)\})/g)) { const cls = [...(m[1] ?? m[2]).matchAll(/[A-Za-z][\w-]*/g)].map(x => x[0]); for (const a of cls) for (const b of cls) link(a, b); }
function specificity(sel) { let s = sel.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, ""); const sp = [0, 0, 0];
  s = s.replace(/:(not|is|has)\(((?:[^()]|\([^()]*\))*)\)/g, (_, f, inner) => { const best = inner.split(",").map(specificity).sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]).pop(); sp[0] += best[0]; sp[1] += best[1]; sp[2] += best[2]; return " "; });
  sp[0] += (s.match(/#[\w-]+/g) || []).length; sp[1] += (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+(\([^)]*\))?/g) || []).length; sp[2] += (s.match(/::[\w-]+|(^|[\s>+~(])[a-zA-Z][\w-]*/g) || []).length; return sp.join(","); }
const lastClasses = sel => { const parts = sel.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/); const last = parts[parts.length - 1].replace(/:(not|has|is|where)\((?:[^()]|\([^()]*\))*\)/g, ""); return [...last.matchAll(/\.([\w-]+)/g)].map(x => x[1]); };
const lastType = sel => { const parts = sel.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/); const m2 = parts[parts.length - 1].match(/^([a-zA-Z][\w-]*)/); return m2 ? m2[1].toLowerCase() : null; };
// Verified JSX nesting (OX-VISUAL-MASTER-02): these component containers never nest, except topbar ⊃ context-panel.
const LEAF = ["ox-section-heading","ox-metric","ox-focus","ox-order-row","ox-context-panel","ox-topbar","ox-progress","ox-total-line","ox-stock-values","ox-orders-table","ox-state-list","ox-priority-item","ox-empty","ox-focus-meta","ox-metric-top"];
const NESTS = { "ox-topbar": ["ox-context-panel"], "ox-focus": ["ox-focus-meta"], "ox-metric": ["ox-metric-top"] };
const container = sel => { const parts = sel.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/); if (parts.length < 2) return null; const cls = parts[parts.length - 2].match(/\.([\w-]+)/g); return cls ? cls[cls.length - 1].slice(1) : null; };
const disjointContainers = (a, b) => { const x = container(a), y = container(b); if (!x || !y || x === y || !LEAF.includes(x) || !LEAF.includes(y)) return false; return !(NESTS[x]?.includes(y) || NESTS[y]?.includes(x)); };
const mayOverlap = (a, b) => { if (disjointContainers(a, b)) return false; { const ta = lastType(a), tb = lastType(b); if (ta && tb && ta !== tb) return false; } const x = lastClasses(a), y = lastClasses(b); if (!x.length || !y.length) return true; return x.some(p => y.some(q => p === q || together.get(p)?.has(q))); };
const groups = { inset: ["top", "right", "bottom", "left"], "place-items": ["align-items", "justify-items"], "place-content": ["align-content", "justify-content"], gap: ["row-gap", "column-gap"] };
const fam = p => p.replace(/^-(webkit|moz|ms)-/, "").split("-")[0];
const conflicts = (a, b) => { if (a === b || fam(a) === fam(b) || a === "all" || b === "all") return true; for (const [k, v] of Object.entries(groups)) if ((a === k && v.includes(b)) || (b === k && v.includes(a))) return true; return false; };
const root = postcss.parse(readFileSync(file, "utf8"));
const layer = root.nodes.find(n => n.type === "atrule" && n.name === "layer" && n.nodes);
// Split grouped selectors first (a,b{X} ≡ a{X} b{X} at the same position) so each entry has one specificity.
layer.walkRules(r => { if (r.parent.type === "atrule" && /keyframes/.test(r.parent.name)) return; if (r.selectors.length < 2) return; for (const sel of r.selectors) r.cloneBefore({ selector: sel.trim() }); r.remove(); });
// Flatten to entries: {node (rule or atomic at-rule), ctx (media params or ""), sel, props}
const entries = [];
for (const n of layer.nodes) {
  if (n.type === "comment") continue;
  if (n.type === "rule") entries.push({ node: n, ctx: "", sel: n.selector, props: n.nodes.filter(d => d.type === "decl").map(d => d.prop) });
  else if (n.type === "atrule" && (n.name === "media" || n.name === "container")) for (const r of n.nodes) { if (r.type === "rule") entries.push({ node: r, ctx: n.name + "|" + n.params, sel: r.selector, props: r.nodes.filter(d => d.type === "decl").map(d => d.prop) }); }
  else if (n.type === "atrule" && n.name === "keyframes") entries.push({ node: n, ctx: "", keyframes: true, sel: "", props: [] });
  else entries.push({ node: n, ctx: "@" + n.name + " " + n.params, atomic: true, sel: "", props: ["all"] });
}
const sectionOf = e => { if (e.keyframes) return "Animações"; const text = e.atomic ? e.node.toString() : e.sel; const first = e.atomic ? (text.match(/\.([\w-]+)/g) || []).map(c => c.slice(1)) : [...lastClasses(text), ...(text.match(/\.([\w-]+)/g) || []).map(c => c.slice(1))];
  for (const c of first) for (const [name, prefixes] of Object.entries(sections)) if (prefixes.some(p => c === p || c.startsWith(p + "-") || c.startsWith(p))) return name; return "Elementos e utilitários"; };
const order = Object.keys(sections).concat("Elementos e utilitários", "Animações");
entries.forEach((e, i) => { e.i = i; e.section = sectionOf(e); e.rank = order.indexOf(e.section); e.spec = e.atomic ? "*" : specificity(e.sel); e.after = []; e.indeg = 0; });
let edges = 0;
for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) { const a = entries[i], b = entries[j];
  if (a.keyframes || b.keyframes) continue;
  const dependent = a.atomic || b.atomic || (a.spec === b.spec && mayOverlap(a.sel, b.sel) && a.props.some(p => b.props.some(q => conflicts(p, q))));
  if (dependent) { a.after.push(b); b.indeg++; edges++; } }
const ready = entries.filter(e => !e.indeg); const out = [];
while (ready.length) { ready.sort((x, y) => x.rank - y.rank || x.i - y.i); const e = ready.shift(); out.push(e); for (const b of e.after) if (!--b.indeg) ready.push(b); }
if (out.length !== entries.length) throw new Error("cycle");
// Emit
const newLayer = layer.clone({ nodes: [] }); let curSection = null, curMedia = null;
for (const e of out) {
  if (e.section !== curSection) { newLayer.append(postcss.comment({ text: e.section })); curSection = e.section; curMedia = null; }
  const node = e.node.clone();
  if (!e.ctx || e.atomic) { newLayer.append(node); curMedia = null; }
  else { const [name, params] = e.ctx.split("|"); if (!curMedia || curMedia.name !== name || curMedia.params !== params) { curMedia = postcss.atRule({ name, params }); newLayer.append(curMedia); } curMedia.append(node); }
}
layer.replaceWith(newLayer); writeFileSync(file, root.toString());
if (process.env.DIAG) { out.forEach((e, k) => { if (k && out[k - 1].rank > e.rank) { const blocker = out.slice(0, k).reverse().find(x => x.after.includes(e) && x.rank > e.rank) || out[k-1];
  console.log(`[${e.section}] ${e.ctx} ${e.sel}  forced after  [${blocker.section}] ${blocker.ctx} ${blocker.sel}`); } }); }
const moves = out.filter((e, k) => k && out[k - 1].i > e.i).length;
console.log(JSON.stringify({ entries: entries.length, orderEdges: edges, sections: [...new Set(out.map(e => e.section))].length, reordered: moves }));
