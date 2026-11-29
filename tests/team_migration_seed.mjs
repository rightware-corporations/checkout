// FULL-QA-09: build a populated database with the code of an OLDER release, so the current
// release can be started on it and its additive/role migrations verified.
// Usage: node tests/team_migration_seed.mjs <old-release-root> <new-db-path> <out-json>
// DISPOSABLE DATABASES ONLY. Credentials are random and written only to <out-json> in a scratch dir.
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const [root, dbPath, outPath] = process.argv.slice(2);
const sqliteFile = join(root, "src/backend/persistence/sqlite.js");
const source = readFileSync(sqliteFile, "utf8");
const imports = Object.fromEntries([...source.matchAll(/import \{([^}]+)\} from "([^"]+)"/g)].flatMap(([, names, from]) =>
  names.split(",").map(n => [n.trim(), from])));
const baseSql = source.match(/conn\.exec\(`([\s\S]*?)`\);/)[1];
const order = source.match(/try \{([^}]*)\}/)[1].match(/ensure\w+/g);
const mod = async (name, rel) => (await import(pathToFileURL(join(dirname(sqliteFile), rel)).href))[name];
const fn = async name => mod(name, imports[name] ?? (() => { throw new Error("no import for " + name); })());

const conn = new DatabaseSync(dbPath);
conn.exec(baseSql);
for (const name of order) (await fn(name))(conn);

const from = async (rel, name) => mod(name, rel);
const identity = "../identity/repository.mjs", team = "../team/repository.mjs";
const configureOwner = await from(identity, "configureOwner"), authenticate = await from(identity, "authenticate");
const inviteMember = await from(team, "inviteMember"), activateMember = await from(team, "activateMember"), revokeMember = await from(team, "revokeMember");
const createProduct = await from("../catalog/repository.mjs", "createProduct"), publishCatalogLink = await from("../catalog/repository.mjs", "publishCatalogLink");
const recordMovement = await from("../inventory/repository.mjs", "recordMovement"), inventoryFor = await from("../inventory/repository.mjs", "inventoryFor");
const submitOrder = await from("../orders/submission.mjs", "submitOrder"), recordOrderState = await from("../orders/history.mjs", "recordOrderState");

const secret = () => randomBytes(18).toString("base64url");
const out = { owner: { username: "dona.migracao", password: secret() }, members: {} };
assert(configureOwner(conn, { username: out.owner.username, password: out.owner.password }) === "ok", "owner");
const ownerToken = authenticate(conn, { username: out.owner.username, password: out.owner.password }).token;
out.owner.token = ownerToken;
const roles = { "ana.migracao": "atendimento", "caio.migracao": "stock", "eva.revogada": "atendimento", "rui.pendente": "stock" };
if (source.includes("ensureFinanceRequests")) roles["fin.migracao"] = "financeiro";
for (const [username, role] of Object.entries(roles)) {
  const code = inviteMember(conn, { ownerToken, username, role }).code;
  if (username === "rui.pendente") { out.members[username] = { role, code }; continue; }
  const password = secret();
  const token = activateMember(conn, { username, code, password }).token;
  out.members[username] = { role, password, token };
}
assert(revokeMember(conn, { ownerToken, username: "eva.revogada" }) === "ok", "revoke");
delete out.members["eva.revogada"].token;

const productId = createProduct(conn, { name: "Produto Migração", description: "", price: 30000, image: "" });
const slug = randomBytes(9).toString("hex");
assert(publishCatalogLink(conn, { productId, revision: 1, slug, terms: { price: "300", delivery: "20", max: "5" }, bairro: false }) === "ok", "link");
recordMovement(conn, { productId, operation: randomUUID(), revision: 0, quantity: 9, reason: "Contagem" });
const refs = [1, 2, 3].map(() => submitOrder(conn, { slug, submission: randomUUID(), qty: 1, name: "Cliente Migração", phone: "841234567", province: "Maputo", city: "Matola", bairro: "", address: "Rua" }).ref);
recordOrderState(conn, refs[2], "Entregue");
out.refs = refs;

// Optional modules of the old release, only when present there.
const tryRun = async (rel, names, run) => { try { const fns = await Promise.all(names.map(n => from(rel, n))); if (fns.every(Boolean)) await run(...fns); } catch (e) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(e.message)) throw e; } };
await tryRun("../team/attendance.mjs", ["actAttendance"], act =>
  assert(act(conn, { token: out.members["ana.migracao"].token, ref: refs[0], operation: randomUUID(), revision: 0, action: "claim" }) === "ok", "claim"));
await tryRun("../team/stock-requests.mjs", ["requestStockCorrection", "decideStockCorrection"], (request, decide) => {
  const id = randomUUID();
  assert(request(conn, { token: out.members["caio.migracao"].token, id, productId, revision: inventoryFor(conn, productId).revision, delta: 2, reason: "Recontagem" }) === "ok", "proposal");
  assert(decide(conn, { ownerToken, id, decision: "approve", reason: "ok" }) === "ok", "approve");
  assert(request(conn, { token: out.members["caio.migracao"].token, id: randomUUID(), productId, revision: inventoryFor(conn, productId).revision, delta: -1, reason: "Pendente" }) === "ok", "pending proposal");
});
await tryRun("../team/finance-requests.mjs", ["proposeDeclaration"], propose =>
  out.members["fin.migracao"] && assert(propose(conn, { token: out.members["fin.migracao"].token, id: randomUUID(), ref: refs[2], revision: 0, amount: 32000, reason: "Contagem" }) === "ok", "finance proposal"));
// A failed owner login and a failed team login so the throttle/security tables are populated.
authenticate(conn, { username: out.owner.username, password: "errada-" + secret() });
conn.close();
writeFileSync(outPath, JSON.stringify(out), { mode: 0o600 });
console.log("seeded with", root, "ensure order:", order.join(","));
function assert(cond, label) { if (!cond) throw new Error("seed failed: " + label); }
