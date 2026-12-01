"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "../persistence/sqlite";
import { replaceBrowserIdentity } from "../identity/session";
import { loginDestination } from "../identity/login-response.mjs";
import { loginStarted, padLoginFailure } from "../identity/login-timing.mjs";
import { inviteMember, revokeMember, activateMemberAsync, authenticateMemberAsync } from "./repository.mjs";

const value=(form,key)=>typeof form.get(key)==="string"?form.get(key):"";
export async function createInvite(_previous,form){
  const ownerToken=(await cookies()).get("seller")?.value;
  try{return inviteMember(db(),{ownerToken,username:value(form,"username"),role:value(form,"role")});}
  catch{return {status:"error"};}
}
export async function removeMember(username,form){
  const ownerToken=(await cookies()).get("seller")?.value;
  let status="invalid";
  if(value(form,"confirm")==="yes")try{status=revokeMember(db(),{ownerToken,username});}catch{status="error";}
  redirect("/gestao/equipa?result="+status);
}
export async function enterTeam(mode,form){
  const started=loginStarted();
  let result;
  try{
    const args={username:value(form,"username"),password:value(form,"password")};
    result=mode==="activate"?await activateMemberAsync(db(),{...args,code:value(form,"code")}):await authenticateMemberAsync(db(),args);
    if(result.status==="ok"){
      // One identity per browser: revoke whatever this browser held (owner or team) only now.
      const jar=await cookies();
      await replaceBrowserIdentity(jar);
      jar.set("orderx_team",result.token,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/",maxAge:28800});
    }
  }catch{result={status:"error"};}
  await padLoginFailure(started,result?.status);
  redirect(loginDestination("team",result?.status));
}
export async function leaveTeam(){
  await replaceBrowserIdentity(await cookies());redirect("/colaborador");
}
