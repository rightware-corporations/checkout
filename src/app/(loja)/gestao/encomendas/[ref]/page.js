import { notFound } from "next/navigation";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { changeState } from "@/backend/orders/actions";
import { readOrderHistory } from "@/backend/orders/history.mjs";
import { randomUUID } from "node:crypto";
import { custodyFor, custodyHistory } from "@/backend/inventory/reservations.mjs";
import { linkManagesStock } from "@/backend/inventory/policy.mjs";
import { changeCustody } from "@/backend/inventory/custody-actions";
import { collectionFor, collectionHistory } from "@/backend/finance/repository.mjs";
import { CollectionPanel } from "@/frontend/components/collection-panel";
const labels={dispatch:"Confirmar expedição",return_confirmed:"Confirmar retorno à loja",deliver:"Confirmar entrega",cancel:"Cancelar na loja"};
const states={reserved:"Reservado na loja",in_transit:"Em trânsito",consumed:"Entregue · baixa registada",released:"Cancelado · reserva libertada"};
const messages={financial:"Encomenda com registos financeiros: alteração de estado bloqueada.",ok:"Evento guardado.",replayed:"Evento já registado.",stale:"O percurso mudou. Confere o histórico antes de continuar.",managed:"Usa os controlos de custódia; o estado não pode ser alterado directamente.",conflict:"Operação incompatível com o histórico.",invalid_transition:"Transição indisponível.",insufficient:"Saldo inconsistente. Confere o inventário.",invalid:"Confirma a operação.",error:"Não foi possível guardar. Confere o histórico.",missing:"Reserva não encontrada."};
import { Frame } from "@/frontend/components/store-frame";
import { Status, CommandHeader } from "@/frontend/components/foundation-parts";
import "@/frontend/components/dossier.css";
import { money } from "@/shared/money";

export default async function OrderDetail({ params,searchParams }) {
  await requireSeller();
  const { ref } = await params;
  const o = db().prepare("SELECT o.*, l.title FROM orders o JOIN links l USING(slug) WHERE o.ref = ?").get(ref);
  if (!o) notFound();
  const history=readOrderHistory(db(),o.ref), custody=custodyFor(db(),o.ref);
  const managed=linkManagesStock(db(),o.slug);
  const financial=collectionFor(db(),o.ref);
  const {custody:result,collection}=await searchParams;
  const message=typeof result==="string"&&Object.hasOwn(messages,result)?messages[result]:null;
  const events=custody?custodyHistory(db(),o.ref):[];
  const allowed=custody?.state==="reserved"?["dispatch","cancel"]:custody?.state==="in_transit"?["return_confirmed","deliver"]:[];
  const stateForm=<form action={changeState} className="inline">
              <input type="hidden" name="ref" value={o.ref} />
              <label>
                Estado
                <select aria-label="Estado" name="state" defaultValue={o.state}>
                  {[
                    "Recebida",
                    "Em processamento",
                    "Entregue",
                    "Cancelada",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <button>Guardar estado</button>
            </form>;
  return <Frame active="Encomendas">
    <a className="ox-back" href="/gestao/encomendas">← Voltar às encomendas</a>
    <CommandHeader eyebrow="FICHA DA ENCOMENDA" title={o.name}
      description={<><span className="ox-label">Referência</span> <span className="ox-ref">{o.ref}</span></>}
      action={<div className="ox-dossier-state"><Status value={o.state}/><strong>{money(o.total)}</strong></div>}/>
    <div className="ox-dossier">
    <section className="ox-dossier-summary"><h2>{o.title}</h2>
      <dl className="ox-facts">
        <div><dt>Quantidade</dt><dd>{o.qty} × {money(o.price)}</dd></div>
        <div><dt>Entrega</dt><dd>{money(o.delivery)}</dd></div>
      </dl>
      <p className="ox-dossier-total"><strong>Total {money(o.total)}</strong></p></section>
    <section className="ox-dossier-contact"><h2>Contacto e entrega</h2>
      <dl className="ox-facts ox-facts-stack">
        <div><dt>Telefone</dt><dd>{o.phone}</dd></div>
        <div><dt>Morada</dt><dd>{[o.address,o.bairro,o.city,o.province].filter(Boolean).join(", ")}</dd></div>
      </dl>
    </section>
    <section className="ox-dossier-tracking"><h2>Acompanhamento</h2>
      {message&&<p role={result==="ok"||result==="replayed"?"status":"alert"}>{message}</p>}
      {custody?<><p className="ox-dossier-custody"><Status value={states[custody.state]}/> <span>{custody.qty} {custody.qty===1?"unidade":"unidades"}</span></p>
        {allowed.length>0&&<div className="ox-dossier-actions">{allowed.map(event=><form key={event} action={changeCustody.bind(null,o.ref,event,randomUUID(),custody.revision)}><label><input type="checkbox" name="confirm" value="yes" required/> {labels[event]} — confirmo a custódia física</label><button className={event==="cancel"?"ox-danger":undefined}>{labels[event]}</button></form>)}</div>}
        <h3>Histórico de custódia</h3>{events.length?<ol className="ox-timeline">{events.map(e=><li key={e.operation}><span className="ox-timeline-title">{labels[e.event]}</span><small>{e.created} UTC</small></li>)}</ol>:<p className="ox-muted">Sem eventos de custódia.</p>}</>:financial?.revision>0?<p className="ox-muted">Encomenda com registos financeiros. Estado protegido.</p>:managed?<p className="ox-muted">Encomenda anterior à activação do stock. Estado histórico preservado; sem alterações automáticas.</p>:stateForm}
    </section>
    <section className="ox-dossier-history"><h2>Histórico de estados</h2>
      {history.length?<ol className="ox-timeline">{history.map(event=><li key={event.id}><span className="ox-timeline-title">{event.previous_state} → {event.next_state}</span><small>{event.created} UTC · Sessão do vendedor</small></li>)}</ol>:<p className="ox-muted">Sem alterações registadas desde a activação do histórico.</p>}
    </section>
    {financial&&<CollectionPanel refCode={o.ref} position={financial} history={collectionHistory(db(),o.ref)} result={collection}/>}
    </div>
  </Frame>;
}
