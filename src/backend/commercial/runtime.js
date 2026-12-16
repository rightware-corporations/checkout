import "server-only";
import { cookies } from "next/headers";
import { openStore, session } from "./core.mjs";
export const enabled = () => process.env.ORDERX_COMMERCIAL === "1";
export const cookie = "orderx_commercial";
export function origin() {
  const raw = process.env.ORDERX_ORIGIN;
  const url = new URL(raw);
  if (
    url.origin !== raw ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(url.hostname))
    )
  )
    throw Error("Invalid ORDERX_ORIGIN");
  return raw;
}
let connection;
export function store() {
  if (
    !enabled() ||
    process.env.ORDERX_DEMO === "1" ||
    process.env.VERCEL ||
    process.env.ORDERX_VERCEL_PREVIEW_ONLY === "1"
  )
    throw Error("Persistent commercial host required");
  origin();
  return (connection ??= openStore(process.env.ORDERX_COMMERCIAL_DB));
}
export async function principal() {
  return session(store(), (await cookies()).get(cookie)?.value);
}
