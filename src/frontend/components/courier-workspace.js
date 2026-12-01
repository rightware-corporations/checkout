import { QueuePagination } from "@/frontend/components/queue-pagination";
import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/backend/persistence/sqlite";
import { courierWorkspacePage } from "@/backend/team/courier.mjs";
import { reportDelivery } from "@/backend/team/courier-actions";
import { leaveTeam } from "@/backend/team/actions";
export function CourierWorkspace({token,result,page}){
  const data=courierWorkspacePage(db(),token,{enabled:process.env.ORDERX_ENABLE_COURIER==="1",page}),rows=data?.rows??null;
  return <main className="desk ox-v1-team"><header className="ox-v1-team-brand"><img src="/brand/negativo.svg" alt="ORDERX"/><span>Estafeta</span></header><h1>Entregas atribuídas</h1><form action={leaveTeam}><button>Sair</button></form>
    {result&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{result==="ok"||result==="replayed"?"Ocorrência registada. Aguarda confirmação.":"Não foi possível registar a ocorrência."}</p>}
    {rows===null?<p>Área indisponível.</p>:<section><p>Consulta apenas as tuas entregas em trânsito. Usa os contactos exclusivamente para entregar a encomenda. Não registes dados pessoais no motivo.</p>{rows.length?rows.map(r=><article key={r.ref}><h2>{r.ref}</h2><p>{r.title} · {r.qty} un.</p><p>{r.name} · {r.phone}</p><p>{r.province} · {r.city} · {r.bairro} · {r.address}</p>{r.state==="pending"?<p>Ocorrência aguarda confirmação: {r.outcome==="deliver"?"Entrega":"Retorno"}</p>:[["deliver","Comunicar entrega"],["return_confirmed","Comunicar retorno à loja"]].map(([action,label])=><form key={action} action={reportDelivery.bind(null,r.ref,randomUUID(),r.revision,r.custody_revision,action)}><label>Motivo<input name="reason" required maxLength={240}/></label><label><input type="checkbox" name="confirm" value="yes" required/> Confirmo a ocorrência</label><button>{label}</button></form>)}</article>):<p>Sem entregas atribuídas.</p>}<QueuePagination data={data} root="/colaborador"/></section>}
  </main>;
}
