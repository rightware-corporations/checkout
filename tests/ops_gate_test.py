"""Local disposable fixtures for the release scripts; not a deployed ORDERX smoke."""
import contextlib
import http.server
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import threading
import unittest

ROOT = Path(__file__).resolve().parents[1]
SMOKE = ROOT / 'deploy/smoke.sh'
SNAPSHOT = ROOT / 'docs/entrega/snapshot.py'

class SmokeTests(unittest.TestCase):
    def run_smoke(self, defect=None):
        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_GET(self):
                path = self.path
                body = b'ORDERX'
                headers = {'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY'}
                if path in ('/', '/gestao', '/colaborador'):
                    status = 200
                    if defect == 'demo' and path == '/':
                        body = b'ENC-1001'
                elif '/exportar' in path:
                    status = 401
                    headers['Cache-Control'] = 'private, no-store'
                    if defect == 'csv_public' and '/stock/' in path:
                        status = 200
                    if defect == 'csv_cache' and '/relatorios/' in path:
                        headers['Cache-Control'] = 'public, max-age=60'
                    if defect == 'csv_attachment' and '/encomendas/' in path:
                        headers['Content-Disposition'] = 'attachment; filename=orders.csv'
                elif path.startswith('/gestao/') and path != '/gestao/revisao':
                    status = 307
                    headers['Location'] = '/gestao'
                    if defect == 'private' and path == '/gestao/instancia':
                        status = 200
                else:
                    status = 404
                    if defect == 'review' and path == '/manus-routes.json':
                        status = 200
                self.send_response(status)
                for key, value in headers.items():
                    self.send_header(key, value)
                self.end_headers()
                self.wfile.write(body)
        with http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                env = dict(os.environ, NO_PROXY='127.0.0.1', no_proxy='127.0.0.1')
                return subprocess.run(['sh', str(SMOKE), f'http://127.0.0.1:{server.server_port}'], capture_output=True, text=True, timeout=30, env=env)
            finally:
                server.shutdown()
                thread.join()
    def test_expected_responses(self):
        result = self.run_smoke()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('SMOKE S1/S2 PARTIAL PASS', result.stdout)
        self.assertIn('NOT_RUN TLS', result.stdout)
    def test_rejects_exposure_and_incorrect_headers(self):
        for defect in ('csv_public', 'csv_cache', 'csv_attachment', 'private', 'review', 'demo'):
            with self.subTest(defect=defect):
                result = self.run_smoke(defect)
                self.assertNotEqual(result.returncode, 0, result.stdout)
                self.assertIn('SMOKE FAIL', result.stdout)

class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.source = Path(self.temp.name) / 'source.sqlite'
        self.target = Path(self.temp.name) / 'target.sqlite'
        self.db = sqlite3.connect(self.source)
        self.addCleanup(self.db.close)
        self.db.executescript('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE orders(ref TEXT PRIMARY KEY); CREATE TABLE lines(ref TEXT REFERENCES orders(ref)); INSERT INTO orders VALUES (\'QA-1\'); INSERT INTO lines VALUES (\'QA-1\');')
    def snapshot(self):
        return subprocess.run(['python3', str(SNAPSHOT), str(self.source), str(self.target)], capture_output=True, text=True, timeout=10)
    def test_snapshot_includes_committed_wal_and_excludes_uncommitted(self):
        self.db.execute("INSERT INTO orders VALUES ('QA-uncommitted')")
        result = self.snapshot()
        self.assertEqual(result.returncode, 0, result.stderr)
        with contextlib.closing(sqlite3.connect(self.target)) as restored:
            self.assertEqual(restored.execute('SELECT ref FROM orders').fetchall(), [('QA-1',)])
            self.assertEqual(restored.execute('PRAGMA integrity_check').fetchall(), [('ok',)])
            self.assertEqual(restored.execute('PRAGMA foreign_key_check').fetchall(), [])
        self.assertEqual(self.target.stat().st_mode & 0o777, 0o600)
        self.db.rollback()
    def test_refuses_overwrite(self):
        self.target.write_bytes(b'preserve')
        self.assertNotEqual(self.snapshot().returncode, 0)
        self.assertEqual(self.target.read_bytes(), b'preserve')
    def test_rejects_orphan_and_removes_failed_snapshot(self):
        self.db.execute('PRAGMA foreign_keys=OFF')
        self.db.execute("INSERT INTO lines VALUES ('missing')")
        self.db.commit()
        self.assertNotEqual(self.snapshot().returncode, 0)
        self.assertFalse(self.target.exists())
        self.assertTrue(self.source.exists())

if __name__ == '__main__':
    unittest.main(verbosity=2)
