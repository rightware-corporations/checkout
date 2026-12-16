import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore, provision, register, activate, login, mutate, session, one, random, Rule } from "../src/backend/commercial/core.mjs";
import { attestRecoveryChannel, requestRecovery, issueRecovery, completeRecovery } from "../src/backend/commercial/recovery.mjs";

const dir = mkdtempSync(join(tmpdir(), "ox-recovery-"));
const db = openStore(join(dir, "test.sqlite"), true);
after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
const password = random(), adminEmail = "admin@example.test", email = "owner@example.test";
await provision(db, adminEmail, password);
const admin = (await login(db, { email: adminEmail, password })).token;
register(db, { email, name: "Laboratory", phone: "840000000", plan: "basic" });
const owner = one(db, "SELECT id,shop FROM accounts WHERE email=?", email);
const code = mutate(db, admin, { op: "approve", shop: owner.shop });
await activate(db, { email, code, password });
const old = (await login(db, { email, password })).token;

test("uniform requests, identity attestation and single-use reset", async () => {
  assert.deepEqual(requestRecovery(db, email), requestRecovery(db, "unknown@example.test"));
  assert.equal(one(db, "SELECT account FROM recovery_requests WHERE account=?", owner.id), undefined);
  assert.throws(() => attestRecoveryChannel(db, old, owner.id, email, true), Rule);
  assert.throws(() => attestRecoveryChannel(db, admin, owner.id, email, false), Rule);
  attestRecoveryChannel(db, admin, owner.id, email, true);
  requestRecovery(db, email);
  await assert.rejects(issueRecovery(db, admin, owner.id, false, async () => {}), Rule);
  let token;
  assert.deepEqual(await issueRecovery(db, admin, owner.id, true, async message => {
    assert.equal(message.email, email);
    token = message.token;
  }), { issued: true });
  assert.ok(token);
  assert.notEqual(one(db, "SELECT hash FROM recovery_tokens WHERE account=?", owner.id).hash, token);
  const next = random(), data = { email, token, password: next, confirmation: next };
  await assert.rejects(completeRecovery(db, { ...data, email: adminEmail }), Rule);
  await assert.rejects(completeRecovery(db, { ...data, confirmation: password }), Rule);
  const results = await Promise.allSettled([completeRecovery(db, data), completeRecovery(db, data)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(session(db, old), null);
  await assert.rejects(login(db, { email, password }), Rule);
  assert.ok((await login(db, { email, password: next })).token);
  assert.equal(one(db, "SELECT count(*) n FROM commercial_audit WHERE event='recovery_completed'").n, 1);
});
test("expired token and delivery failure leave no usable challenge", async () => {
  requestRecovery(db, email);
  let token;
  await issueRecovery(db, admin, owner.id, true, async m => { token = m.token; });
  db.prepare("UPDATE recovery_tokens SET expires=1 WHERE account=?").run(owner.id);
  const next = random();
  await assert.rejects(completeRecovery(db, { email, token, password: next, confirmation: next }), Rule);
  requestRecovery(db, email);
  await assert.rejects(issueRecovery(db, admin, owner.id, true, async () => { throw Error("fixture"); }), Rule);
  assert.equal(one(db, "SELECT hash FROM recovery_tokens WHERE account=?", owner.id), undefined);
});
