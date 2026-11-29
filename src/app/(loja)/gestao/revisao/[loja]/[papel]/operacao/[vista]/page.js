import { requireReview } from "@/backend/review/access";
import { notFound } from "next/navigation";
import { available } from "@/frontend/operations/views";
import { Screen } from "@/frontend/operations/screen";
export const dynamic = "force-dynamic";

export default async function Page({params}) {
  await requireReview();
  const {papel,vista} = await params;
  const entry = available(papel).find(([slug]) => slug === vista);
  if (!entry) notFound();
  return <Screen key={vista} view={vista} title={entry[1]}/>;
}
