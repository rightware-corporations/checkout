import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openStore,
  register,
  provision,
  activate,
  login,
  session,
  logout,
  mutate,
  offer,
  buy,
  one,
  random,
  Rule,
} from "../src/backend/commercial/core.mjs";
const dir = mkdtempSync(join(tmpdir(), "ox-")),
  path = join(dir, "test.sqlite");
const db = openStore(path, true),
  password = random(),
  email = "admin@example.test";
after(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
await provision(db, email, password);
const admin = (await login(db, { email, password })).token;
async function tenant(name, plan, amount) {
  const email = name + "@example.test";
  register(db, { name, email, plan, phone: "840000000" });
  const shop = one(db, "SELECT shop FROM accounts WHERE email=?", email).shop;
  const code = mutate(db, admin, { op: "approve", shop });
  await activate(db, { email, password, code });
  const { token } = await login(db, { email, password });
  const payment = {
    op: "payment",
    confirm: "yes",
    reference: name,
    shop,
    amount,
    plan,
  };
  mutate(db, admin, payment);
  return { shop, token, payment, email, code };
}
const a = await tenant("alpha", "premium", "697"),
  b = await tenant("beta", "basic", "237");
const product = {
  op: "publish",
  stock: "10",
  name: "kit",
  delivery: "50",
  price: "100",
};
function add(t, extra) {
  mutate(db, t.token, { ...product, extra });
  return one(
    db,
    "SELECT id FROM products WHERE shop=? ORDER BY rowid DESC",
    t.shop,
  ).id;
}
const x = add(a),
  y = add(a, x),
  z = add(b);
const order = (id, extra) => ({
  id,
  extra,
  extraRevision: "1",
  revision: "1",
  qty: "2",
  code: random(),
  name: "QA",
  phone: "840000000",
  street: "Rua de teste",
  city: "Matola",
  province: "Maputo",
});
test("activation and payments cannot be replayed", async () => {
  await assert.rejects(
    activate(db, { email: a.email, code: a.code, password }),
    Rule,
  );
  assert.throws(() => mutate(db, admin, a.payment), Rule);
  assert.throws(() => mutate(db, b.token, a.payment), Rule);
  assert.throws(
    () => mutate(db, admin, { ...a.payment, reference: "other", amount: "1" }),
    Rule,
  );
});
test("Básico blocks bump and third product", () => {
  assert.throws(() => add(b, z), Rule);
  add(b);
  assert.throws(() => add(b), Rule);
});
test("cross-store references fail", () => {
  assert.throws(() => add(a, z), Rule);
  assert.throws(() => mutate(db, a.token, { op: "pause", id: z }), Rule);
  assert.throws(() => buy(db, order(y, z)), Rule);
  assert.equal(offer(db, z).stock, 10);
});
test("checkout uses current prices and reserves stock once", () => {
  const data = { ...order(y, x), amount: 1 };
  const id = buy(db, data);
  assert.equal(buy(db, data), id);
  assert.throws(() => buy(db, { ...data, qty: "3" }), Rule);
  assert.throws(() => buy(db, { ...data, phone: "840000001" }), Rule);
  assert.throws(() => buy(db, { ...data, extra: "" }), Rule);
  assert.equal(
    one(db, "SELECT amount FROM orders WHERE id=?", id).amount,
    35000,
  );
  assert.equal(offer(db, y).stock, 8);
  assert.equal(offer(db, x).stock, 9);
  assert.throws(
    () => mutate(db, b.token, { op: "state", id, state: "Cancelado" }),
    Rule,
  );
  mutate(db, a.token, { op: "state", id, state: "Cancelado" });
  assert.throws(
    () => mutate(db, a.token, { op: "state", id, state: "Cancelado" }),
    Rule,
  );
  assert.equal(offer(db, y).stock, 10);
  assert.equal(offer(db, x).stock, 10);
});
test("insufficient stock and invalid contact roll back", () => {
  assert.throws(() => buy(db, { ...order(y, x), qty: "11" }), Rule);
  assert.throws(() => buy(db, { ...order(y, x), phone: "0" }), Rule);
  assert.equal(offer(db, y).stock, 10);
});
test("commercial quota stops at 60 and does not count previous months", () => {
  db.prepare("UPDATE products SET stock=200 WHERE id=?").run(z);
  for (let i = 0; i < 60; i++) buy(db, order(z));
  assert.equal(offer(db, z), null);
  assert.throws(() => buy(db, order(z)), Rule);
  db.prepare("UPDATE orders SET period='2000-01' WHERE shop=?").run(b.shop);
  assert.ok(offer(db, z));
});
test("expired shops lose checkout and publishing rights", () => {
  db.prepare("UPDATE shops SET until_ms=1 WHERE id=?").run(b.shop);
  assert.equal(offer(db, z), null);
  assert.throws(
    () => mutate(db, b.token, { op: "stock", id: z, units: "1" }),
    Rule,
  );
});
test("staff duties, revocation and expiry", async () => {
  for (const role of ["stock", "support", "finance", "courier"]) {
    const email = role + "@example.test";
    const code = mutate(db, a.token, { op: "invite", role, email });
    await activate(db, { email, password, code });
    const { token, user } = await login(db, { email, password });
    assert.equal(user.role, role);
    assert.throws(() => mutate(db, token, product), Rule);
    assert.throws(
      () => mutate(db, token, { op: "stock", id: z, units: "1" }),
      Rule,
    );
    if (role === "stock") mutate(db, token, { op: "stock", id: x, units: "1" });
    else
      assert.throws(
        () => mutate(db, token, { op: "stock", id: x, units: "1" }),
        Rule,
      );
    mutate(db, a.token, { op: "revoke", member: user.id });
    assert.equal(session(db, token), null);
  }
});
test("suspension revokes sessions and blocks public offers", () => {
  mutate(db, admin, { op: "suspend", shop: a.shop });
  assert.equal(session(db, a.token), null);
  assert.equal(offer(db, y), null);
  mutate(db, admin, { op: "resume", shop: a.shop });
  assert.equal(session(db, a.token), null);
  assert.ok(offer(db, y));
  logout(db, b.token);
  assert.equal(session(db, b.token), null);
});
