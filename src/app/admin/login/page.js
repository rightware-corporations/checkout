import {enabled} from "@/backend/commercial/runtime";
import {redirect as goCommercial} from "next/navigation";
import { LoginPortal } from "@/frontend/components/login-portal";
export const dynamic="force-dynamic";
export const metadata={title:"Administração | ORDERX"};
export default async function Page({searchParams}){
 if(enabled()){goCommercial("/entrar");}

  const {erro}=await searchParams;
  return <LoginPortal scope="admin" erro={erro}/>;
}
