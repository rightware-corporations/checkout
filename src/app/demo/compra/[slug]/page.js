import { notFound } from "next/navigation";
import { demoEnabled } from "@/shared/demo-mode.mjs";
import BuyerDemo from "@/frontend/demo/buyer";
export const dynamic="force-dynamic";
export default async function Page({params}){if(!demoEnabled())notFound();const {slug}=await params;return <BuyerDemo slug={slug}/>;}
