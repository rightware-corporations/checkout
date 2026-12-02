import "server-only";
import { cookies } from "next/headers";
import { db } from "../persistence/sqlite";
import { authenticateAsync, sessionValid, revokeSession } from "./repository.mjs";
import { closeTeamSession } from "../team/repository.mjs";
import { revokeAdminSession } from "../onboarding/repository.mjs";
import { endBrowserIdentities } from "./browser-identity.mjs";

const cookieOptions = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 28800 };

const revokers = {
  seller: token => revokeSession(db(), token),
  orderx_team: token => closeTeamSession(db(), token),
  orderx_admin: token => revokeAdminSession(db(), token),
};
// One active identity per browser (AS-05). Only tokens held by THIS browser are revoked;
// sessions of the same account on other devices are untouched. Cookies are always cleared.
// Returns { complete } for callers that must report the outcome (logout).
export function endBrowserIdentity(jar) {
  return endBrowserIdentities(jar, revokers);
}
// Login path (called only after a successful authentication): if any revocation of what this
// browser held could not be confirmed, fail closed so no new session is issued on top of it.
export async function replaceBrowserIdentity(jar) {
  if (!endBrowserIdentity(jar).complete) throw new Error("Previous browser identity could not be revoked");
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
