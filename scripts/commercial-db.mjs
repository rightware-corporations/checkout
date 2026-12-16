// Check the commercial file, or take an atomic SQLite snapshot into a new file.
// Restores are staged at a new path. Switch the configured path only with the service stopped.
import { DatabaseSync, backup } from "node:sqlite";
import { closeSync, openSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { openStore, one } from "../src/backend/commercial/core.mjs";
process.umask(0o077);
const [op, source, target] = process.argv.slice(2);
function verify(db) {
  if (
    one(db, "PRAGMA quick_check").quick_check !== "ok" ||
    one(db, "PRAGMA foreign_key_check") ||
    one(db, "SELECT n FROM ox_version")?.n !== 1 ||
    !one(
      db,
      "SELECT id FROM accounts WHERE role='admin' AND disabled=0 AND secret IS NOT NULL",
    )
  )
    throw Error("Invalid database or administrator missing");
}
if (
  !["check", "backup", "restore"].includes(op) ||
  !isAbsolute(source || "") ||
  !statSync(source).isFile()
)
  throw Error("Expected check|backup|restore and absolute path");
const db = new DatabaseSync(source, { readOnly: true });
try {
  verify(db);
  if (op !== "check") {
    if (!isAbsolute(target || ""))
      throw Error("Expected new absolute output path");
    closeSync(openSync(target, "wx", 0o600));
    await backup(db, target);
    const copy = openStore(target);
    try {
      if (op === "restore")
        copy.exec(
          "BEGIN IMMEDIATE; DELETE FROM sessions; UPDATE accounts SET invite=NULL,deadline=NULL; DELETE FROM recovery_tokens; DELETE FROM recovery_requests; COMMIT;",
        );
      verify(copy);
    } finally {
      copy.close();
    }
  }
  console.log("Commercial database " + op + " OK");
} finally {
  db.close();
}
