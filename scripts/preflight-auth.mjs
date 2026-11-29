// Authentication mode as the application decides it: an individual owner row in
// identity_owner replaces the legacy SELLER_PASSWORD (see backend/identity/repository.mjs).
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const TEMPLATE = /generate|example|change|password/i;

export function detectAuthMode(dbPath) {
  if (!dbPath || !existsSync(dbPath)) return { mode: "legacy", detail: "database not created yet" };
  let conn;
  try {
    conn = new DatabaseSync(dbPath, { readOnly: true });
    const table = conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='identity_owner'").get();
    if (!table) return { mode: "legacy", detail: "identity_owner table absent" };
    const owner = conn.prepare("SELECT username,length(salt) AS s,length(password_hash) AS h FROM identity_owner WHERE id=1").get();
    if (!owner) return { mode: "legacy", detail: "no owner configured" };
    if (owner.s !== 32 || owner.h !== 128 || !/^[a-z0-9][a-z0-9._@+-]{2,119}$/.test(owner.username))
      return { mode: "invalid", detail: "owner record malformed" };
    return { mode: "owner", detail: "individual owner configured" };
  } catch (error) {
    return { mode: "invalid", detail: "cannot read CHECKOUT_DB: " + error.message };
  } finally {
    conn?.close();
  }
}

export function authChecks(env, auth) {
  const problems = [], warnings = [];
  const secret = env.SELLER_PASSWORD || "";
  if (auth.mode === "invalid") problems.push("authentication state unreadable: " + auth.detail);
  else if (auth.mode === "legacy") {
    if (secret.length < 20 || TEMPLATE.test(secret))
      problems.push("legacy mode: SELLER_PASSWORD must be a random secret of at least 20 characters, not the template value (or configure the owner with scripts/configure-owner.mjs)");
  } else if (secret) {
    warnings.push("SELLER_PASSWORD is ignored while the individual owner is configured; remove it from the runtime environment");
  }
  return { problems, warnings };
}
