// OX-VISUAL: deterministic FICTITIOUS demo database for visual QA (disposable only).
// Uses the application's own repositories and the db() initialisation order read from
// src/backend/persistence/sqlite.js, so the schema is exactly the running one.
// Usage: node tests/visual/seed_demo.mjs <new-db-path> <out-json (0600)>
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { randomUUID, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const [dbPath, outPath, mode] = process.argv.slice(2); // mode "empty": owner only (empty states)
if (!dbPath || !outPath || existsSync(dbPath)) throw new Error("usage: seed_demo.mjs <NEW db path> <out json>");
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const backend = join(root, "src/backend");
const sqliteSrc = readFileSync(join(backend, "persistence/sqlite.js"), "utf8");
const imports = Object.fromEntries([...sqliteSrc.matchAll(/import \{([^}]+)\} from "([^"]+)"/g)].flatMap(([, n, f]) => n.split(",").map(x => [x.trim(), f])));
const mod = async rel => import(pathToFileURL(join(backend, rel)).href);
const conn = new DatabaseSync(dbPath);
conn.exec(sqliteSrc.match(/conn\.exec\(`([\s\S]*?)`\);/)[1]);
for (const name of sqliteSrc.match(/try \{([^}]*)\}/)[1].match(/ensure\w+/g)) (await mod(join("persistence", imports[name])))[name](conn);

const { configureOwner, authenticate } = await mod("identity/repository.mjs");
const { inviteMember, activateMember } = await mod("team/repository.mjs");
const { createProduct, publishCatalogLink } = await mod("catalog/repository.mjs");
const { setOfferState, updateOfferEditorial, offerFor } = await mod("catalog/offers.mjs");
const { recordMovement, inventoryFor } = await mod("inventory/repository.mjs");
const { enableStockManagement } = await mod("inventory/policy.mjs");
const { transitionReservation } = await mod("inventory/reservations.mjs");
const { submitOrder } = await mod("orders/submission.mjs");
const { recordOrderState } = await mod("orders/history.mjs");
const { recordCollection, collectionFor } = await mod("finance/repository.mjs");
const { saveSettings, storeSettings } = await mod("settings/repository.mjs");
const { requestStockCorrection } = await mod("team/stock-requests.mjs");
const { proposeDeclaration } = await mod("team/finance-requests.mjs");
const { actAttendance, attendanceFor } = await mod("team/attendance.mjs");
const { actCourier } = await mod("team/courier.mjs");
const ok = (v, label) => { if (v !== "ok" && v?.status !== "ok" && v?.status !== "created") throw new Error(`seed ${label}: ${JSON.stringify(v)}`); return v; };
const secret = () => randomBytes(18).toString("base64url");

const out = { owner: { username: "proprietario.demo", password: secret() }, members: {} };
ok(configureOwner(conn, out.owner), "owner");
out.owner.token = authenticate(conn, out.owner).token;
const s = storeSettings(conn);
ok(saveSettings(conn, { revision: s.revision, name: "Loja Demonstração Maputo", phone: "+258 84 000 0000", email: "loja@exemplo.invalid", notification_filter: s.notification_filter }), "settings");

if (mode === "empty") {
  conn.close(); writeFileSync(outPath, JSON.stringify({ ...out, refs: [], products: [], members: {} }, null, 1), { mode: 0o600 });
  console.log("empty demo seeded: owner only"); process.exit(0);
}
const roles = { "ana.atendimento": "atendimento", "rui.stock": "stock", "eva.financeiro": "financeiro", "joao.estafeta": "estafeta" };
for (const [username, role] of Object.entries(roles)) {
  const code = inviteMember(conn, { ownerToken: out.owner.token, username, role }).code;
  const password = secret();
  out.members[username] = { role, password, token: activateMember(conn, { username, code, password }).token };
}
inviteMember(conn, { ownerToken: out.owner.token, username: "convite.pendente", role: "atendimento" });

const catalog = [
  ["Auscultadores Sem Fios Pro", 249000, "Áudio com cancelamento de ruído, 30 h de bateria.", 12, true],
  ["Teclado Mecânico Compacto", 189000, "Layout PT, switches lineares.", 8, true],
  ["Rato Óptico Ergonómico", 79000, "", 2, false],
  ["Monitor 24\" IPS", 899000, "Full HD, 75 Hz.", null, false],
  ["Carregador USB-C 65 W", 129000, "", 30, false],
  ["Cabo HDMI 2 m", 25000, "", 0, false],
  // Stress: long name and large value (layout coverage for long texts and big figures).
  ["Conjunto Profissional de Ferramentas Eléctricas Sem Fios com Bateria de Lítio de Longa Duração e Maleta Reforçada", 125000000, "Descrição longa de demonstração para verificar quebras de linha em ecrãs estreitos e largos.", null, false],
];
const products = [];
for (const [name, price, description, stock, managed] of catalog) {
  const id = createProduct(conn, { name, description, price, image: "" });
  const slug = randomBytes(9).toString("hex");
  ok(publishCatalogLink(conn, { productId: id, revision: 1, slug, terms: { price: String(price / 100), delivery: "150", max: "5" }, bairro: true }), "link");
  if (stock !== null) ok(recordMovement(conn, { productId: id, operation: randomUUID(), revision: 0, quantity: stock, reason: "Contagem inicial" }), "stock");
  if (managed) ok(enableStockManagement(conn, id), "managed");
  products.push({ id, name, slug, managed });
}
ok(updateOfferEditorial(conn, { slug: products[0].slug, revision: offerFor(conn, products[0].slug).revision, headline: "Som limpo, o dia todo", description: "Entrega em Maputo e Matola em 24 h." }), "editorial");
ok(setOfferState(conn, { slug: products[4].slug, revision: offerFor(conn, products[4].slug).revision, state: "paused" }), "pause");

const buyers = [["Maria Dlamini", "Maputo", "Maputo"], ["Carlos Mavie", "Maputo", "Matola"], ["Ana Tembe", "Gaza", "Xai-Xai"], ["João Macamo", "Sofala", "Beira"],
  ["Luísa Nhantumbo", "Inhambane", "Maxixe"], ["Pedro Cossa", "Maputo", "Maputo"], ["Teresa Mondlane", "Nampula", "Nampula"], ["Rafael Sitoe", "Maputo", "Boane"]];
const orders = [];
const buy = (p, qty, b) => { const r = submitOrder(conn, { slug: p.slug, submission: randomUUID(), qty, name: b[0], phone: "84" + String(1000000 + orders.length * 7919).slice(-7), province: b[1], city: b[2], bairro: "Central", address: "Av. Exemplo, " + (100 + orders.length) }); ok(r, "order"); orders.push({ ref: r.ref, product: p }); return r.ref; };
const plan = [[0, 1], [0, 2], [1, 1], [0, 1], [1, 2], [2, 1], [3, 1], [3, 1], [2, 2], [5, 3], [3, 1], [1, 1], [6, 3]];
plan.forEach(([pi, q], i) => buy(products[pi], q, buyers[i % buyers.length]));
const go = (ref, ev) => ok(transitionReservation(conn, ref, ev, randomUUID()), "custody " + ev);
go(orders[0].ref, "dispatch"); go(orders[0].ref, "deliver");
go(orders[1].ref, "dispatch");
go(orders[2].ref, "dispatch"); go(orders[2].ref, "return_confirmed");
go(orders[4].ref, "cancel");
go(orders[11].ref, "dispatch");
ok(recordOrderState(conn, orders[5].ref, "Em processamento"), "state");
ok(recordOrderState(conn, orders[6].ref, "Entregue"), "state");
ok(recordOrderState(conn, orders[7].ref, "Entregue"), "state");
ok(recordOrderState(conn, orders[9].ref, "Cancelada"), "state");
const col = (ref, kind, amount) => ok(recordCollection(conn, { ref, operation: randomUUID(), revision: collectionFor(conn, ref).revision, kind, amount, reason: "Conferência demo" }), "collection");
col(orders[0].ref, "declare", collectionFor(conn, orders[0].ref).expected); col(orders[0].ref, "check", collectionFor(conn, orders[0].ref).expected);
col(orders[6].ref, "declare", 800000);

const tok = u => out.members[u].token;
ok(actAttendance(conn, { token: tok("ana.atendimento"), ref: orders[3].ref, operation: randomUUID(), revision: attendanceFor(conn, orders[3].ref).revision, action: "claim" }), "claim");
ok(actAttendance(conn, { token: tok("ana.atendimento"), ref: orders[8].ref, operation: randomUUID(), revision: 0, action: "claim" }), "claim2");
ok(actAttendance(conn, { token: tok("ana.atendimento"), ref: orders[8].ref, operation: randomUUID(), revision: attendanceFor(conn, orders[8].ref).revision, action: "needs_owner" }), "flag");
ok(requestStockCorrection(conn, { token: tok("rui.stock"), id: randomUUID(), productId: products[2].id, revision: inventoryFor(conn, products[2].id).revision, delta: 3, reason: "Recontagem do armazém" }), "stock proposal");
ok(proposeDeclaration(conn, { token: tok("eva.financeiro"), id: randomUUID(), ref: orders[7].ref, revision: collectionFor(conn, orders[7].ref).revision, amount: 914000, reason: "Numerário entregue pelo estafeta" }), "finance proposal");
const custodyRev = ref => conn.prepare("SELECT count(*) n FROM stock_custody_events WHERE ref=?").get(ref).n;
ok(actCourier(conn, { token: out.owner.token, ownerMode: true, ref: orders[1].ref, operation: randomUUID(), revision: 0, custodyRevision: custodyRev(orders[1].ref), action: "assign", assignee: "joao.estafeta", reason: "Rota Maputo", enabled: true }), "courier assign");

out.refs = orders.map(o => o.ref);
out.products = products.map(p => ({ id: p.id, slug: p.slug, name: p.name }));
out.paused_slug = products[4].slug;
out.legacy_route_id = products[0].id;
conn.close();
writeFileSync(outPath, JSON.stringify(out, null, 1), { mode: 0o600 });
console.log("demo seeded:", orders.length, "orders,", products.length, "products, 5 profiles");
