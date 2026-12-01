import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { queuePage, attendanceRows } from '../src/backend/team/queue-page.mjs';

function fixture(t) {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  db.exec(`CREATE TABLE orders(ref TEXT PRIMARY KEY,slug TEXT,qty INTEGER,state TEXT,created TEXT);
    CREATE TABLE links(slug TEXT PRIMARY KEY,title TEXT);
    CREATE TABLE attendance_events(id INTEGER PRIMARY KEY,ref TEXT,state TEXT,assignee TEXT);
    INSERT INTO links VALUES ('s','QA');`);
  const add = db.prepare("INSERT INTO orders VALUES (?,'s',1,?,'2026-12-01')");
  const event = db.prepare('INSERT INTO attendance_events(ref,state,assignee) VALUES (?,?,?)');
  for (let i=0;i<205;i++) {
    const ref=String(i).padStart(3,'0'); add.run(ref,'Recebida');
    if(i<203)event.run(ref,'claimed','other.qa');
    if(i===203)event.run(ref,'claimed','mine.qa');
  }
  add.run('terminal','Entregue'); event.run('terminal','reviewed','mine.qa');
  add.run('untracked-terminal','Entregue');
  return db;
}
test('Attendance prioritizes my claim and free work, and every open order remains reachable', t => {
  const db=fixture(t), opts={owner:false,username:'mine.qa'};
  const p1=attendanceRows(db,{...opts,page:1}),p2=attendanceRows(db,{...opts,page:'2'}),p3=attendanceRows(db,{...opts,page:3});
  assert.deepEqual(p1.rows.slice(0,2).map(r=>r.ref),['203','204']);
  assert.deepEqual([p1.count,p1.pages,p1.rows.length,p2.rows.length,p3.rows.length],[205,3,100,100,5]);
  assert.equal(new Set([...p1.rows,...p2.rows,...p3.rows].map(r=>r.ref)).size,205);
  assert.ok(![...p1.rows,...p2.rows,...p3.rows].some(r=>r.ref==='terminal'));
  assert.equal(db.isTransaction,false);
});
test('Owner keeps historical tracked terminal orders and all active tasks',t=>{
  const db=fixture(t), p=attendanceRows(db,{owner:true,page:999});
  assert.equal(p.count,206);assert.equal(p.page,3);assert.equal(p.rows.at(-1).ref,'terminal');
  assert.ok(!p.rows.some(r=>r.ref==='untracked-terminal'));
});
test('Pagination clamps invalid and out of range pages and preserves parameter filters',t=>{
  const db=fixture(t), sql='SELECT ref FROM orders WHERE state=? ORDER BY ref';
  for(const invalid of [undefined,null,-1,'-1','1e2','1.5',['2'],'999999999999999999999999'])assert.equal(queuePage(db,sql,['Recebida'],invalid).page,1);
  assert.equal(queuePage(db,sql,['Recebida'],'999').page,3);
  assert.deepEqual(queuePage(db,sql,['missing'],2),{rows:[],count:0,pages:1,page:1});
  db.exec('BEGIN');assert.equal(queuePage(db,sql,['Recebida'],2).page,2);assert.equal(db.isTransaction,true);db.exec('ROLLBACK');
});
