// Framework-independent assisted recovery. No public routes or live transport enabled.
import { createHash } from "node:crypto";
import { address, limit, live, one, random, Rule, session, tx } from "./core.mjs";
import { deriveKey } from "../identity/kdf.mjs";

const WINDOW = 15 * 60 * 1000;
const hash = value => createHash("sha256").update(value).digest("hex");
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const denied = () => new Rule("Recuperação inválida ou indisponível.");
function assert(ok) { if (!ok) throw denied(); }
function eligible(db, a) {
  if (!a || a.disabled || !a.secret || a.role === "admin") return false;
  const s = one(db, "SELECT * FROM shops WHERE id=?", a.shop);
  return s && !s.blocked && s.status === "active" && (live(s) || ["owner","support","finance","courier"].includes(a.role));
}
function verified(db, a) {
  return eligible(db, a) && !!one(db,
    "SELECT account FROM recovery_channels WHERE account=? AND email=?", a.id, a.email);
}
function audit(db, event, actor, a) {
  run(db, "INSERT INTO commercial_audit(event,actor,shop,target,created) VALUES(?,?,?,?,?)",
    event, actor, a.shop, a.id, Date.now());
}
function administrator(db, token) {
  const admin = session(db, token);
  assert(admin?.role === "admin");
  return admin;
}

// Only an administrator who has independently verified control of the channel
// and the account holder's identity may attest it. Never infer this from signup.
export function attestRecoveryChannel(db, token, accountId, email, confirmed) {
  return tx(db, () => {
    const admin = administrator(db, token);
    const a = one(db, "SELECT * FROM accounts WHERE id=?", accountId);
    assert(confirmed === true && eligible(db, a) && address(email) === a.email);
    run(db, "INSERT INTO recovery_channels VALUES(?,?,?,?) ON CONFLICT(account) DO UPDATE SET email=excluded.email,verified_at=excluded.verified_at,verified_by=excluded.verified_by",
      a.id, a.email, Date.now(), admin.id);
    run(db, "DELETE FROM recovery_tokens WHERE account=?", a.id);
    run(db, "DELETE FROM recovery_requests WHERE account=?", a.id);
    audit(db, "recovery_channel_attested", admin.id, a);
  });
}

// Uniform public contract. Does not send anything, including for an existing account.
// Rate limiting errors are deliberately indistinguishable from ineligible accounts.
export function requestRecovery(db, emailInput) {
  try {
    const email = address(emailInput);
    limit(db, "recovery-request:" + email, 4, WINDOW);
    tx(db, () => {
      const a = one(db, "SELECT * FROM accounts WHERE email=?", email);
      if (!verified(db, a)) return;
      run(db, "INSERT INTO recovery_requests VALUES(?,?) ON CONFLICT(account) DO UPDATE SET requested=excluded.requested",
        a.id, Date.now());
      audit(db, "recovery_requested", null, a);
    });
  } catch (e) {
    if (!(e instanceof Rule)) throw e;
  }
  return { accepted: true };
}

// Admin must verify the requester on the previously attested channel before calling.
// The injected delivery adapter must deliver privately. No token is returned to HTTP/UI.
// For lab, inject an in-memory test sink. No live adapter is configured by this module.
export async function issueRecovery(db, adminToken, accountId, confirmed, deliver) {
  assert(confirmed === true && typeof deliver === "function");
  const challenge = tx(db, () => {
    const admin = administrator(db, adminToken);
    const a = one(db, "SELECT * FROM accounts WHERE id=?", accountId);
    assert(verified(db, a));
    const request = one(db, "SELECT requested FROM recovery_requests WHERE account=?", a.id);
    assert(request && request.requested > Date.now() - WINDOW);
    const token = random(), digest = hash(token);
    run(db, "INSERT INTO recovery_tokens VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET hash=excluded.hash,expires=excluded.expires",
      a.id, digest, Date.now() + WINDOW);
    run(db, "DELETE FROM recovery_requests WHERE account=?", a.id);
    audit(db, "recovery_issued", admin.id, a);
    return { account: a.id, email: a.email, token, digest, expiresInSeconds: WINDOW / 1000 };
  });
  try {
    await deliver({ email: challenge.email, token: challenge.token, expiresInSeconds: challenge.expiresInSeconds });
  } catch {
    tx(db, () => {
      run(db, "DELETE FROM recovery_tokens WHERE account=? AND hash=?", challenge.account, challenge.digest);
      const a = one(db, "SELECT * FROM accounts WHERE id=?", challenge.account);
      audit(db, "recovery_delivery_failed", null, a);
    });
    throw new Rule("Canal de recuperação indisponível.");
  }
  return { issued: true };
}

export async function completeRecovery(db, input) {
  const email = address(input.email);
  limit(db, "recovery-complete:" + email, 8, WINDOW);
  assert(typeof input.token === "string" && /^[a-f0-9]{48}$/.test(input.token));
  assert(typeof input.password === "string" && input.password.length >= 12 &&
    input.password.length <= 128 && input.password === input.confirmation);
  const digest = hash(input.token);
  const candidate = one(db, "SELECT * FROM accounts WHERE email=?", email);
  function valid(a) {
    return verified(db, a) && one(db,
      "SELECT account FROM recovery_tokens WHERE account=? AND hash=? AND expires>?",
      a.id, digest, Date.now());
  }
  assert(valid(candidate));
  const salt = random(), secret = await deriveKey(input.password, salt);
  return tx(db, () => {
    const a = one(db, "SELECT * FROM accounts WHERE id=?", candidate.id);
    assert(a?.email === email && a.secret === candidate.secret &&
      a.salt === candidate.salt && valid(a));
    assert(run(db, "DELETE FROM recovery_tokens WHERE account=? AND hash=?", a.id, digest).changes === 1);
    run(db, "UPDATE accounts SET salt=?,secret=?,invite=NULL,deadline=NULL WHERE id=?", salt, secret, a.id);
    run(db, "DELETE FROM recovery_requests WHERE account=?", a.id);
    run(db, "DELETE FROM sessions WHERE account=?", a.id);
    audit(db, "recovery_completed", a.id, a);
    return { completed: true };
  });
}
