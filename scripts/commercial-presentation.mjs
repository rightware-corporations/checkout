// Explicit one-time presentation seed, never for production or existing databases.
import { existsSync, linkSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { openStore, provision, register, activate, login, logout, mutate, one } from "../src/backend/commercial/core.mjs";

process.umask(0o077);
const env=process.env;
function verify(ok) { if (!ok) throw Error("Invalid presentation bootstrap configuration"); }
async function main() {
  const path=env.ORDERX_COMMERCIAL_DB, volume=env.ORDERX_VOLUME;
  const adminPassword=env.ORDERX_PRESENTATION_ADMIN_PASSWORD;
  const ownerPassword=env.ORDERX_PRESENTATION_OWNER_PASSWORD;
  verify(env.ORDERX_PRESENTATION_SEED==="1" && env.ORDERX_COMMERCIAL==="1" &&
    !env.VERCEL && env.ORDERX_DEMO!=="1" && env.ORDERX_VERCEL_PREVIEW_ONLY!=="1");
  verify(isAbsolute(path||"") && isAbsolute(volume||"") && basename(path)==="presentation.sqlite");
  verify(realpathSync(dirname(path))===realpathSync(volume));
  verify(!existsSync(path) && !existsSync(path+"-wal") && !existsSync(path+"-shm") && !existsSync(path+"-journal"));
  verify([adminPassword,ownerPassword].every(p=>typeof p==="string" && p.length>=20 && p.length<=128) &&
    adminPassword!==ownerPassword);
  const temp=mkdtempSync(join(volume,".orderx-presentation-"));
  const staged=join(temp,"seed.sqlite");
  let db;
  try {
    db=openStore(staged,true);
    const adminEmail="admin@orderx.example.test", ownerEmail="loja@orderx.example.test";
    await provision(db,adminEmail,adminPassword);
    const admin=(await login(db,{email:adminEmail,password:adminPassword})).token;
    register(db,{name:"Loja Demonstração — FICTÍCIA",email:ownerEmail,phone:"840000000",plan:"premium"});
    const shop=one(db,"SELECT shop FROM accounts WHERE email=?",ownerEmail).shop;
    const code=mutate(db,admin,{op:"approve",shop});
    await activate(db,{email:ownerEmail,password:ownerPassword,code});
    mutate(db,admin,{op:"payment",shop,plan:"premium",amount:"697",reference:"DEMO-SEM-PAGAMENTO-REAL",confirm:"yes"});
    const owner=(await login(db,{email:ownerEmail,password:ownerPassword})).token;
    mutate(db,owner,{op:"publish",name:"Produto de demonstração",description:"Exemplo fictício para apresentação",price:"500",delivery:"50",stock:"20"});
    logout(db,owner);logout(db,admin);
    verify(one(db,"PRAGMA quick_check").quick_check==="ok" && !one(db,"PRAGMA foreign_key_check"));
    db.exec("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE;");
    db.close();db=null;
    // Publish the completed file without replacing an existing target.
    linkSync(staged,path);
    console.log("ORDERX presentation database initialized (fictional records only).");
  } finally {
    if(db)db.close();
    rmSync(temp,{recursive:true,force:true});
  }
}
try {await main();} catch {console.error("ORDERX presentation bootstrap refused or failed; inspect configuration privately.");process.exitCode=1;}
