// RC03 — platform administrator identity and single-store merchant onboarding.
// Admin identity, sessions, throttling and audit live in their own tables: they never share
// rows, digests or cookies with the owner (identity_owner/sessions) or the team (team_*).
// Pure functions over a node:sqlite connection; the server actions are thin wrappers.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { deriveKey, deriveKeySync, DUMMY_SALT, KdfBusyError } from '../identity/kdf.mjs';
import { recordSecurityEvent } from '../identity/security-events.mjs';
import { throttleSubject } from '../identity/throttle.mjs';
import { preexistingData } from './preexisting.mjs';

export const ADMIN_SESSION_MS = 2 * 60 * 60 * 1000;      // fixed lifetime, rotated on every login
export const INVITE_MS = 24 * 60 * 60 * 1000;            // activation code validity (contract: <= 24h)
export const ATTEMPT_LIMIT = 8, ATTEMPT_WINDOW_MS = 5 * 60 * 1000;
export const MAX_PENDING = 100, SUBMISSION_LIMIT = 30, SUBMISSION_WINDOW_MS = 10 * 60 * 1000;
const EVENT_LIMIT = 10000;
const ADMIN_ACTIONS = ['admin_created', 'admin_rotated', 'login_ok', 'login_failed', 'locked', 'session_revoked',
  'application_received', 'application_approved', 'application_rejected', 'invitation_expired', 'merchant_activated', 'activation_failed'];

const sha = s => createHash('sha256').update(s).digest('hex');
const sameHex = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
const normalizeUsername = u => typeof u === 'string' ? u.trim().toLowerCase() : '';
export const validUsername = u => /^[a-z0-9][a-z0-9._@+-]{2,119}$/.test(u);
export const validPassword = p => typeof p === 'string' && Buffer.byteLength(p) >= 16 && Buffer.byteLength(p) <= 256;
const kdfInput = p => typeof p === 'string' && Buffer.byteLength(p) <= 256 ? p : '';
const hex64 = v => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const applicationId = v => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
const sessionDigest = token => sha('admin:' + token);
const inviteDigest = code => sha('invite:' + code);
const iso = ms => new Date(ms).toISOString();
const TEMPLATE = /generate|example|change|password|admin123|orderx/i;

function atomic(conn, fn) {
  conn.exec('BEGIN IMMEDIATE');
  try { const result = fn(); conn.exec('COMMIT'); return result; }
  catch (error) { conn.exec('ROLLBACK'); throw error; }
}

export function ensureOnboarding(conn) {
  conn.exec(`
  CREATE TABLE IF NOT EXISTS admin_identity (
    id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL UNIQUE,
    salt TEXT NOT NULL CHECK(length(salt)=32), password_hash TEXT NOT NULL CHECK(length(password_hash)=128),
    changed TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS admin_sessions (
    digest TEXT PRIMARY KEY CHECK(length(digest)=64), expires INTEGER NOT NULL, created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_attempts (
    subject TEXT PRIMARY KEY, failures INTEGER NOT NULL CHECK(failures BETWEEN 1 AND 8), until_ms INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_events (
    id INTEGER PRIMARY KEY, subject TEXT NOT NULL CHECK(length(subject) BETWEEN 1 AND 128),
    action TEXT NOT NULL CHECK(action IN (${ADMIN_ACTIONS.map(a => `'${a}'`).join(',')})),
    application TEXT CHECK(application IS NULL OR length(application)=32), created TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS admin_events_recent ON admin_events(id DESC);
  CREATE TABLE IF NOT EXISTS merchant_applications (
    id TEXT PRIMARY KEY CHECK(length(id)=32),
    shop_name TEXT NOT NULL CHECK(length(shop_name) BETWEEN 1 AND 100),
    contact_name TEXT NOT NULL CHECK(length(contact_name) BETWEEN 1 AND 120),
    phone TEXT NOT NULL CHECK(length(phone) BETWEEN 1 AND 20),
    email TEXT NOT NULL CHECK(length(email) BETWEEN 3 AND 254),
    username TEXT NOT NULL CHECK(length(username) BETWEEN 3 AND 120),
    status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','activated','expired')),
    created INTEGER NOT NULL, decided INTEGER, activated INTEGER,
    code_digest TEXT UNIQUE CHECK(code_digest IS NULL OR length(code_digest)=64), code_expires INTEGER,
    CHECK((status='approved' AND code_digest IS NOT NULL AND code_expires IS NOT NULL) OR (status<>'approved' AND code_digest IS NULL))
  );
  CREATE INDEX IF NOT EXISTS merchant_applications_queue ON merchant_applications(status, created DESC);
  CREATE UNIQUE INDEX IF NOT EXISTS merchant_applications_one_invitation ON merchant_applications(status) WHERE status='approved';
  CREATE UNIQUE INDEX IF NOT EXISTS merchant_applications_one_activation ON merchant_applications(status) WHERE status='activated';
  CREATE TABLE IF NOT EXISTS onboarding_limits (
    bucket TEXT PRIMARY KEY CHECK(bucket IN ('registration')),
    count INTEGER NOT NULL CHECK(count>=1), window_start INTEGER NOT NULL
  );`);
}

function adminEvent(conn, subject, action, application = null, now = Date.now()) {
  if (!conn.isTransaction) throw new Error('Admin event requires active transaction');
  if (!ADMIN_ACTIONS.includes(action) || !/^(?:unknown|system|account:[a-z0-9][a-z0-9._@+-]{2,119})$/.test(subject)) throw new Error('Invalid admin event');
  const row = conn.prepare('INSERT INTO admin_events(subject,action,application,created) VALUES (?,?,?,?)').run(subject, action, application, iso(now));
  conn.prepare('DELETE FROM admin_events WHERE id<=?').run(Number(row.lastInsertRowid) - EVENT_LIMIT);
}
const tableExists = (conn, name) => Boolean(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name));
const ownerExists = conn => tableExists(conn, 'identity_owner') && Boolean(conn.prepare('SELECT 1 FROM identity_owner WHERE id=1').get());
const storeHasCommerce = conn => preexistingData(conn).length > 0;
export const adminConfigured = conn => Boolean(conn.prepare('SELECT 1 FROM admin_identity WHERE id=1').get());

// Enrollment is open only on a fresh single-store installation: no owner, no legacy shared
// secret and no preexisting store data (products, links, orders, stock, settings, team, sessions). Every other installation fails closed (contract §scope).
export function enrollmentOpen(conn, env = process.env) {
  return !ownerExists(conn) && !env.SELLER_PASSWORD && !storeHasCommerce(conn);
}

// Lazily close invitations whose code expired; the code digest is discarded with them.
function expireInvitations(conn, now) {
  const stale = conn.prepare("SELECT id FROM merchant_applications WHERE status='approved' AND code_expires<=?").all(now);
  for (const { id } of stale) {
    conn.prepare("UPDATE merchant_applications SET status='expired',code_digest=NULL WHERE id=?").run(id);
    adminEvent(conn, 'system', 'invitation_expired', id, now);
  }
}

// ---------- administrator identity (offline provisioning only) ----------
export function configureAdmin(conn, { username, password, rotate = false, now = Date.now() }) {
  username = normalizeUsername(username);
  if (!validUsername(username) || !validPassword(password) || TEMPLATE.test(password)) return 'invalid';
  const salt = randomBytes(16).toString('hex'), derived = deriveKeySync(password, salt);
  return atomic(conn, () => {
    const current = conn.prepare('SELECT username FROM admin_identity WHERE id=1').get();
    if (current && (!rotate || current.username !== username)) return 'conflict';
    if (!current && rotate) return 'missing';
    if (ownerExists(conn) && conn.prepare('SELECT 1 FROM identity_owner WHERE username=?').get(username)) return 'conflict';
    conn.prepare(`INSERT INTO admin_identity(id,username,salt,password_hash) VALUES (1,?,?,?)
      ON CONFLICT(id) DO UPDATE SET salt=excluded.salt,password_hash=excluded.password_hash,changed=CURRENT_TIMESTAMP`).run(username, salt, derived);
    conn.exec('DELETE FROM admin_sessions; DELETE FROM admin_attempts;');
    adminEvent(conn, throttleSubject(username), rotate ? 'admin_rotated' : 'admin_created', null, now);
    return 'ok';
  });
}

function settleAdminLogin(conn, { username, password, now, salt, derived }) {
  return atomic(conn, () => {
    const admin = conn.prepare('SELECT * FROM admin_identity WHERE id=1').get();
    const known = admin && normalizeUsername(username) === admin.username;
    const subject = throttleSubject(known ? admin.username : null);
    const attempt = conn.prepare('SELECT failures,until_ms FROM admin_attempts WHERE subject=?').get(subject);
    const active = attempt && attempt.until_ms > now ? attempt : null;
    if (active && active.failures >= ATTEMPT_LIMIT) return { status: 'limited' };
    const ok = Boolean(known && validPassword(password) && salt === admin.salt && sameHex(derived, admin.password_hash));
    if (!ok) {
      const failures = (active?.failures ?? 0) + 1;
      conn.prepare(`INSERT INTO admin_attempts VALUES (?,?,?) ON CONFLICT(subject) DO UPDATE SET failures=excluded.failures,until_ms=excluded.until_ms`)
        .run(subject, failures, active?.until_ms ?? now + ATTEMPT_WINDOW_MS);
      adminEvent(conn, subject, 'login_failed', null, now);
      if (failures === ATTEMPT_LIMIT) adminEvent(conn, subject, 'locked', null, now);
      return { status: 'invalid' };
    }
    const token = randomBytes(32).toString('hex');
    conn.prepare('DELETE FROM admin_sessions WHERE expires<=?').run(now);
    conn.prepare('INSERT INTO admin_sessions(digest,expires,created) VALUES (?,?,?)').run(sessionDigest(token), now + ADMIN_SESSION_MS, now);
    conn.prepare('DELETE FROM admin_attempts WHERE subject=?').run(subject);
    adminEvent(conn, subject, 'login_ok', null, now);
    return { status: 'ok', token };
  });
}
// Every attempt pays one derivation behind the shared bounded KDF gate (unknown user, locked,
// or no administrator provisioned at all: fail closed with the same cost and reply).
export async function authenticateAdminAsync(conn, { username = '', password, now = Date.now() }) {
  if (!Number.isSafeInteger(now) || now < 0) return { status: 'invalid' };
  const admin = conn.prepare('SELECT salt FROM admin_identity WHERE id=1').get();
  let derived;
  try { derived = await deriveKey(kdfInput(password), admin?.salt ?? DUMMY_SALT); }
  catch (error) { if (error instanceof KdfBusyError) return { status: 'busy' }; throw error; }
  return settleAdminLogin(conn, { username, password, now, salt: admin?.salt ?? null, derived });
}
export function authenticateAdmin(conn, { username = '', password, now = Date.now() }) {
  const admin = conn.prepare('SELECT salt FROM admin_identity WHERE id=1').get();
  const derived = deriveKeySync(kdfInput(password), admin?.salt ?? DUMMY_SALT);
  return settleAdminLogin(conn, { username, password, now, salt: admin?.salt ?? null, derived });
}
export function adminPrincipal(conn, token, now = Date.now()) {
  if (!hex64(token)) return null;
  const row = conn.prepare(`SELECT a.username FROM admin_sessions s JOIN admin_identity a ON a.id=1
    WHERE s.digest=? AND s.expires>?`).get(sessionDigest(token), now);
  return row ? { username: row.username } : null;
}
export function revokeAdminSession(conn, token, now = Date.now()) {
  if (!hex64(token)) return;
  atomic(conn, () => {
    const admin = conn.prepare('SELECT username FROM admin_identity WHERE id=1').get();
    const result = conn.prepare('DELETE FROM admin_sessions WHERE digest=?').run(sessionDigest(token));
    if (result.changes && admin) adminEvent(conn, throttleSubject(admin.username), 'session_revoked', null, now);
  });
}

// ---------- public merchant application ----------
function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const v = value.normalize('NFC').trim().replace(/\s+/g, ' ');
  return v && v.length <= max && !/[\x00-\x1f\x7f<>]/.test(v) ? v : null;
}
// Same rules as store settings, so an approved request can initialise them safely.
export function normalizePhone(value) {
  if (typeof value !== 'string' || value.length > 24) return null;
  const digits = value.replace(/[ -]/g, '');
  return /^(?:\+?258)?\d{9}$/.test(digits) ? '+258' + digits.slice(-9) : null;
}
export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  return v.length <= 254 && /^\S+@[^\s@]+\.[^\s@]+$/.test(v) && v.split('@').length === 2 && !/[<>]/.test(v) ? v : null;
}
export function parseApplication(input) {
  const shopName = cleanText(input.shopName, 100), contactName = cleanText(input.contactName, 120);
  const phone = normalizePhone(input.phone), email = normalizeEmail(input.email), username = normalizeUsername(input.username);
  if (!shopName || !contactName || !phone || !email || !validUsername(username)) return null;
  return { shopName, contactName, phone, email, username };
}
function bumpLimit(conn, bucket, limit, windowMs, now) {
  const row = conn.prepare('SELECT count,window_start FROM onboarding_limits WHERE bucket=?').get(bucket);
  if (row && now - row.window_start < windowMs) {
    if (row.count >= limit) return false;
    conn.prepare('UPDATE onboarding_limits SET count=count+1 WHERE bucket=?').run(bucket);
  } else conn.prepare('INSERT INTO onboarding_limits VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=1,window_start=excluded.window_start').run(bucket, now);
  return true;
}
// Returns 'received' (also for duplicates and closed enrollment, so no account state leaks),
// 'invalid' or 'unavailable' (rate or queue bound reached).
export function registerApplication(conn, input, { now = Date.now(), env = process.env } = {}) {
  const app = parseApplication(input ?? {});
  if (!app) return 'invalid';
  return atomic(conn, () => {
    if (!enrollmentOpen(conn, env)) return 'received';
    if (!bumpLimit(conn, 'registration', SUBMISSION_LIMIT, SUBMISSION_WINDOW_MS, now)) return 'unavailable';
    expireInvitations(conn, now);
    const duplicate = conn.prepare(`SELECT 1 FROM merchant_applications WHERE status IN ('pending','approved','activated') AND (username=? OR email=?)`).get(app.username, app.email);
    if (duplicate) return 'received';
    if (conn.prepare("SELECT count(*) n FROM merchant_applications WHERE status='pending'").get().n >= MAX_PENDING) return 'unavailable';
    const id = randomBytes(16).toString('hex');
    conn.prepare(`INSERT INTO merchant_applications(id,shop_name,contact_name,phone,email,username,status,created) VALUES (?,?,?,?,?,?,'pending',?)`)
      .run(id, app.shopName, app.contactName, app.phone, app.email, app.username, now);
    adminEvent(conn, 'system', 'application_received', id, now);
    return 'received';
  });
}

// ---------- administrator decisions ----------
export function decideApplication(conn, { token, id, decision, now = Date.now(), env = process.env }) {
  if (!['approve', 'reject'].includes(decision) || !applicationId(id)) return adminPrincipal(conn, token, now) ? { status: 'conflict' } : { status: 'forbidden' };
  return atomic(conn, () => {
    const admin = adminPrincipal(conn, token, now);
    if (!admin) return { status: 'forbidden' };
    expireInvitations(conn, now);
    const row = conn.prepare('SELECT status FROM merchant_applications WHERE id=?').get(id);
    if (!row || row.status !== 'pending') return { status: 'conflict' };
    const subject = throttleSubject(admin.username);
    if (decision === 'reject') {
      conn.prepare("UPDATE merchant_applications SET status='rejected',decided=? WHERE id=? AND status='pending'").run(now, id);
      adminEvent(conn, subject, 'application_rejected', id, now);
      return { status: 'rejected' };
    }
    // One store: no approval once an owner exists, while another invitation is valid,
    // or on an installation where enrollment is closed (legacy secret / existing commerce).
    if (!enrollmentOpen(conn, env) || conn.prepare("SELECT 1 FROM merchant_applications WHERE status IN ('approved','activated')").get()) return { status: 'conflict' };
    const code = randomBytes(32).toString('hex');
    conn.prepare("UPDATE merchant_applications SET status='approved',decided=?,code_digest=?,code_expires=? WHERE id=? AND status='pending'")
      .run(now, inviteDigest(code), now + INVITE_MS, id);
    adminEvent(conn, subject, 'application_approved', id, now);
    return { status: 'approved', code };
  });
}

export function adminDashboard(conn, token, now = Date.now()) {
  const admin = adminPrincipal(conn, token, now);
  if (!admin) return null;
  const rows = conn.prepare(`SELECT id,shop_name,contact_name,phone,email,username,status,created,code_expires FROM merchant_applications
    ORDER BY (status='pending') DESC, created DESC, id LIMIT 100`).all();
  return {
    username: admin.username,
    ownerConfigured: ownerExists(conn),
    applications: rows.map(r => {
      const status = r.status === 'approved' && r.code_expires <= now ? 'expired' : r.status;
      return { id: r.id, shopName: r.shop_name, contactName: r.contact_name, phone: r.phone, email: r.email, username: r.username, status,
        createdAt: iso(r.created), expiresAt: (status === 'approved' || status === 'expired') && r.code_expires ? iso(r.code_expires) : null };
    }),
  };
}

// ---------- merchant activation ----------
// Throttle per subject (approved username or one shared 'unknown' bucket), like team activation:
// a global lock would let anyone block the legitimate merchant.
function activationSubject(conn, username) {
  const row = validUsername(username) && conn.prepare("SELECT 1 FROM merchant_applications WHERE status='approved' AND username=?").get(username);
  return 'activation:' + (row ? username : 'unknown');
}
function settleActivation(conn, { username, code, password, passwordConfirm, now, salt, derived, env }) {
  return atomic(conn, () => {
    expireInvitations(conn, now);
    username = normalizeUsername(username);
    const subject = activationSubject(conn, username);
    const attempt = conn.prepare('SELECT failures,until_ms FROM admin_attempts WHERE subject=?').get(subject);
    const active = attempt && attempt.until_ms > now ? attempt : null;
    if (active && active.failures >= ATTEMPT_LIMIT) return { status: 'limited' };
    const wellFormed = validUsername(username) && hex64(code) && validPassword(password) && password === passwordConfirm && typeof derived === 'string';
    const row = wellFormed ? conn.prepare("SELECT * FROM merchant_applications WHERE status='approved' AND code_digest=? AND code_expires>?").get(inviteDigest(code), now) : null;
    const clash = (tableExists(conn, 'team_members') && conn.prepare('SELECT 1 FROM team_members WHERE username=?').get(username))
      || conn.prepare('SELECT 1 FROM admin_identity WHERE username=?').get(username);
    if (!row || row.username !== username || !enrollmentOpen(conn, env) || clash) {
      conn.prepare(`INSERT INTO admin_attempts VALUES (?,?,?) ON CONFLICT(subject) DO UPDATE SET failures=excluded.failures,until_ms=excluded.until_ms`)
        .run(subject, (active?.failures ?? 0) + 1, active?.until_ms ?? now + ATTEMPT_WINDOW_MS);
      adminEvent(conn, 'unknown', 'activation_failed', row?.id ?? null, now);
      return { status: 'invalid' };
    }
    conn.prepare('INSERT INTO identity_owner(id,username,salt,password_hash) VALUES (1,?,?,?)').run(username, salt, derived);
    // Store identity from the approved request only when no settings exist yet (no overwrite).
    if (tableExists(conn, 'store_settings') && !conn.prepare('SELECT 1 FROM store_settings WHERE id=1').get())
      conn.prepare("INSERT INTO store_settings(id,revision,name,phone,email,notification_filter) VALUES (1,1,?,?,?,'all')").run(row.shop_name, row.phone, row.email);
    conn.prepare("UPDATE merchant_applications SET status='activated',activated=?,code_digest=NULL,code_expires=NULL WHERE id=?").run(now, row.id);
    // Same effects as offline owner creation: legacy sessions and owner counters are cleared.
    conn.exec("DELETE FROM sessions; DELETE FROM identity_attempts; DELETE FROM login_throttles WHERE scope='owner';");
    conn.prepare('DELETE FROM admin_attempts WHERE subject=?').run(subject);
    recordSecurityEvent(conn, 'owner', throttleSubject(username), 'owner_created', now);
    adminEvent(conn, 'system', 'merchant_activated', row.id, now);
    return { status: 'ok' };
  });
}
// Request path: one derivation behind the shared KDF gate for every attempt (fresh salt),
// then a single transaction that consumes the invitation and creates the singleton owner.
export async function activateMerchantAsync(conn, { username, code, password, passwordConfirm, now = Date.now(), env = process.env }) {
  if (!Number.isSafeInteger(now) || now < 0) return { status: 'invalid' };
  const salt = randomBytes(16).toString('hex');
  let derived;
  try { derived = await deriveKey(kdfInput(password), salt); }
  catch (error) { if (error instanceof KdfBusyError) return { status: 'busy' }; throw error; }
  return settleActivation(conn, { username, code, password, passwordConfirm, now, salt, derived: validPassword(password) ? derived : null, env });
}
export function activateMerchant(conn, { username, code, password, passwordConfirm, now = Date.now(), env = process.env }) {
  const salt = randomBytes(16).toString('hex');
  const derived = deriveKeySync(kdfInput(password), salt);
  return settleActivation(conn, { username, code, password, passwordConfirm, now, salt, derived: validPassword(password) ? derived : null, env });
}
