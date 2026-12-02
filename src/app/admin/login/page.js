import { LoginPortal } from "@/frontend/components/login-portal";
export const dynamic="force-dynamic";
export const metadata={title:"Administração | ORDERX"};
export default async function Page({searchParams}){
  const {erro}=await searchParams;
  return <LoginPortal scope="admin" erro={erro}/>;
}
