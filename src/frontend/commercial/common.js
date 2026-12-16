import { plans } from "@/shared/subscriptions.mjs";
import { SupportLink } from "@/frontend/components/support-link";
import "@/frontend/components/foundation.css";
import "@/frontend/demo/demo-commerce.css";
import "@/frontend/demo/shop.css";
import "./style.css";

export function Form({ op, view, values = {}, children, encType }) {
  return (
    <form action="/operar" method="post" encType={encType}>
      <input type="hidden" name="op" value={op} />
      {view && <input type="hidden" name="view" value={view} />}
      {Object.entries(values).map(([name, value]) => (
        <input type="hidden" key={name} name={name} value={value} />
      ))}
      {children}
    </form>
  );
}
export function Field({
  name,
  label,
  type = "text",
  required = true,
  ...props
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        name={name}
        required={required}
        maxLength={100}
        {...props}
      />
    </label>
  );
}
export function Plan({ value }) {
  return (
    <label>
      Plano
      <select name="plan" defaultValue={value}>
        {Object.entries(plans).map(([key, p]) => (
          <option key={key} value={key}>
            {p.name} · {p.price} MT/mês
          </option>
        ))}
      </select>
    </label>
  );
}
export function Shell({ title, children, account, nav, publicSale = false }) {
  return (
    <div className="shop12 real13">
      <header>
        <a href="/">
          <img src="/brand/positivo.svg" width="125" alt="ORDERX" />
        </a>
        {account && (
          <>
            <span>{account}</span>
            <Form op="logout">
              <button className="secondary">Sair</button>
            </Form>
          </>
        )}
      </header>
      {nav}
      <main>
        <h1>{title}</h1>
        {children}
      </main>
      {!publicSale && (
        <footer>
          <SupportLink />
          <small>ORDERX · RIGHTWARE</small>
        </footer>
      )}
    </div>
  );
}
export function Access({ mode, recovery = false, selectedPlan }) {
  const signup = mode === "register",
    activate = mode === "activate";
  return (
    <Shell
      title={
        signup ? "Criar loja" : activate ? "Activar conta" : "Entrar na ORDERX"
      }
    >
      <section className="dc-card gate">
        <Form op={mode}>
          {signup && (
            <>
              <Field name="name" label="Nome da loja" />
              <Field name="phone" label="Telemóvel" type="tel" />
              <Plan value={selectedPlan} />
              <p>Consulta os limites e preços em <a href="/#planos">Planos e preços</a>. A subscrição é activada após confirmação manual do pagamento.</p>
            </>
          )}
          <Field
            name="email"
            label="E-mail"
            type="email"
            maxLength={254}
            autoComplete="username"
          />
          {activate && (
            <Field
              name="code"
              label="Código de activação"
              autoComplete="one-time-code"
            />
          )}
          {!signup && (
            <Field
              name="password"
              label={
                activate
                  ? "Nova palavra-passe (mínimo 12 caracteres)"
                  : "Palavra-passe"
              }
              type="password"
              minLength={activate ? 12 : 1}
              maxLength={128}
              autoComplete={activate ? "new-password" : "current-password"}
            />
          )}
          <button>
            {signup ? "Pedir adesão" : activate ? "Activar conta" : "Entrar"}
          </button>
        </Form>
        {mode === "login" && recovery && <a href="/recuperar">Esqueci-me da palavra-passe</a>}
        {mode !== "login" && <a href="/entrar">Entrar</a>}
        {!signup && <a href="/registo">Criar loja</a>}
        {!activate && <a href="/activar">Já tenho um código</a>}
      </section>
    </Shell>
  );
}
