import { serveReviewAsset, devAssetsEnabled } from "@/backend/review/dev-assets";
export const dynamic = "force-dynamic";
export async function GET(request, { params }) {
  const { path = [] } = await params;
  if (!path.length && devAssetsEnabled()) return Response.redirect(new URL("/maqueta/index.html", request.url), 307);
  return serveReviewAsset(["maqueta", ...path]);
}
