import {enabled} from "@/backend/commercial/runtime";
import {Access} from "@/frontend/commercial/common";
import { recoveryEnabled } from "@/backend/commercial/recovery-delivery";
import { LoginPortal } from "@/frontend/components/login-portal";
import { resolveLoginProfile } from "@/shared/login-profile.mjs";
export const dynamic="force-dynamic";
export const metadata={title:"Entrar | ORDERX"};
export default async function Page({searchParams}){
 if(enabled()){return <Access mode="login" recovery={recoveryEnabled()}/>;}

  const {perfil,erro,estado}=await searchParams;
  return <LoginPortal scope={resolveLoginProfile(perfil)} erro={erro} estado={estado}/>;
}
