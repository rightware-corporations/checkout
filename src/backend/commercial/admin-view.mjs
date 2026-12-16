import {settings} from "./desk.mjs";
import { all, one, Rule } from "./core.mjs";
import { month } from "../../shared/subscriptions.mjs";
export const adminViews = [
  "visao",
  "lojas",
  "adesoes",
  "utilizadores",
  "subscricoes",
  "pagamentos",
  "planos",
  "relatorios",
  "auditoria",
  "suporte","definicoes","seguranca","avisos",
];
export function platformAdmin(db, a, query = {}, now = Date.now()) {
  if (a?.role !== "admin") throw new Rule("Acesso reservado.");
  const config=settings(db);
  const view = adminViews.includes(query.v) ? query.v : "visao";
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "";
  const allowed = [
    "all",
    "pending",
    "approved",
    "active",
    "expired",
    "expiring",
    "unpaid",
    "suspended",
    "rejected",
  ];
  const filter = allowed.includes(query.estado) ? query.estado : "all";
  const page = Math.max(
    1,
    Math.min(10000, Number.parseInt(query.page, 10) || 1),
  );
  const period = month(new Date(now));
  const metrics = one(
    db,
    `SELECT count(*) total,
    coalesce(sum(status='active' AND blocked=0 AND until_ms>?),0) active,
    coalesce(sum(status='pending'),0) pending,
    coalesce(sum(status='approved'),0) awaiting,
    coalesce(sum(status='active' AND blocked=0 AND until_ms>0 AND until_ms<=?),0) expired,
    coalesce(sum(status='active' AND blocked=0 AND until_ms=0),0) unpaid,
    coalesce(sum(blocked=1),0) suspended,
    coalesce(sum(status='active' AND blocked=0 AND until_ms>? AND until_ms<=?),0) expiring
    FROM shops`,
    now,
    now,
    now,
    now + config.days * 86400000,
  );
  const income = one(
    db,
    `SELECT coalesce(sum(CASE WHEN reference NOT LIKE 'DEMO-%' THEN amount ELSE 0 END),0) real,
    coalesce(sum(CASE WHEN reference LIKE 'DEMO-%' THEN amount ELSE 0 END),0) simulated
    FROM payments WHERE strftime('%Y-%m',paid/1000,'unixepoch','+2 hours')=?`,
    period,
  );
  const planMix = all(
    db,
    "SELECT plan,count(*) n FROM shops WHERE status='active' AND blocked=0 AND until_ms>? GROUP BY plan",
    now,
  );
  const revenue = all(
    db,
    `SELECT strftime('%Y-%m',paid/1000,'unixepoch','+2 hours') period,
    coalesce(sum(CASE WHEN reference NOT LIKE 'DEMO-%' THEN amount ELSE 0 END),0) amount
    FROM payments GROUP BY period ORDER BY period DESC LIMIT 6`,
  ).reverse();
  const aggregate = one(
    db,
    `SELECT (SELECT count(*) FROM accounts WHERE shop IS NOT NULL AND disabled=0 AND secret IS NOT NULL) accounts,
    (SELECT count(*) FROM products WHERE active=1) products,
    (SELECT count(*) FROM orders WHERE period=?) orders`,
    period,
  );
  const predicates = {
    all: "1=1",
    pending: "s.status='pending'",
    approved: "s.status='approved'",
    active: "s.status='active' AND s.blocked=0 AND s.until_ms>?",
    expired:
      "s.status='active' AND s.blocked=0 AND s.until_ms>0 AND s.until_ms<=?",
    unpaid: "s.status='active' AND s.blocked=0 AND s.until_ms=0",
    expiring:
      "s.status='active' AND s.blocked=0 AND s.until_ms>? AND s.until_ms<=?",
    suspended: "s.blocked=1",
    rejected: "s.status='rejected'",
  };
  const condition = predicates[filter];
  const category = ["real", "demo"].includes(query.tipo) ? query.tipo : "";
  const event =
    typeof query.evento === "string" ? query.evento.slice(0, 80) : "";
  const shop =
    typeof query.loja === "string" && /^[a-f0-9]{48}$/.test(query.loja)
      ? query.loja
      : "";
  const detail = shop
    ? one(
        db,
        "SELECT s.*,a.email FROM shops s JOIN accounts a ON a.shop=s.id AND a.role='owner' WHERE s.id=?",
        shop,
      )
    : null;
  const eventsList =
    view === "auditoria"
      ? all(db, "SELECT DISTINCT event FROM commercial_audit ORDER BY event")
      : [];
  const args =
    filter === "expiring"
      ? [now, now + config.days * 86400000]
      : ["active", "expired"].includes(filter)
        ? [now]
        : [];
  const ledger = detail
    ? one(
        db,
        `SELECT count(*) n,coalesce(sum(CASE WHEN reference NOT LIKE 'DEMO-%' THEN amount ELSE 0 END),0) amount, max(paid) last FROM payments WHERE shop=?`,
        shop,
      )
    : null;
  const search =
    "(instr(lower(s.name),lower(?)) OR instr(lower(a.email),lower(?)) OR instr(s.phone,?))";
  const scope =
    view === "adesoes"
      ? " AND s.status IN ('pending','approved','rejected')"
      : view === "subscricoes"
        ? " AND s.status='active'"
        : "";
  const shops = ["visao", "lojas", "adesoes", "subscricoes"].includes(view)
    ? all(
        db,
        `SELECT s.*,a.email FROM shops s JOIN accounts a ON a.shop=s.id AND a.role='owner' WHERE ${condition} AND ${search}${scope} ORDER BY CASE WHEN s.status='pending' THEN 0 WHEN s.status='approved' THEN 1 ELSE 2 END, CASE WHEN s.status='active' THEN s.until_ms ELSE s.created END,s.id LIMIT 26 OFFSET ?`,
        ...args,
        q,
        q,
        q,
        (page - 1) * 25,
      )
    : [];
  const users =
    view === "utilizadores"
      ? all(
          db,
          `SELECT a.id,EXISTS(SELECT 1 FROM platform_locks WHERE account=a.id) locked,(SELECT count(*) FROM sessions WHERE account=a.id AND expires>unixepoch()*1000) sessions,a.shop,a.email,a.role,a.deadline,s.blocked,s.until_ms,a.disabled,a.secret IS NOT NULL ready,s.name shop_name FROM accounts a LEFT JOIN shops s ON s.id=a.shop WHERE (?='' OR a.shop=?) AND (instr(lower(a.email),lower(?)) OR instr(lower(coalesce(s.name,'')),lower(?))) ORDER BY a.email LIMIT 26 OFFSET ?`,
          shop,
          shop,
          q,
          q,
          (page - 1) * 25,
        )
      : [];
  const payments =
    view === "pagamentos"
      ? all(
          db,
          `SELECT p.shop,p.reference,p.plan,p.amount,p.paid,p.until_ms,s.name shop_name FROM payments p JOIN shops s ON s.id=p.shop WHERE (?='' OR p.shop=?) AND (?='' OR (p.reference LIKE 'DEMO-%')=?) AND (instr(lower(p.reference),lower(?)) OR instr(lower(s.name),lower(?))) ORDER BY p.paid DESC,p.reference LIMIT 26 OFFSET ?`,
          shop,
          shop,
          category,
          Number(category === "demo"),
          q,
          q,
          (page - 1) * 25,
        )
      : [];
  const events =
    view === "auditoria"
      ? all(
          db,
          `SELECT e.shop,e.id,e.event,e.created,coalesce(a.email,'Sistema') actor,coalesce(s.name,'—') shop_name FROM commercial_audit e LEFT JOIN accounts a ON a.id=e.actor LEFT JOIN shops s ON s.id=e.shop WHERE (?='' OR e.shop=?) AND (?='' OR e.event=?) AND (instr(lower(e.event),lower(?)) OR instr(lower(coalesce(s.name,'')),lower(?))) ORDER BY e.id DESC LIMIT 26 OFFSET ?`,
          shop,
          shop,
          event,
          event,
          q,
          q,
          (page - 1) * 25,
        )
      : [];
  return {
    config,view,
    shop,
    detail,
    ledger,
    event,
    eventsList,
    category,
    now,
    period,
    q,
    filter,
    page,
    metrics,
    income,
    aggregate,
    planMix,
    revenue,
    shops,
    users,
    payments,
    events,
  };
}
