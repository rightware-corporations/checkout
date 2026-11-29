import { notFound } from "next/navigation";
import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { parseStockFilters, productHistory, productRoute, fromRoute } from "@/backend/inventory/board.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, SectionHeading, Empty, Metrics } from "@/frontend/components/foundation-parts";
import "../../encomendas/fila.css";
import "../../relatorios/relatorios.css";
export const dynamic = "force-dynamic";

export default async function ProductStock({ params, searchParams }) {
  await requireSeller();
  const { id } = await params, query = await searchParams;
  const { filters, error } = parseStockFilters(query);
  const history = productHistory(db(), fromRoute(id), error ? {} : filters);
  if (!history) notFound();
  const { product, position: pos, managed } = history;
  const self = "/gestao/stock/" + encodeURIComponent(id);
  const field = key => (typeof query[key] === "string" ? query[key] : "");
  const csv = "/gestao/stock/exportar?" + new URLSearchParams({ tipo: "movimentos", produto: product.id, ...(error ? {} : Object.fromEntries(["de", "ate"].filter(k => filters[k]).map(k => [k, filters[k]]))) });
  return <Frame active="Catálogo"><a className="ox-back" href="/gestao/stock">← Voltar ao inventário</a>
    <CommandHeader eyebrow="INVENTÁRIO · HISTÓRICO" title={product.name} description={managed ? "Reservas activas: novas encomendas reservam unidades; a baixa ocorre na entrega confirmada." : "Modo manual: as encomendas não reservam nem descontam unidades."} action={<a className="pill" href={productRoute(product.id) + "#stock"}>Registar movimento na ficha</a>}/>
    <Metrics metrics={[["Físico", pos.physical ?? "—", pos.physical === null ? "Saldo inicial por registar" : "Último saldo registado"], ["Reservado", pos.physical === null ? "—" : pos.reserved, "Reservas e encomendas em trânsito"], ["Disponível", pos.available ?? "—", managed ? "Físico menos reservado" : "Não limita vendas em modo manual"]]}/>
    <section><form className="ox-report-filters" method="get" action={self}>
      <label>Desde (Maputo)<input type="date" name="de" defaultValue={field("de")}/></label>
      <label>Até (Maputo)<input type="date" name="ate" defaultValue={field("ate")}/></label>
      <div className="ox-report-links"><button>Filtrar</button><a href={self}>Limpar</a></div>
    </form>{error && <p role="alert">{error}</p>}</section>
    <section aria-labelledby="hist"><SectionHeading title={<span id="hist">Movimentos · {history.rows.length}{history.truncated ? "+" : ""}</span>} description={history.truncated ? "A mostrar os 200 mais recentes. Usa o período para ver outros." : "Do mais recente para o mais antigo."} action={<a href={csv} download>Exportar CSV</a>}/>
      {history.rows.length ? <div className="ox-report-table"><table><caption className="ox-visually-hidden">Movimentos do produto</caption>
        <thead><tr><th scope="col">Data (Maputo)</th><th scope="col">Tipo</th><th scope="col">Variação</th><th scope="col">Saldo</th><th scope="col">Motivo</th></tr></thead>
        <tbody>{history.rows.map(m => <tr key={m.id}><th scope="row">{m.localTime}</th><td>{m.kind === "opening" ? "Saldo inicial" : m.delta > 0 ? "Entrada" : "Saída"}</td><td>{m.delta > 0 ? "+" : ""}{m.delta}</td><td>{m.balance}</td>
          <td className="ox-inv-reason">{m.reason}{m.proposedBy && <small className="ox-inv-meta">Proposta aprovada de {m.proposedBy}</small>}</td></tr>)}</tbody></table></div>
        : <Empty title="Sem movimentos">{pos.physical === null ? "Regista o saldo inicial na ficha do produto." : "Não há movimentos no período."}</Empty>}
    </section>
  </Frame>;
}
