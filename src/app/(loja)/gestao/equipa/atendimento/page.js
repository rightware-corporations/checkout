import { QueuePagination } from "@/frontend/components/queue-pagination";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { attendancePage,attendanceHistory } from "@/backend/team/attendance.mjs";
import { reopenAttendance } from "@/backend/team/attendance-actions";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader,Empty } from "@/frontend/components/foundation-parts";
export const dynamic="force-dynamic";
const labels={open:"Por triar",claimed:"Em triagem",reviewed:"Triagem concluída",needs_owner:"Requer proprietário"};
export default async function Page({searchParams}){
  await requireSeller();
  const {result,page}=await searchParams;
  const token=(await cookies()).get("seller")?.value,data=attendancePage(db(),token,{owner:true,page}),rows=data?.rows??null,history=attendanceHistory(db(),token);
  return <Frame active="Equipa"><CommandHeader eyebrow="OPERAÇÃO · ATENDIMENTO" title="Triagem de encomendas" description="Acompanha o trabalho interno. A triagem não confirma contacto, entrega ou cobrança."/><p><a href="/gestao/equipa">Voltar à equipa</a></p>
  {result&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{result==="ok"||result==="replayed"?"Triagem reaberta.":"Não foi possível reabrir. Actualiza a página."}</p>}
  {rows===null?<p>Disponível apenas ao proprietário individual.</p>:<><section><h2>Fila de triagem</h2>{rows.length?rows.map(r=><article key={r.ref}><h3><a href={"/gestao/encomendas/"+encodeURIComponent(r.ref)}>{r.ref}</a></h3><p>{r.title} · {r.qty} un. · {r.order_state}</p><p>{labels[r.state]}{r.assignee?" · "+r.assignee:""}</p>{r.state!=="open"&&["Recebida","Em processamento"].includes(r.order_state)&&<form action={reopenAttendance.bind(null,r.ref,randomUUID(),r.revision)}><label><input name="confirm" type="checkbox" value="yes" required/> Confirmo a reabertura</label><button>Reabrir triagem</button></form>}</article>):<Empty title="Sem registos">As encomendas disponíveis aparecem aqui.</Empty>}<QueuePagination data={data} root="/gestao/equipa/atendimento"/></section><section><h2>Histórico · últimos 100 eventos</h2>{history?.map(e=><article key={e.id}><strong>{e.ref} · {labels[e.state]}</strong><p>{e.actor} · {e.created} UTC</p></article>)}</section></>}
  </Frame>;
}
