// Read-only commercial reports. The old single-shop repositories are not connected.
import { all, Rule } from "./core.mjs";
import { serializeCsv } from "../reporting/csv.mjs";
function authorize(a, roles) {
  if (!a?.shop || !roles.includes(a.role)) throw new Rule("Operação indisponível.");
}
const local = value => new Date(value).toLocaleString("pt-PT",{timeZone:"Africa/Maputo"});
export function contacts(db,a) {
  authorize(a,["owner"]);
  return all(db,`SELECT name,phone,count(*) n,max(created) last,
    (SELECT count(DISTINCT x.name)>1 FROM orders x WHERE x.shop=o.shop AND x.phone=o.phone) shared
    FROM orders o WHERE shop=? GROUP BY shop,phone,name ORDER BY last DESC LIMIT 100`,a.shop);
}
export function movements(db,a,limit=100) {
  authorize(a,["owner","stock"]);
  return all(db,`SELECT p.name,m.kind,m.delta,m.balance,m.created,m.order_id,CASE WHEN m.correction=0 THEN (SELECT reason FROM commercial_stock_reasons WHERE movement=m.position) ELSE (SELECT reason FROM commercial_count_reasons WHERE count_id=m.correction) END reason
    FROM (
      SELECT shop,product,kind,delta,balance,created,order_id,id AS position,0 AS correction FROM commercial_stock_movements WHERE shop=?
      UNION ALL
      SELECT shop,product,'correction',counted-expected,counted,decided,NULL,movement,id FROM commercial_counts WHERE shop=? AND decision='approved'
    ) m JOIN products p ON p.shop=m.shop AND p.id=m.product
    ORDER BY m.position DESC,m.correction DESC LIMIT ?`,a.shop,a.shop,Math.min(5001,Math.max(1,limit)));
}
export function orderSummary(db,a) {
  authorize(a,["owner","finance"]);
  return all(db,"SELECT state,count(*) n,coalesce(sum(amount),0) total FROM orders WHERE shop=? GROUP BY state",a.shop);
}
export function activity(db,a) {
  authorize(a,["owner"]);
  return all(db,"SELECT event,target,created FROM commercial_audit WHERE shop=? ORDER BY id DESC LIMIT 100",a.shop);
}
export function exportCommercial(db,a,type) {
  let rows, data;
  if(type==="pedidos") {
    authorize(a,["owner","finance"]);
    data=all(db,"SELECT id,product_name,extra_name,qty,amount,state,created FROM orders WHERE shop=? ORDER BY created DESC LIMIT 5001",a.shop);
    rows=[["Referência","Produto","Complemento","Quantidade","Total MT","Estado","Data Maputo"],
      ...data.map(x=>[x.id,x.product_name,x.extra_name,x.qty,(x.amount/100).toFixed(2).replace(".",","),x.state,local(x.created)])];
  } else if(type==="stock") {
    authorize(a,["owner","stock"]);
    data=all(db,"SELECT name,stock,active FROM products WHERE shop=? ORDER BY name,id LIMIT 5001",a.shop);
    rows=[["Produto","Stock","Estado"],...data.map(x=>[x.name,x.stock,x.active?"Activo":"Pausado"])];
  } else if(type==="movimentos") {
    data=movements(db,a,5001);
    rows=[["Produto","Tipo","Variação","Saldo","Data Maputo","Pedido","Motivo"],
      ...data.map(x=>[x.name,x.kind,x.delta,x.balance,local(x.created),x.order_id,x.reason])];
  } else throw new Rule("Tipo de exportação indisponível.");
  if(data.length>5000) throw new Rule("Exportação excede 5.000 registos. Contacta o suporte para um intervalo menor.");
  return serializeCsv(rows);
}
