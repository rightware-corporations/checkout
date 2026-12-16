import { NextResponse } from "next/server";
import { cookie, enabled, origin, store } from "@/backend/commercial/runtime";
import {
  Rule,
  register,
  activate,
  login,
  logout,
  session,
  mutate,
  buy,
  limit,
  pages,
} from "@/backend/commercial/core.mjs";
const headers = { "Cache-Control": "private, no-store" };
function message(title, body, path, status = 400) {
  const escaped = body
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return new Response(
    `<!doctype html><html lang="pt-MZ"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>ORDERX</title><main style="font:17px/1.6 system-ui;color:#12305a;max-width:560px;margin:12vh auto;padding:20px;overflow-wrap:anywhere"><strong>ORDERX</strong><h1>${title}</h1><p>${escaped}</p><a href="${path}">Continuar</a></main></html>`,
    {
      status,
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      },
    },
  );
}
export async function POST(request) {
  if (!enabled()) return new Response(null, { status: 404 });
  if (
    request.headers.get("origin") !== origin() ||
    !request.headers
      .get("content-type")
      ?.startsWith("application/x-www-form-urlencoded")
  )
    return new Response(null, { status: 403 });
  if (
    !request.headers.has("content-length") ||
    Number(request.headers.get("content-length")) > 16000
  )
    return new Response(null, { status: 413 });
  const db = store(),
    token = request.cookies.get(cookie)?.value;
  const go = (path) =>
    NextResponse.redirect(origin() + path, { status: 303, headers });
  let back = "/entrar";
  try {
    const f = Object.fromEntries(await request.formData());
    if (f.op === "logout") {
      logout(db, token);
      const res = go("/entrar");
      res.cookies.delete(cookie);
      return res;
    }
    if (f.op === "login") {
      const result = await login(db, f, token);
      const res = go(
        result.user.role === "admin"
          ? "/admin"
          : "/loja/" + pages[result.user.role][0],
      );
      res.cookies.set(cookie, result.token, {
        httpOnly: true,
        secure: origin().startsWith("https:"),
        sameSite: "lax",
        maxAge: 43200,
        path: "/",
      });
      return res;
    }
    if (f.op === "register") {
      back = "/registo";
      limit(db, "new-shops", 100);
      register(db, f);
      return message(
        "Pedido enviado",
        "Aguarda a avaliação do administrador. Se já tens uma conta, usa a entrada habitual.",
        "/entrar",
        200,
      );
    }
    if (f.op === "activate") {
      back = "/activar";
      await activate(db, f);
      return go("/entrar?activada=1");
    }
    if (f.op === "buy") {
      if (/^[a-f0-9]{48}$/.test(f.id)) back = "/c/" + f.id;
      const ref = buy(db, f);
      return go("/pedido/" + ref);
    }
    const a = session(db, token);
    if (!a) return go("/entrar");
    const view = pages[a.role]?.includes(f.view) ? f.view : pages[a.role]?.[0];
    back = a.role === "admin" ? "/admin" : "/loja/" + view;
    const code = mutate(db, token, f);
    if (code)
      return message(
        "Código de activação",
        code +
          " — Entrega este código em privado ao titular verificado. É válido uma vez durante 24 horas.",
        back,
        200,
      );
    return go(back);
  } catch (e) {
    if (e instanceof Rule) return message("Verifica os dados", e.message, back);
    console.error("Commercial operation failed", e.name, e.code);
    return message(
      "Serviço indisponível",
      "Verifica o estado da operação antes de repetir.",
      back,
      503,
    );
  }
}
