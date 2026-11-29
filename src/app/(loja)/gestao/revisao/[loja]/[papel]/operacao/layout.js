import { reviewContext } from "@/backend/review/private-data";
import { Frame } from "@/frontend/components/store-frame";
import { Scenario } from "@/frontend/operations/scenario";
import { available } from "@/frontend/operations/views";
import Link from "next/link";
import "@/frontend/operations/operations.css";

export default async function Layout({children, params}) {
  const {loja, papel} = await params;
  const context = await reviewContext(loja, papel); // includes requireReview
  const root = `/gestao/revisao/${loja}/${papel}/operacao`;
  const orders = context.orders.map(o => {
    const row = {ref:o.ref, product:o.product, date:o.date, order:o.order};
    if (["gestora","estafeta"].includes(papel)) Object.assign(row, {courier:o.courier,delivery:o.delivery,province:o.province,qty:o.qty});
    if (["gestora","stock"].includes(papel)) Object.assign(row, {physical:o.physical,reserved:o.reserved});
    if (["gestora","financeiro","estafeta"].includes(papel)) Object.assign(row, {total:o.total,declared:o.declared});
    if (["gestora","financeiro"].includes(papel)) Object.assign(row, {received:o.received,due:o.due,payment:o.payment});
    if (["gestora","atendimento"].includes(papel)) Object.assign(row, {customer:o.customer,assignee:o.assignee,channel:o.channel});
    return row;
  });
  return <Frame review={context}><div className="ops04">
    <nav aria-label="Destinos de operação">{available(papel).map(([slug,label])=><Link key={slug} href={root+"/"+slug}>{label}</Link>)}</nav>
    <Scenario key={root} initial={orders} role={papel} root={root}>{children}</Scenario>
  </div></Frame>;
}
