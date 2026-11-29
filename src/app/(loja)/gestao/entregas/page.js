import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { STAGES, TRACKING, HISTORY_EVENTS, parseDeliveryFilters, deliveryBoard, deliveryProvinces, custodyLog } from "@/backend/deliveries/queries.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, SectionHeading, Empty, Status } from "@/frontend/components/foundation-parts";
import { money } from "@/shared/money";
import "../encomendas/fila.css";
import "./entregas.css";
export const dynamic = "force-dynamic";

const root = "/gestao/entregas";
const stageLabel = { por_preparar: "Por preparar", em_transito: "Em trânsito", entregue: "Entregue", cancelada: "Cancelada" };
const detail = ref => "/gestao/encomendas/" + encodeURIComponent(ref);

export default async function Deliveries({ searchParams }) {
  await requireSeller();
  const params = await searchParams;
  const filters = parseDeliveryFilters(params);
  const conn = db();
  const { rows, truncated, counts } = deliveryBoard(conn, filters);
  const provinces = deliveryProvinces(conn);
  const log = custodyLog(conn, { limit: 50 });
  const href = etapa => root + "?" + new URLSearchParams({ ...filters, etapa });
  return <Frame active="Encomendas">
    <CommandHeader eyebrow="OPERAÇÃO · ENTREGAS" title="Central de entregas" description="Encomendas por preparar, em trânsito, entregues e retornadas, a partir dos registos de custódia."/>
    <nav className="ox-delivery-tabs" aria-label="Etapas de entrega">
      {Object.entries(STAGES).map(([key, label]) => <a key={key} href={href(key)} aria-current={filters.etapa === key ? "page" : undefined}><span>{label}</span><strong>{counts[key]}</strong></a>)}
    </nav>
    <p className="ox-delivery-note">Só os produtos com reservas activas registam expedição e retorno. Encomendas em modo manual mostram apenas o estado do pedido e nunca aparecem como em trânsito.</p>
    <section><form className="ox-report-filters" method="get" action={root}>
      <input type="hidden" name="etapa" value={filters.etapa}/>
      <label>Pesquisar<input name="q" type="search" defaultValue={filters.q} placeholder="Referência, cliente, produto, cidade ou telefone"/></label>
      <label>Província<select name="provincia" defaultValue={filters.provincia}><option value="">Todas</option>{provinces.map(p => <option key={p}>{p}</option>)}</select></label>
      <label>Registo<select name="registo" defaultValue={filters.registo}><option value="">Todos</option>{Object.entries(TRACKING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <div className="ox-report-links"><button>Filtrar</button><a href={root + "?etapa=" + filters.etapa}>Limpar</a></div>
    </form></section>
    <section aria-labelledby="lista-entregas">
      <SectionHeading title={<span id="lista-entregas">{STAGES[filters.etapa]} · {rows.length}{truncated ? "+" : ""}</span>} description={truncated ? "A mostrar as primeiras 200. Usa a pesquisa ou os filtros para encontrar outras." : null}/>
      {rows.map(o => <article className="ox-report-order" key={o.ref} data-delivery={o.ref} data-stage={o.stage}>
        <div><a href={detail(o.ref)}>{o.ref}</a><strong>{o.name}</strong><span>{o.title} × {o.qty}</span></div>
        <div><span>{[o.city, o.province].filter(Boolean).join(" · ")}</span><small>Pedido {o.localTime} · Maputo</small>
          {o.lastEventLocal && <small>Último registo de custódia {o.lastEventLocal}</small>}</div>
        <div><Status value={stageLabel[o.stage]}/>
          <small>{o.custody ? TRACKING.gerida : TRACKING.manual + " · " + o.state}</small>
          {o.dispatches > 0 && <small>{o.dispatches} {o.dispatches === 1 ? "expedição" : "expedições"}{o.returns > 0 && ` · ${o.returns} ${o.returns === 1 ? "retorno" : "retornos"}`}</small>}
          <strong>{money(o.total)}</strong></div>
      </article>)}
      {!rows.length && <Empty title="Sem encomendas nesta etapa">{filters.q || filters.provincia || filters.registo ? "Ajusta a pesquisa ou os filtros." : "Quando houver pedidos nesta etapa, aparecem aqui."}</Empty>}
    </section>
    <section aria-labelledby="historico-custodia">
      <SectionHeading title={<span id="historico-custodia">Histórico de expedições e retornos</span>} description="Últimos 50 registos de custódia confirmados na ficha da encomenda."/>
      {log.length ? <ol className="ox-delivery-log">{log.map(e => <li key={e.operation}>
        <strong>{HISTORY_EVENTS[e.event]}</strong> · <a href={detail(e.ref)}>{e.ref}</a> · {e.title}{e.qty ? ` × ${e.qty}` : ""} · {e.name} · {[e.city, e.province].filter(Boolean).join(", ")} <small>{e.localTime} · Maputo</small>
      </li>)}</ol> : <Empty title="Sem registos de custódia">As expedições e retornos confirmados nas encomendas com reservas activas aparecem aqui.</Empty>}
    </section>
  </Frame>;
}
