import { sessionValid } from '../identity/repository.mjs';

export const auditCategories=Object.freeze(['order','offer','state','custody','stock','policy','finance','approval','attendance','finance_request','courier']);
// One row per recorded fact. State, custody and physical movements remain distinct facts.
// Do not expose payloads, free-text reasons, customer data, submission keys or credentials.
const source=`WITH events AS (
  SELECT 'order:'||ref AS event_key,'order' AS category,ref AS target,created,
    'received' AS action,'buyer-unidentified' AS actor,NULL AS detail FROM orders
  UNION ALL SELECT 'offer:'||id,'offer',slug,created,event,actor,CAST(revision AS TEXT) FROM offer_events
  UNION ALL SELECT 'state:'||id,'state',ref,created,'transition',actor,previous_state||' → '||next_state FROM order_state_history
  UNION ALL SELECT 'custody:'||operation,'custody',ref,created,event,actor,previous_state||' → '||next_state FROM stock_custody_events
  UNION ALL SELECT 'stock:'||id,'stock',product_id,created,kind,actor,CAST(delta AS TEXT)||' / saldo '||balance FROM inventory_movements
  UNION ALL SELECT 'policy:'||product_id,'policy',product_id,enabled_at,'enabled',actor,NULL FROM stock_managed_products
  UNION ALL SELECT 'finance:'||id,'finance',ref,created,status,actor,NULL FROM collection_events
  UNION ALL SELECT 'proposal:'||id,'approval',product_id,created,'proposed','stock:'||username,CAST(delta AS TEXT) FROM stock_correction_requests
  UNION ALL SELECT 'decision:'||id,'approval',product_id,decided_at,state,'owner-unattributed',CAST(delta AS TEXT) FROM stock_correction_requests WHERE state IN ('approved','rejected')
  UNION ALL SELECT 'finance-request:'||id,'finance_request',ref,created,'finance_proposed','financeiro:'||username,NULL FROM finance_requests
  UNION ALL SELECT 'finance-decision:'||id,'finance_request',ref,decided_at,'finance_'||state,'owner-unattributed',NULL FROM finance_requests WHERE state IN ('approved','rejected')
  UNION ALL SELECT 'courier:'||id,'courier',ref,created,'courier_'||action,actor,NULL FROM courier_events
  UNION ALL SELECT 'attendance:'||id,'attendance',ref,created,action,actor,state FROM attendance_events
)`;
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function parseAuditFilters(params={}){
  const f={};
  for(const key of ['category','target','from','to']){
    const value=params[key];if(value===undefined||value==='')continue;
    if(typeof value!=='string'||value.length>160)return null;
    if(key==='category'&&!auditCategories.includes(value))return null;
    if((key==='from'||key==='to')&&!validDate(value))return null;
    f[key]=value;
  }
  if(f.from&&f.to&&f.from>f.to)return null;
  return f;
}
export function auditFeed(db,token,params={},now=Date.now()){
  db.exec('BEGIN');
  try{
    if(!sessionValid(db,token,now)){db.exec('COMMIT');return null;}
    const filters=parseAuditFilters(params);
    if(!filters){db.exec('COMMIT');return {error:'invalid'};}
    const clauses=[],args=[];
    if(filters.category){clauses.push('category=?');args.push(filters.category);}
    if(filters.target){clauses.push('target=?');args.push(filters.target);}
    if(filters.from){clauses.push('created>=?');args.push(filters.from+' 00:00:00');}
    if(filters.to){clauses.push('created<=?');args.push(filters.to+' 23:59:59');}
    const where=clauses.length?' WHERE '+clauses.join(' AND '):'';
    const count=db.prepare(source+' SELECT COUNT(*) AS n FROM events'+where).get(...args).n;
    const pages=Math.max(1,Math.ceil(count/50));
    const requested=typeof params.page==='string'?Number(params.page):params.page;
    const page=Math.min(pages,Number.isSafeInteger(requested)&&requested>0?requested:1);
    const rows=db.prepare(source+' SELECT * FROM events'+where+' ORDER BY created DESC,event_key DESC LIMIT 50 OFFSET ?').all(...args,(page-1)*50);
    db.exec('COMMIT');return {filters,count,pages,page,rows};
  }catch(error){db.exec('ROLLBACK');throw error;}
}
