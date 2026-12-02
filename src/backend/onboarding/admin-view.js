import "server-only";
import { cookies } from "next/headers";
import { db } from "../persistence/sqlite";
import { adminDashboard } from "./repository.mjs";
import { ADMIN_COOKIE } from "./cookie.mjs";

// Server-only protected read for /admin. null = unauthorized (owner, team and anonymous alike).
// Applications only: no sales, orders, customers, secrets, hashes or session material.
export async function readAdminDashboard() {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  try { return adminDashboard(db(), token); } catch { return null; }
}
