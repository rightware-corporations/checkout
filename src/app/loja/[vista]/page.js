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
  historico: "Histórico",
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
          Order Bump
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
        </label>
      )}
      <button>{p ? "Guardar alterações" : "Publicar produto"}</button>
    </Form>
  );
}

function Catalog({ a, db, active, plan }) {
  const owner = a.role === "owner";
  const products = all(
    db,
    "SELECT * FROM products WHERE shop=? ORDER BY rowid DESC",
    a.shop,
  );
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
              {money(p.price)} · {p.stock} em stock ·{" "}
              {p.active ? "Activo" : "Pausado"}
            </p>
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
                  <button>Adicionar</button>
                </Form>
              </details>
            )}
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

function Orders({ a, db, view, query }) {
  const courier = a.role === "courier",
    finance = a.role === "finance";
  const search = String(query.q || "").slice(0, 80),
    state = states.includes(query.state) ? query.state : "";
  const page = Math.max(1, Math.min(100000, parseInt(query.page) || 1));
  const cols =
    "id,product_name,extra_name,amount,qty,state,created,courier" +
    (finance ? "" : ",name,phone,province,city,street");
  const list = all(
    db,
    `SELECT ${cols} FROM orders WHERE shop=? AND (?='' OR state=?) AND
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
  const url = (n) => "?" + new URLSearchParams({ page: n, q: search, state });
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
    <Shell
      title={labels[vista]}
      account={s.name + " · " + roles[a.role]}
      nav={nav}
    >
      {!active && (
        <p className="dc-note">
          Subscrição inactiva. Contacta o suporte para confirmar o pagamento.
        </p>
      )}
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
          <h2>Últimos pedidos</h2>
          {!u.orders && <p>Sem pedidos este mês.</p>}
          {all(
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
      {vista === "produtos" && <Catalog {...{ a, db, active, plan }} />}
      {vista === "operacoes" && <Operations db={db} a={a}/>}
      {vista === "historico" && <StockHistory db={db} a={a}/>}
      {vista === "relatorios" && <><Summary db={db} a={a}/><Cash db={db} a={a}/></>}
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
                <p>{p.bump ? "Com" : "Sem"} Order Bump</p>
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
