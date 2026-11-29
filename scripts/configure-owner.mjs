import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { ensureIdentity,configureOwner } from '../src/backend/identity/repository.mjs';
const path=process.env.CHECKOUT_DB;
const mode=process.argv[2];
if(!path||!isAbsolute(path)||!existsSync(path)||!['create','rotate'].includes(mode)){
  console.error('Use an existing absolute CHECKOUT_DB and mode create or rotate.');process.exit(2);
}
const db=new DatabaseSync(path);
try{
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='sessions'").get())throw Error('Initialize ORDERX database first.');
  ensureIdentity(db);
  const result=configureOwner(db,{username:process.env.ORDERX_OWNER_USERNAME,password:process.env.ORDERX_OWNER_PASSWORD,rotate:mode==='rotate'});
  console.log('Owner configuration: '+result);if(result!=='ok')process.exitCode=1;
}finally{db.close();}
