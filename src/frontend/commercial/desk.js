import { plans } from "@/shared/subscriptions.mjs";
import { one, all } from "@/backend/commercial/core.mjs";
import { settings, report } from "@/backend/commercial/desk.mjs";
import { money } from "@/shared/money";
import { Form, Field } from "./common";
import Confirm from "./confirm";
const time = (t) =>
  new Date(t).toLocaleString("pt-PT", { timeZone: "Africa/Maputo" });
function Body({ label }) {
  return (
    <label>
      {label}
      <textarea name="body" rows="3" required maxLength="500" />
    </label>
  );
}
export function AccountActions({ x }) {
  if (!x.shop || !x.ready || x.disabled) return "—";
  const values = { shop: x.shop, member: x.id };
  return (
    <details>
      <summary>Gerir acesso</summary>
      <div className="desk17">
        {x.sessions > 0 && (
          <Form op="endSessions" values={values}>
            <Confirm message={"Encerrar todas as sessões de " + x.email + "?"}>
              Terminar sessões
            </Confirm>
          </Form>
        )}
        <Form op={x.locked ? "unlockAccount" : "lockAccount"} values={values}>
          <Confirm
            message={
              (x.locked ? "Desbloquear " : "Bloquear o acesso de ") +
              x.email +
              "? A loja mantém o seu estado."
            }
          >
            {x.locked ? "Desbloquear" : "Bloquear conta"}
          </Confirm>
        </Form>
      </div>
    </details>
  );
}
export function ShopTools({ s }) {
  return (
    <div className="desk17">
      <details>
        <summary>Editar dados da loja</summary>
        <Form
          op="editShop"
          values={{ shop: s.id, oldName: s.name, oldPhone: s.phone }}
        >
          <Field
            name="name"
            label="Nome da loja"
            defaultValue={s.name}
            maxLength={80}
          />
          <Field
            name="phone"
            label="Telemóvel"
            defaultValue={s.phone}
            type="tel"
          />
          <button>Guardar alterações</button>
        </Form>
      </details>
      <details>
        <summary>Enviar aviso ao proprietário</summary>
        <Form op="notifyShop" values={{ shop: s.id }}>
          <Body label="Mensagem interna" />
          <button>Enviar aviso</button>
        </Form>
      </details>
    </div>
  );
}
function Case({ x, admin = false }) {
  const values = { shop: x.shop, id: x.id };
  return (
    <section className="oxad-panel">
      <small>
        #{x.id} · {time(x.created)} ·{" "}
        {x.closed ? "Resolvido" : x.reply ? "Respondido" : "Aberto"}
      </small>
      <h3>{x.subject}</h3>
      {admin && <a href={"/admin?v=lojas&loja=" + x.shop}>{x.name}</a>}
      <p>{x.body}</p>
      {x.reply && (
        <p>
          <b>Resposta · {time(x.answered)}</b>
          <br />
          {x.reply}
        </p>
      )}
      {admin && !x.reply && (
        <Form op="replyCase" values={values}>
          <Body label="Resposta ao comerciante" />
          <button>Responder</button>
        </Form>
      )}
      {admin && x.reply && !x.closed && (
        <Form op="closeCase" values={values}>
          <button>Marcar como resolvido</button>
        </Form>
      )}
      {!admin && x.reply && !x.seen && (
        <Form op="readReply" view="plano" values={values}>
          <button>Marcar resposta como lida</button>
        </Form>
      )}
    </section>
  );
}
function Renewal({ db, a }) {
  const item = one(
    db,
    "SELECT * FROM platform_renewals WHERE shop=? AND decision IS NULL",
    a.shop,
  );
  return (
    <details open={!!item}>
      <summary>Comunicar pagamento</summary>
      {item ? (
        <p>
          Referência {item.reference} em análise · {plans[item.plan].name}
        </p>
      ) : (
        <Form op="submitRef" view="plano">
          <p>
            Envia apenas a referência do pagamento já efectuado. O acesso só é
            actualizado após conferência.
          </p>
          <label>
            Plano
            <select name="plan" defaultValue={a.store.plan}>
              {Object.entries(plans)
                .filter(
                  ([k]) => a.store.until_ms <= Date.now() || a.store.plan === k,
                )
                .map(([k, p]) => (
                  <option key={k} value={k}>
                    {p.name} · {p.price} MT
                  </option>
                ))}
            </select>
          </label>
          <Field
            name="reference"
            label="Referência da transacção"
            maxLength={75}
          />
          <button>Submeter referência</button>
        </Form>
      )}
      {all(
        db,
        "SELECT paid,reference,plan,amount FROM payments WHERE shop=? ORDER BY paid DESC LIMIT 12",
        a.shop,
      ).map((p) => (
        <p key={p.reference}>
          {time(p.paid)} · {plans[p.plan].name} · {money(p.amount)} ·{" "}
          {p.reference}
        </p>
      ))}
    </details>
  );
}
export function Inbox({ db, a, compact }) {
  if (a.role !== "owner") return null;
  const unread = one(
    db,
    "SELECT (SELECT count(*) FROM platform_notices WHERE shop=? AND seen IS NULL)+(SELECT count(*) FROM platform_cases WHERE shop=? AND reply IS NOT NULL AND seen IS NULL) n",
    a.shop,
    a.shop,
  ).n;
  if (compact)
    return unread ? (
      <a className="pill" href="/loja/plano#mensagens">
        Mensagens por ler · {unread}
      </a>
    ) : null;
  const cfg = settings(db);
  return (
    <section id="mensagens" className="dc-card desk17">
      <Renewal db={db} a={a} />
      <h2>Mensagens e suporte</h2>
      {all(
        db,
        "SELECT * FROM platform_notices WHERE shop=? ORDER BY seen IS NULL DESC,id DESC LIMIT 20",
        a.shop,
      ).map((x) => (
        <section key={x.id}>
          <small>Aviso · {time(x.created)}</small>
          <p>{x.body}</p>
          {!x.seen && (
            <Form op="readNotice" view="plano" values={{ id: x.id }}>
              <button>Marcar como lido</button>
            </Form>
          )}
        </section>
      ))}
      {cfg.hours && <p>Atendimento · {cfg.hours}</p>}
      <details>
        <summary>Pedir ajuda</summary>
        <p>Não incluas palavras-passe, códigos ou dados de compradores.</p>
        <Form op="openCase" view="plano">
          <Field name="subject" label="Assunto" maxLength={80} />
          <Body label="Descreve a dificuldade" />
          <button>Enviar pedido de apoio</button>
        </Form>
      </details>
      {all(
        db,
        "SELECT * FROM platform_cases WHERE shop=? ORDER BY reply IS NOT NULL AND seen IS NULL DESC,closed IS NULL DESC,id DESC LIMIT 20",
        a.shop,
      ).map((x) => (
        <Case key={x.id} x={x} />
      ))}
    </section>
  );
}
export function Desk({ db, a, data, query }) {
  const { view: v, config, page } = data;
  const n = one(
    db,
    "SELECT count(*) n FROM platform_cases WHERE reply IS NULL",
  ).n;
  if (v === "pagamentos") {
    const rows = all(
      db,
      "SELECT r.*,s.name FROM platform_renewals r JOIN shops s ON s.id=r.shop WHERE decision IS NULL AND (?='' OR r.shop=?) ORDER BY r.id LIMIT 25",
      data.shop,
      data.shop,
    );
    return (
      <section className="desk17">
        {rows.length > 0 && <h2>Referências por conferir</h2>}
        {rows.map((x) => (
          <section key={x.id} className="oxad-panel">
            <h3>
              {x.name} · {plans[x.plan].name} · {plans[x.plan].price} MT
            </h3>
            <p>
              #{x.id} · {x.reference} · {time(x.created)}
            </p>
            <details>
              <summary>Conferir referência</summary>
              <Form op="acceptRef" values={{ shop: x.shop, id: x.id }}>
                <Field
                  name="amount"
                  label="Valor recebido em MT"
                  inputMode="decimal"
                />
                <label>
                  <input type="checkbox" name="confirm" required value="yes" />
                  Confirmei a entrada do dinheiro e a referência no registo
                  externo.
                </label>
                <button>Validar renovação</button>
              </Form>
              <Form op="declineRef" values={{ shop: x.shop, id: x.id }}>
                <Confirm className="decline17" message="Recusar esta referência?">
                  Recusar referência
                </Confirm>
              </Form>
            </details>
          </section>
        ))}
      </section>
    );
  }
  if (v === "visao")
    return (
      <div className="desk17 quick17">
        <a href="/admin?v=pagamentos">
          Referências por conferir{" "}
          <strong>
            {
              one(
                db,
                "SELECT count(*) n FROM platform_renewals WHERE decision IS NULL",
              ).n
            }
          </strong>
        </a>
        <a href="/admin?v=suporte">
          Pedidos sem resposta <strong>{n}</strong>
        </a>
        <a href="/admin?v=seguranca">
          Sessões válidas{" "}
          <strong>
            {
              one(
                db,
                "SELECT count(*) n FROM sessions WHERE expires>?",
                Date.now(),
              ).n
            }
          </strong>
        </a>
        <a href="/admin?v=avisos">
          Avisos por ler{" "}
          <strong>
            {
              one(
                db,
                "SELECT count(*) n FROM platform_notices WHERE seen IS NULL",
              ).n
            }
          </strong>
        </a>
      </div>
    );
  if (v === "definicoes")
    return (
      <section className="oxad-panel desk17">
        <h2>Preferências da plataforma</h2>
        <Form op="settings">
          <label>
            Antecedência do alerta de expiração
            <select name="days" defaultValue={config.days}>
              {[3, 7, 14, 30].map((d) => (
                <option value={d} key={d}>
                  {d} dias
                </option>
              ))}
            </select>
          </label>
          <Field
            name="hours"
            label="Horário de atendimento apresentado ao comerciante"
            defaultValue={config.hours}
          />
          <button>Guardar preferências</button>
        </Form>
      </section>
    );
  if (v === "relatorios") {
    const days = ["7", "30", "90"].includes(query.dias)
      ? Number(query.dias)
      : 30;
    const rows = report(db, a, days);
    return (
      <section className="oxad-panel desk17">
        <h2>Adesões e recebimentos</h2>
        <div className="oxad-links">
          {[7, 30, 90].map((d) => (
            <a
              key={d}
              aria-current={days === d ? "page" : undefined}
              href={"/admin?v=relatorios&dias=" + d}
            >
              {d} dias
            </a>
          ))}
          <a href={"/admin/exportar?dias=" + days}>Exportar CSV</a>
        </div>
        <p>Inclui hoje · Maputo · exclui referências DEMO</p>
        <h3>
          {money(rows.reduce((sum, r) => sum + r.amount, 0))} ·{" "}
          {rows.reduce((sum, r) => sum + r.shops, 0)} novas lojas
        </h3>
        {rows
          .filter((r) => r.shops || r.payments)
          .map((r) => (
            <div className="line17" key={r.d}>
              <b>{r.d}</b>
              <span>
                {r.shops} {r.shops===1?"adesão":"adesões"} · {r.payments} {r.payments===1?"pagamento":"pagamentos"}
              </span>
              <strong>{money(r.amount)}</strong>
            </div>
          ))}
      </section>
    );
  }
  const queries = {
    suporte:
      "SELECT c.*,s.name FROM platform_cases c JOIN shops s ON s.id=c.shop ORDER BY c.reply IS NULL DESC,c.closed IS NULL DESC,c.id DESC",
    avisos:
      "SELECT c.*,s.name FROM platform_notices c JOIN shops s ON s.id=c.shop ORDER BY c.id DESC",
    seguranca:
      "SELECT a.id,a.email,a.role,a.shop,a.disabled,a.secret IS NOT NULL ready,0 locked,count(*) sessions,max(t.expires) expiry FROM accounts a JOIN sessions t ON t.account=a.id WHERE t.expires>unixepoch()*1000 GROUP BY a.id ORDER BY expiry DESC,a.id",
  };
  if (!Object.hasOwn(queries, v)) return null;
  const rows = all(db, queries[v] + " LIMIT 26 OFFSET ?", (page - 1) * 25);
  return (
    <div className="desk17">
      {v === "avisos" && (
        <a href="/admin?v=lojas">Escolher loja para enviar um aviso</a>
      )}
      {v === "suporte" && <h2>Pedidos sem resposta · {n}</h2>}
      {!rows.length && <p>Nenhum registo nesta página.</p>}
      {rows.slice(0, 25).map((x) =>
        v === "suporte" ? (
          <Case key={x.id} x={x} admin />
        ) : v === "seguranca" ? (
          <section className="oxad-panel line17" key={x.id}>
            <b>{x.email}</b>
            <span>
              {x.sessions} {x.sessions===1?"sessão":"sessões"} · última expiração {time(x.expiry)}
            </span>
            {x.shop ? <AccountActions x={x} /> : <span>Administração</span>}
          </section>
        ) : (
          <section key={x.id} className="oxad-panel">
            <b>{x.name}</b> · {time(x.created)}
            <p>{x.body}</p>
            {x.seen ? "Lido em " + time(x.seen) : "Por ler"}
          </section>
        ),
      )}
      <div className="oxad-links">
        {page > 1 && (
          <a href={"/admin?v=" + v + "&page=" + (page - 1)}>Anterior</a>
        )}
        {rows.length > 25 && (
          <a href={"/admin?v=" + v + "&page=" + (page + 1)}>Seguinte</a>
        )}
      </div>
    </div>
  );
}
