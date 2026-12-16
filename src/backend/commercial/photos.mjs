// Server-side photo processing; sharp is pinned in the existing Next lockfile.
import sharp from "sharp";
import { live, one, Rule, session } from "./core.mjs";

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
export const MAX_PHOTO_REQUEST = MAX_PHOTO_BYTES + 32768;
const allowed = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };
const invalid = () => new Rule("Fotografia inválida. Usa JPEG, PNG ou WebP até 4 MB.");
let running = 0;

export async function normalizePhoto(bytes, mime) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_PHOTO_BYTES ||
    !Object.hasOwn(allowed, mime)) throw invalid();
  if (running >= 2) throw new Rule("Processamento ocupado. Tenta novamente.");
  running++;
  try {
    const image = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning", animated: false });
    const meta = await image.metadata();
    if (meta.format !== allowed[mime] || !meta.width || !meta.height ||
      meta.width * meta.height > 16000000 || (meta.pages || 1) !== 1) throw invalid();
    const { data, info } = await image.rotate().resize({
      width: 1600, height: 1600, fit: "inside", withoutEnlargement: true,
    }).webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
    if (!data.length || data.length > 1048576) throw invalid();
    return { bytes: data, width: info.width, height: info.height };
  } catch {
    throw invalid();
  } finally {
    running--;
  }
}

export function productPhoto(db, id, token) {
  if (typeof id !== "string" || !/^[a-f0-9]{48}$/.test(id)) return null;
  const p = one(db, "SELECT p.shop,p.active,p.image,ph.bytes FROM products p JOIN product_photos ph ON ph.product=p.id AND ph.shop=p.shop WHERE p.id=?", id);
  if (!p || p.image !== "/fotografia/" + id) return null;
  const s = one(db, "SELECT * FROM shops WHERE id=?", p.shop);
  const a = session(db, token);
  if (!(p.active && live(s)) && !(a?.shop === p.shop && ["owner","stock"].includes(a.role))) return null;
  return Buffer.from(p.bytes);
}
