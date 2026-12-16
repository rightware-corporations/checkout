import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openStore,
  provision,
  register,
  login,
  session,
  mutate,
  activate,
  one,
  random,
  Rule,
} from "../src/backend/commercial/core.mjs";
import { platformAdmin } from "../src/backend/commercial/admin-view.mjs";
test("admin views require admin and separate fictional receipts from real", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ox-admin-"));
  const db = openStore(join(dir, "db.sqlite"), true);
  const password = random();
  try {
    await provision(db, "admin@example.test", password);
    const { token } = await login(db, {
      email: "admin@example.test",
      password,
    });
    const admin = session(db, token);
    register(db, {
      name: "Alfa",
      email: "alfa@example.test",
      phone: "840000000",
      plan: "premium",
    });
    register(db, {
      name: "Beta",
      email: "beta@example.test",
      phone: "840000000",
      plan: "basic",
    });
    const shop = one(
      db,
      "SELECT shop FROM accounts WHERE email='alfa@example.test'",
    ).shop;
    const code = mutate(db, token, { op: "approve", shop });
    await activate(db, { email: "alfa@example.test", password, code });
    assert.equal(platformAdmin(db, admin).metrics.unpaid, 1);
    assert.equal(platformAdmin(db, admin).metrics.expired, 0);
    mutate(db, token, {
      op: "payment",
      shop,
      plan: "premium",
      reference: "DEMO-TEST",
      amount: "697",
      confirm: "yes",
    });
    const data = platformAdmin(db, admin);
    assert.equal(data.metrics.total, 2);
    assert.equal(data.metrics.active, 1);
    assert.equal(data.metrics.pending, 1);
    assert.equal(data.income.real, 0);
    assert.equal(data.income.simulated, 69700);
    assert.equal(
      platformAdmin(db, admin, { v: "lojas", q: "Alfa" }).shops.length,
      1,
    );
    assert.equal(platformAdmin(db, admin, { v: "adesoes" }).shops.length, 1);
    assert.equal(
      platformAdmin(db, admin, { v: "utilizadores" }).users.length,
      3,
    );
    assert.equal(
      platformAdmin(db, admin, { v: "pagamentos" }).payments.length,
      1,
    );
    assert.ok(platformAdmin(db, admin, { v: "auditoria" }).events.length > 0);
    const end = one(db, "SELECT until_ms FROM shops WHERE id=?", shop).until_ms;
    const due = platformAdmin(
      db,
      admin,
      { v: "subscricoes", estado: "expiring" },
      end - 7 * 86400000,
    );
    assert.equal(due.metrics.expiring, 1);
    assert.equal(due.shops.length, 1);
    assert.equal(
      platformAdmin(db, admin, { v: "subscricoes", estado: "expiring" }, end)
        .shops.length,
      0,
    );
    assert.equal(
      platformAdmin(db, admin, { v: "pagamentos", tipo: "real" }).payments
        .length,
      0,
    );
    assert.equal(
      platformAdmin(db, admin, { v: "pagamentos", loja: shop }).ledger.amount,
      0,
    );
    assert.equal(
      platformAdmin(db, admin, { v: "utilizadores", loja: shop }).users.length,
      1,
    );
    assert.equal(
      platformAdmin(db, admin, { v: "auditoria", evento: "absent" }).events
        .length,
      0,
    );
    const owner = session(
      db,
      (await login(db, { email: "alfa@example.test", password })).token,
    );
    assert.throws(() => platformAdmin(db, owner), Rule);
    assert.throws(() => platformAdmin(db, null), Rule);
    assert.equal(platformAdmin(db, admin, { v: "unknown" }).view, "visao");
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

async function lab(t) {
  const dir = mkdtempSync(join(tmpdir(), "desk17-")),
    db = openStore(join(dir, "lab.sqlite"), true);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const password = random(),
    email = "desk@example.test";
  await provision(db, email, password);
  const admin = (await login(db, { email, password })).token;
  async function shop(name) {
    const email = name.toLowerCase() + "@example.test";
    register(db, { name, email, phone: "840000000", plan: "premium" });
    const { id, shop } = one(
      db,
      "SELECT id,shop FROM accounts WHERE email=?",
      email,
    );
    const code = mutate(db, admin, { op: "approve", shop });
    await activate(db, { email, password, code });
    return {
      id,
      shop,
      email,
      token: (await login(db, { email, password })).token,
    };
  }
  return { db, password, admin, a: await shop("Amora"), b: await shop("Sol") };
}
test("platform access control is per account and never restores an old session", async (t) => {
  const { db, password, admin, a, b } = await lab(t);
  const lock = { op: "lockAccount", shop: a.shop, member: a.id };
  assert.throws(() => mutate(db, b.token, lock), Rule);
  assert.throws(() => mutate(db, admin, { ...lock, shop: b.shop }), Rule);
  mutate(db, admin, lock);
  assert.equal(session(db, a.token), null);
  assert.ok(session(db, b.token));
  await assert.rejects(login(db, { email: a.email, password }), Rule);
  mutate(db, admin, { ...lock, op: "unlockAccount" });
  assert.equal(session(db, a.token), null);
  const fresh = await login(db, { email: a.email, password });
  mutate(db, admin, { ...lock, op: "endSessions" });
  assert.equal(session(db, fresh.token), null);
  assert.ok(session(db, admin));
});
test("owners cannot administer tickets or read notices for another shop", async (t) => {
  const { db, admin, a, b } = await lab(t);
  mutate(db, a.token, {
    op: "openCase",
    subject: "Ajuda",
    body: "Pedido privado",
    shop: b.shop,
  });
  const reply = { op: "replyCase", id: "1", body: "Resposta", shop: a.shop };
  assert.throws(() => mutate(db, a.token, reply), Rule);
  assert.throws(() => mutate(db, admin, { ...reply, shop: b.shop }), Rule);
  mutate(db, admin, reply);
  assert.throws(() => mutate(db, admin, reply), Rule);
  mutate(db, admin, { ...reply, op: "closeCase" });
  mutate(db, admin, { op: "notifyShop", shop: a.shop, body: "Aviso" });
  for (const op of ["readReply", "readNotice"]) {
    assert.throws(
      () => mutate(db, b.token, { op, id: "1", shop: a.shop }),
      Rule,
    );
    mutate(db, a.token, { op, id: "1" });
  }
  assert.throws(
    () => mutate(db, b.token, { op: "settings", days: "7", hours: "Teste" }),
    Rule,
  );
  assert.throws(
    () => mutate(db, admin, { op: "settings", days: "0", hours: "Teste" }),
    Rule,
  );
  assert.equal(
    one(
      db,
      "SELECT count(*) n FROM commercial_audit WHERE target LIKE '%privado%'",
    ).n,
    0,
  );
});
test("renewal must be verified manually, once, for the exact shop and fee", async (t) => {
  const { db, admin, a, b } = await lab(t);
  const req = { op: "submitRef", reference: "LAB-17", plan: "premium" };
  mutate(db, a.token, req);
  assert.throws(() => mutate(db, a.token, req), Rule);
  const post = {
    op: "acceptRef",
    id: "1",
    shop: a.shop,
    amount: "697",
    confirm: "yes",
  };
  for (const bad of [{ amount: "237" }, { shop: b.shop }, { confirm: "no" }])
    assert.throws(() => mutate(db, admin, { ...post, ...bad }), Rule);
  assert.throws(() => mutate(db, a.token, post), Rule);
  assert.equal(one(db, "SELECT count(*) n FROM payments").n, 0);
  mutate(db, admin, post);
  assert.throws(() => mutate(db, admin, post), Rule);
  mutate(db, b.token, req);
  const second = { ...post, id: "2", shop: b.shop };
  assert.throws(() => mutate(db, admin, second), Rule);
  mutate(db, admin, { ...second, op: "declineRef" });
  assert.equal(one(db, "SELECT count(*) n FROM payments").n, 1);
  assert.equal(
    one(db, "SELECT until_ms FROM shops WHERE id=?", b.shop).until_ms,
    0,
  );
});
