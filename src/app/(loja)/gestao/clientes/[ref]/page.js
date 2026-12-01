import { notFound } from "next/navigation";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { customerHistory } from "@/backend/reporting/customers.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, Status } from "@/frontend/components/foundation-parts";
import { money } from "@/shared/money";

export default async function Customer({params}) {
  await requireSeller();
  const {ref} = await params;
  const orders = customerHistory(db(),ref);
  if (!orders.length) notFound();
  const contact = orders[0];
  return <Frame active="Clientes">
    <a className="ox-back" href="/gestao/clientes">← Voltar aos clientes</a>
    <CommandHeader eyebrow="FICHA DE CONTACTO" title={contact.name || "Nome em falta"}
      description={<><span className="ox-label">Telefone</span> {contact.phone || "Telefone em falta"} · {orders.length} {orders.length===1?"encomenda":"encomendas"}</>}/>
    <section><h2>Histórico de encomendas</h2>
      <p>{contact.incomplete ? "Contacto incompleto. A ficha mostra apenas este pedido." :
        "Pedidos com o mesmo telefone e nome declarado."}</p>
      {Boolean(contact.ambiguous) && <p>Telefone partilhado. Os pedidos com outros nomes têm fichas separadas.</p>}
      {orders.map(o=><article className="ox-order-row" key={o.ref}>
        <div><a href={"/gestao/encomendas/"+encodeURIComponent(o.ref)}>{o.ref}</a>
          <p>{o.title} × {o.qty}</p></div>
        <div><Status value={o.state}/><p>{o.localTime} · Maputo</p></div>
        <strong>{money(o.total)}</strong>
      </article>)}
    </section>
  </Frame>;
}
