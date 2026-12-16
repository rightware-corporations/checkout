// Manual cash declaration and reconciliation. No payment processing.
import { all, one, Rule, session, tx } from "./core.mjs";
import {recordMetaPurchase} from "./meta-events.mjs";
const unavailable=()=>new Rule("Cobrança indisponível. Actualiza a página e verifica os dados.");
function assert(ok){if(!ok)throw unavailable();}
function actor(a){assert(a?.shop && ["owner","finance"].includes(a.role));return a;}
function amount(raw){
  assert(typeof raw==="string" && /^\d{1,12}([.,]\d{1,2})?$/.test(raw));
  const [whole,decimal=""]=raw.replace(",",".").split(".");
  const n=Number(whole)*100+Number(decimal.padEnd(2,"0"));
  assert(Number.isSafeInteger(n));return n;
}
export function collectionReport(db,principal){
  const a=actor(principal);
  const base=`FROM orders o LEFT JOIN commercial_collection_events e ON e.id=(
    SELECT id FROM commercial_collection_events WHERE shop=o.shop AND order_id=o.id ORDER BY id DESC LIMIT 1)
    WHERE o.shop=? AND o.state='Entregue'`;
  const totals=one(db,`SELECT count(*) n,coalesce(sum(o.amount),0) expected,
    coalesce(sum(CASE WHEN e.status='settled' THEN o.amount ELSE 0 END),0) settled,
    count(CASE WHEN e.status='divergence' THEN 1 END) divergences ${base}`,a.shop);
  const rows=all(db,`SELECT o.id,o.amount,o.product_name,coalesce(e.id,0) revision,
    coalesce(e.status,'pending') status,e.declared,e.counted,e.actor=? AS mine ${base}
    ORDER BY CASE WHEN e.status='settled' THEN 1 ELSE 0 END,o.created DESC LIMIT 100`,a.id,a.shop);
  return {totals,rows};
}
export function recordCollection(db,token,f){
  return tx(db,()=>{
    const a=actor(session(db,token));
    assert(f.confirm==="yes" && typeof f.id==="string" && /^[a-f0-9]{48}$/.test(f.id) &&
      typeof f.operation==="string" && /^[a-f0-9]{48}$/.test(f.operation) &&
      ["declare","check"].includes(f.kind) && typeof f.revision==="string" && /^\d+$/.test(f.revision) &&
      typeof f.reason==="string" && f.reason.trim().length>0 && f.reason.trim().length<=240);
    const revision=Number(f.revision),value=amount(f.amount),reason=f.reason.trim();
    assert(Number.isSafeInteger(revision));
    const order=one(db,"SELECT id,amount,state FROM orders WHERE shop=? AND id=?",a.shop,f.id);
    assert(order?.state==="Entregue");
    const replay=one(db,"SELECT * FROM commercial_collection_events WHERE operation=?",f.operation);
    if(replay){
      assert(replay.shop===a.shop && replay.order_id===order.id && replay.actor===a.id &&
        replay.prior_id===revision && replay.kind===f.kind && replay.reason===reason &&
        (f.kind==="declare"?replay.declared:replay.counted)===value);
      return {replayed:true};
    }
    const current=one(db,"SELECT * FROM commercial_collection_events WHERE shop=? AND order_id=? ORDER BY id DESC LIMIT 1",a.shop,order.id);
    assert((current?.id||0)===revision && current?.status!=="settled");
    assert(f.kind==="declare" || current?.status==="declared");
    const declared=f.kind==="declare"?value:current.declared;
    const counted=f.kind==="check"?value:null;
    const status=f.kind==="declare"?"declared":declared===order.amount&&counted===declared?"settled":"divergence";
    db.prepare(`INSERT INTO commercial_collection_events(shop,order_id,operation,prior_id,kind,expected,declared,counted,status,reason,actor,created)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(a.shop,order.id,f.operation,revision,f.kind,order.amount,declared,counted,status,reason,a.id,Date.now());
    db.prepare("INSERT INTO commercial_audit(event,actor,shop,target,created) VALUES(?,?,?,?,?)")
      .run("collection_"+f.kind,a.id,a.shop,order.id,Date.now());
    if(status==="settled")recordMetaPurchase(db,a.shop,order.id);
    return {status};
  });
}
