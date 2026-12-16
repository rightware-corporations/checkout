import { redirect } from "next/navigation";
import { principal, store } from "@/backend/commercial/runtime";
import { all, usage } from "@/backend/commercial/core.mjs";
import { money } from "@/shared/money";
import { plans } from "@/shared/subscriptions.mjs";
import { Form, Field, Plan } from "./common";
import { recoveryEnabled } from "@/backend/commercial/recovery-delivery";
import { adminOverview } from "@/backend/commercial/admin-overview.mjs";
import { roles } from "@/backend/commercial/core.mjs";
import { SupportLink } from "@/frontend/components/support-link";
import "./admin-dashboard.css";
const status = {
  pending: "Pendente",
  approved: "A activar",
  active: "Activada",
  rejected: "Rejeitada",
};
export const date = (ms) =>
  ms
    ? new Date(ms).toLocaleDateString("pt-PT", { timeZone: "Africa/Maputo" })
    : "Sem pagamento";
export async function Admin() {
  const a = await principal();
  if (a?.role !== "admin") redirect("/entrar");
  const db = store(),
    shops = all(
      db,
      "SELECT s.*,a.email FROM shops s JOIN accounts a ON a.shop=s.id AND a.role='owner' ORDER BY s.created DESC",
    );
  const data = adminOverview(db,a);
  const {counts, income} = data;
  const nav = [["overview","Visão geral"],["shops","Lojas e adesões"],["accounts","Utilizadores"],["subscriptions","Subscrições"],["payments","Pagamentos"],["plans","Planos"],["audit","Auditoria"],["support","Suporte"]];
  const metrics = [["Lojas activas",counts.active],["Adesões pendentes",counts.pending],["Recebido este mês",money(income)],["A expirar em 7 dias",counts.expiring],["Utilizadores",data.accountCount],["Pedidos este mês",data.orders]];
  const max = Math.max(1,...data.trend.map(x=>x.amount));
  return (
    <div className="ox-control">
      <aside className="ox-control-nav">
        <a href="/" aria-label="ORDERX início"><img src="/brand/negativo.svg" alt="ORDERX" width="132"/></a>
        <small>CENTRO ADMINISTRATIVO</small>
        <nav aria-label="Módulos administrativos">{nav.map(([id,label])=><a key={id} href={"#"+id}>{label}</a>)}</nav>
        <div className="ox-control-account"><span>{a.email}</span><Form op="logout"><button>Sair</button></Form></div>
      </aside>
      <main className="ox-control-main">
        <header className="ox-control-header"><span>Plataforma / Administração</span><strong>Administrador</strong></header>
        <section id="overview" aria-labelledby="ox-overview-title">
          <p className="ox-control-eyebrow">CENTRO DE CONTROLO</p>
          <h1 id="ox-overview-title">Administração</h1>
          <p>Visão global das lojas, subscrições e operações da plataforma.</p>
          <div className="ox-control-metrics">{metrics.map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
          <div className="ox-control-grid">
            <section className="ox-control-panel"><h2>Recebimentos de subscrições</h2><p>Últimos seis meses · valores registados manualmente</p>
              <div className="ox-control-bars">{data.trend.map(x=><div key={x.key}><span>{x.key}</span><div className="ox-control-track"><div style={{width:(x.amount/max*100)+"%"}}/></div><strong>{money(x.amount)}</strong></div>)}</div>
            </section>
            <section className="ox-control-panel"><h2>Distribuição de planos</h2><p>Subscrições actualmente válidas</p>
              {data.distribution.map(x=><div className="ox-control-distribution" key={x.key}><span>{plans[x.key].name}</span><strong>{x.n}</strong><div className="ox-control-track"><div style={{width:(counts.active?x.n/counts.active*100:0)+"%"}}/></div></div>)}
              <p>{counts.suspended} suspensas · {counts.expired} expiradas · {counts.approved} a activar</p>
            </section>
          </div>
        </section>
        <section id="shops"><div className="ox-control-section"><div><h2>Lojas e adesões</h2><p>{counts.total} lojas registadas. Aprovação, activação e gestão de acesso.</p></div></div>
          {!shops.length&&<p className="ox-control-panel">Ainda não existem lojas registadas.</p>}
          <div className="ox-control-shops">
        {shops.map((s) => {
          const u = usage(db, s.id);
          const action = (op, title) => (
            <Form op={op} values={{ shop: s.id }}>
              <button>{title}</button>
            </Form>
          );
          return (
            <article key={s.id} className="dc-card">
              <h2>{s.name}</h2>
              <p>
                {s.email} · {s.phone}
              </p>
              <strong>
                {s.blocked ? "Suspensa" : status[s.status]} ·{" "}
                {plans[s.plan].name}
              </strong>
              {["approved", "pending"].includes(s.status) && (
                <div className="tools">
                  {action(
                    "approve",
                    s.status === "approved" ? "Reemitir código" : "Aprovar",
                  )}
                  {action("reject", "Rejeitar")}
                </div>
              )}
              {s.status === "rejected" && action("reopen", "Reabrir pedido")}
              {s.status === "active" && (
                <>
                  <p>
                    {u.products} activos · {u.orders} pedidos este mês
                  </p>
                  <p>
                    {s.until_ms > Date.now() ? "Válida até" : "Inactiva"} ·{" "}
                    {date(s.until_ms)}
                  </p>
                  {!s.blocked && (
                    <details>
                      <summary>Registar pagamento manual</summary>
                      <Form op="payment" values={{ shop: s.id }}>
                        <Plan value={s.plan} />
                        <Field
                          name="reference"
                          label="Referência do pagamento"
                          maxLength={80}
                        />
                        <Field
                          name="amount"
                          label="Valor recebido em MT"
                          inputMode="decimal"
                        />
                        <label className="check">
                          <input
                            required
                            type="checkbox"
                            name="confirm"
                            value="yes"
                          />
                          Verifiquei o recebimento. Adicionar um mês.
                        </label>
                        <button>Confirmar pagamento</button>
                      </Form>
                    </details>
                  )}
                  <details>
                    <summary>Últimos pagamentos</summary>
                    {all(
                      db,
                      "SELECT * FROM payments WHERE shop=? ORDER BY paid DESC LIMIT 10",
                      s.id,
                    ).map((x) => (
                      <p key={x.reference}>
                        {date(x.paid)} · {x.reference} · {money(x.amount)}
                      </p>
                    ))}
                  </details>
                  {s.blocked
                    ? action("resume", "Reactivar")
                    : action("suspend", "Suspender loja")}
                </>
              )}
            </article>
          );
        })}
          </div>
        </section>
        <section id="accounts"><h2>Utilizadores</h2><p>Últimos dados apresentados: até 100 contas. A gestão de colaboradores permanece com o proprietário.</p>
          <DataTable heads={["E-mail","Loja","Função","Estado"]} rows={data.accounts.map(x=>[x.email,x.shop||"Plataforma",roles[x.role]||"Administrador",x.disabled?"Revogada":x.ready?"Activa":"Por activar"])} />
        </section>
        <section id="subscriptions"><h2>Subscrições</h2><p>Até 100 lojas activadas, ordenadas por validade. As alterações são efectuadas na ficha da loja.</p>
          <DataTable heads={["Loja","Plano","Validade","Estado"]} rows={data.subscriptions.map(x=>[x.name,plans[x.plan].name,date(x.until_ms),x.blocked?"Suspensa":x.until_ms>Date.now()?"Válida":"Expirada"])} />
          <a href="#shops">Gerir subscrições nas lojas</a>
        </section>
        <section id="payments"><h2>Pagamentos</h2><p>Últimos 100 registos de subscrições. Não representa o volume de vendas das lojas.</p>
          <DataTable heads={["Data","Loja","Plano","Referência","Valor"]} rows={data.payments.map(x=>[date(x.paid),x.shop,plans[x.plan]?.name||x.plan,x.reference,money(x.amount)])}/>
          <a href="#shops">Registar pagamento na ficha da loja</a>
        </section>
        <section id="plans"><h2>Planos comerciais</h2><p>Condições em vigor. Alterações de preços e limites exigem uma revisão aprovada da configuração.</p>
          <div className="ox-control-shops">{Object.entries(plans).map(([key,p])=><div className="ox-control-panel" key={key}><h3>{p.name}</h3><strong>{p.price} MT/mês</strong><p>{p.products===Infinity?"Produtos ilimitados":p.products+" produtos activos"} · {p.orders===Infinity?"Pedidos ilimitados":p.orders+" pedidos/mês"}</p><p>{p.bump?"Com":"Sem"} Order Bump</p></div>)}</div>
        </section>
        <section id="audit"><h2>Auditoria</h2><p>Últimos 50 eventos registados. Não inclui palavras-passe, códigos ou sessões.</p>
          <DataTable heads={["Data","Evento","Utilizador","Loja"]} rows={data.audit.map(x=>[new Date(x.created).toLocaleString("pt-PT",{timeZone:"Africa/Maputo"}),x.event,x.email||"Sistema",x.shop||"Plataforma"])}/>
        </section>
        <section id="support"><h2>Suporte e recuperação</h2><div className="ox-control-panel"><SupportLink />{recoveryEnabled()?<p><a href="/admin/recuperacao">Recuperação de contas</a></p>:<p>Recuperação por canal externo não configurada neste ambiente.</p>}</div></section>
        <footer>ORDERX · RIGHTWARE</footer>
      </main>
    </div>
  );
}
function DataTable({heads,rows}){
  if(!rows.length)return <p className="ox-control-panel">Sem registos disponíveis.</p>;
  return <div className="ox-control-table"><table><thead><tr>{heads.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((value,j)=><td key={j} data-label={heads[j]}>{value}</td>)}</tr>)}</tbody></table></div>;
}
