import { cookie, enabled, store } from "@/backend/commercial/runtime";
import { productPhoto } from "@/backend/commercial/photos.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request, { params }) {
  if (!enabled()) return new Response(null, {status:404});
  const { id } = await params;
  const bytes = productPhoto(store(), id, request.cookies.get(cookie)?.value);
  if (!bytes) return new Response(null, {status:404, headers:{"Cache-Control":"private, no-store"}});
  return new Response(bytes, {headers:{
    "Content-Type":"image/webp", "Content-Length":String(bytes.length),
    "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff",
  }});
}
