// FULL-C03.B: lifecycle and editorial settings of published offers.
// Commercial terms in `links` (title, price, delivery, max) stay immutable: orders keep
// their own price/total snapshots and history reads the title from `links`, so editing
// here never rewrites what a buyer accepted. Only public copy and availability change.

export const OFFER_STATES = Object.freeze(["published", "paused"]);
export const HEADLINE_MAX = 120;
export const DESCRIPTION_MAX = 1000;

export const offerSchema = `
  CREATE TABLE IF NOT EXISTS offer_settings (
    slug TEXT PRIMARY KEY REFERENCES links(slug),
    state TEXT NOT NULL DEFAULT 'published' CHECK(state IN ('published','paused')),
    headline TEXT NOT NULL DEFAULT '' CHECK(length(headline) <= ${HEADLINE_MAX}),
    description TEXT NOT NULL DEFAULT '' CHECK(length(description) <= ${DESCRIPTION_MAX}),
    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
    updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS offer_events (
    id INTEGER PRIMARY KEY, slug TEXT NOT NULL REFERENCES links(slug),
    event TEXT NOT NULL CHECK(event IN ('pause','resume','edit')),
    revision INTEGER NOT NULL CHECK(revision >= 2),
    actor TEXT NOT NULL CHECK(actor='seller-session'),
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(slug,revision)
  );
  CREATE INDEX IF NOT EXISTS offer_events_slug ON offer_events(slug,id DESC);
  INSERT INTO offer_settings(slug)
    SELECT l.slug FROM links l WHERE NOT EXISTS (SELECT 1 FROM offer_settings o WHERE o.slug=l.slug);`;

const hasOffers = conn =>
  Boolean(conn.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='offer_settings'").get());

// Links created before the migration (or by another path) are published by default.
export function offerFor(conn, slug) {
  const link = conn.prepare("SELECT * FROM links WHERE slug=?").get(slug);
  if (!link) return null;
  const settings = hasOffers(conn) ? conn.prepare("SELECT state,headline,description,revision,updated FROM offer_settings WHERE slug=?").get(slug) : null;
  return { ...link, state: "published", headline: "", description: "", revision: 1, updated: null, ...(settings ?? {}) };
}

export function offerState(conn, slug) {
  if (!hasOffers(conn)) return "published";
  return conn.prepare("SELECT state FROM offer_settings WHERE slug=?").get(slug)?.state ?? "published";
}

export function registerOffer(conn, slug) {
  conn.prepare("INSERT OR IGNORE INTO offer_settings(slug) VALUES (?)").run(slug);
}

export function offerHistory(conn, slug) {
  if (!hasOffers(conn)) return [];
  return conn.prepare("SELECT event,revision,created FROM offer_events WHERE slug=? ORDER BY id DESC LIMIT 50").all(slug);
}

export function validateEditorial(values) {
  const headline = String(values.headline ?? "").trim();
  const description = String(values.description ?? "").replace(/\r\n/g, "\n").trim();
  const errors = {};
  if (headline.length > HEADLINE_MAX) errors.headline = `Usa até ${HEADLINE_MAX} caracteres.`;
  if (description.length > DESCRIPTION_MAX) errors.description = `Usa até ${DESCRIPTION_MAX} caracteres.`;
  return Object.keys(errors).length ? { errors } : { value: { headline, description } };
}

function transaction(conn, work) {
  conn.exec("BEGIN IMMEDIATE");
  try { const value = work(); conn.exec("COMMIT"); return value; }
  catch (error) { conn.exec("ROLLBACK"); throw error; }
}

function bump(conn, slug, revision, event, changes) {
  const current = conn.prepare("SELECT revision FROM offer_settings WHERE slug=?").get(slug);
  if (!current) return "missing";
  if (current.revision !== revision) return "stale";
  const sets = Object.keys(changes).map(key => key + "=?").join(",");
  conn.prepare(`UPDATE offer_settings SET ${sets},revision=revision+1,updated=CURRENT_TIMESTAMP WHERE slug=? AND revision=?`)
    .run(...Object.values(changes), slug, revision);
  conn.prepare("INSERT INTO offer_events(slug,event,revision,actor) VALUES (?,?,?,'seller-session')").run(slug, event, revision + 1);
  return "ok";
}

// Optimistic concurrency: the caller passes the revision it rendered.
export function setOfferState(conn, { slug, revision, state }) {
  if (typeof slug !== "string" || !Number.isSafeInteger(revision) || revision < 1 || !OFFER_STATES.includes(state)) return "invalid";
  return transaction(conn, () => {
    const current = conn.prepare("SELECT state,revision FROM offer_settings WHERE slug=?").get(slug);
    if (!current) return "missing";
    if (current.revision !== revision) return "stale";
    if (current.state === state) return "unchanged";
    return bump(conn, slug, revision, state === "paused" ? "pause" : "resume", { state });
  });
}

export function updateOfferEditorial(conn, { slug, revision, headline, description }) {
  if (typeof slug !== "string" || !Number.isSafeInteger(revision) || revision < 1) return { status: "invalid" };
  const result = validateEditorial({ headline, description });
  if (result.errors) return { status: "invalid", errors: result.errors };
  return { status: transaction(conn, () => {
    const current = conn.prepare("SELECT headline,description,revision FROM offer_settings WHERE slug=?").get(slug);
    if (!current) return "missing";
    if (current.revision !== revision) return "stale";
    if (current.headline === result.value.headline && current.description === result.value.description) return "unchanged";
    return bump(conn, slug, revision, "edit", result.value);
  }) };
}
