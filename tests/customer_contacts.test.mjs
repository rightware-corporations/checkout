import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { listCustomerContacts, customerHistory } from "../src/backend/reporting/customers.mjs";

test("contacts retain distinct identities, ambiguous numbers and incomplete legacy orders", () => {
  const db=new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE orders(ref PRIMARY KEY,name,phone,created,slug,qty,total,state); CREATE TABLE links(slug PRIMARY KEY,title); INSERT INTO links VALUES ('a','Oferta')");
    const add=db.prepare("INSERT INTO orders VALUES (?,?,?,'2026-11-29','a',2,209800,'Entregue')");
    for(const row of [
      ["A","Ana","84 000-0000"],["B","Ana","+258840000000"],["C","Outra","258840000000"],
      ["D","Ana","840000001"],["E","Ana","+999840000000"],["F","Ana","+999840000000"],
      ["G","","840000002"],["H","","840000002"]
    ]) add.run(...row);
    const contacts=listCustomerContacts(db);
    assert.equal(contacts.length,7);
    assert.equal(contacts.find(c=>c.ref==="B").count,2);
    const history=ref=>customerHistory(db,ref);
    assert.deepEqual(history("A").map(o=>o.ref),["B","A"]);
    assert.equal(history("A")[0].ambiguous,1);
    for(const ref of ["C","D","E","F","G","H"]) assert.deepEqual(history(ref).map(o=>o.ref),[ref]);
    assert.equal(history("E")[0].incomplete,1);
    assert.deepEqual(history("missing"),[]);
  } finally {db.close();}
});
