import { requireSeller } from "@/backend/identity/require-seller";
import { db } from "@/backend/persistence/sqlite";
import { parseFilters, orderReport, reportOptions } from "@/backend/reporting/orders.mjs";
import { Frame } from "@/frontend/components/store-frame";
import { CommandHeader, Empty, Status } from "@/frontend/components/foundation-parts";
import { money } from "@/shared/money";
import "./fila.css";

const root = "/gestao/encomendas";
function SelectFilter({label,name,value,items}) {
  return <label>{label}<select name={name} defaultValue={value}>
    <option value="">Todos</option>
    {value && !items.some(([id])=>id===value) && <option value={value}>Fora da lista actual</option>}
    {items.map(([id,text])=><option key={id} value={id}>{text}</option>)}
  </select></label>;
}
export default async function Orders({searchParams}) {
  await requireSeller();
  const params = await searchParams;
  const {filters,error} = parseFilters(params);
  const conn = db();
  const {products,provinces,states} = reportOptions(conn);
  const result = error ? null : orderReport(conn,filters,Number(params.pagina));
  const query = new URLSearchParams(filters);
  const field = key => typeof params[key]==="string" ? params[key] : "";
  function pageHref(number) {
    const next = new URLSearchParams(query);
    next.set("pagina",String(number));
    return root+"?"+next;
  }
  return <Frame active="Encomendas">
    <CommandHeader eyebrow="ATENDIMENTO E ENTREGA" title="Encomendas" description="Pesquisa os pedidos da loja e acompanha a entrega."/>
    <section><form className="ox-report-filters" method="get" action={root}>
      <label>Pesquisar<input name="q" type="search" defaultValue={field("q")} placeholder="Referência, cliente ou produto"/></label>
      <SelectFilter name="produto" label="Produto" value={field("produto")} items={products.map(p=>[p.id,p.name])}/>
      <SelectFilter name="provincia" label="Província" value={field("provincia")} items={provinces.map(v=>[v,v])}/>
      <SelectFilter name="estado" label="Estado" value={field("estado")} items={states.map(v=>[v,v])}/>
      <label>Desde (Maputo)<input type="date" name="de" defaultValue={field("de")}/></label>
      <label>Até (Maputo)<input type="date" name="ate" defaultValue={field("ate")}/></label>
      <div className="ox-report-links"><button>Filtrar</button><a href={root}>Limpar</a></div>
    </form></section>
    {error ? <p role="alert">{error}</p> : <section>
      <header className="ox-report-links"><h2>{result.count} {result.count===1?"encomenda":"encomendas"}</h2>
        <a href={root+"/exportar?"+query} download>Exportar CSV</a></header>
      {result.rows.map(o=><article className="ox-report-order" key={o.ref}>
        <div><a href={root+"/"+encodeURIComponent(o.ref)}>{o.ref}</a><strong>{o.name}</strong><span>{o.title} × {o.qty}</span></div>
        <div><span>{[o.city,o.province].filter(Boolean).join(" · ")}</span><small>{o.localTime} · Maputo</small></div>
        <div><Status value={o.state}/><strong>{money(o.total)}</strong></div>
      </article>)}
      {!result.count && <Empty title="Sem encomendas">{query.size?"Ajusta os filtros para procurar outros pedidos.":"Os pedidos recebidos aparecerão aqui."}</Empty>}
      {result.pages>1 && <nav className="ox-report-links" aria-label="Paginação de encomendas">
        {result.current>1 && <a href={pageHref(result.current-1)}>Anterior</a>}
        <span>Página {result.current} de {result.pages}</span>
        {result.current<result.pages && <a href={pageHref(result.current+1)}>Seguinte</a>}
      </nav>}
    </section>}
  </Frame>;
}
