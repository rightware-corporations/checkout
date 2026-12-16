import { all, one, Rule } from "./core.mjs";
import { plans, month } from "../../shared/subscriptions.mjs";

// Platform aggregates only. Never return credentials, sessions, order contacts or product photos.
export function adminOverview(db, actor, now = Date.now()) {
  if (actor?.role !== "admin" || !one(db, "SELECT id FROM accounts WHERE id=? AND role='admin' AND disabled=0", actor.id)) throw new Rule("Acesso reservado à administração.");
  const current = month(new Date(now));
  const end = now + 7*86400000;
  const counts = one(db, `SELECT count(*) total,
    count(CASE WHEN status='pending' THEN 1 END) pending,
    count(CASE WHEN status='approved' THEN 1 END) approved,
    count(CASE WHEN status='active' AND blocked=0 AND until_ms>? THEN 1 END) active,
    count(CASE WHEN blocked=1 THEN 1 END) suspended,
    count(CASE WHEN status='active' AND blocked=0 AND until_ms<=? THEN 1 END) expired,
    count(CASE WHEN status='active' AND blocked=0 AND until_ms>? AND until_ms<=? THEN 1 END) expiring
    FROM shops`, now, now, now, end);
  const income = one(db, "SELECT coalesce(sum(amount),0) n FROM payments WHERE strftime('%Y-%m',paid/1000,'unixepoch','+2 hours')=?", current).n;
  const distribution = all(db, "SELECT plan,count(*) n FROM shops WHERE status='active' AND blocked=0 AND until_ms>? GROUP BY plan", now);
  const trend = Array.from({length:6},(_,i)=>{
    const local = new Date(now + 7200000);
    const key = new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth()-5+i,1)).toISOString().slice(0,7);
    return {key, amount:one(db,"SELECT coalesce(sum(amount),0) n FROM payments WHERE strftime('%Y-%m',paid/1000,'unixepoch','+2 hours')=?",key).n};
  });
  const accounts = all(db, `SELECT a.email,a.role,a.disabled,a.secret IS NOT NULL AS ready,s.name shop
    FROM accounts a LEFT JOIN shops s ON s.id=a.shop ORDER BY a.role,a.email LIMIT 100`);
  const payments = all(db, `SELECT p.reference,p.amount,p.plan,p.paid,p.until_ms,s.name shop
    FROM payments p JOIN shops s ON s.id=p.shop ORDER BY p.paid DESC,p.reference LIMIT 100`);
  const subscriptions = all(db, `SELECT name,plan,blocked,until_ms FROM shops WHERE status='active' ORDER BY until_ms,name LIMIT 100`);
  const audit = all(db, `SELECT v.event,v.created,a.email,s.name shop FROM commercial_audit v
    LEFT JOIN accounts a ON a.id=v.actor LEFT JOIN shops s ON s.id=v.shop
    ORDER BY v.id DESC LIMIT 50`);
  return {counts,income,trend,distribution:Object.keys(plans).map(key=>({key,n:distribution.find(x=>x.plan===key)?.n||0})),
    accounts,payments,subscriptions,audit,
    orders:one(db,"SELECT count(*) n FROM orders WHERE period=?",current).n,
    accountCount:one(db,"SELECT count(*) n FROM accounts").n};
}
