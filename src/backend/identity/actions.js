"use server";
import { redirect } from "next/navigation";
import { openSession, closeSession } from "./session";
export async function login(form) {
  const username=form.get("username"),password=form.get("password");
  let result;
  try {result=await openSession(typeof username==="string"?username:"",typeof password==="string"?password:"");}
  catch {result="error";}
  if(result!=="ok")redirect("/gestao?erro="+(result==="limited"?"limite":"acesso"));
  redirect("/gestao");
}
export async function logout() {
  await closeSession();
  redirect("/gestao");
}
