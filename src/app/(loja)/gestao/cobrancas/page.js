import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { collectionReport } from "@/backend/finance/repository.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, Metrics, Empty } from "@/frontend/components/foundation-parts";
import { money } from "@/shared/money";
export const dynamic="force-dynamic";
const labels={pending:"Sem declaração",declared:"Por conferir",divergence:"Divergência",settled:"Conciliado"};
export default async function Page(){
  await requireSeller();
  const {totals:t,rows}=collectionReport(db());
  return <Frame active="Cobranças"><CommandHeader eyebrow="OPERAÇÃO · COBRANÇAS" title="Conferência de numerário" description="Registos de entregas, declarações e confirmação de recebimento."/>
  <Metrics metrics={[["Entregue",money(t.delivered),"Valor dos pedidos entregues"],["Por conciliar",money(t.pending),"Valor entregue ainda não conciliado"],["Declarado",money(t.declared),"Declarações não conciliadas"],["Recebido confirmado",money(t.received),"Conferência integral registada"],["Divergências",t.divergences,"Pedidos com diferença"]]}/>
  <p className="ox-catalog-note">A entrega não comprova pagamento. Não processamos dinheiro nem somamos valores parciais como recebidos.{process.env.ORDERX_ENABLE_COLLECTIONS!=="1"?" Registo financeiro desactivado; consulta disponível.":""}</p>
  <section><h2>Últimas 100 encomendas entregues</h2><p>{t.orders} encomendas entregues no total.</p>
  {!rows.length?<Empty title="Sem entregas">Os pedidos entregues aparecerão aqui.</Empty>:<div className="ox-catalog-offers">{rows.map(row=><article key={row.ref}><div><strong>{money(row.total)} · {labels[row.status]}</strong><p>{row.ref}</p></div><a href={"/gestao/encomendas/"+encodeURIComponent(row.ref)+"#collection"}>Abrir cobrança</a></article>)}</div>}</section></Frame>;
}
