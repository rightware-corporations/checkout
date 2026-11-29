import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { commercialTotals, orderReport, parseFilters, reportOptions } from "../src/backend/reporting/orders.mjs";
import { ordersCsv } from "../src/backend/reporting/csv.mjs";

test("fila, contadores e exportação usam pedidos persistidos e o dia de Maputo", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders(ref,name,phone,slug,qty,total,state,province,city,created);
      CREATE TABLE links(slug,title);
      CREATE TABLE product_links(slug,product_id);
      CREATE TABLE products(id,name);
      INSERT INTO products VALUES ('p','Produto renomeado'),('q','Outro');
      INSERT INTO links VALUES ('a','Oferta A'),('b','Oferta B'),('c','Outro');
      INSERT INTO product_links VALUES ('a','p'),('b','p'),('c','q');
    `);
    assert.deepEqual({...commercialTotals(db)}, {total:0,novas:0,ordered:0,cancelled:0,delivered:0});
    const insert = db.prepare("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?)");
    const add = (ref,slug,total,state,date,province="Maputo") =>
      insert.run(ref,"Cliente 100%","000000000",slug,1,total,state,province,"Cidade",date);
    add("A","a",1000,"Recebida","2026-11-28 21:59:59");
    add("B","a",209800,"Entregue","2026-11-28 22:00:00");
    add("C","b",2500,"Cancelada","2026-11-29 21:59:59");
    add("D","b",500,"Entregue","2026-11-29 22:00:00");
    add("E","c",100,"Entregue","2026-11-29 11:00:00","Gaza");
    const filters = {q:"100%",produto:"p",provincia:"Maputo",de:"2026-11-29",ate:"2026-11-29"};
    const report = orderReport(db,filters,1);
    assert.deepEqual(report.rows.map(r=>r.ref),["C","B"]);
    assert.equal(report.rows[1].localTime,"2026-11-29 00:00:00");
    assert.deepEqual(Array.from(orderReport(db,{...filters,estado:"Entregue"}),r=>r.ref),["B"]);
    assert.equal(orderReport(db,{q:"' OR 1=1 --"},1).count,0);
    assert.equal(reportOptions(db).products.length,2);
    assert.deepEqual({...commercialTotals(db)}, {total:5,novas:1,ordered:213900,cancelled:2500,delivered:210400});
    for(let i=0;i<51;i++) add("N"+i,"a",100,"Recebida","2026-11-30 10:00:00");
    assert.equal(orderReport(db,{},1).rows.length,50);
    assert.equal(orderReport(db,{},2).rows.length,6);
    assert.equal(Array.from(orderReport(db,{})).length,56);
  } finally { db.close(); }
});

test("datas e parâmetros repetidos não alargam a selecção", () => {
  assert.ok(parseFilters({de:"2026-02-30"}).error);
  assert.ok(parseFilters({de:"2026-12-01",ate:"2026-11-01"}).error);
  assert.ok(parseFilters({estado:["Recebida","Entregue"]}).error);
  assert.deepEqual(parseFilters({q:"  A  ",estado:""}),{filters:{q:"A"}});
});

test("CSV neutraliza fórmulas, isola delimitadores e conserva montantes", () => {
  const r={ref:"A",total:209800,name:'  \t＝1+1',title:'Oferta";teste',phone:"+258000",city:"A\r\nB"};
  const csv=ordersCsv([r]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"Texto: '));
  assert.ok(csv.includes('"Texto: +258000"'));
  assert.ok(csv.includes('"Oferta"";teste"'));
  assert.ok(csv.includes('"2098,00"'));
  assert.ok(csv.includes('"A  B"'));
  assert.equal(csv.trimEnd().split("\r\n").length,2);
});
