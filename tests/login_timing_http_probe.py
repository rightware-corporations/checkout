"""FULL-QA-09.R1: HTTP timing of authentication failures after the 600 ms floor (F3).

DISPOSABLE DB ONLY. Captures the real login/activation server actions once in Chromium, then
replays them with raw HTTP (one connection per request) to time outcomes precisely, interleaved,
and under controlled concurrency. Prints JSON results; never asserts that F3 is solved.
Env: CHECKOUT_TEST_URL, SELLER_PASSWORD, CHROMIUM_PATH, NODE_BIN, CHECKOUT_DB, ORDERX_TIMING_OUT.
"""
import http.client
import json
import os
import re
import secrets
import statistics
import subprocess
import threading
import time
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("CHECKOUT_TEST_URL", "http://127.0.0.1:3140")
host = urlparse(base)
U, P, C = "u" * 24, "p" * 24, "c" * 64
results = {}


def post(req, user, password, code=None):
    body = req["body"].replace(U.encode(), user.encode().ljust(0)).replace(P.encode(), password.encode())
    if code is not None: body = body.replace(C.encode(), code.encode())
    headers = {k: v for k, v in req["headers"].items() if k.lower() not in ("content-length", "cookie", "host")}
    conn = http.client.HTTPConnection(host.hostname, host.port, timeout=60)
    t = time.perf_counter(); conn.request("POST", req["path"], body=body, headers=headers); r = conn.getresponse(); r.read()
    d = (time.perf_counter() - t) * 1000
    target = (r.getheader("x-action-redirect") or "") + (r.getheader("location") or ""); conn.close()
    return d, ("fail" if "erro=" in target else "ok" if target else f"status{r.status}")


def summary(samples):
    xs = [s for s, _ in samples]
    return {"n": len(xs), "min": round(min(xs)), "median": round(statistics.median(xs)), "max": round(max(xs)),
            "over_700": sum(x > 700 for x in xs), "outcomes": sorted(set(o for _, o in samples))}


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    page = browser.new_page()
    page.goto(base + "/gestao"); page.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
    page.get_by_role("button", name="Entrar", exact=True).click(); expect(page.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    owner_user, owner_pass = "dona.tempo", secrets.token_urlsafe(24)
    env = {**os.environ, "ORDERX_OWNER_USERNAME": owner_user, "ORDERX_OWNER_PASSWORD": owner_pass}
    assert subprocess.run([os.environ.get("NODE_BIN", "node"), "scripts/configure-owner.mjs", "create"], env=env, capture_output=True, timeout=60).returncode == 0
    page.goto(base + "/gestao"); page.get_by_label("Utilizador").fill(owner_user); page.get_by_label("Palavra-passe").fill(owner_pass)
    page.get_by_role("button", name="Entrar", exact=True).click(); expect(page.get_by_role("heading", name="Visão geral de vendas", exact=True)).to_be_visible()
    members, pending = {}, {}
    for i in range(8):
        user = f"m{i}.tempo"; page.goto(base + "/gestao/equipa"); page.get_by_label("Utilizador").fill(user); page.get_by_role("button", name="Criar convite").click()
        code = page.get_by_label("Código").input_value()
        if i >= 6: pending[user] = code; continue
        pw = secrets.token_urlsafe(18); g = browser.new_context().new_page(); g.goto(base + "/colaborador"); g.locator("summary").filter(has_text="Activar convite").click()
        f = g.locator("form").filter(has=g.get_by_role("button", name="Activar e entrar")); f.get_by_label("Utilizador").fill(user); f.get_by_label("Código de convite").fill(code)
        f.get_by_label("Nova palavra-passe").fill(pw); f.get_by_role("button", name="Activar e entrar").click(); expect(g.get_by_role("heading", name=re.compile("^Consulta de"))).to_be_visible()
        g.context.close(); members[user] = pw

    def capture(path, fill, button):
        got = {}
        ctx = browser.new_context(); pg = ctx.new_page()
        def handler(route, request):
            if request.method == "POST" and "next-action" in request.headers and not got:
                got.update(path=urlparse(request.url).path + ("?" + urlparse(request.url).query if urlparse(request.url).query else ""), headers=dict(request.headers), body=request.post_data_buffer)
                return route.abort()
            route.continue_()
        pg.route("**/*", handler); pg.goto(base + path); fill(pg); pg.get_by_role("button", name=button, exact=True).click(); pg.wait_for_timeout(600); ctx.close()
        assert got; return got
    owner_req = capture("/gestao", lambda pg: (pg.get_by_label("Utilizador").fill(U), pg.get_by_label("Palavra-passe").fill(P)), "Entrar")
    def team_fill(pg):
        f = pg.locator("form").filter(has=pg.get_by_role("button", name="Entrar", exact=True)); f.get_by_label("Utilizador").fill(U); f.get_by_label("Palavra-passe").fill(P)
    team_req = capture("/colaborador", team_fill, "Entrar")
    def act_fill(pg):
        pg.locator("summary").filter(has_text="Activar convite").click(); f = pg.locator("form").filter(has=pg.get_by_role("button", name="Activar e entrar"))
        f.get_by_label("Utilizador").fill(U); f.get_by_label("Código de convite").fill(C); f.get_by_label("Nova palavra-passe").fill(P)
    act_req = capture("/colaborador", act_fill, "Activar e entrar")
    browser.close()

wrong = lambda: "errada-" + secrets.token_hex(8)
unknown = lambda: "ninguem" + secrets.token_hex(3)
m = list(members)

# Sanity: a correct password through the raw replay succeeds (success is not padded).
results["team_success"] = summary([post(team_req, m[5], members[m[5]]) for _ in range(3)])

# Phase A: fresh buckets, interleaved. Known accounts rotate so none reaches 8 failures.
A = {"team_unknown": [], "team_known_wrong": [], "owner_unknown": [], "owner_known_wrong": [], "act_unknown": [], "act_pending_wrong_code": []}
for i in range(6):
    A["team_unknown"].append(post(team_req, unknown(), wrong()))
    A["team_known_wrong"].append(post(team_req, m[i % 4], wrong()))
    A["owner_unknown"].append(post(owner_req, unknown(), wrong()))
    A["owner_known_wrong"].append(post(owner_req, owner_user, wrong()))
    A["act_unknown"].append(post(act_req, unknown(), wrong() + "x" * 10, secrets.token_hex(32)))
    A["act_pending_wrong_code"].append(post(act_req, "m6.tempo" if i % 2 else "m7.tempo", wrong() + "x" * 10, secrets.token_hex(32)))
results["phase_A_fresh_interleaved"] = {k: summary(v) for k, v in A.items()}
post(owner_req, owner_user, owner_pass)  # success clears the owner bucket

# Phase B: shared unknown buckets saturated and one account locked; interleave saturated/locked/known.
for _ in range(9): post(team_req, unknown(), wrong()); post(owner_req, unknown(), wrong())
for _ in range(9): post(team_req, m[4], wrong())  # m4 locked
B = {"team_unknown_saturated": [], "team_locked_account": [], "team_known_wrong": [], "owner_unknown_saturated": [], "owner_known_wrong": []}
for i in range(8):
    B["team_unknown_saturated"].append(post(team_req, unknown(), wrong()))
    B["team_locked_account"].append(post(team_req, m[4], wrong()))
    B["team_known_wrong"].append(post(team_req, m[i % 4], wrong()))
    B["owner_unknown_saturated"].append(post(owner_req, unknown(), wrong()))
    if i % 3 == 2: post(owner_req, owner_user, owner_pass)
    B["owner_known_wrong"].append(post(owner_req, owner_user, wrong()))
results["phase_B_saturated_interleaved"] = {k: summary(v) for k, v in B.items()}
post(owner_req, owner_user, owner_pass)


def burst(req, user, k):
    out, threads = [None] * k, []
    def run(i): out[i] = post(req, user, wrong())
    for i in range(k): threads.append(threading.Thread(target=run, args=(i,)))
    for t in threads: t.start()
    for t in threads: t.join()
    return out


# Phase C: controlled concurrency — K parallel attempts for one candidate username.
C_ = {}
for k in (4, 6):
    C_[f"team_unknown_saturated_x{k}"] = summary(burst(team_req, unknown(), k))
    C_[f"team_known_unlocked_x{k}"] = summary(burst(team_req, m[5] if k == 4 else m[0], k))
    post(team_req, m[5], members[m[5]]); post(team_req, m[0], members[m[0]])  # successes reset those buckets
    C_[f"owner_unknown_saturated_x{k}"] = summary(burst(owner_req, unknown(), k))
    C_[f"owner_known_x{k}"] = summary(burst(owner_req, owner_user, k)); post(owner_req, owner_user, owner_pass)
results["phase_C_concurrency"] = C_

# Phase D: repeated alternating bursts under controlled background load (unknown-name traffic at
# ~4 req/s from another client). Compares per-burst medians: an oracle needs separable samples.
import random
stop = threading.Event()
def background():
    while not stop.is_set():
        try: post(owner_req, unknown(), wrong())
        except Exception: pass
        time.sleep(0.25)
bg = [threading.Thread(target=background) for _ in range(1)]
for t in bg: t.start()
rounds = int(os.environ.get("ORDERX_TIMING_ROUNDS", "10"))
D = {"team_unknown_saturated": [], "team_known": [], "owner_unknown_saturated": [], "owner_known": []}
for i in range(rounds):
    order = list(D); random.shuffle(order)
    for kind in order:
        user = {"team_unknown_saturated": unknown(), "team_known": m[i % 4], "owner_unknown_saturated": unknown(), "owner_known": owner_user}[kind]
        req = team_req if kind.startswith("team") else owner_req
        D[kind].append(statistics.median(x for x, _ in burst(req, user, 4)))
        if kind == "team_known": post(team_req, m[i % 4], members[m[i % 4]])
        if kind == "owner_known": post(owner_req, owner_user, owner_pass)
stop.set()
for t in bg: t.join()
def separable(a, b):
    # Fraction of pairs where a < b (0.5 = indistinguishable; 0 or 1 = perfectly separable).
    return round(sum((x < y) + 0.5 * (x == y) for x in a for y in b) / (len(a) * len(b)), 3)
results["phase_D_bursts_under_load"] = {k: {"n": len(v), "min": round(min(v)), "median": round(statistics.median(v)), "max": round(max(v))} for k, v in D.items()}
results["phase_D_separability"] = {"team_unknown_vs_known": separable(D["team_unknown_saturated"], D["team_known"]),
                                   "owner_unknown_vs_known": separable(D["owner_unknown_saturated"], D["owner_known"])}

json.dump(results, open(os.environ.get("ORDERX_TIMING_OUT", "timing.json"), "w"), indent=1)
print(json.dumps(results, indent=1))
