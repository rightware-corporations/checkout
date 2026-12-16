import { redirect } from "next/navigation";
import { principal, store } from "@/backend/commercial/runtime";
import { all, one, usage } from "@/backend/commercial/core.mjs";
import { money } from "@/shared/money";
import { plans } from "@/shared/subscriptions.mjs";
import { Shell, Form, Field, Plan } from "./common";
import { recoveryEnabled } from "@/backend/commercial/recovery-delivery";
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
  const income = one(
    db,
    "SELECT coalesce(sum(amount),0) n FROM payments WHERE strftime('%Y-%m',paid/1000,'unixepoch','+2 hours')=strftime('%Y-%m','now','+2 hours')",
  ).n;
  return (
    <Shell title="Administração" account={a.email}>
      <p>
        {shops.length} lojas · Recebido este mês{" "}
        <strong>{money(income)}</strong>
      </p>
      {recoveryEnabled() && <p><a href="/admin/recuperacao">Recuperação de contas</a></p>}
      <div className="dc-grid">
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
    </Shell>
  );
}
