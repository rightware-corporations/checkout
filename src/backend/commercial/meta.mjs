// Additive tenant-scoped settings; never accept code, URLs or tokens.
export const metaSchema = `
CREATE TABLE IF NOT EXISTS commercial_meta_settings(
 shop TEXT PRIMARY KEY REFERENCES shops(id),
 pixel_id TEXT UNIQUE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 updated INTEGER NOT NULL,
 CHECK(enabled=0 OR pixel_id IS NOT NULL)
);`;
export const validPixelId = value => typeof value === "string" && /^[1-9][0-9]{4,31}$/.test(value);
export function parseMetaSettings(f) {
  if (typeof f.pixel !== "string" || !["yes", undefined].includes(f.enabled)) return null;
  const pixel = f.pixel.trim() || null;
  if (pixel !== null && !validPixelId(pixel)) return null;
  if (f.enabled === "yes" && !pixel) return null;
  return {pixel, enabled:f.enabled === "yes" ? 1 : 0};
}
export function metaSettings(db, shop) {
  return db.prepare("SELECT pixel_id AS pixel,enabled FROM commercial_meta_settings WHERE shop=?").get(shop) || {pixel:null,enabled:0};
}
// Explicit deployment gate. No browser requests in normal demonstration or CI.
export function publicPixel(db, shop, env=process.env) {
  if (env.ORDERX_META_PIXEL_LAB !== "1") return null;
  const s = metaSettings(db, shop);
  return s.enabled === 1 && validPixelId(s.pixel) ? s.pixel : null;
}
