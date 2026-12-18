import {Inbox} from "@/frontend/commercial/desk";
import {productOptions,preferences,reportDays,commercialMetrics,topProducts} from "@/backend/commercial/r19.mjs";
import {metaDiagnostics} from "@/backend/commercial/meta-events.mjs";
import {metaSettings,productMeta} from "@/backend/commercial/meta.mjs";
import { redirect, notFound } from "next/navigation";
import { enabled, principal, store } from "@/backend/commercial/runtime";
import {
  all,
  one,
  usage,
  permittedPages,
  roles,
  states,
  live,
} from "@/backend/commercial/core.mjs";
import { plans } from "@/shared/subscriptions.mjs";
import { money } from "@/shared/money";
import { Shell, Form, Field } from "@/frontend/commercial/common";
import { date } from "@/frontend/commercial/admin";
import Copy from "@/frontend/components/copy-link";
import PhotoInput from "@/frontend/commercial/photo-input";
import { Operations, Summary, StockHistory, Cash } from "@/frontend/commercial/operations";
export const dynamic = "force-dynamic";
const labels = {
  painel: "Painel",
  produtos: "Produtos",
  pedidos: "Pedidos",
  equipa: "Equipa",
  plano: "Plano",
  relatorios: "Relatórios",
  entregas: "Entregas",
  operacoes: "Mais",
  historico: "Gestão de stock",
  checkout: "Meu Checkout",
  configuracoes: "Configurações",
};

function ProductForm({ products, plan, p }) {
  return (
    <Form
      view="produtos"
      op={p ? "edit" : "publish"}
      encType="multipart/form-data"
      values={p ? { id: p.id, revision: p.revision } : {}}
    >
      <Field name="name" label="Nome do produto" defaultValue={p?.name} />
      <Field
        name="price"
        label="Preço em MT"
        inputMode="decimal"
        defaultValue={p && p.price / 100}
      />
      <Field name="priorPrice" label="Preço anterior em MT (opcional)" required={false} inputMode="decimal" defaultValue={p?.prior_price!=null?p.prior_price/100:""}/>
      <Field name="stockMin" label="Stock mínimo (alerta)" type="number" min="0" max="999999" defaultValue={p?.stock_min??0}/>
      <Field
        name="delivery"
        label="Entrega em MT"
        inputMode="decimal"
        defaultValue={p ? p.delivery / 100 : 0}
      />
      {!p && (
        <Field
          name="stock"
          label="Stock inicial"
          type="number"
          min="1"
          max="999999"
        />
      )}
      <PhotoInput current={p?.image || ""}/>
      <details>
        <summary>Usar endereço de imagem (opcional)</summary>
        <Field name="image" type="url" required={false}
          label="Fotografia (URL HTTPS)" maxLength={1500}
          defaultValue={p?.image?.startsWith("https://") ? p.image : ""}/>
      </details>
      <label>
        Descrição
        <textarea
          name="description"
          maxLength={500}
          defaultValue={p?.description}
        />
      </label>
      {plan.bump && (
        <label>
          Oferta adicional no checkout
          <select name="extra" defaultValue={p?.extra || ""}>
            <option value="">Sem oferta adicional</option>
            {products
              .filter((x) => x.active && x.id !== p?.id)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {money(x.price)}
                </option>
              ))}
          </select>
          <small>{products.some(x=>x.active&&x.id!==p?.id)?"O comprador pode adicionar uma unidade. Só aparece enquanto houver stock.":"Publica um segundo produto activo e edita o primeiro para associar a oferta."}</small>
        </label>
      )}
      <button>{p ? "Guardar alterações" : "Publicar produto"}</button>
    </Form>
  );
}

function ProductPixel({db,shop,product}) {
  const m=productMeta(db,shop,product);
  return <Form op="productMetaSettings" view="produtos" values={{id:product}}>
    <label>Rastreamento deste checkout<select name="mode" defaultValue={m.mode}>
      <option value="inherit">Utilizar Pixel geral da loja</option>
      <option value="custom">Pixel específico do produto</option>
      <option value="off">Sem rastreamento</option>
    </select></label>
    <Field name="pixel" label="Meta Pixel ID do produto" inputMode="numeric" pattern="[1-9][0-9]{4,31}" maxLength={32} required={false} defaultValue={m.pixel || ""}/>
    <p>O Pixel específico substitui o da loja neste checkout. Só são enviados eventos após consentimento e validação da instalação.</p>
    <button>Guardar Pixel do produto</button>
  </Form>;
}
function Catalog({ a, db, active, plan }) {
  const owner = a.role === "owner";
  const products = all(
    db,
    `SELECT p.*, c.id countId,c.expected,c.counted FROM products p LEFT JOIN commercial_counts c
     ON c.shop=p.shop AND c.product=p.id AND c.decision IS NULL WHERE p.shop=? ORDER BY c.id IS NULL,p.rowid DESC`,
    a.shop,
  ).map(p=>({...p,...productOptions(db,a.shop,p.id)}));
  return (
    <>
      {owner && active && (
        <details className="dc-card">
          <summary>Novo produto</summary>
          <ProductForm products={products} plan={plan} />
        </details>
      )}
      <div className="dc-grid">
        {products.map((p) => (
          <article className="dc-card" key={p.id}>
            {p.image && (
              <img
                className="item"
                src={p.image}
                alt=""
                referrerPolicy="no-referrer"
              />
            )}
            <h2>{p.name}</h2>
            <p>
              {p.prior_price!=null&&<del>{money(p.prior_price)} </del>}{money(p.price)} · {p.stock} em stock ·{" "}
              {p.active ? "Activo" : "Pausado"}
            </p>
            {p.stock_min>0&&p.stock<=p.stock_min&&<p className="dc-note">Stock baixo · mínimo {p.stock_min}</p>}
            {owner && active && !!p.active && p.stock > 0 && (
              <>
                <Copy path={"/c/" + p.id} />
                <a href={"/c/" + p.id}>Ver checkout</a>
              </>
            )}
            {owner && active && (
              <details>
                <summary>Editar produto</summary>
                <ProductForm p={p} products={products} plan={plan} />
              </details>
            )}
            {owner && active && <details><summary>Duplicar produto</summary><Form op="duplicateProduct" view="produtos" values={{id:p.id,revision:p.revision}}><p>A cópia fica pausada, sem stock, sem oferta adicional e sem Pixel activo.</p><label className="check"><input type="checkbox" name="confirm" value="yes" required/> Confirmo a criação do rascunho</label><button>Criar cópia pausada</button></Form></details>}
            {owner && active && <details><summary>Pixel deste produto</summary><ProductPixel db={db} shop={a.shop} product={p.id}/></details>}
            {active && (
              <details>
                <summary>Repor stock</summary>
                <Form op="stock" view="produtos" values={{ id: p.id }}>
                  <Field
                    name="units"
                    label="Unidades a adicionar"
                    type="number"
                    min="1"
                  />
                  <Field name="reason" label="Motivo da reposição (opcional)" required={false} maxLength={240}/>
                  <button>Adicionar</button>
                </Form>
              </details>
            )}
            {p.countId ? <div>
              <p>Contagem por validar · {p.expected} → {p.counted} unidades</p>
              {owner && active && <div className="tools">{["approveCount","denyCount"].map(op=>
                <Form key={op} op={op} view="produtos" values={{id:p.id,countId:p.countId}}>
                  <button>{op==="approveCount"?"Aprovar correcção":"Recusar contagem"}</button>
                </Form>)}</div>}
            </div> : !owner && active && <details><summary>Comunicar diferença</summary>
              <Form op="reportCount" view="produtos" values={{id:p.id,expected:p.stock}}>
                <Field name="counted" label="Contagem física" type="number" min="0" max="999999"/>
                <Field name="reason" label="Motivo da diferença (opcional)" required={false} maxLength={240}/>
                <button>Enviar contagem</button>
              </Form></details>}
            {owner && (active || !!p.active) && (
              <Form
                op={p.active ? "pause" : "enable"}
                values={{ id: p.id }}
                view="produtos"
              >
                <button className="secondary">
                  {p.active ? "Pausar" : "Reactivar"}
                </button>
              </Form>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

function Team({ a, db, active }) {
  return (
    <>
      {active && <details className="dc-card">
        <summary>Convidar colaborador</summary>
        <Form op="invite" view="equipa">
          <Field name="email" label="E-mail" type="email" />
          <label>
            Função
            <select name="role">
              {Object.entries(roles)
                .filter(([k]) => k !== "owner")
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          <button>Gerar convite</button>
        </Form>
      </details>}
      {all(
        db,
        "SELECT id,email,role,disabled,secret IS NOT NULL AS ready FROM accounts WHERE shop=? AND role!='owner'",
        a.shop,
      ).map((t) => (
        <article key={t.id} className="dc-card">
          <p>
            {t.email} · {roles[t.role]} ·{" "}
            {t.disabled ? "Revogado" : t.ready ? "Activo" : "Convidado"}
          </p>
          {!t.disabled && (
            <div className="tools">
              {active && !t.ready && (
                <Form op="reissue" view="equipa" values={{ member: t.id }}>
                  <button>Reemitir código</button>
                </Form>
              )}
              <Form op="revoke" view="equipa" values={{ member: t.id }}>
                <button>Revogar acesso</button>
              </Form>
            </div>
          )}
        </article>
      ))}
    </>
  );
}

function Alerts({db,a}){
 const counts=one(db,`SELECT count(CASE WHEN state='Recebido' THEN 1 END) received,
 count(CASE WHEN state='Em entrega' THEN 1 END) transit,
 (SELECT count(*) FROM products WHERE shop=? AND active=1 AND stock=0) empty
 FROM orders WHERE shop=?`,a.shop,a.shop);
 const pending=one(db,`SELECT (SELECT count(*) FROM commercial_counts WHERE shop=? AND decision IS NULL) counts,
   (SELECT count(*) FROM commercial_returns WHERE shop=? AND decision IS NULL) returns`,a.shop,a.shop);
 const items=[[pending.counts,"Contagens por validar","produtos"],[pending.returns,"Devoluções em análise","pedidos?state=Entregue&returns=1"],[counts.received,"Pedidos por confirmar","pedidos?state=Recebido"],[counts.transit,"Em entrega","pedidos?state=Em%20entrega"],[counts.empty,"Produtos esgotados","produtos"]];
 return <section className="dc-card"><h2>A acompanhar</h2>{items.map(([n,title,url])=><a className="sale" href={"/loja/"+url} key={title}><strong>{n}</strong>{title}</a>)}</section>
}
function Orders({ a, db, view, query }) {
  const courier = a.role === "courier",
    finance = a.role === "finance";
  const search = String(query.q || "").slice(0, 80),
    state = states.includes(query.state) ? query.state : "";
  const page = Math.max(1, Math.min(100000, parseInt(query.page) || 1));
  const returnsOnly = query.returns==="1" && ["support","owner"].includes(a.role);
  const cols =
    "id,product_name,extra_name,amount,qty,state,created,courier" +
    (finance ? "" : ",name,phone,province,city,street");
  const list = all(
    db,
    `SELECT ${cols},(SELECT coalesce(r.decision,'pending') FROM commercial_returns r WHERE r.shop=orders.shop AND r.order_id=orders.id) returnState FROM orders WHERE shop=? ${returnsOnly?"AND returnState='pending'":""} AND (?='' OR state=?) AND
 (instr(lower(product_name),lower(?)) OR instr(id,?)) ${courier ? "AND courier=? AND state='Em entrega'" : ""} ORDER BY created DESC LIMIT 31 OFFSET ?`,
    a.shop,
    state,
    state,
    search,
    search,
    ...(courier ? [a.id] : []),
    (page - 1) * 30,
  );
  const members =
    a.role === "owner"
      ? all(
          db,
          "SELECT id,email FROM accounts WHERE shop=? AND disabled=0 AND secret IS NOT NULL AND role='courier'",
          a.shop,
        )
      : [];
  const url = (n) => "?" + new URLSearchParams({ page: n, q: search, state, returns:returnsOnly?"1":"" });
  return (
    <>
      {finance && (
        <p>
          Valor entregue acumulado ·{" "}
          {money(
            one(
              db,
              "SELECT coalesce(sum(amount),0) n FROM orders WHERE shop=? AND state='Entregue'",
              a.shop,
            ).n,
          )}
        </p>
      )}
      <form className="filters" method="get">
        {returnsOnly && <input type="hidden" name="returns" value="1"/>}
        <input
          aria-label="Pesquisar"
          name="q"
          placeholder="Produto ou referência"
          defaultValue={search}
        />
        <select name="state" aria-label="Estado" defaultValue={state}>
          <option value="">Todos os estados</option>
          {states.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button>Filtrar</button>
      </form>
      {returnsOnly&&<p>Devoluções em análise · <a href="/loja/pedidos">Ver todos</a></p>}
      {!list.length && <p>Sem pedidos nesta vista.</p>}
      {list.slice(0, 30).map((o) => (
        <article key={o.id} className="dc-card">
          <small>
            {date(o.created)} · {o.id.slice(0, 10)} · {o.state}
          </small>
          <h3>
            {o.qty} × {o.product_name}
            {o.extra_name && " + 1 × " + o.extra_name} · {money(o.amount)}
          </h3>
          {!finance && (
            <p>
              {o.name} · {o.phone} · {o.province}, {o.city}, {o.street}
            </p>
          )}
          {!courier && o.state==="Entregue" && (o.returnState ?
            <div><p>Devolução · {{pending:"Em análise",received:"Produto recebido",denied:"Recusada"}[o.returnState]}. Sem alteração de stock ou reembolso automático.</p>
            {a.role==="owner" && o.returnState==="pending" && <div className="tools">
              <Form op="receiveReturn" view={view} values={{id:o.id}}><button>Confirmar recepção</button></Form>
              <Form op="denyReturn" view={view} values={{id:o.id}}><button>Recusar devolução</button></Form>
            </div>}</div> : !finance && <details><summary>Devolução</summary><p>Pedido completo. Sem alteração de stock ou reembolso automático.</p>
              <Form op="reportReturn" view={view} values={{id:o.id}}><button>Registar devolução</button></Form></details>)}
          {!finance && !["Entregue", "Cancelado"].includes(o.state) && (
            <div className="tools">
              {states
                .filter(
                  (s) =>
                    s === states[states.indexOf(o.state) + 1] ||
                    (!courier && s === "Cancelado"),
                )
                .map((s) => (
                  <Form
                    key={s}
                    op="state"
                    view={view}
                    values={{ id: o.id, state: s }}
                  >
                    <button>{s}</button>
                  </Form>
                ))}
              {!!members.length && (
                <Form op="assign" view={view} values={{ id: o.id }}>
                  <select
                    name="member"
                    aria-label="Estafeta"
                    defaultValue={o.courier || ""}
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.email}
                      </option>
                    ))}
                  </select>
                  <button>Atribuir entrega</button>
                </Form>
              )}
            </div>
          )}
        </article>
      ))}
      {page > 1 && <a href={url(page - 1)}>Anterior </a>}
      {list.length > 30 && <a href={url(page + 1)}>Seguinte</a>}
    </>
  );
}

function CheckoutSettings({db,a,active}) {
  const products=all(db,"SELECT id,name,active,stock,revision FROM products WHERE shop=? ORDER BY rowid DESC",a.shop);
  return <><p>Personaliza e partilha o checkout de cada produto.</p>{!products.length&&<p>Cria primeiro um produto.</p>}
  {products.map(p=>{const o=productOptions(db,a.shop,p.id);return <article className="dc-card" key={p.id}><h2>{p.name}</h2>
    {p.active&&p.stock>0&&active&&<><Copy path={"/c/"+p.id}/><a href={"/c/"+p.id}>Ver checkout</a></>}
    {active&&<><Form op="checkoutSettings" view="checkout" values={{id:p.id,revision:p.revision}}>
      <Field name="headline" label="Título do checkout (opcional)" defaultValue={o.headline} maxLength={120} required={false}/>
      <label>Descrição do checkout (opcional)<textarea name="checkoutDescription" maxLength={500} defaultValue={o.checkout_description}/></label>
      <Field name="whatsapp" label="WhatsApp da loja para compradores (opcional)" type="tel" defaultValue={o.whatsapp} required={false}/>
      <button>Guardar checkout</button>
    </Form><details><summary>Pixel deste produto</summary><ProductPixel db={db} shop={a.shop} product={p.id}/></details></>}
  </article>})}</>;
}
function StorePreferences({db,a}) {
  const p=preferences(db,a.shop);
  return <section className="dc-card"><h2>Perfil e loja</h2><p>Conta: {a.email}</p>
    <Form op="storePreferences" view="configuracoes">
      <Field name="name" label="Nome da loja" defaultValue={a.store.name}/>
      <Field name="phone" label="Telefone da loja" type="tel" defaultValue={a.store.phone}/>
      <h3>Preferências de alertas internos</h3>
      <label className="check"><input type="checkbox" name="orderAlert" value="yes" defaultChecked={!!p.order_alert}/> Actividade recente de pedidos</label>
      <label className="check"><input type="checkbox" name="stockAlert" value="yes" defaultChecked={!!p.stock_alert}/> Alertas de stock baixo</label>
      <button>Guardar dados da loja</button>
    </Form><p>Estas preferências não activam notificações push ou e-mail.</p>
    <details><summary>Alterar palavra-passe</summary><Form op="changeOwnerPassword" view="configuracoes">
      <Field name="currentPassword" label="Palavra-passe actual" type="password" autoComplete="current-password" maxLength={128}/>
      <Field name="newPassword" label="Nova palavra-passe" type="password" autoComplete="new-password" minLength={12} maxLength={128}/>
      <Field name="confirmPassword" label="Confirmar nova palavra-passe" type="password" autoComplete="new-password" minLength={12} maxLength={128}/>
      <p>Todos os acessos desta conta serão terminados após a alteração.</p><button>Alterar palavra-passe</button>
    </Form></details>
  </section>;
}
function Metrics({db,a,query,view}) {
  const m=commercialMetrics(db,a.shop,reportDays(query.dias));
  const max=Math.max(1,...m.series.map(x=>x.gross));
  const previous=commercialMetrics(db,a.shop,m.days,Date.now()-m.days*86400000);
  const change=m.totals.orders-previous.totals.orders;
  const top=topProducts(db,a.shop,m.days);
  return <section className="dc-card r19metrics"><h2>Desempenho comercial</h2>
    <form method="get" className="filters"><label>Período<select name="dias" defaultValue={String(m.days)}>{[7,30,90].map(d=><option key={d} value={d}>{d} dias</option>)}</select></label><button>Aplicar período</button></form>
    <div className="r19kpis">{[["Total de pedidos",m.totals.orders],["Valor total de pedidos",money(m.totals.gross)],["Valor entregue",money(m.totals.delivered)],["Valor conciliado",money(m.settled)],["Cancelados (valor)",money(m.totals.cancelled)],["Ticket médio (pedidos)",money(m.totals.orders?Math.round(m.totals.gross/m.totals.orders):0)],["Pedidos entregues",m.totals.delivered_count]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
    <p>Período anterior: {previous.totals.orders} pedidos · {money(previous.totals.gross)} · variação de pedidos: {change>0?"+":""}{change}.</p>
    <p>Pedidos criados no período, hora de Maputo. Ticket médio = total dos pedidos / número de pedidos, incluindo cancelados. Valor entregue não equivale a recebimento confirmado.</p>
    <details><summary>Produtos com mais unidades em pedidos não cancelados</summary>{top.length?top.map(x=><p key={x.product}>{x.name} · {x.units} unidade(s)</p>):<p>Sem pedidos neste período.</p>}</details>
    <div className="r19bars" aria-label="Valor de pedidos por dia">{m.series.map(x=><div key={x.day} title={x.day+": "+money(x.gross)}><span style={{height:Math.max(1,Math.round(100*x.gross/max))+"%"}}/></div>)}</div>
    <details><summary>Valores diários</summary>{m.series.map(x=><p key={x.day}>{x.day} · {x.orders} pedido(s) · {money(x.gross)} · entregue {money(x.delivered)}</p>)}</details>
  </section>;
}
function MetaSettings({db,a}) {
  const m = metaSettings(db,a.shop);
  return <section className="dc-card">
    <h2>Integrações · Meta Business</h2>
    <p>Configura o Pixel da tua loja para medir visitas ao checkout. Não introduzas tokens, código HTML ou credenciais.</p>
    <p role="status">{m.pixel ? (m.enabled ? "Configurado — validação externa pendente" : "Configurado — desactivado") : "Não configurado"}</p>
    <Form op="metaSettings" view="configuracoes">
      <Field name="pixel" label="Meta Pixel ID" inputMode="numeric" pattern="[1-9][0-9]{4,31}" maxLength={32} required={false} defaultValue={m.pixel || ""}/>
      <label className="check"><input type="checkbox" name="enabled" value="yes" defaultChecked={!!m.enabled}/> Activar Pixel geral da loja mediante consentimento do comprador</label>
      <button>Guardar configuração</button>
    </Form>
    <h3>Verificação de domínio</h3>
    <p>O domínio partilhado da ORDERX é gerido pela plataforma. A verificação DNS é efectuada pelo titular autorizado do domínio na Meta. O estado externo não foi verificado.</p>
    <h3>Diagnóstico</h3>
    <p>{process.env.ORDERX_META_PIXEL_LAB==="1" ? "Modo experimental disponível; confirma os eventos no Meta Events Manager." : "Envio externo desactivado nesta instalação."}</p>
    <p>Conversões registadas localmente; não existe envio CAPI activo. O checkout continua funcional sem rastreamento.</p>
    {metaDiagnostics(db,a.shop).map(x=><p key={x.event_name}>{x.event_name}: {x.n} evento(s) locais</p>)}
  </section>;
}
export default async function Page({ params, searchParams }) {
  if (!enabled()) notFound();
  const a = await principal();
  if (!a) redirect("/entrar");
  if (a.role === "admin") redirect("/admin");
  const { vista } = await params,
    db = store(),
    s = a.store,
    plan = plans[s.plan],
    active = live(s);
  const allowed = permittedPages(a);
  if (!allowed.includes(vista)) redirect("/loja/" + allowed[0]);
  const u = usage(db, s.id);
  const nav = (
    <nav>
      {allowed.map((v) => (
        <a
          key={v}
          href={"/loja/" + v}
          aria-current={vista === v ? "page" : undefined}
        >
          {labels[v]}
        </a>
      ))}
    </nav>
  );
  return (
    <Shell merchant
      title={labels[vista]}
      account={s.name + " · " + roles[a.role]}
      nav={nav}
    >
      {!active && (
        <p className="dc-note">
          Subscrição inactiva. Contacta o suporte para confirmar o pagamento.
        </p>
      )}
      {["painel","plano"].includes(vista)&&<Inbox db={db} a={a} compact={vista==="painel"}/>}
      {vista === "painel" && (
        <>
          <div className="figures">
            <a href="/loja/produtos">
              Produtos activos<strong>{u.products}</strong>
            </a>
            <a href="/loja/pedidos">
              Pedidos este mês<strong>{u.orders}</strong>
            </a>
            <a href="/loja/plano">
              Plano<strong>{plan.name}</strong>
            </a>
          </div>
          <a className="pill" href="/loja/produtos">
            Gerir produtos
          </a>
          <Metrics db={db} a={a} query={await searchParams} view={vista}/>
          <Alerts db={db} a={a}/><h2>Últimos pedidos</h2>
          {!u.orders && <p>Sem pedidos este mês.</p>}
          {preferences(db,a.shop).stock_alert===1 && all(db,"SELECT p.name,p.stock,o.stock_min FROM products p JOIN commercial_product_options o ON o.shop=p.shop AND o.product=p.id WHERE p.shop=? AND p.active=1 AND o.stock_min>0 AND p.stock<=o.stock_min ORDER BY p.stock LIMIT 20",a.shop).map((x,i)=><p className="dc-note" key={i}>Stock baixo: {x.name} · {x.stock}/{x.stock_min}</p>)}
          {preferences(db,a.shop).order_alert===1 && all(
            db,
            "SELECT product_name,state,amount,id FROM orders WHERE shop=? ORDER BY created DESC LIMIT 5",
            a.shop,
          ).map((o) => (
            <p className="sale" key={o.id}>
              {o.product_name} · {o.state} · {money(o.amount)}
            </p>
          ))}
        </>
      )}
      {vista === "configuracoes" && a.role === "owner" && <><StorePreferences db={db} a={a}/><MetaSettings db={db} a={a}/></>}
      {vista === "checkout" && a.role==="owner" && <CheckoutSettings db={db} a={a} active={active}/> }
      {vista === "produtos" && <Catalog {...{ a, db, active, plan }} />}
      {vista === "operacoes" && <Operations db={db} a={a}/>}
      {vista === "historico" && <StockHistory db={db} a={a} query={await searchParams}/>}
      {vista === "relatorios" && <><Metrics db={db} a={a} query={await searchParams} view={vista}/><Summary db={db} a={a}/><Cash db={db} a={a}/></>}
      {vista === "equipa" && <Team {...{ a, db, active }} />}
      {["pedidos", "relatorios", "entregas"].includes(vista) && (
        <Orders a={a} db={db} view={vista} query={await searchParams} />
      )}
      {vista === "plano" && (
        <>
          <p>
            {plan.name} · {date(s.until_ms)} · {u.products} produtos activos ·{" "}
            {u.orders} pedidos este mês
          </p>
          <div className="dc-grid">
            {Object.values(plans).map((p) => (
              <article className="dc-card" key={p.name}>
                <h2>{p.name}</h2>
                <strong>{p.price} MT/mês</strong>
                <p>{p.intro}</p>
                <p>{p.bump ? "Com" : "Sem"} oferta adicional no checkout</p>
                <p>
                  {p.products === Infinity
                    ? "Produtos e pedidos ilimitados"
                    : p.products +
                      " produtos activos · " +
                      p.orders +
                      " pedidos/mês"}
                </p>
              </article>
            ))}
          </div>
          <p>
            Pagamento confirmado manualmente pelo administrador. As mudanças de
            plano são feitas após o período pago.
          </p>
        </>
      )}
    </Shell>
  );
}
