import "server-only";
import { readFile } from "node:fs/promises";
import { join, resolve, sep, extname } from "node:path";

// Review mock-ups live outside public/ so production never serves them as
// static files. Only the development server exposes them, via route handlers.
export const devAssetsEnabled = () => process.env.NODE_ENV === "development";
const root = resolve(process.cwd(), "review");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml" };
const notFound = () => new Response("Not Found", { status: 404, headers: { "cache-control": "no-store" } });

export async function serveReviewAsset(parts) {
  if (!devAssetsEnabled()) return notFound();
  const file = resolve(join(root, ...parts));
  const type = types[extname(file)];
  if (!file.startsWith(root + sep) || !type) return notFound();
  try {
    return new Response(await readFile(file), { headers: { "content-type": type, "cache-control": "no-store" } });
  } catch {
    return notFound();
  }
}
