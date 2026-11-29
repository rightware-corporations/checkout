import { ownerConfigured, sessionValid } from '../identity/repository.mjs';
import { teamRoles } from '../team/repository.mjs';

// Read-only snapshot of this installation, not a health check or a SaaS tenant registry.
// Never return environment values, database paths, credentials or customer records.
export function instanceStatus(conn, token, env=process.env, now=Date.now()) {
  conn.exec('BEGIN');
  try {
    if (!ownerConfigured(conn) || !sessionValid(conn,token,now)) {
      conn.exec('COMMIT'); return null;
    }
    const count=(sql,...args)=>conn.prepare(sql).get(...args).n;
    const roles=teamRoles.map(role=>({role,
      active:count("SELECT count(*) n FROM team_members WHERE role=? AND state='active'",role),
      pending:count("SELECT count(*) n FROM team_members WHERE role=? AND state='pending' AND invite_expires>?",role,now),
      expired:count("SELECT count(*) n FROM team_members WHERE role=? AND state='pending' AND invite_expires<=?",role,now),
      revoked:count("SELECT count(*) n FROM team_members WHERE role=? AND state='revoked'",role)}));
    const data={
      configuration:{production:env.NODE_ENV==='production',review:env.NODE_ENV!=='production'&&env.ORDERX_REVIEW==='1',
        stockEnrollment:env.ORDERX_ENABLE_STOCK_MANAGEMENT==='1',collections:env.ORDERX_ENABLE_COLLECTIONS==='1',courier:env.ORDERX_ENABLE_COURIER==='1'},
      roles,
      managedProducts:count('SELECT count(*) n FROM stock_managed_products'),
      activeSessions:count('SELECT count(*) n FROM sessions WHERE expires>?',now),
      pendingStock:count("SELECT count(*) n FROM stock_correction_requests WHERE state='pending'"),
      pendingFinance:count("SELECT count(*) n FROM finance_requests WHERE state='pending'"),
      pendingAttendance:count("SELECT count(*) n FROM attendance_events e JOIN orders o USING(ref) WHERE e.id=(SELECT MAX(id) FROM attendance_events WHERE ref=e.ref) AND e.state='needs_owner' AND o.state IN ('Recebida','Em processamento')"),
      pendingCourier:count("SELECT count(*) n FROM courier_events e JOIN stock_reservations r USING(ref) WHERE e.id=(SELECT MAX(id) FROM courier_events WHERE ref=e.ref) AND e.state='pending' AND r.state='in_transit' AND e.custody_revision=(SELECT count(*) FROM stock_custody_events WHERE ref=e.ref)")
    };
    conn.exec('COMMIT'); return data;
  } catch(error) {conn.exec('ROLLBACK'); throw error;}
}
