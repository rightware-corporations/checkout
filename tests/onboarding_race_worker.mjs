// Separate-process worker for the RC03 concurrency test (real SQLite locking between processes).
// Usage: node onboarding_race_worker.mjs <db> approve <adminToken> <applicationId>
//        node onboarding_race_worker.mjs <db> activate <username> <code> <password>
import { DatabaseSync } from "node:sqlite";
import { decideApplication, activateMerchantAsync } from "../src/backend/onboarding/repository.mjs";
const [path, mode, a, b, c] = process.argv.slice(2);
const conn = new DatabaseSync(path);
conn.exec("PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON;");
try {
  if (mode === "approve") process.stdout.write(decideApplication(conn, { token: a, id: b, decision: "approve", env: {} }).status);
  else process.stdout.write((await activateMerchantAsync(conn, { username: a, code: b, password: c, passwordConfirm: c, env: {} })).status);
} finally { conn.close(); }
