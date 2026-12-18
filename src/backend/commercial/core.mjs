import {schema,deskViews,command} from "./desk.mjs";
import {metaSchema, parseMetaSettings, parseProductMeta, pixelAvailable, publicPixel} from "./meta.mjs";
import {r19Schema,productOptions,writeProductOptions} from "./r19.mjs";
import {metaEventSchema,recordMetaOrder} from "./meta-events.mjs";
import { DatabaseSync } from "node:sqlite";
import { isAbsolute } from "node:path";
import { existsSync } from "node:fs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { deriveKey, DUMMY_SALT } from "../identity/kdf.mjs";
import { loginStarted, padLoginFailure } from "../identity/login-timing.mjs";
import { plans, month } from "../../shared/subscriptions.mjs";
import { validProductImage } from "../../shared/product-image.mjs";

export const roles = {
  owner: "Proprietário",
  support: "Atendimento",
  stock: "Stock",
  finance: "Financeiro",
  courier: "Estafeta",
};
export const states = [
  "Recebido",
  "Confirmado",
  "Em entrega",
  "Entregue",
  "Cancelado",
];
export const pages = {
  owner: ["painel", "produtos", "checkout", "pedidos", "relatorios", "historico", "plano", "configuracoes", "equipa", "operacoes"],
  support: ["pedidos"],
  stock: ["produtos", "historico"],
  finance: ["relatorios"],
  courier: ["entregas"],
};
export const fee = (k) => Number(plans[k].price.replace(".", "")) * 100;
export const random = () => randomBytes(24).toString("hex");
const digest = (x) => createHash("sha256").update(x).digest("hex");
export class Rule extends Error {}
function check(ok, message = "Operação indisponível.") {
  if (!ok) throw new Rule(message);
}
function text(x, max = 100) {
  check(
    typeof x === "string" && x.trim() && x.length <= max,
    "Verifica os campos obrigatórios.",
  );
  return x.trim();
}
export function address(value) {
  const email = text(value, 254).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "E-mail inválido.");
  return email;
}
function phone(x) {
  const n = text(x, 24)
    .replace(/[ -]/g, "")
    .replace(/^\+?258/, "");
  check(/^8[2-7]\d{7}$/.test(n), "Indica um número móvel de Moçambique.");
  return n;
}
function integer(x, min, max) {
  check(
    typeof x === "string" &&
      /^\d+$/.test(x) &&
      Number(x) >= min &&
      Number(x) <= max,
    "Quantidade inválida.",
  );
  return Number(x);
}
function cents(x, min = 0) {
  check(
    typeof x === "string" && /^\d{1,7}([.,]\d{1,2})?$/.test(x),
    "Valor em MT inválido.",
  );
  const n = Math.round(Number(x.replace(",", ".")) * 100);
  check(n >= min, "Preço inválido.");
  return n;
}
export function tx(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export const one = (db, sql, ...args) => db.prepare(sql).get(...args);
export const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
function recordMovement(db, shop, product, kind, delta, actor, order = null) {
  const p = one(db, "SELECT stock FROM products WHERE shop=? AND id=?", shop, product);
  check(p);
  run(db, "INSERT INTO commercial_stock_movements(shop,product,kind,delta,balance,actor,order_id,created) VALUES(?,?,?,?,?,?,?,?)",
    shop, product, kind, delta, p.stock, actor, order, Date.now());
}
function recordAudit(db, event, actor, shop, target) {
  run(db, "INSERT INTO commercial_audit(event,actor,shop,target,created) VALUES(?,?,?,?,?)",
    event, actor, shop, target, Date.now());
}
export function openStore(path, init = false) {
  if (!isAbsolute(path || "") || (!init && !existsSync(path)))
    throw new Error(
      "ORDERX_COMMERCIAL_DB: configure an initialized absolute path",
    );
  const db = new DatabaseSync(path);
  db.exec(
    "PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;PRAGMA trusted_schema=OFF;",
  );
  if (
    !one(
      db,
      "SELECT name FROM sqlite_master WHERE type='table' AND name='ox_version'",
    )
  ) {
    if (!init || one(db, "SELECT name FROM sqlite_master LIMIT 1"))
      throw new Error("Refusing incompatible database");
    tx(db, () =>
      db.exec(`
    CREATE TABLE ox_version(n INTEGER PRIMARY KEY);
    INSERT INTO ox_version VALUES(1);
    CREATE TABLE shops(id TEXT PRIMARY KEY,name TEXT NOT NULL,phone TEXT NOT NULL,plan TEXT NOT NULL,
      status TEXT NOT NULL,until_ms INTEGER DEFAULT 0,blocked INTEGER DEFAULT 0,created INTEGER NOT NULL);
    CREATE TABLE accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,role TEXT NOT NULL,shop TEXT REFERENCES shops,
      salt TEXT,secret TEXT,invite TEXT UNIQUE,deadline INTEGER,disabled INTEGER DEFAULT 0,
      CHECK((role='admin')=(shop IS NULL)),UNIQUE(shop,id));
    CREATE UNIQUE INDEX only_admin ON accounts(role) WHERE role='admin';
    CREATE UNIQUE INDEX only_owner ON accounts(shop) WHERE role='owner';
    CREATE TABLE sessions(hash TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts,expires INTEGER NOT NULL);
    CREATE TABLE attempts(k TEXT PRIMARY KEY,n INTEGER,until_ms INTEGER);
    CREATE TABLE payments(reference TEXT PRIMARY KEY,shop TEXT NOT NULL REFERENCES shops,plan TEXT,amount INTEGER,
      paid INTEGER,until_ms INTEGER,actor TEXT REFERENCES accounts);
    CREATE TABLE products(id TEXT PRIMARY KEY,shop TEXT NOT NULL REFERENCES shops,name TEXT,description TEXT,
      image TEXT,price INTEGER,delivery INTEGER,stock INTEGER,active INTEGER,extra TEXT,revision INTEGER DEFAULT 1,
      UNIQUE(shop,id),FOREIGN KEY(shop,extra) REFERENCES products(shop,id),CHECK(stock>=0));
    CREATE TABLE orders(id TEXT PRIMARY KEY,shop TEXT NOT NULL REFERENCES shops,product TEXT NOT NULL,extra TEXT,
      code TEXT UNIQUE NOT NULL,name TEXT,phone TEXT,province TEXT,city TEXT,street TEXT,
      qty INTEGER,amount INTEGER,product_name TEXT,extra_name TEXT,period TEXT,state TEXT,created INTEGER,courier TEXT,
      FOREIGN KEY(shop,product) REFERENCES products(shop,id),FOREIGN KEY(shop,extra) REFERENCES products(shop,id),
      FOREIGN KEY(shop,courier) REFERENCES accounts(shop,id));
    CREATE INDEX order_period ON orders(shop,period);
    CREATE INDEX recent ON orders(shop,created DESC);
   `),
    );
  }
  if (one(db, "SELECT n FROM ox_version")?.n !== 1)
    throw new Error("Unknown commercial schema");
  db.exec("PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;");
  // Additive, transactional schema extension. Existing v1 data is preserved.
  tx(db, () => db.exec(`
    ${schema}
    ${metaSchema}
    ${r19Schema}
    CREATE TABLE IF NOT EXISTS commercial_counts(
      id INTEGER PRIMARY KEY, shop TEXT NOT NULL, product TEXT NOT NULL,
      reporter TEXT NOT NULL REFERENCES accounts(id), expected INTEGER NOT NULL,
      counted INTEGER NOT NULL, movement INTEGER NOT NULL, created INTEGER NOT NULL,
      decision TEXT, decided INTEGER, reviewer TEXT REFERENCES accounts(id),
      FOREIGN KEY(shop,product) REFERENCES products(shop,id));
    CREATE UNIQUE INDEX IF NOT EXISTS one_open_count ON commercial_counts(shop,product) WHERE decision IS NULL;
    CREATE TABLE IF NOT EXISTS commercial_returns(
      order_id TEXT PRIMARY KEY REFERENCES orders(id), shop TEXT NOT NULL REFERENCES shops(id),
      reporter TEXT NOT NULL REFERENCES accounts(id), created INTEGER NOT NULL,
      decision TEXT, decided INTEGER, reviewer TEXT REFERENCES accounts(id));
    CREATE TABLE IF NOT EXISTS recovery_channels(
      account TEXT PRIMARY KEY REFERENCES accounts(id), email TEXT NOT NULL,
      verified_at INTEGER NOT NULL, verified_by TEXT NOT NULL REFERENCES accounts(id));
    CREATE TABLE IF NOT EXISTS recovery_requests(
      account TEXT PRIMARY KEY REFERENCES accounts(id), requested INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recovery_tokens(
      account TEXT PRIMARY KEY REFERENCES accounts(id), hash TEXT NOT NULL UNIQUE,
      expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS product_photos(
      product TEXT PRIMARY KEY, shop TEXT NOT NULL, bytes BLOB NOT NULL,
      width INTEGER NOT NULL, height INTEGER NOT NULL,
      FOREIGN KEY(shop,product) REFERENCES products(shop,id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS commercial_stock_movements(
      id INTEGER PRIMARY KEY, shop TEXT NOT NULL, product TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('opening','replenishment','sale','cancellation')),
      delta INTEGER NOT NULL, balance INTEGER NOT NULL CHECK(balance>=0),
      actor TEXT, order_id TEXT, created INTEGER NOT NULL,
      FOREIGN KEY(shop,product) REFERENCES products(shop,id));
    CREATE INDEX IF NOT EXISTS commercial_stock_history ON commercial_stock_movements(shop,id DESC);
    CREATE INDEX IF NOT EXISTS commercial_stock_product ON commercial_stock_movements(shop,product,id);
    INSERT INTO commercial_stock_movements(shop,product,kind,delta,balance,created)
      SELECT p.shop,p.id,'opening',p.stock,p.stock,CAST(unixepoch()*1000 AS INTEGER)
      FROM products p WHERE NOT EXISTS (
        SELECT 1 FROM commercial_stock_movements m WHERE m.shop=p.shop AND m.product=p.id);
    CREATE UNIQUE INDEX IF NOT EXISTS ox_order_scope ON orders(shop,id);
    CREATE TABLE IF NOT EXISTS commercial_collection_events(
      id INTEGER PRIMARY KEY, shop TEXT NOT NULL, order_id TEXT NOT NULL,
      operation TEXT UNIQUE NOT NULL, prior_id INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('declare','check')),
      expected INTEGER NOT NULL CHECK(expected>0),
      declared INTEGER NOT NULL CHECK(declared>=0),
      counted INTEGER CHECK(counted>=0),
      status TEXT NOT NULL CHECK(status IN ('declared','divergence','settled')),
      reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 240),
      actor TEXT NOT NULL, created INTEGER NOT NULL,
      FOREIGN KEY(shop,order_id) REFERENCES orders(shop,id),
      FOREIGN KEY(shop,actor) REFERENCES accounts(shop,id),
      UNIQUE(shop,order_id,prior_id),
      CHECK((kind='declare' AND counted IS NULL AND status='declared') OR
        (kind='check' AND counted IS NOT NULL AND
          ((status='settled' AND expected=declared AND declared=counted) OR
           (status='divergence' AND (expected<>declared OR declared<>counted))))));
    CREATE INDEX IF NOT EXISTS commercial_collection_history ON commercial_collection_events(shop,order_id,id DESC);
    ${metaEventSchema}
    CREATE TABLE IF NOT EXISTS commercial_audit(
      id INTEGER PRIMARY KEY, event TEXT NOT NULL, actor TEXT, shop TEXT,
      target TEXT NOT NULL, created INTEGER NOT NULL);
  `));
  return db;
}
async function password(raw) {
  check(
    typeof raw === "string" && raw.length >= 12 && raw.length <= 128,
    "Usa uma palavra-passe de 12 a 128 caracteres.",
  );
  const salt = random();
  return [salt, await deriveKey(raw, salt)];
}
export async function provision(db, email, pass) {
  const [salt, key] = await password(pass);
  run(
    db,
    "INSERT INTO accounts(id,email,role,salt,secret) VALUES(?,?,'admin',?,?)",
    random(),
    address(email),
    salt,
    key,
  );
}
export function limit(db, key, max, ms = 600000) {
  const now = Date.now(),
    k = digest(key);
  const n = tx(db, () => {
    run(db, "DELETE FROM attempts WHERE until_ms<=?", now);
    run(
      db,
      "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1",
      k,
      now + ms,
    );
    return one(db, "SELECT n FROM attempts WHERE k=?", k).n;
  });
  check(n <= max, "Limite temporário atingido. Tenta novamente mais tarde.");
}
export function register(db, f) {
  const email = address(f.email),
    id = random(),
    name = text(f.name),
    mobile = phone(f.phone);
  check(Object.hasOwn(plans, f.plan));
  tx(db, () => {
    if (one(db, "SELECT id FROM accounts WHERE email=?", email)) return;
    run(
      db,
      "INSERT INTO shops(id,name,phone,plan,status,created) VALUES(?,?,?,?,'pending',?)",
      id,
      name,
      mobile,
      f.plan,
      Date.now(),
    );
    run(
      db,
      "INSERT INTO accounts(id,email,role,shop) VALUES(?,?,'owner',?)",
      random(),
      email,
      id,
    );
  });
}
function issue(db, id) {
  const value = random();
  check(
    run(
      db,
      "UPDATE accounts SET invite=?,deadline=? WHERE id=? AND secret IS NULL AND disabled=0",
      digest(value),
      Date.now() + 86400000,
      id,
    ).changes === 1,
  );
  return value;
}
export async function activate(db, f) {
  const email = address(f.email),
    hash = digest(text(f.code, 100));
  limit(db, "activate-email:" + email, 8);
  limit(db, "activate:" + hash, 8);
  const [salt, key] = await password(f.password);
  tx(db, () => {
    const a = one(
      db,
      "SELECT * FROM accounts WHERE email=? AND invite=? AND disabled=0 AND deadline>?",
      email,
      hash,
      Date.now(),
    );
    check(a, "Código inválido ou expirado.");
    const s = one(db, "SELECT * FROM shops WHERE id=?", a.shop);
    check(
      !s.blocked && (a.role === "owner" ? s.status === "approved" : live(s)),
    );
    run(
      db,
      "UPDATE accounts SET salt=?,secret=?,invite=NULL,deadline=NULL WHERE id=?",
      salt,
      key,
      a.id,
    );
    if (a.role === "owner")
      run(db, "UPDATE shops SET status='active' WHERE id=?", a.shop);
    recordAudit(db, "account_activated", a.id, a.shop, a.id);
  });
}
export const live = (s) =>
  s && s.status === "active" && !s.blocked && s.until_ms > Date.now();
export function session(db, token) {
  if (!token) return null;
  const a = one(
    db,
    `SELECT a.id,a.email,a.shop,a.role FROM accounts a JOIN sessions t ON a.id=t.account
   WHERE t.hash=? AND t.expires>? AND a.disabled=0 AND NOT EXISTS(SELECT 1 FROM platform_locks WHERE account=a.id)`,
    digest(token),
    Date.now(),
  );
  if (!a) return null;
  if (a.role === "admin") return a;
  const s = one(db, "SELECT * FROM shops WHERE id=?", a.shop);
  return !s.blocked && s.status === "active" &&
    (live(s) || ["owner", "support", "finance", "courier"].includes(a.role))
    ? { ...a, store: s }
    : null;
}
export function permittedPages(a) {
  if (live(a.store)) return pages[a.role] || [];
  return ({
    owner: ["plano", "pedidos", "produtos", "equipa", "operacoes"],
    support: ["pedidos"], finance: ["relatorios"], courier: ["entregas"],
  })[a.role] || [];
}
export function logout(db, token) {
  if (token) run(db, "DELETE FROM sessions WHERE hash=?", digest(token));
}
export async function login(db, f, old) {
  const email = address(f.email),
    started = loginStarted();
  const fail = "Acesso inválido ou indisponível.";
  try {
    limit(db, "login:" + email, 12);
    const a = one(db, "SELECT * FROM accounts WHERE email=?", email);
    const key = await deriveKey(
      textPassword(f.password),
      a?.salt || DUMMY_SALT,
    );
    check(
      a?.secret &&
        timingSafeEqual(Buffer.from(key, "hex"), Buffer.from(a.secret, "hex")),
      fail,
    );
    return tx(db, () => {
      // A reset/revocation may have committed while scrypt was running.
      const current = one(db, "SELECT * FROM accounts WHERE id=?", a.id);
      check(current && !current.disabled && !one(db,"SELECT account FROM platform_locks WHERE account=?",a.id) && current.email === email &&
        current.salt === a.salt && current.secret === a.secret &&
        current.role === a.role && current.shop === a.shop, fail);
      const token = random();
      logout(db, old);
      run(db, "DELETE FROM sessions WHERE expires<=?", Date.now());
      run(
        db,
        "INSERT INTO sessions VALUES(?,?,?)",
        digest(token),
        a.id,
        Date.now() + 43200000,
      );
      const user = session(db, token);
      check(user, fail);
      recordAudit(db, "login_succeeded", a.id, a.shop, a.id);
      return { token, user };
    });
  } catch (e) {
    await padLoginFailure(started, "failed");
    if (e instanceof Rule) throw new Rule(fail);
    throw e;
  }
}
export async function changeOwnerPassword(db,token,f) {
  const a=session(db,token);
  check(a?.role==="owner","Operação indisponível.");
  limit(db,"change-owner-password:"+a.id,6);
  const account=one(db,"SELECT id,salt,secret FROM accounts WHERE id=?",a.id);
  const old=await deriveKey(textPassword(f.currentPassword),account.salt);
  check(timingSafeEqual(Buffer.from(old,"hex"),Buffer.from(account.secret,"hex")),"Palavra-passe actual incorrecta.");
  check(f.newPassword===f.confirmPassword && f.newPassword!==f.currentPassword,"Confirma uma nova palavra-passe diferente.");
  const [salt,key]=await password(f.newPassword);
  return tx(db,()=>{
    const current=session(db,token);
    check(current?.role==="owner" && current.id===a.id && current.shop===a.shop);
    check(run(db,"UPDATE accounts SET salt=?,secret=? WHERE id=? AND salt=? AND secret=?",salt,key,a.id,account.salt,account.secret).changes);
    run(db,"DELETE FROM sessions WHERE account=?",a.id);
    run(db,"DELETE FROM recovery_tokens WHERE account=?",a.id);
    recordAudit(db,"owner_password_changed",a.id,a.shop,a.id);
  });
}
function textPassword(value) {
  check(typeof value === "string" && value.length <= 128);
  return value;
}
function nextMonth(time) {
  const d = new Date(time + 7200000),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(last, day));
  return d.getTime() - 7200000;
}
export function usage(db, id) {
  return {
    products: one(
      db,
      "SELECT count(*) n FROM products WHERE shop=? AND active=1",
      id,
    ).n,
    orders: one(
      db,
      "SELECT count(*) n FROM orders WHERE shop=? AND period=?",
      id,
      month(),
    ).n,
  };
}
function admin(db, a, f) {
  check(a.role === "admin");
  const s = one(db, "SELECT * FROM shops WHERE id=?", text(f.shop));
  check(s);
  const owner = one(
    db,
    "SELECT id FROM accounts WHERE shop=? AND role='owner'",
    s.id,
  );
  if (f.op === "approve") {
    check(["pending", "approved"].includes(s.status));
    run(db, "UPDATE shops SET status='approved' WHERE id=?", s.id);
    return issue(db, owner.id);
  }
  if (f.op === "reopen") {
    check(s.status === "rejected");
    run(db, "UPDATE shops SET status='pending' WHERE id=?", s.id);
    run(db, "UPDATE accounts SET disabled=0 WHERE id=?", owner.id);
    return;
  }
  if (f.op === "reject") {
    check(["pending", "approved"].includes(s.status));
    run(db, "UPDATE shops SET status='rejected' WHERE id=?", s.id);
    run(db, "UPDATE accounts SET invite=NULL,disabled=1 WHERE id=?", owner.id);
    return;
  }
  check(s.status === "active");
  if (f.op === "suspend" || f.op === "resume") {
    run(
      db,
      "UPDATE shops SET blocked=? WHERE id=?",
      Number(f.op === "suspend"),
      s.id,
    );
    run(
      db,
      "DELETE FROM sessions WHERE account IN (SELECT id FROM accounts WHERE shop=?)",
      s.id,
    );
    return;
  }
  check(f.op === "payment" && !s.blocked && Object.hasOwn(plans, f.plan));
  const rawRef = text(f.reference, 80).toUpperCase();
  const presentation = one(db,"PRAGMA database_list").file.endsWith("/presentation.sqlite");
  const ref = presentation && !rawRef.startsWith("DEMO-") ? "DEMO-"+rawRef : rawRef,
    plan = plans[f.plan];
  check(
    !one(db, "SELECT reference FROM payments WHERE reference=?", ref),
    "Referência já registada.",
  );
  check(
    f.confirm === "yes" && cents(f.amount) === fee(f.plan),
    "Confirma o recebimento do valor exacto do plano.",
  );
  check(
    usage(db, s.id).products <= plan.products,
    "Existem demasiados produtos activos para este plano.",
  );
  check(
    !live(s) || s.plan === f.plan,
    "Para mudar de plano aguarda o fim do período pago.",
  );
  const now = Date.now(),
    until = nextMonth(Math.max(now, s.until_ms));
  run(
    db,
    "INSERT INTO payments VALUES(?,?,?,?,?,?,?)",
    ref,
    s.id,
    f.plan,
    fee(f.plan),
    now,
    until,
    a.id,
  );
  run(db, "UPDATE shops SET plan=?,until_ms=? WHERE id=?", f.plan, until, s.id);
}
export function mutate(db, token, f, photo = null) {
  return tx(db, () => {
    const a = session(db, token);
    check(a, "Sessão indisponível.");
    if (f.op === "metaSettings") {
      check(a.role === "owner" && live(a.store));
      const settings = parseMetaSettings(f);
      check(settings, "Indica um Pixel ID numérico válido e confirma a configuração.");
      check(pixelAvailable(db,a.shop,settings.pixel), "Pixel ID indisponível.");
      run(db, `INSERT INTO commercial_meta_settings(shop,pixel_id,enabled,updated) VALUES(?,?,?,?) ON CONFLICT(shop) DO UPDATE SET pixel_id=excluded.pixel_id,enabled=excluded.enabled,updated=excluded.updated`, a.shop, settings.pixel, settings.enabled, Date.now());
      recordAudit(db, "operation_metaSettings", a.id, a.shop, a.shop);
      return;
    }
    if (f.op === "productMetaSettings") {
      check(a.role === "owner" && live(a.store));
      const id=text(f.id);
      check(one(db,"SELECT id FROM products WHERE shop=? AND id=?",a.shop,id));
      const settings=parseProductMeta(f);
      check(settings,"Escolhe uma configuração de Pixel válida.");
      check(pixelAvailable(db,a.shop,settings.pixel),"Pixel ID indisponível.");
      if (settings.mode==="inherit") run(db,"DELETE FROM commercial_product_meta WHERE shop=? AND product=?",a.shop,id);
      else run(db,`INSERT INTO commercial_product_meta(shop,product,mode,pixel_id,updated) VALUES(?,?,?,?,?)
        ON CONFLICT(shop,product) DO UPDATE SET mode=excluded.mode,pixel_id=excluded.pixel_id,updated=excluded.updated`,a.shop,id,settings.mode,settings.pixel,Date.now());
      recordAudit(db,"operation_productMetaSettings",a.id,a.shop,id);
      return;
    }
    if (f.op==="storePreferences") {
      check(a.role==="owner" && live(a.store));
      check([undefined,"yes"].includes(f.orderAlert) && [undefined,"yes"].includes(f.stockAlert));
      const name=text(f.name), mobile=phone(f.phone);
      run(db,"UPDATE shops SET name=?,phone=? WHERE id=?",name,mobile,a.shop);
      run(db,`INSERT INTO commercial_store_preferences(shop,order_alert,stock_alert) VALUES(?,?,?)
        ON CONFLICT(shop) DO UPDATE SET order_alert=excluded.order_alert,stock_alert=excluded.stock_alert`,a.shop,f.orderAlert==="yes"?1:0,f.stockAlert==="yes"?1:0);
      recordAudit(db,"operation_storePreferences",a.id,a.shop,a.shop);
      return;
    }
    if (f.op==="duplicateProduct") {
      check(a.role==="owner" && live(a.store) && f.confirm==="yes");
      const source=one(db,"SELECT * FROM products WHERE shop=? AND id=?",a.shop,text(f.id));
      check(source && source.revision===integer(f.revision,1,1e9),"Actualiza o catálogo.");
      const id=random(), copyName=source.name.slice(0,92)+" (cópia)";
      const photo=one(db,"SELECT bytes,width,height FROM product_photos WHERE shop=? AND product=?",a.shop,source.id);
      const image=photo?"/fotografia/"+id:validProductImage(source.image)?source.image:"";
      run(db,"INSERT INTO products(id,shop,name,description,image,price,delivery,stock,active,extra) VALUES(?,?,?,?,?,?,?,0,0,NULL)",id,a.shop,copyName,source.description,image,source.price,source.delivery);
      if(photo)run(db,"INSERT INTO product_photos(product,shop,bytes,width,height) VALUES(?,?,?,?,?)",id,a.shop,photo.bytes,photo.width,photo.height);
      writeProductOptions(db,a.shop,id,{...productOptions(db,a.shop,source.id),headline:"",whatsapp:""});
      // Never copy a tracking destination to a new draft.
      run(db,"INSERT INTO commercial_product_meta(shop,product,mode,pixel_id,updated) VALUES(?,?,'off',NULL,?)",a.shop,id,Date.now());
      recordMovement(db,a.shop,id,"opening",0,a.id);
      recordAudit(db,"operation_duplicateProduct",a.id,a.shop,id);
      return;
    }
    if (f.op==="checkoutSettings") {
      check(a.role==="owner" && live(a.store));
      const id=text(f.id), p=one(db,"SELECT revision FROM products WHERE shop=? AND id=?",a.shop,id);
      check(p && p.revision===integer(f.revision,1,1e9),"Actualiza o produto antes de editar.");
      const opts=productOptions(db,a.shop,id);
      const optional=(v,max)=>v===undefined||v===""?"":text(v,max);
      writeProductOptions(db,a.shop,id,{...opts,headline:optional(f.headline,120),checkout_description:optional(f.checkoutDescription,500),whatsapp:f.whatsapp?phone(f.whatsapp):""});
      run(db,"UPDATE products SET revision=revision+1 WHERE shop=? AND id=?",a.shop,id);
      recordAudit(db,"operation_checkoutSettings",a.id,a.shop,id);
      return;
    }
    if(Object.hasOwn(deskViews,f.op)) return command(db,a,f,phone,admin);
    const operations = ["approve","reopen","reject","suspend","resume","payment",
      "reportReturn","receiveReturn","denyReturn","reportCount","approveCount","denyCount","revoke","pause","invite","reissue","stock","publish","enable","edit","assign","state"];
    check(operations.includes(f.op));
    // Select only the actual resource field for this operation; ignored input
    // fields must never be copied into audit logs.
    const target = a.role === "admin" ? f.shop :
      ["revoke","reissue"].includes(f.op) ? f.member :
      ["reportReturn","receiveReturn","denyReturn","reportCount","approveCount","denyCount","pause","stock","enable","edit","assign","state"].includes(f.op) ? f.id : a.shop;
    const resource = typeof target === "string" && /^[a-f0-9]{48}$/.test(target) ? target : a.shop || a.id;
    recordAudit(db, "operation_" + f.op, a.id, a.shop || resource, resource);
    if (a.role === "admin") return admin(db, a, f);
    const shop = a.shop,
      owner = a.role === "owner";
    if (f.op === "revoke") {
      check(owner);
      check(
        run(
          db,
          "UPDATE accounts SET disabled=1,invite=NULL WHERE shop=? AND id=? AND role!='owner'",
          shop,
          text(f.member),
        ).changes,
      );
      run(db, "DELETE FROM sessions WHERE account=?", f.member);
      run(
        db,
        "UPDATE orders SET courier=NULL WHERE shop=? AND courier=?",
        shop,
        f.member,
      );
      return;
    }
    if (f.op === "pause") {
      check(owner);
      check(
        run(
          db,
          "UPDATE products SET active=0,revision=revision+1 WHERE shop=? AND id=?",
          shop,
          text(f.id),
        ).changes,
      );
      return;
    }
    // Register physical returns separately from sales, refunds and stock.
    if (["reportReturn","receiveReturn","denyReturn"].includes(f.op)) {
      check(owner || a.role==="support");
      const id=text(f.id);
      check(one(db,"SELECT id FROM orders WHERE shop=? AND id=? AND state='Entregue'",shop,id));
      if(f.op==="reportReturn"){
        check(!one(db,"SELECT order_id FROM commercial_returns WHERE order_id=?",id),"Devolução já registada.");
        run(db,"INSERT INTO commercial_returns(order_id,shop,reporter,created) VALUES(?,?,?,?)",id,shop,a.id,Date.now());
      } else {
        check(owner);
        check(run(db,"UPDATE commercial_returns SET decision=?,decided=?,reviewer=? WHERE shop=? AND order_id=? AND decision IS NULL",
          f.op==="receiveReturn"?"received":"denied",Date.now(),a.id,shop,id).changes);
      }
      return;
    }
    // Existing orders remain operable on expiry; new sales, stock additions,
    // publishing and invitations remain blocked. Suspension still revokes access.
    check(live(a.store) || ["state", "assign"].includes(f.op), "Subscrição inactiva.");
    const plan = plans[a.store.plan];
    if (f.op === "invite") {
      check(owner && Object.hasOwn(roles, f.role) && f.role !== "owner");
      const email = address(f.email),
        id = random();
      check(
        !one(db, "SELECT id FROM accounts WHERE email=?", email),
        "Não foi possível convidar este endereço.",
      );
      run(
        db,
        "INSERT INTO accounts(id,email,role,shop) VALUES(?,?,?,?)",
        id,
        email,
        f.role,
        shop,
      );
      return issue(db, id);
    }
    if (f.op === "reissue") {
      check(
        owner &&
          one(
            db,
            "SELECT id FROM accounts WHERE id=? AND shop=? AND role!='owner'",
            text(f.member),
            shop,
          ),
      );
      return issue(db, f.member);
    }
    if (["reportCount","approveCount","denyCount"].includes(f.op)) {
      const id=text(f.id);
      const p=one(db,"SELECT stock FROM products WHERE shop=? AND id=?",shop,id);
      check(p);
      const movement=one(db,"SELECT coalesce(max(id),0) n FROM commercial_stock_movements WHERE shop=? AND product=?",shop,id).n;
      const pending=one(db,"SELECT * FROM commercial_counts WHERE shop=? AND product=? AND decision IS NULL",shop,id);
      if(f.op==="reportCount"){
        check(a.role==="stock" && !pending);
        const counted=integer(f.counted,0,999999);
        check(counted!==p.stock && String(p.stock)===f.expected,"Confirma o saldo actual e indica uma contagem diferente.");
        const count=run(db,"INSERT INTO commercial_counts(shop,product,reporter,expected,counted,movement,created) VALUES(?,?,?,?,?,?,?)",
          shop,id,a.id,p.stock,counted,movement,Date.now());
        if(f.reason)run(db,"INSERT INTO commercial_count_reasons(count_id,reason) VALUES(?,?)",count.lastInsertRowid,text(f.reason,240));
      } else {
        check(owner && pending && String(pending.id)===f.countId);
        const approve=f.op==="approveCount";
        if(approve){
          check(pending.movement===movement && pending.expected===p.stock &&
            one(db,"SELECT id FROM accounts WHERE id=? AND shop=? AND disabled=0 AND role='stock'",pending.reporter,shop),
            "Contagem desactualizada. Recuse e peça nova contagem.");
          run(db,"UPDATE products SET stock=?,revision=revision+1 WHERE shop=? AND id=?",pending.counted,shop,id);
        }
        run(db,"UPDATE commercial_counts SET decision=?,decided=?,reviewer=? WHERE id=?",approve?"approved":"denied",Date.now(),a.id,pending.id);
      }
      return;
    }
    if (f.op === "stock") {
      check(owner || a.role === "stock");
      check(
        run(
          db,
          "UPDATE products SET stock=stock+?,revision=revision+1 WHERE shop=? AND id=? AND stock+? BETWEEN 0 AND 999999",
          integer(f.units, 1, 999999),
          shop,
          text(f.id),
          Number(f.units),
        ).changes,
      );
      recordMovement(db, shop, f.id, "replenishment", Number(f.units), a.id);
      if (f.reason) run(db,"INSERT INTO commercial_stock_reasons(movement,reason) VALUES(?,?)",one(db,"SELECT max(id) AS id FROM commercial_stock_movements WHERE shop=? AND product=?",shop,f.id).id,text(f.reason,240));
      return;
    }
    if (["publish", "enable", "edit"].includes(f.op)) {
      check(owner);
      const active = usage(db, shop).products;
      if (f.op !== "edit")
        check(active < plan.products, "Limite de produtos activos atingido.");
      if (f.op === "enable") {
        check(
          run(
            db,
            "UPDATE products SET active=1,revision=revision+1 WHERE shop=? AND id=? AND active=0",
            shop,
            text(f.id),
          ).changes,
        );
        return;
      }
      const id = f.op === "edit" ? text(f.id) : random(),
        extra = f.extra || null;
      if (extra)
        check(
          plan.bump &&
            extra !== id &&
            one(
              db,
              "SELECT id FROM products WHERE shop=? AND id=? AND active=1",
              shop,
              extra,
            ),
          "Oferta adicional indisponível.",
        );
      check(
        !f.image || validProductImage(f.image),
        "Indica uma fotografia com endereço HTTPS.",
      );
      const previous = f.op === "edit" ? one(db,
        "SELECT image FROM products WHERE shop=? AND id=?", shop, id) : null;
      check(f.op !== "edit" || previous);
      const path = "/fotografia/" + id;
      check(!photo || (Buffer.isBuffer(photo.bytes) && photo.bytes.length > 0 &&
        photo.bytes.length <= 1048576 && Number.isInteger(photo.width) &&
        Number.isInteger(photo.height) && photo.width > 0 && photo.height > 0 &&
        photo.width <= 1600 && photo.height <= 1600 && f.removePhoto !== "yes"));
      const keep = !photo && !f.image && f.removePhoto !== "yes" &&
        previous?.image === path && !!one(db,
          "SELECT product FROM product_photos WHERE shop=? AND product=?", shop, id);
      const image = photo || keep ? path : f.removePhoto === "yes" ? "" : f.image || "";
      const values = [
        text(f.name),
        f.description ? text(f.description, 500) : "",
        image,
        cents(f.price, 1),
        cents(f.delivery),
        extra,
      ];
      if (f.op === "edit") {
        check(
          run(
            db,
            "UPDATE products SET name=?,description=?,image=?,price=?,delivery=?,extra=?,revision=revision+1 WHERE shop=? AND id=? AND revision=?",
            ...values,
            shop,
            id,
            integer(f.revision, 1, 1e9),
          ).changes,
          "Actualiza o catálogo antes de editar.",
        );
      } else
        run(
          db,
          "INSERT INTO products(name,description,image,price,delivery,extra,shop,id,stock,active) VALUES(?,?,?,?,?,?,?,?,?,1)",
          ...values,
          shop,
          id,
          integer(f.stock, 1, 999999),
        );
      const opts=productOptions(db,shop,id);
      const prior=f.priorPrice===undefined?opts.prior_price:f.priorPrice===""?null:cents(f.priorPrice,1);
      check(prior===null || prior>values[3],"O preço anterior deve ser superior ao preço actual.");
      const minimum=f.stockMin===undefined?opts.stock_min:integer(f.stockMin,0,999999);
      writeProductOptions(db,shop,id,{...opts,prior_price:prior,stock_min:minimum});
      if (f.op === "publish") recordMovement(db, shop, id, "opening", Number(f.stock), a.id);
      if (photo) run(db,
        "INSERT INTO product_photos(product,shop,bytes,width,height) VALUES(?,?,?,?,?) ON CONFLICT(product) DO UPDATE SET bytes=excluded.bytes,width=excluded.width,height=excluded.height",
        id, shop, photo.bytes, photo.width, photo.height);
      else if (!keep) run(db, "DELETE FROM product_photos WHERE shop=? AND product=?", shop, id);
      return;
    }
    const order = one(
      db,
      "SELECT * FROM orders WHERE id=? AND shop=?",
      text(f.id),
      shop,
    );
    check(order && !["Entregue", "Cancelado"].includes(order.state));
    if (f.op === "assign") {
      check(
        owner &&
          one(
            db,
            "SELECT id FROM accounts WHERE role='courier' AND disabled=0 AND secret IS NOT NULL AND shop=? AND id=?",
            shop,
            text(f.member),
          ),
      );
      run(
        db,
        "UPDATE orders SET courier=?, state='Em entrega' WHERE id=?",
        f.member,
        order.id,
      );
      return;
    }
    check(f.op === "state");
    const next = f.state;
    check(
      owner ||
        a.role === "support" ||
        (a.role === "courier" && order.courier === a.id && next === "Entregue"),
    );
    check(
      {
        Recebido: ["Confirmado", "Cancelado"],
        Confirmado: ["Em entrega", "Cancelado"],
        "Em entrega": ["Entregue", "Cancelado"],
      }[order.state]?.includes(next),
      "Mudança de estado inválida.",
    );
    if (next === "Cancelado") {
      for (const [id, qty] of [
        [order.product, order.qty],
        [order.extra, 1],
      ])
        if (id) {
          run(
            db,
            "UPDATE products SET stock=stock+? WHERE id=? AND shop=?",
            qty,
            id,
            shop,
          );
          recordMovement(db, shop, id, "cancellation", qty, a.id, order.id);
        }
    }
    run(db, "UPDATE orders SET state=? WHERE id=?", next, order.id);
  });
}
export function offer(db, id) {
  const p = one(
    db,
    "SELECT * FROM products WHERE id=? AND active=1 AND stock>0",
    id,
  );
  if (!p) return null;
  const s = one(db, "SELECT * FROM shops WHERE id=?", p.shop);
  if (!live(s) || usage(db, s.id).orders >= plans[s.plan].orders) return null;
  const bump =
    plans[s.plan].bump && p.extra
      ? one(
          db,
          "SELECT id,name,price,revision FROM products WHERE id=? AND shop=? AND active=1 AND stock>0",
          p.extra,
          p.shop,
        )
      : null;
  return { ...p, ...productOptions(db,p.shop,p.id), bump: bump ? { ...bump, prior_price:productOptions(db,p.shop,bump.id).prior_price } : null, storeName: s.name };
}
// HTTP boundary protection; not a substitute for a trusted ingress/IP limiter.
export function checkoutAttempt(db, f) {
  const id = text(f.id), mobile = phone(f.phone);
  check(/^[a-f0-9]{48}$/.test(id) && one(db, "SELECT id FROM products WHERE id=?", id));
  limit(db, "checkout-contact:" + id + ":" + mobile, 12, 600000);
  limit(db, "checkout-product:" + id, 300, 60000);
}
export function buy(db, f) {
  return tx(db, () => {
    const code = text(f.code),
      id = text(f.id);
    check(/^[a-f0-9]{48}$/.test(code));
    const contact = {
      name: text(f.name), phone: phone(f.phone),
      province: text(f.province), city: text(f.city),
      street: text(f.street, 250), qty: integer(f.qty, 1, 99),
    };
    const existing = one(
      db,
      "SELECT id,product,extra,name,phone,province,city,street,qty FROM orders WHERE code=?",
      code,
    );
    if (existing) {
      check(existing.product === id && existing.extra === (f.extra || null) &&
        Object.entries(contact).every(([key, value]) => existing[key] === value),
        "Esta tentativa já foi utilizada com outros dados.");
      return existing.id;
    }
    const p = offer(db, id);
    check(
      p && p.revision === Number(f.revision),
      "Oferta alterada ou indisponível. Actualiza a página.",
    );
    const qty = contact.qty;
    const extra = f.extra ? p.bump : null;
    if (f.extra)
      check(
        extra &&
          extra.id === f.extra &&
          extra.revision === Number(f.extraRevision),
        "Oferta adicional indisponível.",
      );
    for (const [key, n] of [
      [p.id, qty],
      [extra?.id, 1],
    ])
      if (key)
        check(
          run(
            db,
            "UPDATE products SET stock=stock-? WHERE id=? AND shop=? AND stock>=?",
            n,
            key,
            p.shop,
            n,
          ).changes,
          "Stock insuficiente.",
        );
    const ref = random();
    run(
      db,
      `INSERT INTO orders(id,shop,product,extra,code,name,phone,province,city,street,qty,amount,period,state,created,product_name,extra_name)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'Recebido',?,?,?)`,
      ref,
      p.shop,
      id,
      extra?.id || null,
      code,
      contact.name,
      contact.phone,
      contact.province,
      contact.city,
      contact.street,
      qty,
      p.price * qty + p.delivery + (extra?.price || 0),
      month(),
      Date.now(),
      p.name,
      extra?.name || null,
    );
    recordMovement(db, p.shop, p.id, "sale", -qty, null, ref);
    if (extra) recordMovement(db, p.shop, extra.id, "sale", -1, null, ref);
    recordAudit(db, "order_created", null, p.shop, ref);
    // Consent for one Pixel cannot be reused if the merchant changed the ID before submission.
    if(f.metaPixel && f.metaPixel===publicPixel(db,p.shop,process.env,p.id)) recordMetaOrder(db,p.shop,ref,f.metaConsent);
    return ref;
  });
}
