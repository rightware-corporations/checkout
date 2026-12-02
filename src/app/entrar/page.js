import { LoginPortal } from "@/frontend/components/login-portal";
import { resolveLoginProfile } from "@/shared/login-profile.mjs";
export const dynamic="force-dynamic";
export const metadata={title:"Entrar | ORDERX"};
export default async function Page({searchParams}){
  const {perfil,erro,estado}=await searchParams;
  return <LoginPortal scope={resolveLoginProfile(perfil)} erro={erro} estado={estado}/>;
}
