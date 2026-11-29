import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { listCustomerContacts } from "@/backend/reporting/customers.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, Empty } from "@/frontend/components/foundation-parts";

export default async function Customers() {
  await requireSeller();
  const contacts = listCustomerContacts(db());
  return <Frame active="Clientes">
    <CommandHeader eyebrow="ATENDIMENTO" title="Clientes" description="Contactos registados nas encomendas, ordenados pelo pedido mais recente."/>
    <section><h2>Contactos das encomendas</h2>
      {!contacts.length && <Empty title="Ainda sem contactos">Os contactos aparecem com a primeira encomenda.</Empty>}
      {contacts.map(c=><article className="ox-order-row" key={c.ref}>
        <div><strong>{c.name || "Nome em falta"}</strong><p>{c.phone || "Telefone em falta"}</p>
          {Boolean(c.ambiguous) && <small>Telefone partilhado por nomes diferentes</small>}
          {Boolean(c.incomplete) && <small>Contacto incompleto · pedido isolado</small>}</div>
        <div><strong>{c.count} {c.count===1?"encomenda":"encomendas"}</strong><p>
          <a href={"/gestao/encomendas/"+encodeURIComponent(c.ref)}>Abrir último pedido</a></p></div>
        <a href={"/gestao/clientes/"+encodeURIComponent(c.ref)}>Abrir ficha</a>
      </article>)}
    </section>
  </Frame>;
}
