import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureIdentity, configureOwner } from "../src/backend/identity/repository.mjs";
import { detectAuthMode, authChecks } from "../scripts/preflight-auth.mjs";

const strong = "x7Qp2LmZ9vR4tY8wK3nB6cD1";
function dir(t) { const d = mkdtempSync(join(tmpdir(), "preflight-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; }
function database(path, owner) {
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE sessions(digest TEXT PRIMARY KEY, expires INTEGER NOT NULL)");
  ensureIdentity(db);
  if (owner) assert.equal(configureOwner(db, { username: "dona.loja", password: "senha-muito-longa-1234" }), "ok");
  db.close();
}

test("Sem base ou sem proprietário: modo legado exige SELLER_PASSWORD forte", t => {
  const d = dir(t), path = join(d, "db.sqlite");
  assert.equal(detectAuthMode(path).mode, "legacy");
  database(path, false);
  const auth = detectAuthMode(path);
  assert.equal(auth.mode, "legacy");
  for (const secret of [undefined, "", "curta", "__generate_with__openssl_rand_-base64_32__", "my-password-is-very-long-1"])
    assert.equal(authChecks({ SELLER_PASSWORD: secret }, auth).problems.length, 1, String(secret));
  assert.deepEqual(authChecks({ SELLER_PASSWORD: strong }, auth), { problems: [], warnings: [] });
});

test("Proprietário configurado: SELLER_PASSWORD dispensado; se presente, aviso de que é ignorado", t => {
  const path = join(dir(t), "db.sqlite"); database(path, true);
  const auth = detectAuthMode(path);
  assert.equal(auth.mode, "owner");
  assert.deepEqual(authChecks({}, auth), { problems: [], warnings: [] });
  const r = authChecks({ SELLER_PASSWORD: strong }, auth);
  assert.equal(r.problems.length, 0); assert.equal(r.warnings.length, 1);
});

test("Leitura não altera a base e registo inválido ou ficheiro corrompido falham", t => {
  const d = dir(t), path = join(d, "db.sqlite"); database(path, true);
  const before = new DatabaseSync(path, { readOnly: true }); const row = before.prepare("SELECT * FROM identity_owner").get(); before.close();
  detectAuthMode(path);
  const after = new DatabaseSync(path, { readOnly: true }); assert.deepEqual(after.prepare("SELECT * FROM identity_owner").get(), row); after.close();
  const bad = join(d, "bad.sqlite"); writeFileSync(bad, "not a database");
  const auth = detectAuthMode(bad);
  assert.equal(auth.mode, "invalid");
  assert.equal(authChecks({ SELLER_PASSWORD: strong }, auth).problems.length, 1);
});
