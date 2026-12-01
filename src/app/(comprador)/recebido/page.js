import { db } from "@/backend/persistence/sqlite";
import { money } from "@/shared/money";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { receiptCookie, receiptFor } from "@/backend/orders/receipt.mjs";
import { Glyph } from "@/frontend/components/orderx-glyph";
import "../comprador.css";
export const dynamic="force-dynamic";
export default async function Page({ searchParams }) {
  const { ref } = await searchParams;
  const o=receiptFor(db(),ref,(await cookies()).get(receiptCookie)?.value);
  if (!o) notFound();
  return (
    <main className="narrow ox-v1-checkout ox-v1-receipt"><a className="brand" href="/"><img src="/brand/positivo.svg" alt="ORDERX"/></a>
      <span className="ox-v1-confirmation" aria-hidden="true"><Glyph name="check" size={32}/></span><h1>Encomenda recebida</h1>
      <p>
        Total encomendado <strong>{money(o.total)}</strong>
      </p>
      <p>Guarda a referência para acompanhar o pedido com o vendedor. A confirmação é privada, neste navegador, durante 24 horas ou até à próxima encomenda.</p>
      <p className="ox-receipt-label">Referência da encomenda</p>
      <small>{ref}</small>
    </main>
  );
}
