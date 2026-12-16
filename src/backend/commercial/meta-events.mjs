import {createHash} from "node:crypto";
import {publicPixel} from "./meta.mjs";
// Local event ledger only. No external sender. Stable IDs allow later deduplication.
export const metaEventSchema=`
CREATE TABLE IF NOT EXISTS commercial_meta_events(
 shop TEXT NOT NULL, order_id TEXT NOT NULL, product TEXT NOT NULL,
 event_name TEXT NOT NULL CHECK(event_name IN ('OrderPlaced','Purchase')),
 pixel_id TEXT NOT NULL, event_id TEXT NOT NULL UNIQUE,
 created INTEGER NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
 PRIMARY KEY(shop,order_id,event_name),
 FOREIGN KEY(shop,order_id) REFERENCES orders(shop,id),
 FOREIGN KEY(shop,product) REFERENCES products(shop,id)
);
`;
const identifier=(shop,order,name)=>createHash("sha256").update(shop+":"+order+":"+name).digest("hex");
function insert(db,o,pixel,name,now){
 return db.prepare(`INSERT OR IGNORE INTO commercial_meta_events(shop,order_id,product,event_name,pixel_id,event_id,created,amount)
 VALUES(?,?,?,?,?,?,?,?)`).run(o.shop,o.id,o.product,name,pixel,identifier(o.shop,o.id,name),now,o.amount).changes;
}
export function recordMetaOrder(db,shop,id,consent,env=process.env,now=Date.now()){
 if(consent!=="yes")return 0;
 const o=db.prepare("SELECT id,shop,product,amount,state FROM orders WHERE shop=? AND id=?").get(shop,id);
 if(!o||o.state!=="Recebido")return 0;
 const pixel=publicPixel(db,shop,env,o.product);
 return pixel?insert(db,o,pixel,"OrderPlaced",now):0;
}
export function recordMetaPurchase(db,shop,id,env=process.env,now=Date.now()){
 const o=db.prepare(`SELECT o.id,o.shop,o.product,o.amount,o.state,e.pixel_id FROM orders o
 JOIN commercial_meta_events e ON e.shop=o.shop AND e.order_id=o.id AND e.event_name='OrderPlaced'
 WHERE o.shop=? AND o.id=? AND o.state='Entregue'
 AND (SELECT status FROM commercial_collection_events WHERE shop=o.shop AND order_id=o.id ORDER BY id DESC LIMIT 1)='settled'`).get(shop,id);
 if(!o||publicPixel(db,shop,env,o.product)!==o.pixel_id)return 0;
 return insert(db,o,o.pixel_id,"Purchase",now);
}
export function metaDiagnostics(db,shop){
 return db.prepare("SELECT event_name,count(*) AS n FROM commercial_meta_events WHERE shop=? GROUP BY event_name").all(shop);
}
// A minimal, local mapping for later CAPI integration. No user_data or credentials here;
// it is deliberately not a sendable payload until consent, match parameters and access are validated.
export function eventDraft(row,origin){
 const u=new URL(origin);
 if(u.origin!==origin||u.protocol!=="https:"||!["OrderPlaced","Purchase"].includes(row.event_name)||!/^[a-f0-9]{48}$/.test(row.product))throw new Error("Invalid event");
 return {event_name:row.event_name,event_time:Math.floor(row.created/1000),event_id:row.event_id,action_source:"website",event_source_url:origin+"/c/"+row.product,custom_data:{currency:"MZN",value:row.amount/100}};
}
