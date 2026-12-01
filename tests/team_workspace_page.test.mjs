import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { ensureIdentity, configureOwner, authenticate } from "../src/backend/identity/repository.mjs";
import { ensureTeam, inviteMember, activateMember, revokeMember, teamWorkspacePage, teamWorkspace } from "../src/backend/team/repository.mjs";

function setup(t) {
  const db = new DatabaseSync(":memory:"); t.after(() => db.close());
  db.exec(`PRAGMA foreign_keys=ON; CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);
    CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT); CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT REFERENCES links(slug),name TEXT,phone TEXT,total INTEGER,qty INTEGER,state TEXT,created TEXT);
    CREATE TABLE products(id TEXT PRIMARY KEY,name TEXT,state TEXT,price INTEGER);
    CREATE TABLE inventory_movements(id INTEGER PRIMARY KEY,product_id TEXT,balance INTEGER);
    CREATE TABLE stock_reservations(ref TEXT,product_id TEXT,qty INTEGER,state TEXT);
    INSERT INTO links VALUES ('a','Creme');`);
  ensureIdentity(db); ensureTeam(db);
  configureOwner(db, { username: "dona.pag", password: "owner-password-pag-001" });
  const ownerToken = authenticate(db, { username: "dona.pag", password: "owner-password-pag-001" }).token;
  const tok = {};
  for (const [u, role] of [["ana.pag", "atendimento"], ["caio.pag", "stock"]])
    tok[u] = activateMember(db, { username: u, code: inviteMember(db, { ownerToken, username: u, role }).code, password: "team-password-pag-0001" }).token;
  const ins = db.prepare("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?)");
  for (let i = 0; i < 250; i++) ins.run(`ENC-${String(i).padStart(3, "0")}`, "a", "Cliente Secreto", "841234567", 99900, 1 + (i % 3), "Recebida", `2026-12-01 ${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00`);
  const pi = db.prepare("INSERT INTO products VALUES (?,?,?,?)");
  for (let i = 0; i < 130; i++) pi.run("p" + i, `Produto ${String(i).padStart(3, "0")}`, i % 10 === 9 ? "archived" : "active", 5000);
  db.prepare("INSERT INTO inventory_movements(product_id,balance) VALUES ('p0',7)").run();
  db.prepare("INSERT INTO stock_reservations VALUES ('ENC-000','p0',2,'reserved')").run();
  return { db, ownerToken, tok };
}

test("Atendimento: 250 orders over 3 pages of 100, newest first, same projection, no overlap", t => {
  const { db, tok } = setup(t);
  const pages = [1, 2, 3].map(page => teamWorkspacePage(db, tok["ana.pag"], { page }));
  assert.deepEqual(pages.map(p => p.rows.length), [100, 100, 50]);
  assert.deepEqual(pages.map(p => [p.listing.count, p.listing.pages, p.listing.page]), [[250, 3, 1], [250, 3, 2], [250, 3, 3]]);
  const refs = pages.flatMap(p => p.rows.map(r => r.ref));
  assert.equal(new Set(refs).size, 250); assert.equal(refs[0], "ENC-249"); assert.equal(refs.at(-1), "ENC-000");
  assert.deepEqual(Object.keys(pages[0].rows[0]).sort(), ["qty", "ref", "state", "title"]);
  assert.equal(teamWorkspacePage(db, tok["ana.pag"], { page: "99" }).listing.page, 3);
  for (const bad of ["0", "-1", "abc", undefined, ["2"]]) assert.equal(teamWorkspacePage(db, tok["ana.pag"], { page: bad }).listing.page, 1);
  assert.deepEqual(teamWorkspace(db, tok["ana.pag"]).rows, pages[0].rows);
});

test("Stock: 117 active products over 2 pages; archived excluded; physical/reserved projection kept", t => {
  const { db, tok } = setup(t);
  const [p1, p2] = [1, 2].map(page => teamWorkspacePage(db, tok["caio.pag"], { page }));
  assert.deepEqual([p1.rows.length, p2.rows.length, p1.listing.count], [100, 17, 117]);
  assert.deepEqual(Object.keys(p1.rows[0]).sort(), ["id", "name", "physical", "reserved"]);
  assert.deepEqual({ ...p1.rows[0] }, { id: "p0", name: "Produto 000", physical: 7, reserved: 2 });
  assert.ok(![...p1.rows, ...p2.rows].some(r => r.name.endsWith("9")));
});

test("Authorization unchanged: owner token, forged token and revoked member get nothing", t => {
  const { db, ownerToken, tok } = setup(t);
  for (const token of [ownerToken, "ab".repeat(32), undefined]) assert.equal(teamWorkspacePage(db, token, { page: 2 }), null);
  revokeMember(db, { ownerToken, username: "ana.pag" });
  assert.equal(teamWorkspacePage(db, tok["ana.pag"], { page: 1 }), null);
  assert.equal(db.isTransaction, false);
});

test("Stock revision opt-in is authorized, consistent and not exposed to attendance", t => {
  const { db, tok, ownerToken } = setup(t);
  db.prepare("INSERT INTO inventory_movements(product_id,balance) VALUES ('p0',9)").run();
  const result = teamWorkspacePage(db, tok["caio.pag"], { page: 1, includeStockRevision: true });
  assert.deepEqual({ ...result.rows[0] }, { id: "p0", name: "Produto 000", physical: 9, reserved: 2, revision: 2 });
  assert.equal(result.rows[1].revision, 0);
  assert.equal(result.rows[1].physical, null);
  assert.ok(!Object.hasOwn(teamWorkspacePage(db, tok["caio.pag"]).rows[0], "revision"));
  assert.deepEqual(Object.keys(teamWorkspacePage(db, tok["ana.pag"], { includeStockRevision: true }).rows[0]).sort(), ["qty", "ref", "state", "title"]);
  for (const token of [ownerToken, undefined, "ab".repeat(32)]) assert.equal(teamWorkspacePage(db, token, { includeStockRevision: true }), null);
  revokeMember(db, { ownerToken, username: "caio.pag" });
  assert.equal(teamWorkspacePage(db, tok["caio.pag"], { includeStockRevision: true }), null);
});
