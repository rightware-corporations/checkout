import { randomUUID } from "node:crypto";
import { saveCollection } from "@/backend/finance/actions";
import { money } from "@/shared/money";
const labels={pending:"Sem declaração",declared:"Por conferir",divergence:"Divergência",settled:"Conciliado"};
const messages={ok:"Registo guardado.",replayed:"Registo já existente.",stale:"A cobrança mudou. Confere o histórico.",conflict:"Chave de operação em conflito.",closed:"Cobrança já conciliada.",undeclared:"Regista primeiro a declaração.",invalid:"Confirma os dados e o montante.",unavailable:"Encomenda não entregue.",disabled:"Registo financeiro desactivado.",error:"Não foi possível guardar. Confere o histórico antes de repetir."};
export function CollectionPanel({refCode,position:p,history,result}){
  if(!p)return null;
  const enabled=process.env.ORDERX_ENABLE_COLLECTIONS==="1";
  const message=typeof result==="string"&&Object.hasOwn(messages,result)?messages[result]:null;
  return <section id="collection"><h2>Cobrança</h2><p><a href="/gestao/cobrancas">Consultar cobranças</a></p>
  <p><strong>{labels[p.status]}</strong> · Esperado: {money(p.expected)}</p>
  <p>Declarado: {p.declared===null?"—":money(p.declared)} · Conferido: {p.counted===null?"—":money(p.counted)} · Recebido confirmado: {money(p.received)}</p>
  <p>Por conciliar: {money(p.pending)}. Registo manual pela sessão do vendedor, sem validação bancária ou perfis financeiros independentes.</p>
  {message&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{message}</p>}
  {enabled&&p.status!=="settled"&&<>{(p.declared===null?["declare"]:["declare","check"]).map(kind=><form key={kind} action={saveCollection.bind(null,refCode,kind,p.revision,randomUUID())}>
  <h3>{kind==="declare"?(p.declared===null?"Declarar numerário":"Corrigir declaração"):"Conferir numerário"}</h3>
  <label>Montante (MT)<input name="amount" inputMode="decimal" required maxLength={15}/></label>
  <label>Motivo ou referência da conferência<input name="reason" maxLength={240} required/></label>
  <label><input type="checkbox" name="confirm" value="yes" required/> Confirmo o registo do valor {kind==="declare"?"declarado":"efectivamente contado"}</label><button>{kind==="declare"?"Guardar declaração":"Guardar conferência"}</button></form>)}</>}
  {!enabled&&<p>Registo financeiro desactivado.</p>}
  {p.status==="divergence"&&<p>Diferença por resolver. Nenhum montante é considerado recebido até confirmação integral.</p>}
  <h3>Últimos registos (até 100)</h3>{history.length?<ol>{history.map(e=><li key={e.id}>{e.kind==="declare"?"Declaração":"Conferência"} · {money(e.amount)} · {labels[e.status]} · {e.reason} · {e.created} UTC</li>)}</ol>:<p>Sem registos financeiros.</p>}
  </section>;
}
