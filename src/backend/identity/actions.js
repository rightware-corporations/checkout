"use server";
import { redirect } from "next/navigation";
import { openSession, closeSession } from "./session";
import { loginDestination } from "./login-response.mjs";
import { loginStarted, padLoginFailure } from "./login-timing.mjs";
export async function login(form) {
  const started=loginStarted();
  const username=form.get("username"),password=form.get("password");
  let result;
  try {result=await openSession(typeof username==="string"?username:"",typeof password==="string"?password:"");}
  catch {result="error";}
  await padLoginFailure(started,result);
  redirect(loginDestination("owner",result));
}
export async function logout() {
  await closeSession();
  redirect("/gestao");
}
