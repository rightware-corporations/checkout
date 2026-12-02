// Authentication mode as the application decides it: an individual owner row in
// identity_owner replaces the legacy SELLER_PASSWORD (see backend/identity/repository.mjs).
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { preexistingData } from "../src/backend/onboarding/preexisting.mjs";

const TEMPLATE = /generate|example|change|password/i;

// RC03 enrollment readiness, read-only: administrator row and absence of commercial records.
function enrollmentState(conn) {
  const has = name => Boolean(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name));
  let admin = "absent";
  if (has("admin_identity")) {
    const row = conn.prepare("SELECT username,length(salt) AS s,length(password_hash) AS h FROM admin_identity WHERE id=1").get();
    admin = !row ? "absent" : row.s === 32 && row.h === 128 && /^[a-z0-9][a-z0-9._@+-]{2,119}$/.test(row.username) ? "configured" : "malformed";
  }
  const data = preexistingData(conn);
  return { admin, commerce: data.length > 0, preexisting: data };
}

export function detectAuthMode(dbPath) {
  if (!dbPath || !existsSync(dbPath)) return { mode: "legacy", detail: "database not created yet" };
  let conn;
  try {
    conn = new DatabaseSync(dbPath, { readOnly: true });
    const table = conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='identity_owner'").get();
    if (!table) return { mode: "legacy", detail: "identity_owner table absent", ...enrollmentState(conn) };
    const owner = conn.prepare("SELECT username,length(salt) AS s,length(password_hash) AS h FROM identity_owner WHERE id=1").get();
    if (!owner) return { mode: "legacy", detail: "no owner configured", ...enrollmentState(conn) };
    if (owner.s !== 32 || owner.h !== 128 || !/^[a-z0-9][a-z0-9._@+-]{2,119}$/.test(owner.username))
      return { mode: "invalid", detail: "owner record malformed" };
    return { mode: "owner", detail: "individual owner configured" };
  } catch (error) {
    return { mode: "invalid", detail: "cannot read CHECKOUT_DB: " + error.message };
  } finally {
    conn?.close();
  }
}

// No owner and no legacy secret = enrollment (RC03); the legacy fallback is never implied.
export function effectiveAuthMode(env, auth) {
  return auth.mode === "legacy" && !env.SELLER_PASSWORD ? "enrollment" : auth.mode;
}

export function authChecks(env, auth) {
  const problems = [], warnings = [];
  const secret = env.SELLER_PASSWORD || "";
  if (auth.mode === "invalid") problems.push("authentication state unreadable: " + auth.detail);
  else if (effectiveAuthMode(env, auth) === "enrollment") {
    // RC03 enrollment mode: no owner yet and NO legacy fallback. Requires the offline-provisioned
    // administrator and a store without commercial records; anything else fails closed.
    if (auth.admin !== "configured") problems.push("enrollment mode: provision the administrator offline with scripts/configure-admin.mjs (admin " + (auth.admin ?? "absent") + ")");
    if (auth.commerce) problems.push("enrollment mode: preexisting store data without an owner (" + auth.preexisting.join(", ") + "); configure the owner offline (scripts/configure-owner.mjs) instead of opening enrollment");
  } else if (auth.mode === "legacy") {
    if (secret.length < 20 || TEMPLATE.test(secret))
      problems.push("legacy mode: SELLER_PASSWORD must be a random secret of at least 20 characters, not the template value (or configure the owner with scripts/configure-owner.mjs)");
  } else if (secret) {
    warnings.push("SELLER_PASSWORD is ignored while the individual owner is configured; remove it from the runtime environment");
  }
  if (auth.admin === "malformed") problems.push("administrator record malformed");
  return { problems, warnings };
}
