// Fails fast when the production runtime is unsafe. Run with the same
// environment as the service: `node scripts/preflight-production.mjs`.
import { accessSync, constants, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { detectAuthMode, authChecks, effectiveAuthMode } from "./preflight-auth.mjs";

const env = process.env;
const problems = [];
const check = (ok, message) => { if (!ok) problems.push(message); };

check(Number(process.versions.node.split(".")[0]) === 24, `Node 24 required, found ${process.versions.node}`);
try { await import("node:sqlite"); } catch { problems.push("node:sqlite unavailable"); }
check(env.NODE_ENV === "production", "NODE_ENV must be production (secure cookies, review disabled)");
check(!env.ORDERX_REVIEW || env.ORDERX_REVIEW === "0", "ORDERX_REVIEW must be unset or 0");
const db = env.CHECKOUT_DB || "";
check(isAbsolute(db), "CHECKOUT_DB must be an absolute path on a persistent local volume");
if (isAbsolute(db)) {
  check(!resolve(db).startsWith(resolve(process.cwd()) + "/"), "CHECKOUT_DB must live outside the release directory");
  const dir = dirname(db);
  try { mkdirSync(dir, { recursive: true, mode: 0o700 }); accessSync(dir, constants.W_OK); }
  catch { problems.push(`CHECKOUT_DB directory not writable: ${dir}`); }
  if (existsSync(dir)) check((statSync(dir).mode & 0o077) === 0, `CHECKOUT_DB directory should be mode 0700: ${dir}`);
}
const auth = detectAuthMode(isAbsolute(db) ? db : "");
const { problems: authProblems, warnings } = authChecks(env, auth);
problems.push(...authProblems);
check(!existsSync("public/maqueta") && !existsSync("public/manus-routes.json"), "review mock-ups must not be in public/");
check(existsSync(".next/BUILD_ID"), "run `npm run build` before starting");

for (const warning of warnings) console.warn("PREFLIGHT WARN " + warning);
if (problems.length) { console.error("PREFLIGHT FAIL\n- " + problems.join("\n- ")); process.exit(1); }
const stock = env.ORDERX_ENABLE_STOCK_MANAGEMENT === "1" ? "ENABLED (requires H-STOCK-01 approval)" : "off";
const collections = env.ORDERX_ENABLE_COLLECTIONS === "1" ? "ENABLED" : "off";
console.log(`PREFLIGHT PASS node=${process.versions.node} db=${db} auth=${effectiveAuthMode(env, auth)} stock_enrolment=${stock} collections=${collections}`);
