import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { SITUATIONS, MODES, PRODUCT_STATES, parseStockFilters, stockBoard, productRoute, stockRoute } from "@/backend/inventory/board.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, SectionHeading, Empty, Status, Metrics } from "@/frontend/components/foundation-parts";
import "../encomendas/fila.css";
import "../relatorios/relatorios.css";
export const dynamic = "force-dynamic";

const root = "/gestao/stock";
const situationLabel = { sem_saldo: "Sem saldo inicial", esgotado: "Esgotado", disponivel: "Disponível" };
const Select = ({ label, name, value, items, all = "Todos" }) => <label>{label}<select name={name} defaultValue={value}><option value="">{all}</option>{Object.entries(items).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>;

export default async function Stock({ searchParams }) {
  await requireSeller();
  const params = await searchParams;
  const { filters, error } = parseStockFilters(params);
  const board = error ? null : stockBoard(db(), filters);
  const field = key => (typeof params[key] === "string" ? params[key] : "");
  const query = new URLSearchParams(error ? {} : Object.fromEntries(Object.entries(filters).filter(([, v]) => v)));
  const situationHref = s => root + "?" + new URLSearchParams({ ...Object.fromEntries(query), situacao: s });
  const period = filters?.de || filters?.ate;
  return <Frame active="Stock"><a className="ox-back" href="/gestao/produtos">← Voltar ao catálogo</a>
    <CommandHeader eyebrow="OPERAÇÃO · INVENTÁRIO" title="Central de inventário" description="Saldo físico, reservado e disponível por produto, com os movimentos registados." action={<a className="pill" href="/gestao/equipa/correccoes">Propostas de correcção</a>}/>
    <p className="ox-catalog-note">Produtos em modo manual não reservam unidades: o disponível é igual ao físico e não limita as vendas. Nos produtos com reservas activas, o disponível exclui reservas e encomendas em trânsito.</p>
    {error ? <p role="alert">{error}</p> : <>
      <Metrics metrics={[["Produtos", board.counts.todos, "Activos e arquivados"], ["Sem saldo inicial", board.counts.sem_saldo, "Contagem ainda não registada"], ["Esgotados", board.counts.esgotado, "Disponível igual ou inferior a zero"], ["Com disponibilidade", board.counts.disponivel, "Disponível acima de zero"], ["Propostas pendentes", board.counts.pendentes, "Produtos com correcção por decidir"]]}/>
      <nav className="ox-delivery-tabs" aria-label="Situação do stock">{Object.entries(SITUATIONS).map(([k, v]) => <a key={k} href={situationHref(k)} aria-current={filters.situacao === k ? "page" : undefined}><span>{v}</span><strong>{board.counts[k]}</strong></a>)}</nav>
      <section><form className="ox-report-filters" method="get" action={root}>
        <input type="hidden" name="situacao" value={filters.situacao}/>
        <label>Pesquisar<input name="q" type="search" defaultValue={filters.q} placeholder="Nome do produto"/></label>
        <Select label="Reservas" name="modo" value={filters.modo} items={MODES}/>
        <Select label="Estado do produto" name="estado" value={filters.estado} items={PRODUCT_STATES}/>
        <label>Movimentos desde (Maputo)<input type="date" name="de" defaultValue={field("de")}/></label>
        <label>Até (Maputo)<input type="date" name="ate" defaultValue={field("ate")}/></label>
        <div className="ox-report-links"><button>Filtrar</button><a href={root}>Limpar</a></div>
      </form></section>
      <section aria-labelledby="inv-saldos"><SectionHeading title={<span id="inv-saldos">{SITUATIONS[filters.situacao]} · {board.rows.length}</span>} description={period ? "Entradas e saídas no período escolhido." : "Entradas e saídas de todo o histórico."} action={<a href={root + "/exportar?" + new URLSearchParams({ ...Object.fromEntries(query), tipo: "saldos" })} download>Exportar CSV</a>}/>
        {board.rows.length ? <div className="ox-report-table"><table><caption className="ox-visually-hidden">Saldos por produto</caption>
          <thead><tr><th scope="col">Produto</th><th scope="col">Físico</th><th scope="col">Reservado</th><th scope="col">Disponível</th><th scope="col">Entradas</th><th scope="col">Saídas</th><th scope="col">Situação</th><th scope="col">Acções</th></tr></thead>
          <tbody>{board.rows.map(p => <tr key={p.id} data-product={p.id} data-situation={p.situation}>
            <th scope="row"><a href={productRoute(p.id)}>{p.name}</a><small className="ox-inv-meta">{p.managed ? MODES.gerido : MODES.manual} · {PRODUCT_STATES[p.state]}{p.lastMovement ? " · último movimento " + p.lastMovement : ""}</small></th>
            <td>{p.physical ?? "—"}</td><td>{p.physical === null ? "—" : p.reserved}</td><td>{p.available ?? "—"}</td>
            <td>{p.period ? p.period.entries + (p.period.opening ? ` (+${p.period.opening} inicial)` : "") : 0}</td><td>{p.period?.exits ?? 0}</td>
            <td><Status value={situationLabel[p.situation]}/>{p.pending > 0 && <a className="ox-inv-meta" href="/gestao/equipa/correccoes">{p.pending} {p.pending === 1 ? "proposta pendente" : "propostas pendentes"}</a>}</td>
            <td><a href={stockRoute(p.id)}>Histórico</a> · <a href={productRoute(p.id) + "#stock"}>Registar movimento</a></td></tr>)}</tbody></table></div>
          : <Empty title="Sem produtos">{filters.q || filters.modo || filters.estado || filters.situacao !== "todos" ? "Ajusta a pesquisa ou os filtros." : "Cria um produto para registar o saldo inicial."}</Empty>}
      </section>
      <section aria-labelledby="inv-movimentos"><SectionHeading title={<span id="inv-movimentos">Movimentos recentes</span>} description={(period ? "No período escolhido" : "Em todo o histórico") + ", todos os produtos, até 50. Inclui baixas por entrega confirmada e correcções aprovadas. O CSV global respeita apenas as datas."} action={<a href={root + "/exportar?" + new URLSearchParams({ ...Object.fromEntries(["de", "ate"].filter(k => filters[k]).map(k => [k, filters[k]])), tipo: "movimentos" })} download>Exportar CSV</a>}/>
        {board.recent.length ? <ol className="ox-report-log">{board.recent.map(m => <li key={m.id}>{m.name} · {m.kind === "opening" ? "Saldo inicial" : m.delta > 0 ? "Entrada" : "Saída"} {m.delta > 0 ? "+" : ""}{m.delta} un. · saldo {m.balance} · {m.reason} <small>{m.localTime} · Maputo</small></li>)}</ol> : <Empty title="Sem movimentos">Não há movimentos registados{period ? " no período" : ""}.</Empty>}
      </section>
    </>}
  </Frame>;
}
