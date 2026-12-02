import { Frame } from "@/frontend/components/store-frame";
import { reviewContext } from "@/backend/review/private-data";
import { requireReview } from "@/backend/review/access";
import { notFound } from "next/navigation";
import { available } from "@/frontend/operations/views";
import { Screen } from "@/frontend/operations/screen";
export const dynamic = "force-dynamic";

export default async function Page({params}) {
  await requireReview();
  const {loja,papel,vista} = await params;
  const entry = available(papel).find(([slug]) => slug === vista);
  if (!entry) notFound();
  const context=await reviewContext(loja,papel);
  return <Frame active={entry[1]} review={context}><Screen key={vista} view={vista} title={entry[1]}/></Frame>;
}
