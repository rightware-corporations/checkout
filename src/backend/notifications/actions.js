"use server";
import { redirect } from "next/navigation";
import { requireSeller } from "../identity/require-seller";
import { db } from "../persistence/sqlite";
import { markNotificationRead } from "./repository.mjs";

export async function readNotification(key,unread,page) {
  await requireSeller();
  let result;
  try { result=markNotificationRead(db(),key); } catch { result="error"; }
  const query=new URLSearchParams({filter:unread===true?"unread":"all",page:String(Number.isSafeInteger(page)&&page>0?page:1),result});
  redirect("/gestao/notificacoes?"+query.toString());
}
