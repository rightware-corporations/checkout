import { notFound } from "next/navigation";
import { enabled, store } from "@/backend/commercial/runtime";
import { one } from "@/backend/commercial/core.mjs";
import { Shell } from "@/frontend/commercial/common";
import { money } from "@/shared/money";
export const dynamic = "force-dynamic";
export default async function Page({ params }) {
  if (!enabled()) notFound();
  const { ref } = await params;
  const row = one(store(), "SELECT amount FROM orders WHERE id=?", ref);
  if (!row) notFound();
  return (
    <Shell publicSale title="Pedido recebido">
      <p>Referência {ref.slice(0, 10)}</p>
      <strong>{money(row.amount)} · Pagamento na entrega</strong>
    </Shell>
  );
}
