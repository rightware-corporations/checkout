// Additive tenant-scoped settings; never accept code, URLs or tokens.
export const metaSchema = `
CREATE TABLE IF NOT EXISTS commercial_meta_settings(
 shop TEXT PRIMARY KEY REFERENCES shops(id),
 pixel_id TEXT UNIQUE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 updated INTEGER NOT NULL,
 CHECK(enabled=0 OR pixel_id IS NOT NULL)
 );
CREATE TABLE IF NOT EXISTS commercial_product_meta(
 shop TEXT NOT NULL, product TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('custom','off')),
 pixel_id TEXT, updated INTEGER NOT NULL,
 PRIMARY KEY(shop,product),
 FOREIGN KEY(shop,product) REFERENCES products(shop,id) ON DELETE CASCADE,
 CHECK((mode='custom' AND pixel_id IS NOT NULL) OR (mode='off' AND pixel_id IS NULL))
);
CREATE INDEX IF NOT EXISTS commercial_product_meta_pixel ON commercial_product_meta(pixel_id);
`;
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
export function productMeta(db,shop,product) {
  return db.prepare("SELECT mode,pixel_id AS pixel FROM commercial_product_meta WHERE shop=? AND product=?").get(shop,product) || {mode:"inherit",pixel:null};
}
export function parseProductMeta(f) {
  if (!["inherit","custom","off"].includes(f.mode) || typeof f.pixel !== "string") return null;
  const pixel=f.pixel.trim();
  if (f.mode === "custom") return validPixelId(pixel) ? {mode:f.mode,pixel} : null;
  return {mode:f.mode,pixel:null};
}
export function pixelAvailable(db,shop,pixel) {
  return !pixel || !db.prepare(`SELECT shop FROM commercial_meta_settings WHERE pixel_id=? AND shop<>?
    UNION ALL SELECT shop FROM commercial_product_meta WHERE pixel_id=? AND shop<>? LIMIT 1`).get(pixel,shop,pixel,shop);
}
// Mock mode is restricted to loopback HTTP, with no real Meta script or network.
export function pixelLabMock(env=process.env) {
  return env.ORDERX_META_PIXEL_LAB === "mock" && /^http:\/\/(127\.0\.0\.1|localhost)(:[0-9]+)?$/.test(env.ORDERX_ORIGIN || "");
}
export function publicPixel(db, shop, env=process.env, product=null) {
  if (env.ORDERX_META_PIXEL_LAB !== "1" && !pixelLabMock(env)) return null;
  if (product) {
    const p=productMeta(db,shop,product);
    if (p.mode==="off") return null;
    if (p.mode==="custom") return validPixelId(p.pixel) ? p.pixel : null;
  }
  const s=metaSettings(db,shop);
  return s.enabled === 1 && validPixelId(s.pixel) ? s.pixel : null;
}
