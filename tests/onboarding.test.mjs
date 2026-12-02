// RC03 — administrator identity, merchant enrollment, approval and activation (disposable DBs).
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import * as ob from "../src/backend/onboarding/repository.mjs";
import { authenticate, sessionValid, configureOwner } from "../src/backend/identity/repository.mjs";
import { inviteMember } from "../src/backend/team/repository.mjs";
import { createProduct } from "../src/backend/catalog/repository.mjs";
import { PREEXISTING_DATA_TABLES, preexistingData } from "../src/backend/onboarding/preexisting.mjs";
import { endBrowserIdentities, IDENTITY_COOKIES } from "../src/backend/identity/browser-identity.mjs";
import { detectAuthMode, authChecks, effectiveAuthMode } from "../scripts/preflight-auth.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const backend = join(root, "src/backend");
const ADMIN = { username: "rightware.admin", password: "Adm1n-forte-e-unica-9f3k" };
const NOENV = {};
const sample = (n = "") => ({ shopName: "Loja Teste" + n, contactName: "Maria Teste", phone: "84 123 4567", email: `maria${n}@exemplo.co.mz`, username: "maria.loja" + n });
const pw = "palavra-passe-do-comerciante-1";

// Real application schema: same exec block and ensure* order as src/backend/persistence/sqlite.js.
const sqliteSrc = readFileSync(join(backend, "persistence/sqlite.js"), "utf8");
const imports = Object.fromEntries([...sqliteSrc.matchAll(/import \{([^}]+)\} from "([^"]+)"/g)].flatMap(([, n, f]) => n.split(",").map(x => [x.trim(), f])));
const ensureOrder = [...sqliteSrc.matchAll(/^\s+(ensure\w+)\(conn\);/gm)].map(m => m[1]);
async function database(t) {
  const d = mkdtempSync(join(tmpdir(), "rc03-")); t.after(() => rmSync(d, { recursive: true, force: true }));
  const path = join(d, "checkout.sqlite"), conn = new DatabaseSync(path);
  conn.exec(sqliteSrc.match(/conn\.exec\(`([\s\S]*?)`\);/)[1]);
  for (const name of ensureOrder) (await import(pathToFileURL(join(backend, "persistence", imports[name])).href))[name](conn);
  t.after(() => { try { conn.close(); } catch {} });
  return { conn, path, dir: d };
}
const adminLogin = conn => { assert.equal(ob.configureAdmin(conn, ADMIN), "ok"); const r = ob.authenticateAdmin(conn, ADMIN); assert.equal(r.status, "ok"); return r.token; };
const pendingId = (conn, username = "maria.loja") => conn.prepare("SELECT id FROM merchant_applications WHERE username=?").get(username).id;
function approved(conn, opts = {}) {
  const token = adminLogin(conn);
  assert.equal(ob.registerApplication(conn, sample(), { env: NOENV }), "received");
  const r = ob.decideApplication(conn, { token, id: pendingId(conn), decision: "approve", env: NOENV, ...opts });
  assert.equal(r.status, "approved");
  return { token, code: r.code };
}

test("Schema: real application schema includes onboarding tables; ensure is idempotent", async t => {
  const { conn } = await database(t);
  ob.ensureOnboarding(conn); ob.ensureOnboarding(conn);
  for (const table of ["admin_identity", "admin_sessions", "admin_attempts", "admin_events", "merchant_applications", "onboarding_limits"])
    assert.ok(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table), table);
  assert.ok(ensureOrder.includes("ensureOnboarding"));
});

test("Registration: validation, canonical values, duplicates and closed installations reveal nothing", async t => {
  const { conn } = await database(t);
  for (const bad of [{}, { ...sample(), email: "x" }, { ...sample(), phone: "123" }, { ...sample(), username: "A" }, { ...sample(), shopName: "<b>" }, { ...sample(), contactName: "x".repeat(121) }])
    assert.equal(ob.registerApplication(conn, bad, { env: NOENV }), "invalid");
  assert.equal(ob.registerApplication(conn, { ...sample(), username: "  Maria.Loja " }, { env: NOENV }), "received");
  const row = conn.prepare("SELECT * FROM merchant_applications").get();
  assert.equal(row.username, "maria.loja"); assert.equal(row.phone, "+258841234567"); assert.equal(row.status, "pending"); assert.equal(row.code_digest, null);
  assert.equal(ob.registerApplication(conn, sample(), { env: NOENV }), "received", "duplicate username");
  assert.equal(ob.registerApplication(conn, { ...sample("x"), email: sample().email }, { env: NOENV }), "received", "duplicate email");
  assert.equal(conn.prepare("SELECT count(*) n FROM merchant_applications").get().n, 1);
  // Legacy installation (shared secret) and installations with commerce or an owner are closed.
  assert.equal(ob.registerApplication(conn, sample(2), { env: { SELLER_PASSWORD: "legado-com-segredo-longo-123" } }), "received");
  conn.exec("INSERT INTO links(slug,title,price,delivery,max_qty,image,bairro) VALUES ('abc','P',100,0,1,'',0)");
  assert.equal(ob.registerApplication(conn, sample(3), { env: NOENV }), "received");
  conn.exec("DELETE FROM links");
  assert.equal(configureOwner(conn, { username: "dona.antiga", password: "senha-muito-longa-1234" }), "ok");
  assert.equal(ob.registerApplication(conn, sample(4), { env: NOENV }), "received");
  assert.equal(conn.prepare("SELECT count(*) n FROM merchant_applications").get().n, 1, "closed installations store nothing");
});

test("Registration: submission rate and outstanding queue are bounded", async t => {
  const { conn } = await database(t);
  const now = 1_800_000_000_000;
  for (let i = 0; i < ob.SUBMISSION_LIMIT; i++) assert.equal(ob.registerApplication(conn, sample(i), { env: NOENV, now }), "received");
  assert.equal(ob.registerApplication(conn, sample("late"), { env: NOENV, now: now + 1000 }), "unavailable");
  assert.equal(ob.registerApplication(conn, sample("next"), { env: NOENV, now: now + ob.SUBMISSION_WINDOW_MS }), "received");
  conn.exec("DELETE FROM onboarding_limits");
  for (let i = 0; conn.prepare("SELECT count(*) n FROM merchant_applications WHERE status='pending'").get().n < ob.MAX_PENDING; i++) {
    conn.exec("DELETE FROM onboarding_limits"); ob.registerApplication(conn, sample("q" + i), { env: NOENV, now });
  }
  conn.exec("DELETE FROM onboarding_limits");
  assert.equal(ob.registerApplication(conn, sample("over"), { env: NOENV, now }), "unavailable");
});

test("Administrator: offline provisioning, uniform failures, throttle, fail closed without admin", async t => {
  const { conn } = await database(t);
  assert.equal(ob.authenticateAdmin(conn, ADMIN).status, "invalid", "no administrator provisioned: fail closed");
  for (const bad of [{ username: "x", password: ADMIN.password }, { username: "ok.admin", password: "curta" }, { username: "ok.admin", password: "change-this-password-now" }])
    assert.equal(ob.configureAdmin(conn, bad), "invalid");
  assert.equal(ob.configureAdmin(conn, ADMIN), "ok");
  assert.equal(ob.configureAdmin(conn, { username: "outro.admin", password: ADMIN.password }), "conflict", "single administrator");
  assert.equal(ob.authenticateAdmin(conn, { ...ADMIN, password: "errada-mas-longa-123" }).status, "invalid");
  assert.equal(ob.authenticateAdmin(conn, { username: "desconhecido", password: ADMIN.password }).status, "invalid");
  const ok = ob.authenticateAdmin(conn, { username: " RightWare.Admin ", password: ADMIN.password });
  assert.equal(ok.status, "ok"); assert.match(ok.token, /^[0-9a-f]{64}$/);
  const now = Date.now();
  for (let i = 0; i < ob.ATTEMPT_LIMIT; i++) assert.equal(ob.authenticateAdmin(conn, { ...ADMIN, password: "errada-mas-longa-" + i, now }).status, "invalid");
  assert.equal(ob.authenticateAdmin(conn, { ...ADMIN, now: now + 1000 }).status, "limited", "locked even with the right password");
  assert.equal(ob.authenticateAdmin(conn, { ...ADMIN, now: now + ob.ATTEMPT_WINDOW_MS + 1 }).status, "ok", "lock expires");
  const events = conn.prepare("SELECT subject,action FROM admin_events").all();
  assert.ok(events.some(e => e.action === "locked"));
  assert.ok(events.every(e => !JSON.stringify(e).includes("errada")), "no raw input in audit");
});

test("Sessions: expiry, logout, rotation, and no owner/admin interchange", async t => {
  const { conn } = await database(t);
  const token = adminLogin(conn), now = Date.now();
  assert.deepEqual(ob.adminPrincipal(conn, token, now), { username: ADMIN.username });
  assert.equal(ob.adminPrincipal(conn, token, now + ob.ADMIN_SESSION_MS + 1), null, "expired");
  assert.equal(sessionValid(conn, token), false, "admin token is not an owner session");
  assert.equal(configureOwner(conn, { username: "dona.loja", password: "senha-muito-longa-1234" }), "ok");
  const owner = authenticate(conn, { username: "dona.loja", password: "senha-muito-longa-1234" });
  assert.equal(owner.status, "ok");
  assert.equal(ob.adminPrincipal(conn, owner.token), null, "owner token is not an admin session");
  assert.equal(ob.adminDashboard(conn, owner.token), null);
  ob.revokeAdminSession(conn, token);
  assert.equal(ob.adminPrincipal(conn, token), null, "logout revokes");
  const again = ob.authenticateAdmin(conn, ADMIN).token;
  assert.equal(ob.configureAdmin(conn, { ...ADMIN, password: "Nova-senha-adm-forte-77z", rotate: true }), "ok");
  assert.equal(ob.adminPrincipal(conn, again), null, "rotation revokes every admin session");
  assert.equal(ob.configureAdmin(conn, { username: "dona.loja", password: ADMIN.password }), "conflict");
});

test("Decisions: authorised on every call, single valid invitation, replay and forged ids refused", async t => {
  const { conn } = await database(t);
  const token = adminLogin(conn);
  ob.registerApplication(conn, sample(), { env: NOENV }); ob.registerApplication(conn, sample(2), { env: NOENV });
  const a = pendingId(conn), b = pendingId(conn, "maria.loja2");
  assert.deepEqual(ob.decideApplication(conn, { token: undefined, id: a, decision: "approve", env: NOENV }), { status: "forbidden" });
  assert.deepEqual(ob.decideApplication(conn, { token: "f".repeat(64), id: a, decision: "approve", env: NOENV }), { status: "forbidden" });
  assert.deepEqual(ob.decideApplication(conn, { token, id: "0".repeat(32), decision: "approve", env: NOENV }), { status: "conflict" });
  assert.deepEqual(ob.decideApplication(conn, { token, id: a, decision: "delete", env: NOENV }), { status: "conflict" });
  const r = ob.decideApplication(conn, { token, id: a, decision: "approve", env: NOENV });
  assert.equal(r.status, "approved"); assert.match(r.code, /^[0-9a-f]{64}$/);
  const row = conn.prepare("SELECT * FROM merchant_applications WHERE id=?").get(a);
  assert.notEqual(row.code_digest, r.code); assert.ok(row.code_expires - row.decided <= 24 * 3600 * 1000);
  assert.deepEqual(ob.decideApplication(conn, { token, id: a, decision: "approve", env: NOENV }), { status: "conflict" }, "replay");
  assert.deepEqual(ob.decideApplication(conn, { token, id: b, decision: "approve", env: NOENV }), { status: "conflict" }, "second valid invitation");
  assert.deepEqual(ob.decideApplication(conn, { token, id: b, decision: "reject", env: NOENV }), { status: "rejected" });
  assert.deepEqual(ob.decideApplication(conn, { token, id: b, decision: "reject", env: NOENV }), { status: "conflict" });
  const dump = JSON.stringify(conn.prepare("SELECT * FROM merchant_applications").all()) + JSON.stringify(conn.prepare("SELECT * FROM admin_events").all());
  assert.ok(!dump.includes(r.code), "activation code never stored in clear");
});

test("Expiry: an expired invitation cannot activate and frees the next approval (controlled reissue)", async t => {
  const { conn } = await database(t);
  const { code } = approved(conn);
  const later = Date.now() + ob.INVITE_MS + 1;
  assert.equal(ob.activateMerchant(conn, { username: "maria.loja", code, password: pw, passwordConfirm: pw, now: later, env: NOENV }).status, "invalid");
  const viewer = ob.authenticateAdmin(conn, { ...ADMIN, now: later }).token;
  assert.equal(ob.adminDashboard(conn, viewer, later).applications[0].status, "expired");
  assert.equal(ob.registerApplication(conn, sample(), { env: NOENV, now: later }), "received");
  const id = conn.prepare("SELECT id FROM merchant_applications WHERE status='pending'").get().id;
  assert.equal(ob.decideApplication(conn, { token: viewer, id, decision: "approve", now: later, env: NOENV }).status, "approved");
});

test("Activation: atomic owner creation, settings initialised, single use, mismatches refused", async t => {
  const { conn } = await database(t);
  const { code, token } = approved(conn);
  for (const bad of [
    { username: "outra.pessoa", code, password: pw, passwordConfirm: pw },
    { username: "maria.loja", code: "0".repeat(64), password: pw, passwordConfirm: pw },
    { username: "maria.loja", code, password: pw, passwordConfirm: pw + "x" },
    { username: "maria.loja", code, password: "curta", passwordConfirm: "curta" },
    { username: "maria.loja", code: code.toUpperCase(), password: pw, passwordConfirm: pw },
  ]) assert.equal(ob.activateMerchant(conn, { ...bad, env: NOENV }).status, "invalid", JSON.stringify(Object.keys(bad)));
  assert.equal(ob.activateMerchant(conn, { username: "Maria.Loja", code, password: pw, passwordConfirm: pw, env: NOENV }).status, "ok");
  assert.equal(conn.prepare("SELECT username FROM identity_owner WHERE id=1").get().username, "maria.loja");
  const s = conn.prepare("SELECT name,phone,email,revision FROM store_settings WHERE id=1").get();
  assert.deepEqual({ ...s }, { name: "Loja Teste", phone: "+258841234567", email: "maria@exemplo.co.mz", revision: 1 });
  assert.equal(conn.prepare("SELECT count(*) n FROM sessions").get().n, 0, "no legacy session after activation");
  assert.equal(authenticate(conn, { username: "maria.loja", password: pw }).status, "ok", "merchant signs in with the chosen password");
  assert.equal(ob.activateMerchant(conn, { username: "maria.loja", code, password: pw, passwordConfirm: pw, env: NOENV }).status, "invalid", "single use");
  const app = conn.prepare("SELECT status,code_digest FROM merchant_applications").get();
  assert.deepEqual({ ...app }, { status: "activated", code_digest: null });
  assert.equal(ob.adminDashboard(conn, token).ownerConfigured, true);
  ob.registerApplication(conn, sample(9), { env: NOENV });
  assert.equal(conn.prepare("SELECT count(*) n FROM merchant_applications").get().n, 1, "enrollment closed after activation");
});

test("Activation: never overwrites an existing owner or store settings; clashes refused", async t => {
  const { conn } = await database(t);
  const { code } = approved(conn);
  conn.exec("INSERT INTO store_settings(id,revision,name,phone,email,notification_filter) VALUES (1,3,'Loja Existente','','','all')");
  assert.equal(ob.activateMerchant(conn, { username: "maria.loja", code, password: pw, passwordConfirm: pw, env: NOENV }).status, "invalid", "existing store settings = preexisting installation");
  assert.deepEqual({ ...conn.prepare("SELECT name,revision FROM store_settings").get() }, { name: "Loja Existente", revision: 3 }, "settings not overwritten");
  assert.equal(conn.prepare("SELECT count(*) n FROM identity_owner").get().n, 0);
  const other = await database(t);
  const second = approved(other.conn);
  assert.equal(configureOwner(other.conn, { username: "dona.antiga", password: "senha-muito-longa-1234" }), "ok");
  assert.equal(ob.activateMerchant(other.conn, { username: "maria.loja", code: second.code, password: pw, passwordConfirm: pw, env: NOENV }).status, "invalid", "existing owner untouched");
  assert.equal(other.conn.prepare("SELECT username FROM identity_owner").get().username, "dona.antiga");
  assert.equal(authenticate(other.conn, { username: "dona.antiga", password: "senha-muito-longa-1234" }).status, "ok", "existing owner still signs in");
  const legacy = await database(t);
  const third = approved(legacy.conn);
  assert.equal(ob.activateMerchant(legacy.conn, { username: "maria.loja", code: third.code, password: pw, passwordConfirm: pw, env: { SELLER_PASSWORD: "legado-com-segredo-longo-123" } }).status, "invalid", "legacy installation closed");
});

test("Activation: throttled per subject; a stranger cannot lock out the approved merchant", async t => {
  const { conn } = await database(t);
  const { code } = approved(conn);
  const now = Date.now();
  for (let i = 0; i < ob.ATTEMPT_LIMIT; i++) ob.activateMerchant(conn, { username: "estranho" + i, code: "1".repeat(64), password: pw, passwordConfirm: pw, now, env: NOENV });
  assert.equal(ob.activateMerchant(conn, { username: "estranho", code: "1".repeat(64), password: pw, passwordConfirm: pw, now, env: NOENV }).status, "limited");
  for (let i = 0; i < ob.ATTEMPT_LIMIT; i++) ob.activateMerchant(conn, { username: "maria.loja", code: "2".repeat(64), password: pw, passwordConfirm: pw, now, env: NOENV });
  assert.equal(ob.activateMerchant(conn, { username: "maria.loja", code, password: pw, passwordConfirm: pw, now, env: NOENV }).status, "limited");
  assert.equal(ob.activateMerchant(conn, { username: "maria.loja", code, password: pw, passwordConfirm: pw, now: now + ob.ATTEMPT_WINDOW_MS + 1, env: NOENV }).status, "ok");
});

test("Team and admin usernames cannot become the owner", async t => {
  const { conn } = await database(t);
  const token = adminLogin(conn);
  ob.registerApplication(conn, { ...sample(), username: ADMIN.username }, { env: NOENV });
  const r = ob.decideApplication(conn, { token, id: pendingId(conn, ADMIN.username), decision: "approve", env: NOENV });
  assert.equal(ob.activateMerchant(conn, { username: ADMIN.username, code: r.code, password: pw, passwordConfirm: pw, env: NOENV }).status, "invalid");
  assert.equal(conn.prepare("SELECT count(*) n FROM identity_owner").get().n, 0);
});

test("Concurrency: parallel approvals give one invitation; parallel activations give one owner", async t => {
  const { path, conn } = await database(t);
  const token = adminLogin(conn);
  for (let i = 0; i < 6; i++) ob.registerApplication(conn, sample(i), { env: NOENV });
  const ids = conn.prepare("SELECT id FROM merchant_applications").all().map(r => r.id);
  const worker = join(root, "tests", "onboarding_race_worker.mjs");
  const run = (args) => new Promise((resolve, reject) => {
    import("node:child_process").then(({ execFile }) => execFile(process.execPath, [worker, path, ...args], { env: {} }, (e, out) => e ? reject(e) : resolve(out.trim())));
  });
  const decisions = await Promise.all(ids.map(id => run(["approve", token, id])));
  assert.equal(decisions.filter(d => d === "approved").length, 1, decisions.join());
  const code = decisions.find(d => d === "approved") && conn.prepare("SELECT id,username FROM merchant_applications WHERE status='approved'").get();
  assert.ok(code);
  // Use a fresh approval code issued through the worker so the parent knows it.
  conn.exec("UPDATE merchant_applications SET status='rejected',code_digest=NULL,code_expires=NULL WHERE status='approved'");
  const fresh = ob.decideApplication(conn, { token, id: conn.prepare("SELECT id FROM merchant_applications WHERE status='pending' LIMIT 1").get().id, decision: "approve", env: NOENV });
  const user = conn.prepare("SELECT username FROM merchant_applications WHERE status='approved'").get().username;
  const outcomes = await Promise.all(Array.from({ length: 5 }, () => run(["activate", user, fresh.code, pw])));
  assert.equal(outcomes.filter(o => o === "ok").length, 1, outcomes.join());
  assert.equal(conn.prepare("SELECT count(*) n FROM identity_owner").get().n, 1);
});

test("Dashboard: null when unauthorised; bounded, pending first, plain objects without secrets", async t => {
  const { conn } = await database(t);
  assert.equal(ob.adminDashboard(conn, undefined), null);
  const token = adminLogin(conn);
  const now = Date.now();
  for (let i = 0; i < 120; i++) { conn.exec("DELETE FROM onboarding_limits"); ob.registerApplication(conn, sample(i), { env: NOENV, now: now + i }); }
  const first = conn.prepare("SELECT id FROM merchant_applications ORDER BY created LIMIT 1").get().id;
  ob.decideApplication(conn, { token, id: first, decision: "reject", env: NOENV });
  const view = ob.adminDashboard(conn, token);
  assert.equal(view.username, ADMIN.username); assert.equal(view.ownerConfigured, false);
  assert.equal(view.applications.length, 100);
  const statuses = view.applications.map(a => a.status);
  assert.equal(statuses.filter(s => s === "pending").length, 99, "queue bounded to 100 pending, one rejected");
  assert.equal(statuses.lastIndexOf("pending") < statuses.indexOf("rejected"), true, "pending first");
  const keys = ["id", "shopName", "contactName", "phone", "email", "username", "status", "createdAt", "expiresAt"];
  for (const a of view.applications) { assert.deepEqual(Object.keys(a), keys); assert.equal(Object.getPrototypeOf(a), Object.prototype); }
  assert.doesNotThrow(() => structuredClone(view));
  assert.ok(!/digest|hash|salt|token/.test(JSON.stringify(view)));
});

test("Bootstrap script and preflight: enrollment mode requires the administrator and forbids legacy fallback", async t => {
  const d = mkdtempSync(join(tmpdir(), "rc03-boot-")); t.after(() => rmSync(d, { recursive: true, force: true }));
  const path = join(d, "vol", "checkout.sqlite");
  // Fresh volume, no database yet, no SELLER_PASSWORD: enrollment, fails until the admin exists.
  let auth = detectAuthMode(path);
  assert.equal(effectiveAuthMode({}, auth), "enrollment");
  assert.equal(authChecks({}, auth).problems.length, 1);
  const script = join(root, "scripts", "configure-admin.mjs");
  const env = { PATH: process.env.PATH, CHECKOUT_DB: path, ORDERX_ADMIN_USERNAME: ADMIN.username, ORDERX_ADMIN_PASSWORD: ADMIN.password };
  const out = execFileSync(process.execPath, [script, "create"], { env, cwd: root }).toString();
  assert.match(out, /Administrator configuration: ok/); assert.ok(!out.includes(ADMIN.password));
  assert.throws(() => execFileSync(process.execPath, [script, "create"], { env, cwd: root, stdio: "pipe" }), "second create refused");
  assert.throws(() => execFileSync(process.execPath, [script, "create"], { env: { ...env, CHECKOUT_DB: "relative.sqlite" }, cwd: root, stdio: "pipe" }));
  auth = detectAuthMode(path);
  assert.equal(auth.admin, "configured");
  assert.deepEqual(authChecks({}, auth), { problems: [], warnings: [] });
  // The legacy secret switches back to the legacy rules (never silently both).
  assert.equal(effectiveAuthMode({ SELLER_PASSWORD: "x" }, auth), "legacy");
  // Commercial records without an owner: enrollment must not open.
  const conn = new DatabaseSync(path);
  conn.exec("CREATE TABLE IF NOT EXISTS links(slug TEXT PRIMARY KEY, title TEXT, price INTEGER, delivery INTEGER, max_qty INTEGER, image TEXT, bairro INTEGER); INSERT INTO links VALUES ('s','t',1,0,1,'',0)");
  conn.close();
  assert.equal(authChecks({}, detectAuthMode(path)).problems.length, 1);
});

// ---------------- RC03-A01: preexisting installations (real `products` table) ----------------
const snapshot = conn => Object.fromEntries(PREEXISTING_DATA_TABLES.map(t => [t, JSON.stringify(conn.prepare(`SELECT * FROM "${t}"`).all())]));
test("A01: legacy database with products only (no links, no orders) stays closed and untouched", async t => {
  const { conn, path } = await database(t);
  const token = adminLogin(conn);
  const id = createProduct(conn, { name: "Produto Antigo", description: "Catálogo preexistente", price: 125000, image: "" });
  assert.ok(id);
  assert.equal(conn.prepare("SELECT count(*) n FROM links").get().n, 0);
  assert.equal(conn.prepare("SELECT count(*) n FROM orders").get().n, 0);
  assert.deepEqual(preexistingData(conn), ["products"]);
  assert.equal(ob.enrollmentOpen(conn, NOENV), false);
  const before = snapshot(conn);
  assert.equal(ob.registerApplication(conn, sample(), { env: NOENV }), "received", "same public reply");
  assert.equal(conn.prepare("SELECT count(*) n FROM merchant_applications").get().n, 0, "nothing stored");
  // Even an application that existed before the data appeared cannot be approved or activated.
  conn.exec("INSERT INTO merchant_applications(id,shop_name,contact_name,phone,email,username,status,created) VALUES ('" + "a".repeat(32) + "','L','C','+258841234567','x@exemplo.co.mz','maria.loja','pending'," + Date.now() + ")");
  assert.deepEqual(ob.decideApplication(conn, { token, id: "a".repeat(32), decision: "approve", env: NOENV }), { status: "conflict" });
  conn.exec("UPDATE merchant_applications SET status='approved',code_digest='" + "b".repeat(64) + "',code_expires=" + (Date.now() + 1e6));
  assert.equal(ob.activateMerchant(conn, { username: "maria.loja", code: "c".repeat(64), password: pw, passwordConfirm: pw, env: NOENV }).status, "invalid");
  assert.equal(conn.prepare("SELECT count(*) n FROM identity_owner").get().n, 0, "no owner created");
  assert.deepEqual(snapshot(conn), before, "all store data preserved byte for byte");
  conn.close();
  const auth = detectAuthMode(path);
  assert.deepEqual(auth.preexisting, ["products"]);
  const problems = authChecks({}, auth).problems;
  assert.equal(effectiveAuthMode({}, auth), "enrollment");
  assert.ok(problems.some(p => p.includes("preexisting store data") && p.includes("products")), problems.join("|"));
  const again = new DatabaseSync(path, { readOnly: true });
  assert.equal(again.prepare("SELECT name FROM products").get().name, "Produto Antigo", "preflight read-only");
  again.close();
});

test("A01: every preexisting-data table closes enrollment on its own (runtime and preflight agree)", async t => {
  for (const table of PREEXISTING_DATA_TABLES) {
    const { conn, path } = await database(t);
    const cols = conn.prepare(`PRAGMA table_info("${table}")`).all();
    assert.ok(cols.length, "table exists in the real schema: " + table);
    // Disposable DB: one placeholder row is enough to prove the guard; constraints are not under test here.
    conn.exec("PRAGMA foreign_keys=OFF; PRAGMA ignore_check_constraints=ON");
    const values = cols.map(c => /INT|REAL/i.test(c.type) ? 1 : "'x'");
    conn.exec(`INSERT INTO "${table}" (${cols.map(c => `"${c.name}"`).join(",")}) VALUES (${values.join(",")})`);
    assert.equal(ob.enrollmentOpen(conn, NOENV), false, table);
    conn.close();
    assert.equal(detectAuthMode(path).commerce, true, "preflight " + table);
  }
});

test("A01: a genuinely fresh installation stays open (no false positive)", async t => {
  const { conn } = await database(t);
  assert.deepEqual(preexistingData(conn), []);
  assert.equal(ob.enrollmentOpen(conn, NOENV), true);
});

// ---------------- RC03-A02: browser identity revocation failure paths ----------------
function jar(initial) {
  const store = new Map(Object.entries(initial)); const deleted = [];
  return { store, deleted, get: n => store.has(n) ? { value: store.get(n) } : undefined, delete: n => { deleted.push(n); store.delete(n); } };
}
test("A02: revocation failure clears every cookie, still revokes the others, and reports incomplete", () => {
  const calls = [];
  const j = jar({ seller: "s", orderx_team: "t", orderx_admin: "a" });
  const r = endBrowserIdentities(j, {
    seller: tok => calls.push("seller:" + tok),
    orderx_team: () => { throw new Error("database is locked"); },
    orderx_admin: tok => calls.push("admin:" + tok),
  });
  assert.deepEqual(r, { complete: false });
  assert.deepEqual(calls, ["seller:s", "admin:a"], "one failure does not skip the others");
  assert.deepEqual([...j.store.keys()], [], "no identity cookie left in the browser");
  assert.deepEqual(j.deleted, IDENTITY_COOKIES);
});
test("A02: success is reported only when every held identity was revoked", () => {
  const j = jar({ orderx_admin: "a" });
  assert.deepEqual(endBrowserIdentities(j, { seller: () => assert.fail(), orderx_team: () => assert.fail(), orderx_admin: () => {} }), { complete: true });
  assert.deepEqual(endBrowserIdentities(jar({}), {}), { complete: true }, "nothing held: nothing to revoke");
  const broken = { get: () => { throw new Error("cookie store"); }, delete: () => {} };
  assert.deepEqual(endBrowserIdentities(broken, {}), { complete: false }, "unreadable cookie store is not a success");
});
test("A02: real admin revocation under a locked database fails, then succeeds after release", async t => {
  const { conn, path } = await database(t);
  const token = adminLogin(conn);
  const other = new DatabaseSync(path); other.exec("PRAGMA busy_timeout=0"); conn.exec("PRAGMA busy_timeout=50");
  other.exec("BEGIN EXCLUSIVE");
  const j = jar({ orderx_admin: token });
  assert.deepEqual(endBrowserIdentities(j, { orderx_admin: tok => ob.revokeAdminSession(conn, tok) }), { complete: false });
  assert.equal(j.store.size, 0, "cookie cleared although the server could not revoke");
  other.exec("ROLLBACK"); other.close();
  assert.deepEqual(ob.adminPrincipal(conn, token), { username: ADMIN.username }, "session still alive server-side: not reported as revoked");
  const k = jar({ orderx_admin: token });
  assert.deepEqual(endBrowserIdentities(k, { orderx_admin: tok => ob.revokeAdminSession(conn, tok) }), { complete: true });
  assert.equal(ob.adminPrincipal(conn, token), null);
});
