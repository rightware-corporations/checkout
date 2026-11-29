import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureCatalog, publishCatalogLink, createProduct } from "../src/backend/catalog/repository.mjs";
import { offerFor, offerHistory, setOfferState, updateOfferEditorial, offerState } from "../src/backend/catalog/offers.mjs";
import { submitOrder } from "../src/backend/orders/submission.mjs";

const schema = `PRAGMA foreign_keys=ON;
  CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT NOT NULL,price INTEGER NOT NULL,delivery INTEGER NOT NULL,max_qty INTEGER NOT NULL,image TEXT NOT NULL,bairro INTEGER NOT NULL);
  CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT NOT NULL REFERENCES links(slug),submission TEXT NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL,province TEXT NOT NULL,city TEXT NOT NULL,bairro TEXT NOT NULL,address TEXT NOT NULL,qty INTEGER NOT NULL,price INTEGER NOT NULL,delivery INTEGER NOT NULL,total INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'Recebida',created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(slug,submission));`;

function setup(t, path = ":memory:") {
  const db = new DatabaseSync(path); t.after(() => db.close());
  db.exec(schema + "INSERT INTO links VALUES ('legado','Creme',99900,10000,2,'',1);");
  ensureCatalog(db);
  return db;
}
const buyer = (slug, submission = randomUUID()) => ({ slug, submission, qty: 1, name: "Cliente QA", phone: "841234567", province: "Maputo", city: "Matola", bairro: "", address: "Rua QA" });
const rev = (db, slug) => offerFor(db, slug).revision;

test("Migração aditiva: links existentes ficam publicados, revisão 1; reexecução idempotente", t => {
  const db = setup(t);
  ensureCatalog(db); ensureCatalog(db);
  assert.deepEqual({ ...db.prepare("SELECT slug,state,headline,description,revision FROM offer_settings").get() },
    { slug: "legado", state: "published", headline: "", description: "", revision: 1 });
  assert.equal(db.prepare("SELECT COUNT(*) n FROM offer_settings").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM offer_events").get().n, 0);
});

test("Nova publicação regista a oferta publicada na mesma transacção", t => {
  const db = setup(t);
  const id = createProduct(db, { name: "Sérum", description: "", price: 50000, image: "" });
  assert.equal(publishCatalogLink(db, { productId: id, revision: 1, slug: "a".repeat(18), terms: { price: "500", delivery: "50", max: "3" }, bairro: false }), "ok");
  assert.equal(offerFor(db, "a".repeat(18)).state, "published");
});

test("Pausa e reactivação persistem com revisão monotónica e histórico", t => {
  const db = setup(t);
  assert.equal(setOfferState(db, { slug: "legado", revision: 1, state: "paused" }), "ok");
  assert.equal(offerState(db, "legado"), "paused");
  assert.equal(setOfferState(db, { slug: "legado", revision: 2, state: "paused" }), "unchanged");
  assert.equal(setOfferState(db, { slug: "legado", revision: 2, state: "published" }), "ok");
  assert.deepEqual(offerHistory(db, "legado").map(e => [e.event, e.revision]), [["resume", 3], ["pause", 2]]);
  for (const bad of [{ state: "draft" }, { state: "deleted" }, { revision: 0 }, { revision: 1.5 }, { slug: 3 }])
    assert.equal(setOfferState(db, { slug: "legado", revision: 3, state: "paused", ...bad }), "invalid");
  assert.equal(setOfferState(db, { slug: "inexistente", revision: 1, state: "paused" }), "missing");
});

test("Revisão obsoleta é recusada sem escrita em estado e texto", t => {
  const db = setup(t);
  assert.equal(updateOfferEditorial(db, { slug: "legado", revision: 1, headline: "Pele macia", description: "Linha 1\nLinha 2" }).status, "ok");
  const before = { ...offerFor(db, "legado") };
  assert.equal(setOfferState(db, { slug: "legado", revision: 1, state: "paused" }), "stale");
  assert.equal(updateOfferEditorial(db, { slug: "legado", revision: 1, headline: "Outro", description: "" }).status, "stale");
  assert.deepEqual({ ...offerFor(db, "legado") }, before);
  assert.equal(offerFor(db, "legado").description, "Linha 1\nLinha 2");
});

test("Edição editorial valida limites e nunca altera termos nem encomendas", t => {
  const db = setup(t);
  const r = submitOrder(db, buyer("legado"));
  const terms = { ...db.prepare("SELECT title,price,delivery,max_qty FROM links").get() };
  const order = { ...db.prepare("SELECT price,delivery,total,qty FROM orders").get() };
  assert.equal(updateOfferEditorial(db, { slug: "legado", revision: 1, headline: "x".repeat(121), description: "" }).status, "invalid");
  assert.equal(updateOfferEditorial(db, { slug: "legado", revision: 1, headline: "", description: "x".repeat(1001) }).status, "invalid");
  assert.equal(updateOfferEditorial(db, { slug: "legado", revision: 1, headline: "  ", description: "" }).status, "unchanged");
  assert.equal(updateOfferEditorial(db, { slug: "legado", revision: 1, headline: "Novo destaque", description: "Descrição" }).status, "ok");
  assert.deepEqual({ ...db.prepare("SELECT title,price,delivery,max_qty FROM links").get() }, terms);
  assert.deepEqual({ ...db.prepare("SELECT price,delivery,total,qty FROM orders WHERE ref=?").get(r.ref) }, order);
});

test("Oferta pausada rejeita nova encomenda sem escrita; replay anterior preservado; reactivação aceita", t => {
  const db = setup(t);
  const first = buyer("legado"), accepted = submitOrder(db, first);
  assert.equal(accepted.status, "created");
  assert.equal(setOfferState(db, { slug: "legado", revision: 1, state: "paused" }), "ok");
  assert.deepEqual(submitOrder(db, buyer("legado")), { status: "paused" });
  assert.deepEqual(submitOrder(db, first), { status: "replayed", ref: accepted.ref });
  assert.deepEqual(submitOrder(db, { ...first, name: "Outro" }), { status: "conflict" });
  assert.equal(db.prepare("SELECT COUNT(*) n FROM orders").get().n, 1);
  assert.equal(setOfferState(db, { slug: "legado", revision: 2, state: "published" }), "ok");
  assert.equal(submitOrder(db, buyer("legado")).status, "created");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM orders").get().n, 2);
});

test("Pausa concorrente por outra ligação: encomenda em curso termina antes; seguinte é recusada", t => {
  const dir = mkdtempSync(join(tmpdir(), "offer-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "db.sqlite");
  const a = setup(t, path);
  a.exec("PRAGMA journal_mode=WAL");
  const b = new DatabaseSync(path); t.after(() => b.close());
  b.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=0");
  // Connection A holds the write lock as an in-flight order transaction would.
  a.exec("BEGIN IMMEDIATE");
  a.prepare("INSERT INTO orders(ref,slug,submission,name,phone,province,city,bairro,address,qty,price,delivery,total) VALUES ('ENC-em-curso','legado',?,'A','841234567','Maputo','Matola','','Rua',1,99900,10000,109900)").run(randomUUID());
  assert.throws(() => setOfferState(b, { slug: "legado", revision: 1, state: "paused" }), /locked|busy/i);
  a.exec("COMMIT");
  assert.equal(setOfferState(b, { slug: "legado", revision: 1, state: "paused" }), "ok");
  assert.deepEqual(submitOrder(a, buyer("legado")), { status: "paused" });
  assert.equal(a.prepare("SELECT COUNT(*) n FROM orders").get().n, 1);
});

test("Sem tabela de ofertas (base anterior), submissão continua a aceitar", t => {
  const db = new DatabaseSync(":memory:"); t.after(() => db.close());
  db.exec(schema + "INSERT INTO links VALUES ('x','Creme',99900,10000,2,'',1);");
  assert.equal(submitOrder(db, buyer("x")).status, "created");
  assert.equal(offerFor(db, "x").state, "published");
});
