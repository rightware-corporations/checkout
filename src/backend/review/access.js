import "server-only";
import { notFound } from "next/navigation";
import { requireSeller } from "@/backend/identity/require-seller";
import { demoEnabled } from "@/shared/demo-mode.mjs";
export const reviewEnabled = () => demoEnabled() || process.env.NODE_ENV !== "production" && process.env.ORDERX_REVIEW === "1";
export async function requireReview() {
  if (!reviewEnabled()) notFound();
  if(!demoEnabled()) await requireSeller();
}
