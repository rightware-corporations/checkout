"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "../persistence/sqlite";
import { replaceBrowserIdentity, endBrowserIdentity } from "../identity/session";
import { loginStarted, padLoginFailure } from "../identity/login-timing.mjs";
import { registerApplication, authenticateAdminAsync, decideApplication as decide, activateMerchantAsync } from "./repository.mjs";
import { ADMIN_COOKIE, adminCookieOptions } from "./cookie.mjs";

// Never log or echo form values; redirects carry fixed states only.
const value = (form, key) => { const v = form?.get?.(key); return typeof v === "string" ? v : ""; };

export async function registerMerchant(form) {
  let result;
  try {
    result = registerApplication(db(), { shopName: value(form, "shopName"), contactName: value(form, "contactName"),
      phone: value(form, "phone"), email: value(form, "email"), username: value(form, "username") });
  } catch { result = "unavailable"; }
  redirect(result === "received" ? "/registo?estado=recebido" : result === "invalid" ? "/registo?estado=invalido" : "/registo?estado=indisponivel");
}

export async function loginAdmin(form) {
  const started = loginStarted();
  let status;
  try {
    const result = await authenticateAdminAsync(db(), { username: value(form, "username"), password: value(form, "password") });
    status = result.status;
    if (status === "ok") {
      // One identity per browser: whatever this browser held (owner, team, admin) ends now.
      const jar = await cookies();
      await replaceBrowserIdentity(jar);
      jar.set(ADMIN_COOKIE, result.token, adminCookieOptions());
    }
  } catch { status = "error"; }
  await padLoginFailure(started, status);
  redirect(status === "ok" ? "/admin" : "/admin/login?erro=acesso");
}

// RC03-A02: cookies are always cleared; success is reported only when the server-side
// revocation was confirmed. Otherwise the browser no longer holds the token, the session
// expires server-side within ADMIN_SESSION_MS, and the user is told the logout is unconfirmed.
export async function logoutAdmin() {
  let complete = false;
  try { complete = endBrowserIdentity(await cookies()).complete; } catch { complete = false; }
  redirect(complete ? "/admin/login" : "/admin/login?erro=sessao");
}

// Authorised on every invocation from the admin cookie; forged ids/decisions are refused.
export async function decideApplication(_previousState, form) {
  let result;
  try {
    const token = (await cookies()).get(ADMIN_COOKIE)?.value;
    result = decide(db(), { token, id: value(form, "id"), decision: value(form, "decision") });
  } catch { result = { status: "error" }; }
  if (result.status === "approved" || result.status === "rejected") revalidatePath("/admin");
  return result.status === "approved" ? { status: "approved", code: result.code } : { status: result.status };
}

export async function activateMerchant(form) {
  const started = loginStarted();
  let status;
  try {
    const result = await activateMerchantAsync(db(), { username: value(form, "username"), code: value(form, "code"),
      password: value(form, "password"), passwordConfirm: value(form, "passwordConfirm") });
    status = result.status;
  } catch { status = "error"; }
  await padLoginFailure(started, status);
  redirect(status === "ok" ? "/gestao?estado=activado" : "/activar?erro=acesso");
}
