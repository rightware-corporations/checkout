import { QueuePagination } from "@/frontend/components/queue-pagination";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { courierBoard } from "@/backend/team/courier.mjs";
import { manageDelivery } from "@/backend/team/courier-actions";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader,Empty } from "@/frontend/components/foundation-parts";
export const dynamic="force-dynamic";
export default async function Page({searchParams}){
  await requireSeller();
  const {result,page}=await searchParams;
  const data=courierBoard(db(),(await cookies()).get("seller")?.value,{enabled:process.env.ORDERX_ENABLE_COURIER==="1",page});
  return <Frame active="Equipa"><CommandHeader eyebrow="OPERAÇÃO · ESTAFETAS" title="Atribuições e ocorrências" description="Atribuição administrativa de entregas em trânsito; não representa transferência física de mercadoria."/><p><a href="/gestao/equipa">Voltar à equipa</a> · <a href="/gestao/entregas">Central de entregas</a></p>
  {result&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{result==="ok"||result==="replayed"?"Operação registada.":"Operação não registada. Verifica a atribuição e a custódia."}</p>}
  {!data?<p>Disponível apenas ao proprietário individual com o módulo activo.</p>:<><section><h2>Em trânsito</h2>{data.rows.length?data.rows.map(r=><article key={r.ref}><h3><a href={"/gestao/encomendas/"+encodeURIComponent(r.ref)}>{r.ref}</a></h3><p>{r.current?r.current.assignee+" · "+r.current.state:"Sem atribuição"}</p>{r.current?.outcome&&<p>{r.current.outcome==="deliver"?"Entrega comunicada":"Retorno comunicado"}</p>}{(!r.current||r.current.state==="released"?[["assign","Atribuir"]]:r.current.state==="pending"?[["approve","Confirmar ocorrência"],["reject","Rejeitar ocorrência"],["release","Retirar atribuição"]]:[["release","Retirar atribuição"]]).map(([action,label])=><form key={action} action={manageDelivery.bind(null,r.ref,randomUUID(),r.revision,r.custodyRevision,action)}>{action==="assign"&&<label>Estafeta<select name="assignee" required><option value="">Seleccionar</option>{data.members.map(m=><option key={m.username} value={m.username}>{m.username}</option>)}</select></label>}<label>Motivo<input name="reason" required maxLength={240}/></label><label><input type="checkbox" name="confirm" value="yes" required/> Confirmo a operação</label><button>{label}</button></form>)}</article>):<Empty title="Sem entregas em trânsito">Expede uma encomenda na central de entregas.</Empty>}<QueuePagination data={data.pagination} root="/gestao/equipa/estafetas"/></section><section><h2>Últimos 100 eventos de atribuição</h2>{data.history.map(r=><article key={r.id}><strong>{r.ref} · {r.action}</strong><p>{r.actor} · {r.assignee} · {r.created} UTC</p><p>{r.reason}</p></article>)}</section></>}
  </Frame>;
}
