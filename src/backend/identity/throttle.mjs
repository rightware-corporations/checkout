// Known accounts have independent buckets; arbitrary input shares one bounded bucket.
export const loginLimit=8;
const windowMs=300000;
export function ensureLoginThrottle(conn){
  conn.exec(`CREATE TABLE IF NOT EXISTS login_throttles (
    scope TEXT NOT NULL CHECK(scope IN ('owner','team')),
    subject TEXT NOT NULL, failures INTEGER NOT NULL CHECK(failures BETWEEN 1 AND 8),
    until_ms INTEGER NOT NULL, PRIMARY KEY(scope,subject)
  )`);
}
export function throttleSubject(knownUsername){return knownUsername?'account:'+knownUsername:'unknown';}
export function activeThrottle(conn,scope,subject,now){
  const a=conn.prepare('SELECT failures,until_ms FROM login_throttles WHERE scope=? AND subject=?').get(scope,subject);
  return a&&a.until_ms>now?a:null;
}
export function failThrottle(conn,scope,subject,active,now){
  conn.prepare(`INSERT INTO login_throttles VALUES (?,?,?,?) ON CONFLICT(scope,subject) DO UPDATE SET failures=excluded.failures,until_ms=excluded.until_ms`).run(scope,subject,(active?.failures??0)+1,active?.until_ms??now+windowMs);
  return {status:'invalid'};
}
export function clearThrottle(conn,scope,subject){conn.prepare('DELETE FROM login_throttles WHERE scope=? AND subject=?').run(scope,subject);}
