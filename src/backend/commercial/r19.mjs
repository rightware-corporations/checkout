// Additive store and product settings. Amounts are integer centavos.
export const r19Schema=`
CREATE TABLE IF NOT EXISTS commercial_product_options(
 shop TEXT NOT NULL,product TEXT NOT NULL,prior_price INTEGER CHECK(prior_price IS NULL OR prior_price>0),
 stock_min INTEGER NOT NULL DEFAULT 0 CHECK(stock_min BETWEEN 0 AND 999999),
 headline TEXT NOT NULL DEFAULT '',checkout_description TEXT NOT NULL DEFAULT '',
 whatsapp TEXT NOT NULL DEFAULT '',PRIMARY KEY(shop,product),
 FOREIGN KEY(shop,product) REFERENCES products(shop,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS commercial_store_preferences(
 shop TEXT PRIMARY KEY REFERENCES shops(id),
 order_alert INTEGER NOT NULL DEFAULT 1 CHECK(order_alert IN (0,1)),
 stock_alert INTEGER NOT NULL DEFAULT 1 CHECK(stock_alert IN (0,1))
);
CREATE TABLE IF NOT EXISTS commercial_stock_reasons(
 movement INTEGER PRIMARY KEY REFERENCES commercial_stock_movements(id),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 240)
);
CREATE TABLE IF NOT EXISTS commercial_count_reasons(
 count_id INTEGER PRIMARY KEY REFERENCES commercial_counts(id),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 240)
);
`;
const empty={prior_price:null,stock_min:0,headline:"",checkout_description:"",whatsapp:""};
export function productOptions(db,shop,product){
 return db.prepare("SELECT prior_price,stock_min,headline,checkout_description,whatsapp FROM commercial_product_options WHERE shop=? AND product=?").get(shop,product)||{...empty};
}
export function writeProductOptions(db,shop,product,o){
 db.prepare(`INSERT INTO commercial_product_options(shop,product,prior_price,stock_min,headline,checkout_description,whatsapp)
 VALUES(?,?,?,?,?,?,?) ON CONFLICT(shop,product) DO UPDATE SET prior_price=excluded.prior_price,stock_min=excluded.stock_min,
 headline=excluded.headline,checkout_description=excluded.checkout_description,whatsapp=excluded.whatsapp`).run(shop,product,o.prior_price,o.stock_min,o.headline,o.checkout_description,o.whatsapp);
}
export function preferences(db,shop){
 return db.prepare("SELECT order_alert,stock_alert FROM commercial_store_preferences WHERE shop=?").get(shop)||{order_alert:1,stock_alert:1};
}
export const reportDays=raw=>["7","30","90"].includes(raw)?Number(raw):30;
export function commercialMetrics(db,shop,days=30,now=Date.now()){
 days=[7,30,90].includes(days)?days:30;
 const offset=7200000, day=86400000;
 const end=Math.floor((now+offset)/day)*day-offset+day, start=end-days*day;
 const rows=db.prepare(`SELECT date(created/1000,'unixepoch','+2 hours') AS day,
 count(*) AS orders,sum(amount) AS gross,
 sum(CASE WHEN state='Entregue' THEN amount ELSE 0 END) AS delivered,
 sum(CASE WHEN state='Cancelado' THEN amount ELSE 0 END) AS cancelled,
 sum(CASE WHEN state='Entregue' THEN 1 ELSE 0 END) AS delivered_count
 FROM orders WHERE shop=? AND created>=? AND created<? GROUP BY 1 ORDER BY 1`).all(shop,start,end);
 const byDay=new Map(rows.map(x=>[x.day,x]));
 const series=Array.from({length:days},(_,i)=>{const key=new Date(start+offset+i*day).toISOString().slice(0,10);return byDay.get(key)||{day:key,orders:0,gross:0,delivered:0,cancelled:0,delivered_count:0}});
 const totals=series.reduce((a,x)=>{for(const k of ["orders","gross","delivered","cancelled","delivered_count"])a[k]+=x[k];return a;},{orders:0,gross:0,delivered:0,cancelled:0,delivered_count:0});
 const settled=db.prepare(`SELECT coalesce(sum(o.amount),0) AS amount FROM orders o WHERE o.shop=? AND o.created>=? AND o.created<? AND o.state='Entregue'
 AND (SELECT e.status FROM commercial_collection_events e WHERE e.shop=o.shop AND e.order_id=o.id ORDER BY e.id DESC LIMIT 1)='settled'`).get(shop,start,end).amount;
 return {days,series,totals,settled};
}

export function periodBounds(days=30,now=Date.now()){
 days=[1,7,30,90].includes(days)?days:30;
 const offset=7200000, day=86400000;
 const end=Math.floor((now+offset)/day)*day-offset+day;
 return {start:end-days*day,end};
}
export function topProducts(db,shop,days,now=Date.now()){
 const {start,end}=periodBounds(days,now);
 return db.prepare(`SELECT p.id product,p.name,sum(t.qty) units FROM (
 SELECT product,qty FROM orders WHERE shop=? AND state!='Cancelado' AND created>=? AND created<?
 UNION ALL SELECT extra,1 FROM orders WHERE shop=? AND state!='Cancelado' AND extra IS NOT NULL AND created>=? AND created<?
 ) t JOIN products p ON p.id=t.product AND p.shop=? GROUP BY p.id,p.name ORDER BY units DESC,p.id LIMIT 10`).all(shop,start,end,shop,start,end,shop);
}
export function stockDaily(db,shop,{days=30,product="",state=""}={},now=Date.now()){
 const {start,end}=periodBounds(days,now);
 const validStates=["Recebido","Confirmado","Em entrega","Entregue","Cancelado"];
 state=validStates.includes(state)?state:"";
 product=typeof product==="string"&&/^[a-f0-9]{48}$/.test(product)?product:"";
 return db.prepare(`SELECT date(t.created/1000,'unixepoch','+2 hours') day,p.id product,p.name,
 count(*) orders,sum(t.qty) units,
 sum(CASE WHEN t.state='Entregue' THEN t.qty ELSE 0 END) delivered,
 sum(CASE WHEN t.state='Cancelado' THEN t.qty ELSE 0 END) cancelled,
 sum(CASE WHEN t.state NOT IN ('Entregue','Cancelado') THEN t.qty ELSE 0 END) pending
 FROM (
 SELECT product,qty,state,created FROM orders WHERE shop=? AND created>=? AND created<?
 UNION ALL SELECT extra,1,state,created FROM orders WHERE shop=? AND extra IS NOT NULL AND created>=? AND created<?
 ) t JOIN products p ON p.id=t.product AND p.shop=? WHERE (?='' OR p.id=?) AND (?='' OR t.state=?)
 GROUP BY day,p.id,p.name ORDER BY day DESC,p.name,p.id LIMIT 501`).all(shop,start,end,shop,start,end,shop,product,product,state,state);
}
