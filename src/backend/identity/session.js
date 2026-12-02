import "server-only";
import { cookies } from "next/headers";
import { db } from "../persistence/sqlite";
import { authenticateAsync, sessionValid, revokeSession } from "./repository.mjs";
import { closeTeamSession } from "../team/repository.mjs";
import { revokeAdminSession } from "../onboarding/repository.mjs";
import { ADMIN_COOKIE } from "../onboarding/cookie.mjs";

const cookieOptions = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 28800 };

// One active identity per browser (AS-05). Only tokens held by THIS browser are revoked;
// sessions of the same account on other devices are untouched. Called only after success.
export async function replaceBrowserIdentity(jar) {
  const seller = jar.get("seller")?.value, team = jar.get("orderx_team")?.value, admin = jar.get(ADMIN_COOKIE)?.value;
  if (seller) revokeSession(db(), seller);
  if (team) closeTeamSession(db(), team);
  if (admin) revokeAdminSession(db(), admin);
  jar.delete("seller");
  jar.delete("orderx_team");
  jar.delete(ADMIN_COOKIE);
}

export async function openSession(username, password) {
  const result = await authenticateAsync(db(), { username, password, legacyPassword: process.env.SELLER_PASSWORD });
  if (result.status !== "ok") return result.status; // a failed attempt never touches the current session
  const jar = await cookies();
  await replaceBrowserIdentity(jar);
  jar.set("seller", result.token, cookieOptions);
  return "ok";
}
export async function seller() {
  const token = (await cookies()).get("seller")?.value;
  return Boolean(token && sessionValid(db(), token));
}
// Logout ends every identity this browser holds.
export async function closeSession() {
  await replaceBrowserIdentity(await cookies());
}
