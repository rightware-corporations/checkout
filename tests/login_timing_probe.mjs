// FULL-QA-09: server-side timing of authentication outcomes (disposable temp DB).
// Measures the engine functions directly to separate code-path cost from network noise.
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureIdentity, configureOwner, authenticate } from "../src/backend/identity/repository.mjs";
import { ensureTeam, inviteMember, activateMember, authenticateMember } from "../src/backend/team/repository.mjs";

const dir = mkdtempSync(join(tmpdir(), "timing-"));
const db = new DatabaseSync(join(dir, "db.sqlite"));
db.exec("PRAGMA foreign_keys=ON; CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);");
ensureIdentity(db); ensureTeam(db);
configureOwner(db, { username: "dona.tempo", password: "qa-owner-password-2026" });
const owner = authenticate(db, { username: "dona.tempo", password: "qa-owner-password-2026" }).token;
for (const u of ["ana.tempo", "bia.tempo"]) activateMember(db, { username: u, code: inviteMember(db, { ownerToken: owner, username: u, role: "atendimento" }).code, password: "qa-team-password-2026" });
const time = (fn, n = 8) => { const t = []; for (let i = 0; i < n; i++) { const s = process.hrtime.bigint(); fn(i); t.push(Number(process.hrtime.bigint() - s) / 1e6); } t.sort((a, b) => a - b); return +t[n >> 1].toFixed(1); };
const wrong = i => "senha-errada-" + i + "-xxxxxx";
const res = {};
// The clock advances per sample so that measurement itself never trips a lockout.
let now = Date.now(); const fresh = () => (now += 400000);
res.team_unknown_fresh = time(i => authenticateMember(db, { username: "nao.existe" + i, password: wrong(i), now: fresh() }));
res.team_known_wrong = time(i => authenticateMember(db, { username: "ana.tempo", password: wrong(i), now: fresh() }));
res.owner_unknown_fresh = time(i => authenticate(db, { username: "nao.existe" + i, password: wrong(i), now: fresh() }));
res.owner_known_wrong = time(i => authenticate(db, { username: "dona.tempo", password: wrong(i), now: fresh() }));
// Saturate the shared unknown bucket and bia's own bucket at a fixed instant, then measure inside the window.
const t0 = fresh();
for (let i = 0; i < 8; i++) { authenticateMember(db, { username: "fantasma" + i, password: wrong(i), now: t0 }); authenticateMember(db, { username: "bia.tempo", password: wrong(i), now: t0 }); authenticate(db, { username: "intruso" + i, password: wrong(i), now: t0 }); }
res.team_unknown_saturated = time(i => authenticateMember(db, { username: "talvez" + i, password: wrong(i), now: t0 + 1 }));
res.team_known_wrong_while_unknown_saturated = time(i => authenticateMember(db, { username: "ana.tempo", password: wrong(i), now: t0 + 1 }));
res.team_locked_account = time(i => authenticateMember(db, { username: "bia.tempo", password: wrong(i), now: t0 + 1 }));
res.owner_unknown_saturated = time(i => authenticate(db, { username: "outro" + i, password: wrong(i), now: t0 + 1 }));
res.owner_known_wrong_while_unknown_saturated = time(i => authenticate(db, { username: "dona.tempo", password: wrong(i), now: t0 + 1 }));
console.log(JSON.stringify(res, null, 1));
db.close(); rmSync(dir, { recursive: true, force: true });
