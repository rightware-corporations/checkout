import { NextResponse } from "next/server";

// Review mock-ups (public/maqueta, route map) are development-only assets.
// In production they must never be served, regardless of ORDERX_REVIEW.
export function isReviewAsset(pathname) {
  return pathname === "/maqueta" || pathname.startsWith("/maqueta/") || pathname === "/manus-routes.json";
}

export function proxy(request) {
  if (process.env.NODE_ENV === "production" && isReviewAsset(request.nextUrl.pathname)) {
    return new NextResponse("Not Found", { status: 404, headers: { "cache-control": "no-store" } });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/maqueta", "/maqueta/:path*", "/manus-routes.json"] };
