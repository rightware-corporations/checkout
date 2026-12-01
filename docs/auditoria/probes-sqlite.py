"""SQLite micro-probes of query semantics observed in baseline e0c2ba9.
No production data, no Next runtime, no claim of integrated application tests.
"""
import sqlite3
import tempfile
from pathlib import Path

# attendance.mjs: prioritized queue LIMIT 100 can exclude all unclaimed work.
with sqlite3.connect(':memory:') as db:
    db.executescript('''CREATE TABLE orders(ref TEXT,slug TEXT,qty INTEGER,state TEXT,created TEXT);
      CREATE TABLE links(slug TEXT,title TEXT);
      CREATE TABLE attendance_events(id INTEGER PRIMARY KEY,ref TEXT,state TEXT,assignee TEXT);
      INSERT INTO links VALUES ('s','QA');''')
    db.executemany('INSERT INTO orders VALUES (?,\'s\',1,\'Recebida\',\'2026-12-01\')', [(f'QA-{i:03}',) for i in range(101)])
    db.executemany("INSERT INTO attendance_events(ref,state,assignee) VALUES (?,'claimed','other.qa')", [(f'QA-{i:03}',) for i in range(100)])
    rows = db.execute('''SELECT o.ref,l.title,o.qty,o.state AS order_state,COALESCE(e.id,0) AS revision,
      COALESCE(e.state,'open') AS state,e.assignee FROM orders o JOIN links l USING(slug)
      LEFT JOIN attendance_events e ON e.id=(SELECT id FROM attendance_events WHERE ref=o.ref ORDER BY id DESC LIMIT 1)
      WHERE o.state IN ('Recebida','Em processamento') OR (?=1 AND e.id IS NOT NULL)
      ORDER BY CASE WHEN o.state NOT IN ('Recebida','Em processamento') THEN 4 WHEN e.state='needs_owner' THEN 0 WHEN e.state='claimed' THEN 1 WHEN e.state IS NULL OR e.state='open' THEN 2 ELSE 3 END,o.created,o.ref LIMIT 100''', (0,)).fetchall()
    assert len(rows) == 100 and all(r[5] == 'claimed' for r in rows)
    assert db.execute('SELECT count(*) FROM orders').fetchone()[0] == 101
    print('A03: 100 claimed entries hide the remaining open order: reproduced query behaviour')

# board.mjs: default 10000 limit on movementsLog, with no sentinel row.
with sqlite3.connect(':memory:') as db:
    db.executescript('''CREATE TABLE products(id TEXT,name TEXT);
      CREATE TABLE inventory_movements(id INTEGER PRIMARY KEY,product_id TEXT,kind TEXT,delta INTEGER,balance INTEGER,reason TEXT,created TEXT);
      INSERT INTO products VALUES ('p','QA');''')
    db.executemany("INSERT INTO inventory_movements VALUES (?,'p','adjustment',1,?,'QA','2026-12-01 00:00:00')", [(i,i) for i in range(1,10002)])
    rows = db.execute("SELECT m.id,p.name,m.kind,m.delta,m.balance,m.reason,datetime(m.created,'+2 hours') AS localTime FROM inventory_movements m JOIN products p ON p.id=m.product_id ORDER BY m.id DESC LIMIT ?", (10000,)).fetchall()
    assert len(rows) == 10000 and rows[-1][0] == 2
    print('A02: global movements query omitted one of 10001 records: reproduced query behaviour')

# analytics.mjs + collectionFor: interleaving allowed without read snapshot.
with tempfile.TemporaryDirectory() as d:
    path = Path(d) / 'qa.sqlite'
    a = sqlite3.connect(path, isolation_level=None)
    b = sqlite3.connect(path, isolation_level=None)
    try:
        a.execute('PRAGMA journal_mode=WAL')
        a.execute('CREATE TABLE orders(ref TEXT PRIMARY KEY,total INTEGER,state TEXT)')
        a.execute("INSERT INTO orders VALUES ('QA',10000,'Entregue')")
        refs = a.execute("SELECT o.ref FROM orders o WHERE o.state='Entregue'").fetchall()
        b.execute("UPDATE orders SET state='Recebida' WHERE ref='QA'")
        state = a.execute('SELECT total,state FROM orders WHERE ref=?', refs[0]).fetchone()
        assert state[1] != 'Entregue'  # collectionFor would return null, caller dereferences c.received
        b.execute("UPDATE orders SET state='Entregue' WHERE ref='QA'")
        a.execute('BEGIN')
        refs = a.execute("SELECT o.ref FROM orders o WHERE o.state='Entregue'").fetchall()
        b.execute("UPDATE orders SET state='Recebida' WHERE ref='QA'")
        assert a.execute('SELECT total,state FROM orders WHERE ref=?',refs[0]).fetchone()[1] == 'Entregue'
        a.execute('COMMIT')
        print('A04: two WAL connections see different order states without snapshot; read transaction preserves snapshot')
    finally:
        a.close()
        b.close()
