import { plans } from "../../shared/subscriptions.mjs";
import { one, all, Rule } from "./core.mjs";
export const schema = `
CREATE TABLE IF NOT EXISTS platform_renewals(id INTEGER PRIMARY KEY,shop TEXT NOT NULL REFERENCES shops(id),plan TEXT NOT NULL,reference TEXT NOT NULL,created INTEGER NOT NULL,decision TEXT,decided INTEGER,reviewer TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS platform_renewal_open ON platform_renewals(shop) WHERE decision IS NULL;
CREATE TABLE IF NOT EXISTS platform_locks(account TEXT PRIMARY KEY REFERENCES accounts(id),actor TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS platform_cases(id INTEGER PRIMARY KEY,shop TEXT NOT NULL REFERENCES shops(id),subject TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,reply TEXT,answered INTEGER,closed INTEGER,seen INTEGER);
CREATE INDEX IF NOT EXISTS cases_shop ON platform_cases(shop,id DESC);
CREATE TABLE IF NOT EXISTS platform_notices(id INTEGER PRIMARY KEY,shop TEXT NOT NULL REFERENCES shops(id),body TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER);
CREATE INDEX IF NOT EXISTS notices_shop ON platform_notices(shop,id DESC);
CREATE TABLE IF NOT EXISTS platform_settings(id INTEGER PRIMARY KEY CHECK(id=1),days INTEGER NOT NULL,hours TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS platform_sessions ON sessions(account,expires);
`;
export const deskViews = {
  submitRef: "plano",
  acceptRef: "pagamentos",
  declineRef: "pagamentos",
  lockAccount: "utilizadores",
  unlockAccount: "utilizadores",
  endSessions: "utilizadores",
  editShop: "lojas",
  notifyShop: "lojas",
  replyCase: "suporte",
  closeCase: "suporte",
  settings: "definicoes",
  openCase: "plano",
  readNotice: "plano",
  readReply: "plano",
};
const requireValue = (ok) => {
  if (!ok)
    throw new Rule(
      "Verifica os dados, as permissões e o estado actual do registo.",
    );
};
function value(x, n) {
  requireValue(typeof x === "string" && x.trim() && x.length <= n);
  return x.trim();
}
export function settings(db) {
  return (
    one(db, "SELECT days,hours FROM platform_settings WHERE id=1") || {
      days: 7,
      hours: "",
    }
  );
}
// Called exclusively inside mutate's transaction, after session validation.
export function command(db, a, f, phone, settle) {
  const op = f.op,
    admin = a.role === "admin",
    merchant = deskViews[op] === "plano";
  requireValue(merchant ? a.role === "owner" : admin);
  const shop = merchant ? a.shop : op === "settings" ? null : value(f.shop, 48);
  const now = Date.now();
  const write = (sql, ...args) =>
    requireValue(db.prepare(sql).run(...args).changes === 1);
  let target = shop || a.id;
  if (shop) requireValue(one(db, "SELECT id FROM shops WHERE id=?", shop));
  if (op === "submitRef") {
    requireValue(
      Object.hasOwn(plans, f.plan) &&
        (!a.store.until_ms ||
          a.store.until_ms <= now ||
          a.store.plan === f.plan),
    );
    write(
      "INSERT OR IGNORE INTO platform_renewals(shop,plan,reference,created) VALUES(?,?,?,?)",
      shop,
      f.plan,
      value(f.reference, 75).toUpperCase(),
      now,
    );
  } else if (["acceptRef", "declineRef"].includes(op)) {
    const item = one(
      db,
      "SELECT * FROM platform_renewals WHERE id=? AND shop=? AND decision IS NULL",
      value(f.id, 16),
      shop,
    );
    requireValue(item);
    target = String(item.id);
    if (op === "acceptRef")
      settle(db, a, {
        op: "payment",
        shop,
        plan: item.plan,
        reference: item.reference,
        amount: f.amount,
        confirm: f.confirm,
      });
    write(
      "UPDATE platform_renewals SET decision=?,decided=?,reviewer=? WHERE id=? AND decision IS NULL",
      op,
      now,
      a.id,
      item.id,
    );
    write(
      "INSERT INTO platform_notices(shop,body,created) VALUES(?,?,?)",
      shop,
      "Renovação #" +
        item.id +
        (op === "acceptRef"
          ? " confirmada."
          : " recusada. Contacta o suporte para esclarecimentos."),
      now,
    );
  } else if (["lockAccount", "unlockAccount", "endSessions"].includes(op)) {
    const member = value(f.member, 48);
    requireValue(
      one(
        db,
        "SELECT id FROM accounts WHERE shop=? AND id=? AND role!='admin' AND disabled=0 AND secret IS NOT NULL",
        shop,
        member,
      ),
    );
    target = member;
    if (op === "lockAccount")
      write(
        "INSERT OR IGNORE INTO platform_locks VALUES(?,?,?)",
        member,
        a.id,
        now,
      );
    if (op === "unlockAccount")
      write("DELETE FROM platform_locks WHERE account=?", member);
    db.prepare("DELETE FROM sessions WHERE account=?").run(member);
  } else if (op === "editShop") {
    write(
      "UPDATE shops SET name=?,phone=? WHERE id=? AND name=? AND phone=?",
      value(f.name, 80),
      phone(f.phone),
      shop,
      value(f.oldName, 100),
      value(f.oldPhone, 30),
    );
  } else if (op === "settings") {
    requireValue(["3", "7", "14", "30"].includes(f.days));
    write(
      "INSERT INTO platform_settings VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET days=excluded.days,hours=excluded.hours",
      Number(f.days),
      value(f.hours, 100),
    );
  } else if (op === "notifyShop") {
    write(
      "INSERT INTO platform_notices(shop,body,created) VALUES(?,?,?)",
      shop,
      value(f.body, 500),
      now,
    );
  } else if (op === "openCase") {
    requireValue(
      one(
        db,
        "SELECT count(*) n FROM platform_cases WHERE shop=? AND closed IS NULL",
        shop,
      ).n < 5,
    );
    write(
      "INSERT INTO platform_cases(shop,subject,body,created) VALUES(?,?,?,?)",
      shop,
      value(f.subject, 80),
      value(f.body, 500),
      now,
    );
  } else {
    const id = value(f.id, 16);
    requireValue(/^\d+$/.test(id));
    target = id;
    if (op === "replyCase")
      write(
        "UPDATE platform_cases SET reply=?,answered=? WHERE shop=? AND id=? AND reply IS NULL AND closed IS NULL",
        value(f.body, 500),
        now,
        shop,
        id,
      );
    else if (op === "closeCase")
      write(
        "UPDATE platform_cases SET closed=? WHERE shop=? AND id=? AND reply IS NOT NULL AND closed IS NULL",
        now,
        shop,
        id,
      );
    else if (op === "readReply")
      write(
        "UPDATE platform_cases SET seen=? WHERE shop=? AND id=? AND reply IS NOT NULL AND seen IS NULL",
        now,
        shop,
        id,
      );
    else if (op === "readNotice")
      write(
        "UPDATE platform_notices SET seen=? WHERE shop=? AND id=? AND seen IS NULL",
        now,
        shop,
        id,
      );
    else requireValue(false);
  }
  db.prepare(
    "INSERT INTO commercial_audit(event,actor,shop,target,created) VALUES(?,?,?,?,?)",
  ).run("operation_" + op, a.id, shop, target, now);
}
export function report(db, a, days) {
  requireValue(a?.role === "admin" && [7, 30, 90].includes(days));
  return all(
    db,
    `WITH RECURSIVE dates(d) AS (SELECT date('now','+2 hours') UNION ALL SELECT date(d,'-1 day') FROM dates LIMIT ?),
 receipts AS (SELECT date(paid/1000,'unixepoch','+2 hours') d,sum(amount) amount,count(*) n FROM payments WHERE reference NOT LIKE 'DEMO-%' GROUP BY 1),
 registrations AS (SELECT date(created/1000,'unixepoch','+2 hours') d,count(*) n FROM shops GROUP BY 1)
 SELECT dates.d,coalesce(registrations.n,0) shops,coalesce(receipts.n,0) payments,coalesce(receipts.amount,0) amount FROM dates LEFT JOIN receipts USING(d) LEFT JOIN registrations USING(d) ORDER BY dates.d DESC`,
    days,
  );
}
