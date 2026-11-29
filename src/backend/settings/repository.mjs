const defaults = Object.freeze({revision:0,name:'Loja operacional',phone:'',email:'',notification_filter:'all',updated:null});

export function ensureSettings(conn) {
  conn.exec(`CREATE TABLE IF NOT EXISTS store_settings (
    id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL CHECK(revision>0),
    name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
    phone TEXT NOT NULL CHECK(length(phone)<=20), email TEXT NOT NULL CHECK(length(email)<=254),
    notification_filter TEXT NOT NULL CHECK(notification_filter IN ('all','unread')),
    updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
}
export function storeSettings(conn) {
  const row=conn.prepare('SELECT revision,name,phone,email,notification_filter,updated FROM store_settings WHERE id=1').get();
  return row?{...row}:{...defaults};
}
export function notificationFilter(settings, requested) {
  return requested==='all'||requested==='unread'?requested:settings.notification_filter;
}
export function saveSettings(conn,{revision,name,phone,email,notification_filter}) {
  if(!Number.isSafeInteger(revision)||revision<0||![name,phone,email,notification_filter].every(v=>typeof v==='string'))return 'invalid';
  name=name.trim(); phone=phone.trim(); email=email.trim();
  if(!name||name.length>100||/[\x00-\x1f\x7f]/.test(name)||!['all','unread'].includes(notification_filter))return 'invalid';
  if(phone){
    if(!/^(?:\+?258)?\d{9}$/.test(phone.replace(/[ -]/g,''))||phone.length>24)return 'invalid';
    phone='+258'+phone.replace(/[ -]/g,'').slice(-9);
  }
  if(email&&(email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split('@').length!==2))return 'invalid';
  conn.exec('BEGIN IMMEDIATE');
  try {
    const current=storeSettings(conn);
    let result='stale';
    if(current.revision===revision){
      if(current.name===name&&current.phone===phone&&current.email===email&&current.notification_filter===notification_filter)result='unchanged';
      else {
        conn.prepare(`INSERT INTO store_settings(id,revision,name,phone,email,notification_filter) VALUES (1,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,name=excluded.name,phone=excluded.phone,
          email=excluded.email,notification_filter=excluded.notification_filter,updated=CURRENT_TIMESTAMP`).run(revision+1,name,phone,email,notification_filter);
        result='ok';
      }
    }
    conn.exec('COMMIT');return result;
  } catch(error){conn.exec('ROLLBACK');throw error;}
}
