import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openInitializedDatabase } from '../src/backend/persistence/open-initialized.mjs';
import { csvCell, serializeCsv, ordersCsv } from '../src/backend/reporting/csv.mjs';

function databasePath(t) {
  const dir = mkdtempSync(join(tmpdir(),'orderx-cleanup-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  return join(dir,'test.sqlite');
}
test('successful initialization returns a live connection',t=>{
  const conn=openInitializedDatabase(databasePath(t),db=>db.exec('CREATE TABLE sample(id INTEGER PRIMARY KEY); INSERT INTO sample VALUES(1)'));
  try { assert.equal(conn.prepare('SELECT id FROM sample').get().id,1); } finally { conn.close(); }
});
test('initial SQL failure closes connection and allows retry',t=>{
  const path=databasePath(t); let failed;
  assert.throws(()=>openInitializedDatabase(path,db=>{failed=db;db.exec('INVALID SQL');}));
  assert.throws(()=>failed.prepare('SELECT 1'));
  const retry=openInitializedDatabase(path,db=>db.exec('CREATE TABLE sample(id INTEGER PRIMARY KEY)'));
  retry.close();
});
test('later initialization failure preserves original error and closes connection',t=>{
  const path=databasePath(t); let failed; const error=new Error('migration failure');
  assert.throws(()=>openInitializedDatabase(path,db=>{failed=db;db.exec('CREATE TABLE sample(id INTEGER PRIMARY KEY)');throw error;}),e=>e===error);
  assert.throws(()=>failed.prepare('SELECT 1'));
  const retry=openInitializedDatabase(path,db=>db.exec('CREATE TABLE IF NOT EXISTS sample(id INTEGER PRIMARY KEY)'));
  try { assert.equal(retry.prepare('SELECT COUNT(*) AS n FROM sample').get().n,0); } finally { retry.close(); }
});
test('shared serializer preserves bytes and formula protection',()=>{
  const rows=[['Produto','Variação','Motivo'],['Creme',-5,'=1+1'],['A"B',0,'Olá; mundo'],[null,2,'+258841234567']];
  const old='\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n')+'\r\n';
  assert.equal(serializeCsv(rows),old);
  assert.ok(old.includes('"-5";"Texto: =1+1"'));
  assert.equal(serializeCsv([]),'\uFEFF\r\n');
});
test('one-shot iterable consumed once and order layout preserved',()=>{
  let reads=0;
  function* rows(){reads++;yield {ref:'ENC-1',name:'=1',phone:'+258841234567',title:'Produto',qty:2,total:209800,province:'Maputo',city:'Maputo',state:'Recebida',localTime:'2026-12-01'};}
  const expected='\uFEFF"Referência";"Cliente";"Telefone";"Produto";"Quantidade";"Total (MT)";"Província";"Cidade";"Estado";"Data (Maputo)"\r\n"ENC-1";"Texto: =1";"Texto: +258841234567";"Produto";"2";"2098,00";"Maputo";"Maputo";"Recebida";"2026-12-01"\r\n';
  assert.equal(ordersCsv(rows()),expected);assert.equal(reads,1);
});
