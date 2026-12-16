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
