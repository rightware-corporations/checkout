import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { GROUPINGS, parseReportParams, fullReport } from "@/backend/reporting/analytics.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, SectionHeading, Metrics, Empty } from "@/frontend/components/foundation-parts";
import { money } from "@/shared/money";
import "../encomendas/fila.css";
import "./relatorios.css";
export const dynamic = "force-dynamic";

const root = "/gestao/relatorios";
const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const stageLabels = { por_preparar: "Por preparar", em_transito: "Em trânsito", entregue: "Entregues", cancelada: "Canceladas", retornos: "Com retorno à loja", gerida: "Com custódia registada", manual: "Modo manual" };
const eventLabels = { dispatch: "Expedições", return_confirmed: "Retornos à loja", deliver: "Entregas confirmadas", cancel: "Cancelamentos na loja" };

function AmountTable({ caption, first, rows, extra }) {
  const max = Math.max(1, ...rows.map(r => r.ordered));
  return <div className="ox-report-table"><table><caption className="ox-visually-hidden">{caption}</caption>
    <thead><tr><th scope="col">{first}</th>{extra && <th scope="col">{extra[0]}</th>}<th scope="col">Encomendas</th><th scope="col">Unid.</th><th scope="col">Encomendado</th><th scope="col">Cancelado</th><th scope="col">Entregue</th></tr></thead>
    <tbody>{rows.map(r => <tr key={r.key}><th scope="row">{r.label}<span className="ox-report-bar" style={{ width: Math.round(100 * r.ordered / max) + "%" }} aria-hidden="true"/></th>
      {extra && <td>{r[extra[1]]}</td>}<td>{r.orders}</td><td>{r.units}</td><td>{money(r.ordered)}</td><td>{money(r.cancelled)}</td><td>{money(r.delivered)}</td></tr>)}</tbody></table></div>;
}

export default async function Reports({ searchParams }) {
  await requireSeller();
  const params = await searchParams;
  const parsed = parseReportParams(params);
  const query = new URLSearchParams(parsed.error ? {} : { ...parsed.filters, agrupar: parsed.agrupar });
  const csv = section => `${root}/exportar?${new URLSearchParams({ ...Object.fromEntries(query), secao: section })}`;
  const Csv = ({ section }) => <a href={csv(section)} download>Exportar CSV</a>;
  const field = key => (typeof params[key] === "string" ? params[key] : "");
  const r = parsed.error ? null : fullReport(db(), parsed.filters, parsed.agrupar);
  const s = r?.summary;
  return <Frame active="Relatórios">
    <CommandHeader eyebrow="GESTÃO · RELATÓRIOS" title="Central de relatórios" description="Valores calculados a partir das encomendas, custódia, cobranças e inventário registados. Datas no fuso de Maputo."/>
    <section><form className="ox-report-filters" method="get" action={root}>
      <label>Desde (Maputo)<input type="date" name="de" defaultValue={field("de")}/></label>
      <label>Até (Maputo)<input type="date" name="ate" defaultValue={field("ate")}/></label>
      <label>Agrupar por<select name="agrupar" defaultValue={parsed.agrupar || "mes"}>{Object.entries(GROUPINGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <div className="ox-report-links"><button>Aplicar</button><a href={root}>Limpar</a></div>
    </form></section>
    {parsed.error ? <p role="alert">{parsed.error}</p> : <>
      <section aria-labelledby="rel-valores"><SectionHeading title={<span id="rel-valores">Valores do período</span>} description="Encomendas criadas no período, pelo estado actual. Entregue não significa recebido: só é conciliado o valor conferido igual ao total." action={<Csv section="resumo"/>}/>
        <Metrics metrics={[["Encomendas", s.orders, `${n(s.deliveredOrders, "entregue", "entregues")} · ${n(s.cancelledOrders, "cancelada", "canceladas")}`], ["Encomendado", money(s.ordered), "Total bruto, incluindo cancelamentos"], ["Cancelado", money(s.cancelled), "Encomendas actualmente canceladas"], ["Entregue", money(s.delivered), "Mercadoria entregue, sem prova de cobrança"], ["Entregue e conciliado", money(s.settled), `${n(s.settledOrders, "encomenda", "encomendas")} com conferência igual ao total`], ["Entregue por conciliar", money(s.unreconciled), `${n(s.declaredOrders, "com declaração", "com declaração")} · ${n(s.divergenceOrders, "com divergência", "com divergência")}`]]}/>
      </section>
      <section aria-labelledby="rel-evolucao"><SectionHeading title={<span id="rel-evolucao">Evolução das encomendas</span>} description={"Agrupado por " + GROUPINGS[parsed.agrupar].toLowerCase() + ", pela data do pedido."} action={<Csv section="periodo"/>}/>
        {r.timeline.length ? <AmountTable caption="Evolução por período" first="Período" rows={r.timeline.map(x => ({ ...x, key: x.period, label: x.period }))}/> : <Empty title="Sem encomendas">Não há encomendas no período escolhido.</Empty>}
      </section>
      <section aria-labelledby="rel-produtos"><SectionHeading title={<span id="rel-produtos">Desempenho por produto</span>} description="Inclui todos os links de cada produto." action={<Csv section="produtos"/>}/>
        {r.products.length ? <AmountTable caption="Por produto" first="Produto" extra={["Links", "links"]} rows={r.products.map(x => ({ ...x, key: x.id, label: x.name }))}/> : <Empty title="Sem vendas">Sem encomendas no período.</Empty>}
      </section>
      <section aria-labelledby="rel-geo"><SectionHeading title={<span id="rel-geo">Distribuição geográfica</span>} description="Província indicada pelo comprador." action={<Csv section="provincias"/>}/>
        {r.provinces.length ? <AmountTable caption="Por província" first="Província" extra={["Cidades", "cities"]} rows={r.provinces.map(x => ({ ...x, key: x.province, label: x.province }))}/> : <Empty title="Sem dados">Sem encomendas no período.</Empty>}
      </section>
      <section aria-labelledby="rel-entregas"><SectionHeading title={<span id="rel-entregas">Entregas e retornos</span>} description="Etapa actual das encomendas do período e eventos de custódia registados no período." action={<Csv section="entregas"/>}/>
        <dl className="ox-report-pairs">{Object.entries(r.deliveries.stages).map(([k, v]) => <div key={k}><dt>{stageLabels[k]}</dt><dd>{v}</dd></div>)}
          {Object.entries(r.deliveries.events).map(([k, v]) => <div key={k}><dt>{eventLabels[k]}</dt><dd>{v}</dd></div>)}</dl>
        <p><a href="/gestao/entregas">Abrir central de entregas</a></p>
      </section>
      <section aria-labelledby="rel-inventario"><SectionHeading title={<span id="rel-inventario">Movimentos de inventário</span>} description="Movimentos registados no período. As saídas incluem baixas por entrega confirmada." action={<Csv section="inventario"/>}/>
        {r.inventory.products.length ? <div className="ox-report-table"><table><caption className="ox-visually-hidden">Inventário por produto</caption><thead><tr><th scope="col">Produto</th><th scope="col">Saldo inicial</th><th scope="col">Entradas</th><th scope="col">Saídas</th><th scope="col">Movimentos</th><th scope="col">Saldo actual</th></tr></thead>
          <tbody>{r.inventory.products.map(x => <tr key={x.id}><th scope="row">{x.name}</th><td>{x.opening}</td><td>{x.entries}</td><td>{x.exits}</td><td>{x.movements}</td><td>{x.balance}</td></tr>)}</tbody></table></div> : <Empty title="Sem movimentos">Não há movimentos de inventário no período.</Empty>}
        {r.inventory.recent.length > 0 && <details><summary>Últimos {r.inventory.recent.length} movimentos</summary><ol className="ox-report-log">{r.inventory.recent.map(m => <li key={m.id}>{m.name} · {m.delta > 0 ? "+" : ""}{m.delta} un. · saldo {m.balance} · {m.reason} <small>{m.localTime} · Maputo</small></li>)}</ol></details>}
      </section>
    </>}
  </Frame>;
}
