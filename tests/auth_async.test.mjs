import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { performance } from "node:perf_hooks";
import { ensureIdentity, configureOwner, authenticate, authenticateAsync } from "../src/backend/identity/repository.mjs";
import { ensureTeam, inviteMember, activateMemberAsync, authenticateMemberAsync, revokeMember, teamPrincipal } from "../src/backend/team/repository.mjs";
import { deriveKey, kdfGateState, KDF_CONCURRENCY, KDF_QUEUE_LIMIT, KdfBusyError } from "../src/backend/identity/kdf.mjs";

const OWNER = { username: "dona.async", password: "owner-password-async-01" };
const TEAM_PW = "team-password-async-0001";
function setup(t, { members = [] } = {}) {
  const db = new DatabaseSync(":memory:"); t.after(() => db.close());
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);");
  ensureIdentity(db); ensureTeam(db);
  configureOwner(db, OWNER);
  const ownerToken = authenticate(db, OWNER).token;
  const codes = {};
  for (const u of members) codes[u] = inviteMember(db, { ownerToken, username: u, role: "atendimento" }).code;
  return { db, ownerToken, codes };
}
const failures = (db, subject) => db.prepare("SELECT failures FROM login_throttles WHERE subject=?").get(subject)?.failures ?? 0;

test("Owner async: same outcomes as the synchronous path; success clears the account bucket", async t => {
  const { db } = setup(t);
  assert.equal((await authenticateAsync(db, { ...OWNER, password: "wrong-password-0000001" })).status, "invalid");
  assert.equal((await authenticateAsync(db, { username: "nao.existe", password: OWNER.password })).status, "invalid");
  assert.equal(failures(db, "account:dona.async"), 1); assert.equal(failures(db, "unknown"), 1);
  const ok = await authenticateAsync(db, OWNER);
  assert.equal(ok.status, "ok"); assert.match(ok.token, /^[0-9a-f]{64}$/);
  assert.equal(failures(db, "account:dona.async"), 0);
});

test("No SQLite transaction is open while the derivation is pending; the event loop keeps running", async t => {
  const { db } = setup(t);
  const pending = [authenticateAsync(db, OWNER), authenticateAsync(db, { ...OWNER, password: "wrong-password-0000002" })];
  let maxLag = 0, sawOpen = false, last = performance.now();
  const timer = setInterval(() => { const n = performance.now(); maxLag = Math.max(maxLag, n - last - 5); last = n; sawOpen ||= db.isTransaction; }, 5);
  await Promise.all(pending); clearInterval(timer);
  assert.equal(sawOpen, false);
  assert.ok(maxLag < 60, `event loop blocked for ${maxLag.toFixed(0)} ms`);
});

test("Concurrent wrong attempts: counter stops at the limit, one lock event, then limited", async t => {
  const { db } = setup(t);
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) => authenticateAsync(db, { ...OWNER, password: "wrong-password-" + String(i).padStart(7, "0") })));
  assert.equal(failures(db, "account:dona.async"), 8);
  assert.equal(results.filter(r => r.status === "invalid").length, 8);
  assert.equal(results.filter(r => r.status === "limited").length, 4);
  assert.equal(db.prepare("SELECT count(*) n FROM security_events WHERE action='locked' AND subject='account:dona.async'").get().n, 1);
  assert.equal((await authenticateAsync(db, OWNER)).status, "limited");
});

test("Locked and unknown attempts still pay one derivation (uniform cost)", async t => {
  const { db } = setup(t);
  for (let i = 0; i < 8; i++) authenticate(db, { username: "fantasma" + i, password: "wrong-password-xxxxxxx" });
  const time = async args => { const s = performance.now(); await authenticateAsync(db, args); return performance.now() - s; };
  const unknownLocked = await time({ username: "outro.fantasma", password: "wrong-password-xxxxxxx" });
  const known = await time({ ...OWNER, password: "wrong-password-yyyyyyy" });
  assert.ok(unknownLocked > known * 0.5, `locked path ${unknownLocked.toFixed(0)} ms vs known ${known.toFixed(0)} ms`);
});

test("Owner rotation between the derivation and the settle makes the attempt fail safely", async t => {
  const { db } = setup(t);
  const attempt = authenticateAsync(db, OWNER);
  assert.equal(configureOwner(db, { ...OWNER, password: "rotated-password-00001", rotate: true }), "ok");
  assert.equal((await attempt).status, "invalid");
  assert.equal(db.prepare("SELECT count(*) n FROM sessions").get().n, 0);
});

test("KDF gate bounds concurrency and queue; overflow is rejected without counting a failure", async t => {
  const { db } = setup(t);
  let peak = 0; const probe = setInterval(() => { peak = Math.max(peak, kdfGateState().running); }, 1);
  const flood = Array.from({ length: KDF_CONCURRENCY + KDF_QUEUE_LIMIT }, () => deriveKey("x", "00000000000000000000000000000000"));
  await assert.rejects(deriveKey("x", "00000000000000000000000000000000"), KdfBusyError);
  assert.deepEqual(await authenticateAsync(db, { ...OWNER, password: "wrong-password-busy000" }), { status: "busy" });
  assert.equal(failures(db, "account:dona.async"), 0);
  await Promise.all(flood); clearInterval(probe);
  assert.ok(peak <= KDF_CONCURRENCY, `peak ${peak}`);
  assert.deepEqual(kdfGateState(), { running: 0, waiting: 0 });
});

test("Team async: activation once per code under concurrency, login, revocation mid-flight", async t => {
  const { db, ownerToken, codes } = setup(t, { members: ["ana.async", "bia.async"] });
  const both = await Promise.all([activateMemberAsync(db, { username: "ana.async", code: codes["ana.async"], password: TEAM_PW }),
    activateMemberAsync(db, { username: "ana.async", code: codes["ana.async"], password: TEAM_PW })]);
  assert.deepEqual(both.map(r => r.status).sort(), ["invalid", "ok"]);
  assert.equal((await activateMemberAsync(db, { username: "bia.async", code: "0".repeat(64), password: TEAM_PW })).status, "invalid");
  assert.equal((await activateMemberAsync(db, { username: "bia.async", code: codes["bia.async"], password: TEAM_PW })).status, "ok");
  assert.equal((await authenticateMemberAsync(db, { username: "ana.async", password: "wrong-password-team01" })).status, "invalid");
  assert.equal((await authenticateMemberAsync(db, { username: "ninguem.async", password: TEAM_PW })).status, "invalid");
  const ok = await authenticateMemberAsync(db, { username: "ana.async", password: TEAM_PW });
  assert.equal(ok.status, "ok"); assert.equal(teamPrincipal(db, ok.token).username, "ana.async");
  const inflight = authenticateMemberAsync(db, { username: "bia.async", password: TEAM_PW });
  assert.equal(revokeMember(db, { ownerToken, username: "bia.async" }), "ok");
  assert.equal((await inflight).status, "invalid");
  assert.equal(db.prepare("SELECT count(*) n FROM team_sessions WHERE username='bia.async'").get().n, 0);
});
