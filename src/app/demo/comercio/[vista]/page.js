import { notFound } from "next/navigation";
import { demoEnabled } from "@/shared/demo-mode.mjs";
import { reviewContext } from "@/backend/review/private-data";
import { Frame } from "@/frontend/components/store-frame";
import CommerceDemo from "@/frontend/demo/commerce";
export const dynamic="force-dynamic";
const labels={catalogo:"Catálogo",novo:"Publicar produto",criar:"Criar checkout",checkouts:"Meus checkouts",encomendas:"Encomendas"};
export default async function Page({params}) {
 if(!demoEnabled())notFound();
 const {vista}=await params;if(!Object.hasOwn(labels,vista))notFound();
 const review=await reviewContext("amora","gestora");
 return <Frame active={labels[vista]} review={review}><CommerceDemo view={vista}/></Frame>;
}
