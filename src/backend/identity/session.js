import "server-only";
import { cookies } from "next/headers";
import { db } from "../persistence/sqlite";
import { authenticate, sessionValid, revokeSession } from "./repository.mjs";

export async function openSession(username,password) {
  const result=authenticate(db(),{username,password,legacyPassword:process.env.SELLER_PASSWORD});
  if(result.status!=="ok")return result.status;
  (await cookies()).set("seller",result.token,{
    httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/",maxAge:28800,
  });
  return "ok";
}
export async function seller() {
  const token=(await cookies()).get("seller")?.value;
  return Boolean(token&&sessionValid(db(),token));
}
export async function closeSession() {
  const jar=await cookies();
  const token=jar.get("seller")?.value;
  if(token)revokeSession(db(),token);
  jar.delete("seller");
}
