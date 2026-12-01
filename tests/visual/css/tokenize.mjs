// Replace colour literals that are EXACTLY equal to a token value by that token (zero visual change).
// White is mapped by role: text colour → --ox-onDarkText, backgrounds → --ox-surface. Usage: node tokenize.mjs <file.css>...
import postcss from "postcss";
import { readFileSync, writeFileSync } from "node:fs";
const tokens = Object.fromEntries([...readFileSync(new URL("../../../src/frontend/styles/tokens.css", import.meta.url), "utf8")
  .matchAll(/(--ox-[\w]+):\s*(#[0-9a-fA-F]{6})\b/g)].map(([, name, hex]) => [hex.toLowerCase(), name]));
const norm = h => { h = h.toLowerCase(); return h.length === 4 ? "#" + [...h.slice(1)].map(c => c + c).join("") : h; };
for (const file of process.argv.slice(2)) {
  const root = postcss.parse(readFileSync(file, "utf8")); let n = 0;
  root.walkDecls(d => {
    if (d.prop.startsWith("--")) return;
    d.value = d.value.replace(/#[0-9a-fA-F]{3,8}\b|\bwhite\b/g, lit => {
      const hex = lit === "white" ? "#ffffff" : norm(lit); if (hex.length !== 7) return lit;
      if (hex === "#ffffff") { if (d.prop === "color") { n++; return "var(--ox-onDarkText)"; } if (/^background/.test(d.prop)) { n++; return "var(--ox-surface)"; } return lit; }
      const t = tokens[hex]; if (!t || t === "--ox-onDarkText" || t === "--ox-surface") return lit; n++; return `var(${t})`;
    });
  });
  writeFileSync(file, root.toString()); console.log(file.split("/").pop(), "replaced:", n);
}
