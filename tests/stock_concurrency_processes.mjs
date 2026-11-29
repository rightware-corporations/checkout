// FULL-QA-04: simultaneous orders through independent SQLite connections (one per process).
// Usage: node tests/stock_concurrency_processes.mjs <disposable-db-copy> <slug> <product_id> <workers>
// Never point this at a real database.
import { fork } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { submitOrder } from "../src/backend/orders/submission.mjs";

const [db, slug, productId, workersArg] = process.argv.slice(2);
const open = () => {
  const conn = new DatabaseSync(db);
  conn.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  return conn;
};

if (process.env.STOCK_WORKER) {
  const conn = open();
  const start = Number(process.env.STOCK_START);
  while (Date.now() < start) { /* align start across processes */ }
  let status;
  try {
    status = submitOrder(conn, { slug, submission: randomUUID(), qty: 1, name: "Concorrente " + process.pid,
      phone: "841234567", province: "Maputo", city: "Matola", bairro: "", address: "Rua QA" }).status;
  } catch (error) { status = "error:" + error.message; }
  process.send(status);
  conn.close();
} else {
  const conn = open();
  const position = () => ({
    physical: conn.prepare("SELECT balance FROM inventory_movements WHERE product_id=? ORDER BY id DESC LIMIT 1").get(productId).balance,
    reserved: conn.prepare("SELECT COALESCE(SUM(qty),0) AS q FROM stock_reservations WHERE product_id=? AND state IN ('reserved','in_transit')").get(productId).q,
    orders: conn.prepare("SELECT COUNT(*) AS n FROM orders o JOIN product_links l USING(slug) WHERE l.product_id=?").get(productId).n,
  });
  const before = position();
  const workers = Number(workersArg || 12);
  const start = Date.now() + 1500;
  const results = await Promise.all(Array.from({ length: workers }, () => new Promise(resolve => {
    const child = fork(new URL(import.meta.url), process.argv.slice(2), { env: { ...process.env, STOCK_WORKER: "1", STOCK_START: String(start) } });
    child.once("message", resolve);
    child.once("exit", code => code && resolve("exit:" + code));
  })));
  const after = position();
  const tally = results.reduce((t, s) => ({ ...t, [s]: (t[s] || 0) + 1 }), {});
  const expected = Math.min(workers, before.physical - before.reserved);
  console.log(JSON.stringify({ workers, before, after, tally }));
  const pass = tally.created === expected && (tally.stock_insufficient || 0) === workers - expected &&
    after.reserved === before.reserved + expected && after.reserved <= after.physical && after.orders === before.orders + expected;
  console.log(pass ? `PASS: ${workers} processes, ${expected} created, ${workers - expected} insufficient, no oversell` : "FAIL");
  process.exit(pass ? 0 : 1);
}
