import { serveReviewAsset } from "@/backend/review/dev-assets";
export const dynamic = "force-dynamic";
export const GET = () => serveReviewAsset(["manus-routes.json"]);
