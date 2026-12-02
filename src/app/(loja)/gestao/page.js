import { seller } from "@/backend/identity/session";
import { login } from "@/backend/identity/actions";
import { publicLoginError } from "@/backend/identity/login-response.mjs";
import { ownerConfigured } from "@/backend/identity/repository.mjs";
import { db } from "@/backend/persistence/sqlite";
import { commercialTotals } from "@/backend/reporting/orders.mjs";
import { money } from "@/shared/money";
import { Frame } from "@/frontend/components/store-frame";
import { OrderRow, Metrics, CommandHeader, FocusPanel, SectionHeading, Empty } from "@/frontend/components/foundation-parts";
import { Glyph } from "@/frontend/components/orderx-glyph";
import { SubmitSplash } from "@/frontend/components/pending-splash";
export const dynamic="force-dynamic";
export default async function Page({searchParams}) {
 const {erro,estado}=await searchParams;
 const accountMode=ownerConfigured(db());
 if (!(await seller())) return <main className="access ox-v1-access"><aside><a href="/"><img src="/brand/negativo.svg" alt="ORDERX"/></a><div><h1>Área do vendedor</h1><p>Consulta os pedidos recebidos, confirma os dados de entrega e acompanha o trabalho da loja.</p></div></aside><section><p className="eyebrow">ACESSO DO VENDEDOR</p><h2>Entrar na loja</h2><p>{accountMode?"Usa a tua conta de proprietário.":"Usa a palavra-passe configurada para esta loja."}</p>        <nav className="ox-v1-access-tabs" aria-label="Tipo de acesso"><a href="/gestao" aria-current="page">Proprietário</a><a href="/colaborador">Colaborador</a></nav><form action={login}>
          {accountMode&&<label>Utilizador<input name="username" autoComplete="username" required maxLength={120}/></label>}
          <label>
            Palavra-passe
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              maxLength={256}
              required
            />
          </label>
          {erro && <p role="alert">{publicLoginError}</p>}
          {estado==="activado"&&<p role="status">Conta activada. Entra com as tuas credenciais.</p>}<button>Entrar</button>
          <SubmitSplash label="A validar acesso à loja"/>
        </form><p className="login-return"><a href="/registo">Pedir adesão</a> · <a href="/activar">Activar conta</a></p><p className="login-return"><a href="/#percurso">Como funciona a ORDERX →</a></p>
</section></main>;
 const stats=commercialTotals(db());
 const recentes=db().prepare("SELECT o.ref,o.name,o.state,o.total,l.title FROM orders o JOIN links l USING(slug) ORDER BY o.rowid DESC LIMIT 6").all();
 return <Frame active="Resumo"><CommandHeader eyebrow="CENTRO DE OPERAÇÕES" title="Visão geral de vendas" description="Acompanha as encomendas e os links publicados da tua loja." action={<a className="pill ox-primary" href="/gestao/publicar"><Glyph name="plus" size={18}/>Publicar produto</a>}/><FocusPanel label="PRIORIDADE OPERACIONAL" title={stats.novas?(`${stats.novas} ${stats.novas===1?"pedido por processar":"pedidos por processar"}`):"A tua operação está em dia"} description={stats.novas?"Consulta a fila de encomendas para confirmar os dados e acompanhar os pedidos.":"Publica um checkout ou consulta o histórico das encomendas."} action={<a className="ox-focus-action" href="/gestao/encomendas">Abrir encomendas <Glyph name="arrow" size={18}/></a>} meta={<><span>Encomendas recebidas</span><strong>{stats.total}</strong><small>Registos operacionais</small></>}/><Metrics metrics={[["Encomendas",stats.total,"Total de registos"],["Por processar",stats.novas,"Estado Recebida"],["Encomendado",money(stats.ordered),"Total bruto, incluindo cancelamentos"],["Cancelado",money(stats.cancelled),"Pedidos actualmente cancelados"],["Entregue",money(stats.delivered),"Mercadoria entregue, sem confirmação de cobrança"]]}/><section><SectionHeading title="Encomendas recentes" description="Abre uma referência para consultar o detalhe." action={<a className="ox-text-link" href="/gestao/encomendas">Ver todas <Glyph name="arrow" size={16}/></a>}/>{recentes.map(o=><OrderRow key={o.ref} order={o} href={"/gestao/encomendas/"+encodeURIComponent(o.ref)}/>)}{!recentes.length&&<Empty title="Ainda sem encomendas">Publica o primeiro checkout para começares a receber pedidos.</Empty>}</section></Frame>;
}
