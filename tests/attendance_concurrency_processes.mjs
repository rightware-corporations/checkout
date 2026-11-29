// FULL-OPS-02 / triage regression: simultaneous claims and claim-vs-reopen races through
// independent SQLite connections (one per process). Disposable temp DB only.
// Usage: node tests/attendance_concurrency_processes.mjs [workers]
import { fork } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureIdentity, configureOwner, authenticate } from "../src/backend/identity/repository.mjs";
import { ensureTeam, inviteMember, activateMember } from "../src/backend/team/repository.mjs";
import { ensureAttendance, attendanceFor, actAttendance } from "../src/backend/team/attendance.mjs";

const open = path => { const c = new DatabaseSync(path); c.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;"); return c; };

if (process.env.TRIAGE_WORKER) {
  const conn = open(process.env.TRIAGE_DB), job = JSON.parse(process.env.TRIAGE_JOB);
  while (Date.now() < Number(process.env.TRIAGE_START)) { /* aligned start */ }
  let status;
  try { status = actAttendance(conn, { ...job, operation: randomUUID() }); } catch (e) { status = "error:" + e.message; }
  process.send(status); conn.close();
} else {
  const workers = Number(process.argv[2] || 6);
  const dir = mkdtempSync(join(tmpdir(), "triage-")), path = join(dir, "db.sqlite");
  try {
    const db = open(path);
    db.exec(`CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);
      CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT); INSERT INTO links VALUES ('a','QA');
      CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT REFERENCES links(slug),qty INTEGER,state TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO orders(ref,slug,qty,state) VALUES ('A','a',1,'Recebida'),('B','a',1,'Recebida');`);
    ensureIdentity(db); ensureTeam(db); ensureAttendance(db);
    const now = Date.now();
    configureOwner(db, { username: "owner.qa", password: "qa-owner-password-2026" });
    const ownerToken = authenticate(db, { username: "owner.qa", password: "qa-owner-password-2026", now }).token;
    const tokens = [];
    for (let i = 0; i < workers; i++) {
      const code = inviteMember(db, { ownerToken, username: `desk${i}.qa`, role: "atendimento", now }).code;
      tokens.push(activateMember(db, { username: `desk${i}.qa`, code, password: "qa-team-password-2026", now }).token);
    }
    const race = jobs => {
      const start = Date.now() + 1200;
      return Promise.all(jobs.map(job => new Promise(resolve => {
        const child = fork(new URL(import.meta.url), [], { env: { ...process.env, TRIAGE_WORKER: "1", TRIAGE_DB: path, TRIAGE_START: String(start), TRIAGE_JOB: JSON.stringify(job) } });
        child.once("message", resolve); child.once("exit", code => code && resolve("exit:" + code));
      })));
    };
    const tally = list => list.reduce((t, s) => ({ ...t, [s]: (t[s] || 0) + 1 }), {});
    const failures = [];

    // 1. N members claim the same open order at the same revision.
    const claims = await race(tokens.map(token => ({ token, ref: "A", revision: 0, action: "claim" })));
    const a = attendanceFor(db, "A");
    const events = db.prepare("SELECT COUNT(*) n FROM attendance_events WHERE ref='A'").get().n;
    console.log("claim race", JSON.stringify(tally(claims)), JSON.stringify(a));
    if (tally(claims).ok !== 1 || tally(claims).stale !== workers - 1 || a.state !== "claimed" || events !== 1) failures.push("exclusive claim");
    const winner = tokens[claims.indexOf("ok")];

    // 2. Winner concludes while the owner reopens, both at the same revision.
    const mixed = await race([{ token: winner, ref: "A", revision: a.revision, action: "reviewed" }, { token: ownerToken, owner: true, ref: "A", revision: a.revision, action: "reopen" }]);
    const after = attendanceFor(db, "A");
    console.log("conclude vs reopen", JSON.stringify(mixed), JSON.stringify(after));
    if (tally(mixed).ok !== 1 || tally(mixed).stale !== 1) failures.push("conclude/reopen race");

    // 3. Non-winners and the owner cannot act on someone else's claim on B.
    const b0 = actAttendance(db, { token: tokens[0], ref: "B", operation: randomUUID(), revision: 0, action: "claim", now: Date.now() });
    const b = attendanceFor(db, "B");
    const steal = await race(tokens.slice(1).map(token => ({ token, ref: "B", revision: b.revision, action: "reviewed" })).concat([{ token: ownerToken, ref: "B", revision: b.revision, action: "reviewed" }]));
    console.log("steal attempts", b0, JSON.stringify(tally(steal)), JSON.stringify(attendanceFor(db, "B")));
    if (b0 !== "ok" || tally(steal).forbidden !== workers || attendanceFor(db, "B").revision !== b.revision) failures.push("foreign claim");
    db.close();
    console.log(failures.length ? "FAIL: " + failures.join(", ") : `PASS: ${workers} processes; exclusive claim, single winner in conclude/reopen race, foreign claim untouchable`);
    process.exitCode = failures.length ? 1 : 0;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
