import {deskViews} from "@/backend/commercial/desk.mjs";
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
  live,
  checkoutAttempt,
  changeOwnerPassword,
} from "@/backend/commercial/core.mjs";
import { MAX_PHOTO_BYTES, MAX_PHOTO_REQUEST, normalizePhoto } from "@/backend/commercial/photos.mjs";
import { attestRecoveryChannel, requestRecovery, issueRecovery, completeRecovery } from "@/backend/commercial/recovery.mjs";
import { recoveryEnabled, deliverRecovery } from "@/backend/commercial/recovery-delivery";
import { recordCollection } from "@/backend/commercial/collections.mjs";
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
  const type = request.headers.get("content-type") || "";
  const multipart = type.startsWith("multipart/form-data;");
  if (request.headers.get("origin") !== origin() ||
    (!multipart && !type.startsWith("application/x-www-form-urlencoded")))
    return new Response(null, { status: 403 });
  const length = Number(request.headers.get("content-length"));
  const maximum = multipart ? MAX_PHOTO_REQUEST : 16000;
  if (!Number.isSafeInteger(length) || length <= 0 || length > maximum)
    return new Response(null, { status: 413 });
  const db = store(),
    token = request.cookies.get(cookie)?.value;
  if (multipart) {
    const a = session(db, token);
    if (a?.role !== "owner" || !live(a.store))
      return new Response(null, { status: 403 });
  }
  const go = (path) =>
    NextResponse.redirect(origin() + path, { status: 303, headers });
  let back = "/entrar";
  try {
    // Bound actual streamed bytes, not just the declared Content-Length.
    const reader = request.body?.getReader();
    if (!reader) return new Response(null, { status: 400 });
    const chunks = [];
    let total = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximum || total > length) {
        await reader.cancel();
        return new Response(null, {status: 413});
      }
      chunks.push(Buffer.from(value));
    }
    if (total !== length) return new Response(null, {status: 400});
    const data = await new Request(origin() + "/operar", {
      method: "POST", headers: {"content-type": type}, body: Buffer.concat(chunks),
    }).formData();
    const f = Object.fromEntries(data);
    let photo = null;
    if (multipart) {
      if (!["publish","edit"].includes(f.op) || data.getAll("photo").length !== 1)
        return new Response(null, {status: 400});
      const upload = f.photo;
      if (!(upload instanceof File) || upload.size > MAX_PHOTO_BYTES)
        return new Response(null, {status: 400});
      delete f.photo;
      if (upload.size) photo = await normalizePhoto(Buffer.from(await upload.arrayBuffer()), upload.type);
    }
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
    if (["recovery-request","recovery-complete","recovery-attest","recovery-issue"].includes(f.op)) {
      if (!recoveryEnabled()) return new Response(null, {status:404});
      if (f.op === "recovery-request") {
        back = "/recuperar";
        requestRecovery(db, f.email);
        return message("Pedido recebido",
          "Se a conta for elegível, o suporte verificará a identidade pelo canal confirmado. Nenhum código é apresentado aqui.",
          "/recuperar/confirmar", 200);
      }
      if (f.op === "recovery-complete") {
        back = "/recuperar/confirmar";
        try {
          await completeRecovery(db, f);
        } catch (e) {
          if (e instanceof Rule) return message("Recuperação indisponível",
            "Verifica os dados e a validade do código, ou contacta o suporte.", back);
          throw e;
        }
        const res = go("/entrar?recuperada=1");
        res.cookies.delete(cookie);
        return res;
      }
      back = "/admin/recuperacao";
      if (session(db, token)?.role !== "admin") return new Response(null, {status:403});
      if (f.op === "recovery-attest") {
        attestRecoveryChannel(db, token, f.account, f.email, f.confirm === "yes");
      } else {
        await issueRecovery(db, token, f.account, f.confirm === "yes", deliverRecovery);
      }
      return go(back);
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
      checkoutAttempt(db, f);
      const ref = buy(db, f);
      return go("/pedido/" + ref);
    }
    const a = session(db, token);
    if (!a) return go("/entrar");
    const view = pages[a.role]?.includes(f.view) ? f.view : pages[a.role]?.[0];
    back = a.role === "admin" ? "/admin" : "/loja/" + view;
    if (f.op === "changeOwnerPassword") {
      back="/loja/configuracoes";
      await changeOwnerPassword(db,token,f);
      const res=go("/entrar");res.cookies.delete(cookie);return res;
    }
    if (f.op === "collection") {
      back = a.role === "finance" ? "/loja/relatorios" : "/loja/operacoes";
      recordCollection(db, token, f);
      return go(back);
    }
    if(Object.hasOwn(deskViews,f.op)&&a.role==="admin")back="/admin?v="+deskViews[f.op]+(["editShop","notifyShop"].includes(f.op)?"&loja="+encodeURIComponent(f.shop):"");
    const code = mutate(db, token, f, photo);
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
