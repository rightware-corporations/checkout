import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fullReport } from '../src/backend/reporting/analytics.mjs';
import { reportCsv, CSV_SECTIONS } from '../src/backend/reporting/analytics-csv.mjs';
import { csvCell } from '../src/backend/reporting/csv.mjs';

function fixture(t, optional = true) {
  const conn = new DatabaseSync(':memory:');
  t.after(() => conn.close());
  conn.exec(`CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT,name TEXT,phone TEXT,province TEXT,city TEXT,qty INTEGER,total INTEGER,state TEXT,created TEXT);
    CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT);
    CREATE TABLE products(id TEXT PRIMARY KEY,name TEXT);
    CREATE TABLE product_links(slug TEXT PRIMARY KEY,product_id TEXT);
    INSERT INTO links VALUES ('a','Creme'),('b','Sabão');
    INSERT INTO products VALUES ('p','=Produto'),('q','Sabão');
    INSERT INTO product_links VALUES ('a','p'),('b','q');
    INSERT INTO orders VALUES ('1','a','A','841234567','Maputo','Maputo',2,209800,'Entregue','2026-11-30 22:00:00'),('2','a','B','841234568','Gaza','Xai-Xai',1,109900,'Cancelada','2026-11-30 21:59:59'),('3','b','C','841234569','Maputo','Matola',1,70000,'Entregue','2026-12-01 09:00:00'),('4','b','D','841234570','Sofala','Beira',1,100,'Recebida','2026-12-02 09:00:00');`);
  if (optional) conn.exec(`CREATE TABLE collection_events(id INTEGER PRIMARY KEY,ref TEXT,status TEXT,declared INTEGER);
    INSERT INTO collection_events VALUES (1,'1','settled',209800),(2,'3','divergence',60000);
    CREATE TABLE stock_reservations(ref TEXT PRIMARY KEY,state TEXT,qty INTEGER);
    INSERT INTO stock_reservations VALUES ('1','consumed',2),('2','released',1);
    CREATE TABLE stock_custody_events(ref TEXT,event TEXT,created TEXT);
    INSERT INTO stock_custody_events VALUES ('1','dispatch','2026-12-01 10:00:00'),('1','deliver','2026-12-01 11:00:00'),('2','cancel','2026-12-01 12:00:00');
    CREATE TABLE inventory_movements(id INTEGER PRIMARY KEY,product_id TEXT,kind TEXT,delta INTEGER,balance INTEGER,reason TEXT,created TEXT);
    INSERT INTO inventory_movements VALUES (1,'p','opening',10,10,'QA','2026-11-30 21:59:59'),(2,'p','adjustment',-2,8,'QA','2026-12-01 11:00:00');`);
  return conn;
}
// Original eager implementation, kept as a test oracle for exact CSV bytes.
function eagerCsv(conn, filters, agrupar, section) {
  const mt = cents => (cents / 100).toFixed(2).replace('.', ',');
  const amountCols = ['Encomendas','Unidades','Encomendado (MT)','Cancelado (MT)','Entregue (MT)'];
  const amounts = r => [r.orders,r.units,mt(r.ordered),mt(r.cancelled),mt(r.delivered)];
  const r = fullReport(conn,filters,agrupar);
  const rows = {
    resumo: [['Indicador','Valor'],['Encomendas',r.summary.orders],['Encomendado (MT)',mt(r.summary.ordered)],['Cancelado (MT)',mt(r.summary.cancelled)],['Entregue (MT)',mt(r.summary.delivered)],['Entregue e conciliado (MT)',mt(r.summary.settled)],['Entregue por conciliar (MT)',mt(r.summary.unreconciled)],['Declarado em conferência (MT)',mt(r.summary.declared)],['Encomendas com divergência',r.summary.divergenceOrders]],
    periodo: [['Período',...amountCols],...r.timeline.map(x=>[x.period,...amounts(x)])],
    produtos: [['Produto','Links',...amountCols],...r.products.map(x=>[x.name,x.links,...amounts(x)])],
    provincias: [['Província','Cidades',...amountCols],...r.provinces.map(x=>[x.province,x.cities,...amounts(x)])],
    entregas: [['Indicador','Valor'],...Object.entries(r.deliveries.stages).map(([k,v])=>['Etapa: '+k,v]),...Object.entries(r.deliveries.events).map(([k,v])=>['Evento de custódia: '+k,v])],
    inventario: [['Produto','Saldo inicial registado','Entradas','Saídas','Movimentos','Saldo actual'],...r.inventory.products.map(x=>[x.name,x.opening,x.entries,x.exits,x.movements,x.balance])],
  }[section];
  return '\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n';
}
function traced(conn) {
  const queries=[];
  return {queries, get isTransaction(){return conn.isTransaction;},exec(sql){return conn.exec(sql);},prepare(sql){queries.push(sql);return conn.prepare(sql);}};
}
for (const optional of [true,false]) test('all six exports byte-identical across periods and groupings; optional tables='+optional,t=>{
  const conn=fixture(t,optional);
  for(const filters of [{},{de:'2026-12-01',ate:'2026-12-01'},{de:'2027-01-01'}]) for(const group of ['dia','semana','mes']) for(const section of CSV_SECTIONS) {
    assert.equal(reportCsv(conn,filters,group,section),eagerCsv(conn,filters,group,section));
    assert.equal(conn.isTransaction,false);
  }
});
test('only requested section executes SQL; all sections use fewer prepares than eager path',t=>{
  const conn=fixture(t);
  const before=traced(conn); eagerCsv(before,{},'mes','resumo');
  const counts={};
  for(const section of CSV_SECTIONS){
    const c=traced(conn); reportCsv(c,{},'mes',section); counts[section]=c.queries.length;
    assert.ok(c.queries.length<before.queries.length);
    if(['periodo','produtos','provincias'].includes(section)) assert.equal(c.queries.length,1);
    if(section!=='resumo') assert.ok(!c.queries.some(q=>q.includes('collection_events')));
    if(section!=='inventario') assert.ok(!c.queries.some(q=>q.includes('inventory_movements')));
    if(section!=='entregas') assert.ok(!c.queries.some(q=>q.includes('stock_custody_events')));
  }
  console.log('PREPARES eager='+before.queries.length+' selective='+JSON.stringify(counts));
});
test('invalid section fails before database reads; inherited transaction remains open',t=>{
  const conn=fixture(t); const c=traced(conn);
  for(const bad of ['unknown','__proto__',undefined]) assert.throws(()=>reportCsv(c,{},'mes',bad),RangeError);
  assert.equal(c.queries.length,0);
  conn.exec('BEGIN'); reportCsv(conn,{},'mes','entregas'); assert.equal(conn.isTransaction,true); conn.exec('ROLLBACK');
});
test('read failure rolls back owned snapshot',t=>{
  const conn=fixture(t); conn.exec('DROP TABLE orders');
  assert.throws(()=>reportCsv(conn,{},'mes','resumo')); assert.equal(conn.isTransaction,false);
});
