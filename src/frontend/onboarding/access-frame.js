import "./onboarding.css";
export function AccessFrame({ title, description, eyebrow, children }) {
  return <main className="ox-onboarding">
    <aside className="ox-onboarding-brand">
      <a href="/" aria-label="ORDERX"><img src="/brand/negativo.svg" alt="ORDERX" width="200" height="39"/></a>
      <div><p className="ox-onboarding-kicker">ORDERX · RIGHTWARE</p><h1>{title}</h1><p>{description}</p></div>
      <small>Uma operação organizada, da encomenda à entrega.</small>
    </aside>
    <section className="ox-onboarding-content">
      <a className="ox-v11-access-back" href="/entrar">← Voltar ao acesso</a><p className="eyebrow">{eyebrow}</p>
      {children}
    </section>
  </main>;
}
export function Notice({children, error=false}) {
  return <p className={error?"ox-onboarding-error":"ox-onboarding-notice"} role={error?"alert":"status"}>{children}</p>;
}
