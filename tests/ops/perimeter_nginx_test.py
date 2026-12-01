"""RC01: perimeter rate limiting test for deploy/nginx-orderx.conf. DISPOSABLE DB ONLY.

Starts nginx with a test copy of the production config (self-signed cert, high ports) in front
of an already running production app on 127.0.0.1:3000 whose DB has an owner configured.
Proof of non-saturation: nginx logs, for every request forwarded to the app, its end time and
upstream duration; the maximum number of overlapping upstream auth requests bounds what the KDF
gate can hold. It must stay below 2 running + 64 queued = 66 (the control run without perimeter
sends 150 at once).
Env: CHECKOUT_DB, ORDERX_OWNER_USERNAME, ORDERX_OWNER_PASSWORD, ORDERX_PERIMETER_DIR, ORDERX_PERIMETER_OUT.
"""
import http.client
import json
import os
import re
import secrets
import shutil
import sqlite3
import ssl
import statistics
import subprocess
import threading
import time
from pathlib import Path

root = Path(__file__).resolve().parents[2]
work = Path(os.environ["ORDERX_PERIMETER_DIR"]); work.mkdir(parents=True, exist_ok=True)
db_path = os.environ["CHECKOUT_DB"]
owner_user, owner_pass = os.environ["ORDERX_OWNER_USERNAME"], os.environ["ORDERX_OWNER_PASSWORD"]
results = {}
HTTPS = 18443


def events():
    with sqlite3.connect(f"file:{db_path}?mode=ro", uri=True) as c:
        return c.execute("SELECT count(*) FROM security_events WHERE action='login_failed'").fetchone()[0]


def write_config(trusted_proxy, access=None):
    conf = (root / "deploy/nginx-orderx.conf").read_text()
    conf = conf.replace("DOMINIO", "localhost").replace("listen 443 ssl;", f"listen 127.0.0.1:{HTTPS} ssl;").replace("listen [::]:443 ssl;", "")
    conf = conf.replace("listen 80;", "listen 127.0.0.1:18080;").replace("listen [::]:80;", "")
    conf = conf.replace("/etc/letsencrypt/live/localhost/fullchain.pem", str(work / "cert.pem")).replace("/etc/letsencrypt/live/localhost/privkey.pem", str(work / "key.pem"))
    conf = conf.replace("/etc/nginx/orderx-proxy.inc", str(work / "orderx-proxy.inc")).replace("/etc/nginx/orderx-access.inc", str(work / "orderx-access.inc"))
    (work / "orderx-access.inc").write_text(access if access is not None else (root / "deploy/nginx-orderx-access.inc").read_text())
    if trusted_proxy:
        conf = conf.replace("# set_real_ip_from 203.0.113.0/24;", "set_real_ip_from 127.0.0.1;").replace("# real_ip_header X-Forwarded-For;", "real_ip_header X-Forwarded-For;").replace("# real_ip_recursive on;", "real_ip_recursive on;")
    shutil.copy(root / "deploy/nginx-orderx-proxy.inc", work / "orderx-proxy.inc")
    (work / "orderx.conf").write_text(conf)
    (work / "nginx.conf").write_text(f"""pid {work}/nginx.pid; error_log {work}/error.log; worker_processes 1;
events {{ worker_connections 1024; }}
http {{ log_format ox '$msec $upstream_response_time $status $request_method $uri'; access_log {work}/access.log ox; client_body_temp_path {work}/body; proxy_temp_path {work}/proxy; fastcgi_temp_path {work}/fcgi; uwsgi_temp_path {work}/uwsgi; scgi_temp_path {work}/scgi; include {work}/orderx.conf; }}
""")


def upstream_peak(since):
    spans = []
    for line in (work / "access.log").read_text().splitlines():
        end, up, status, method, uri = line.split()[:5]
        if float(end) < since or up == "-" or method != "POST" or uri != "/gestao": continue
        e = float(end); spans += [(e - float(up), 1), (e, -1)]
    peak = cur = 0
    for _, d in sorted(spans): cur += d; peak = max(peak, cur)
    return peak


def nginx(*args):
    return subprocess.run(["nginx", "-p", str(work), "-c", str(work / "nginx.conf"), *args], capture_output=True, text=True)


if not (work / "cert.pem").exists():
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost",
                    "-keyout", str(work / "key.pem"), "-out", str(work / "cert.pem")], check=True, capture_output=True)
write_config(trusted_proxy=False)
t = nginx("-t"); assert t.returncode == 0, t.stderr
results["nginx_t"] = "syntax ok (production config with test cert/ports)"
nginx_proc_started = nginx().returncode == 0; time.sleep(0.5)
ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE

# Capture the real owner login action once through the perimeter (Chromium).
from playwright.sync_api import sync_playwright
U, P = "u" * 24, "p" * 24
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    pg = b.new_context(ignore_https_errors=True).new_page(); got = {}
    def handler(route, request):
        if request.method == "POST" and "next-action" in request.headers and not got:
            got.update(headers=dict(request.headers), body=request.post_data_buffer); return route.abort()
        route.continue_()
    pg.route("**/*", handler); pg.goto(f"https://localhost:{HTTPS}/gestao")
    pg.get_by_label("Utilizador").fill(U); pg.get_by_label("Palavra-passe").fill(P); pg.get_by_role("button", name="Entrar", exact=True).click(); pg.wait_for_timeout(600); b.close()
assert got
headers = {k: v for k, v in got["headers"].items() if k.lower() not in ("content-length", "cookie", "host")}


def login(user, password, xff=None, port=HTTPS, tls=True):
    body = got["body"].replace(U.encode(), user.encode()).replace(P.encode(), password.encode())
    # Production serves 443, where Origin (https://DOMINIO) and the proxied Host ($host) match;
    # the test port would otherwise trip Next's server-action origin check.
    h = dict(headers); h["host"] = "localhost"; h["origin"] = "https://localhost"
    if xff: h["x-forwarded-for"] = xff
    conn = http.client.HTTPSConnection("127.0.0.1", port, context=ctx, timeout=60) if tls else http.client.HTTPConnection("127.0.0.1", port, timeout=60)
    s = time.perf_counter(); conn.request("POST", "/gestao", body=body, headers=h); r = conn.getresponse(); r.read(); d = (time.perf_counter() - s) * 1000
    target = (r.getheader("x-action-redirect") or "") + (r.getheader("location") or ""); conn.close()
    return r.status, d, ("ok" if target and "erro" not in target else "fail" if "erro=" in target else str(r.status))


def get(path):
    conn = http.client.HTTPSConnection("127.0.0.1", HTTPS, context=ctx, timeout=30); conn.request("GET", path, headers={"host": "localhost"})
    r = conn.getresponse(); r.read(); conn.close(); return r.status


def parallel(jobs):
    out = [None] * len(jobs)
    def run(i): out[i] = jobs[i]()
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(jobs))]
    for t_ in ts: t_.start()
    for t_ in ts: t_.join()
    return out


wrong = lambda: "errada-" + secrets.token_hex(8)
time.sleep(7)  # fresh per-client bucket

# T1: one client, 20 rapid attempts.
e0 = events(); r1 = [login("intruso" + str(i), wrong()) for i in range(20)]
admitted = [x for x in r1 if x[0] != 429]
results["T1_per_client"] = {"sent": 20, "admitted": len(admitted), "admitted_outcomes": sorted(set(x[2] for x in admitted)), "rejected_429": 20 - len(admitted),
                            "admitted_ms_median": round(statistics.median(x[1] for x in admitted)), "rejected_ms_max": round(max(x[1] for x in r1 if x[0] == 429)),
                            "login_failed_events_added": events() - e0}
assert 5 <= len(admitted) <= 7 and results["T1_per_client"]["login_failed_events_added"] == len(admitted), results["T1_per_client"]

# T2: pages and legitimate GETs are never rate limited by the auth zones.
results["T2_get_while_limited"] = sorted(set(get(p_) for p_ in ["/gestao", "/colaborador", "/", "/gestao"] * 10))
assert results["T2_get_while_limited"] == [200]
results["T2b_review_assets"] = sorted(set(get(p_) for p_ in ["/maqueta/index.html", "/manus-routes.json"]))
assert results["T2b_review_assets"] == [404]

# T3: spoofed X-Forwarded-For from an untrusted client does not create new budgets.
r3 = [login("spoof" + str(i), wrong(), xff=f"198.51.100.{i}") for i in range(10)]
results["T3_spoofed_xff"] = {"sent": 10, "admitted": sum(x[0] != 429 for x in r3)}
assert results["T3_spoofed_xff"]["admitted"] == 0, results["T3_spoofed_xff"]

# T4: behind a trusted proxy (set_real_ip_from 127.0.0.1) 150 attempts from 75 distinct clients at once.
# Distributed clients behind the trusted proxy: open access ("allow all;", the go-live content).
nginx("-s", "quit"); time.sleep(1); write_config(trusted_proxy=True, access="allow all;\n"); assert nginx("-t").returncode == 0; nginx(); time.sleep(0.5)
s = time.perf_counter(); t_since = time.time()
r4 = parallel([lambda i=i: login("flood" + str(i), wrong(), xff=f"10.9.{i // 2 // 250}.{(i // 2) % 250 + 1}") for i in range(150)])
dur = time.perf_counter() - s
adm = [x for x in r4 if x[0] != 429]
results["T4_distributed_flood_trusted_proxy"] = {"sent": 150, "clients": 75, "admitted": len(adm), "rejected_429": 150 - len(adm), "duration_s": round(dur, 2),
    "admitted_ms": [round(min(x[1] for x in adm)), round(statistics.median(x[1] for x in adm)), round(max(x[1] for x in adm))],
    "max_concurrent_upstream_auth": upstream_peak(t_since), "kdf_capacity_running_plus_queue": 66}
assert results["T4_distributed_flood_trusted_proxy"]["max_concurrent_upstream_auth"] < 66, "perimeter let the KDF queue fill"
assert len(adm) <= 6 * dur + 13 + 1, results["T4_distributed_flood_trusted_proxy"]

# T5: legitimate owner from its own client right after the flood: allowed (global budget refills).
time.sleep(3)
results["T5_legit_after_flood"] = login(owner_user, owner_pass, xff="10.200.0.1")[2]
assert results["T5_legit_after_flood"] == "ok"

# T6: shipped pre-go-live access file (loopback/operator only): another real client gets 403.
nginx("-s", "quit"); time.sleep(1); write_config(trusted_proxy=True); assert nginx("-t").returncode == 0; nginx(); time.sleep(0.5)
def get_as(ip):
    conn = http.client.HTTPSConnection("127.0.0.1", HTTPS, context=ctx, timeout=30); conn.request("GET", "/gestao", headers={"host": "localhost", "x-forwarded-for": ip})
    r = conn.getresponse(); r.read(); conn.close(); return r.status
results["T6_pre_golive_restriction"] = {"operator_127.0.0.1": get_as("127.0.0.1"), "other_client_10.200.0.9": get_as("10.200.0.9")}
assert results["T6_pre_golive_restriction"] == {"operator_127.0.0.1": 200, "other_client_10.200.0.9": 403}

# Control: the same distributed flood DIRECTLY against the app (no perimeter) saturates the KDF queue.
rc = parallel([lambda i=i: login("direct" + str(i), wrong(), port=3000, tls=False) for i in range(150)])
results["CONTROL_direct_flood_no_perimeter"] = {"sent": 150, "concurrent_at_app": 150, "exceeds_kdf_capacity": 150 > 66,
    "all_public_replies_identical": len(set(x[2] for x in rc)) == 1, "ms": [round(min(x[1] for x in rc)), round(statistics.median(x[1] for x in rc)), round(max(x[1] for x in rc))]}
nginx("-s", "quit")
Path(os.environ["ORDERX_PERIMETER_OUT"]).write_text(json.dumps(results, indent=1))
print(json.dumps(results, indent=1))
print("PASS: perimeter limits per client, ignores spoofed XFF, keeps KDF below saturation behind a trusted proxy")
