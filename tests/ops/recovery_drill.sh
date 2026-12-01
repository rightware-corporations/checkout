#!/bin/bash
# RC01 recovery drill — DISPOSABLE ENVIRONMENT ONLY (creates /srv/orderx-drill, uses the
# `orderx` system user). Runs the application as orderx with UMask 0077 semantics, takes the
# hourly backup exactly as deploy/orderx-backup.sh does with /var/lib/orderx mounted READ-ONLY
# (systemd ReadOnlyPaths emulated with a private mount namespace), then follows INSTALL.md §6:
# checksum, age decryption, snapshot verification, session revocation with FK ON, and a
# recovery start of the release in loopback against the verified copy.
# Usage (root): tests/ops/recovery_drill.sh <release_dir> <evidence_json>
set -euo pipefail
REL=${1:?release}; OUT=${2:?evidence}
NODE_DIR=/opt/node24/bin; D=/srv/orderx-drill
export PATH=$NODE_DIR:/usr/sbin:/usr/bin:/sbin:/bin
[ "$(id -u)" = 0 ] && id orderx >/dev/null
rm -rf -- "$D"; install -d -m 0755 "$D"; install -d -o orderx -g orderx -m 0700 "$D/lib" "$D/backup"
install -d -m 0700 "$D/etc" "$D/keys" "$D/restore"
DB=$D/lib/checkout.sqlite
sed -e "s|^SELLER_PASSWORD=.*|SELLER_PASSWORD=$(openssl rand -hex 24)|" -e "s|^CHECKOUT_DB=.*|CHECKOUT_DB=$DB|" "$REL/deploy/runtime.env.example" > "$D/etc/runtime.env"
chmod 0600 "$D/etc/runtime.env"
envargs() { grep -v '^#' "$1" | grep '=' | sed "s|^CHECKOUT_DB=.*|CHECKOUT_DB=$2|"; }
start_app() { # $1 port, $2 db; as orderx, umask 077, preflight first (as ExecStartPre)
  runuser -u orderx -- env -i PATH="$PATH" $(envargs "$D/etc/runtime.env" "$2") sh -c "umask 077; cd '$REL' && node scripts/preflight-production.mjs && exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port $1" >> "$D/app-$1.log" 2>&1 &
  for i in $(seq 40); do curl -s -o /dev/null "http://127.0.0.1:$1/gestao" && return 0; sleep 1; done; cat "$D/app-$1.log"; return 1; }
stop_app() { pkill -u orderx -f "next start --hostname 127.0.0.1 --port $1" || true; pkill -u orderx -f next-server || true; sleep 2; }
json() { python3 -c "import json,sys;print(json.load(open(sys.argv[1]))[sys.argv[2]])" "$@"; }

T0=$(date +%s.%N)
start_app 3100 "$DB"
OWNER_USER=dona.ensaio; OWNER_PASS=$(openssl rand -base64 24)
runuser -u orderx -- env -i PATH="$PATH" CHECKOUT_DB="$DB" ORDERX_OWNER_USERNAME="$OWNER_USER" ORDERX_OWNER_PASSWORD="$OWNER_PASS" node "$REL/scripts/configure-owner.mjs" create
python3 "$REL/tests/ops/drill_seed.py" http://127.0.0.1:3100 "$OWNER_USER" "$OWNER_PASS" > "$D/seed.json"
MODES=$(stat -c '%a %U %n' "$D/lib" "$DB" "$DB-wal" "$DB-shm" | sed "s|$D|D|g" | tr '\n' ';')
LISTEN=$({ cat /proc/net/tcp; cat /proc/net/tcp6 2>/dev/null || true; } | awk -v u="$(id -u orderx)" 'NR>1 && $4=="0A" && $8==u {print $2}' | sort -u | tr "\n" " ")  # only sockets owned by the service user
PREFLIGHT=$(runuser -u orderx -- env -i PATH="$PATH" $(envargs "$D/etc/runtime.env" "$DB") sh -c "cd '$REL' && node scripts/preflight-production.mjs" 2>&1 | grep -o 'PREFLIGHT [A-Z]*.*auth=[a-z]*' | sed 's|db=[^ ]*|db=<redacted>|')

# Backup with the DB directory read-only for the backup user (systemd ReadOnlyPaths) — app running (WAL live).
age-keygen -o "$D/keys/key.txt" 2>/dev/null; RECIPIENT=$(age-keygen -y "$D/keys/key.txt")
install -d -m 0755 "$D/ops"; sed "s|/opt/orderx-ops/snapshot.py|$D/ops/snapshot.py|" "$REL/deploy/orderx-backup.sh" > "$D/ops/orderx-backup.sh"; cp "$REL/docs/entrega/snapshot.py" "$D/ops/"; chmod 0755 "$D/ops/"*
backup_ro() { unshare -m --propagation private sh -c "mount --bind '$D/lib' '$D/lib' && mount -o remount,bind,ro '$D/lib' && runuser -u orderx -- env -i PATH='$PATH' CHECKOUT_DB='$DB' AGE_RECIPIENT='$RECIPIENT' BACKUP_DIR='$D/backup' BACKUP_REQUIRE_MOUNT=0 sh '$D/ops/orderx-backup.sh'"; }
TB=$(date +%s.%N); BACKUP_LIVE=$(backup_ro 2>&1 | tail -1 | sed "s|$D|D|g") ; TB1=$(date +%s.%N)
ORDERS=$(sqlite3 "file:$DB?mode=ro" 'SELECT count(*) FROM orders'); MEMBERS=$(sqlite3 "file:$DB?mode=ro" "SELECT count(*) FROM team_members WHERE state='active'")
SESS_SRC=$(sqlite3 "file:$DB?mode=ro" 'SELECT count(*) FROM sessions')
stop_app 3100
BACKUP_STOPPED=$(backup_ro 2>&1 | tail -1 | sed "s|$D|D|g")
start_app 3100 "$DB"
LATEST=$(ls -1d "$D/backup"/orderx-* | sort | tail -1); BACKUP_FILE_MODE=$(stat -c '%a %U' "$LATEST/checkout.age")
# Hardening note: the encrypted file must not contain readable SQLite text.
PLAINTEXT_LEAK=$( (grep -c "Cliente Ensaio" "$LATEST/checkout.age" || true) )

# INSTALL.md §6 — on the "off-host" side with the private key, in a private 0700 directory.
TR=$(date +%s.%N)
cd "$LATEST"; sha256sum -c SHA256SUMS >/dev/null; cd - >/dev/null
age -d -i "$D/keys/key.txt" -o "$D/restore/restored.sqlite" "$LATEST/checkout.age"
python3 "$D/ops/snapshot.py" "$D/restore/restored.sqlite" "$D/restore/verified.sqlite"
sqlite3 -bail "$D/restore/verified.sqlite" 'PRAGMA foreign_keys=ON; BEGIN IMMEDIATE; DELETE FROM sessions; COMMIT;'
FK_ERRORS=$(sqlite3 -bail "$D/restore/verified.sqlite" 'PRAGMA foreign_key_check;'); test -z "$FK_ERRORS"
test "$(sqlite3 -bail "$D/restore/verified.sqlite" 'SELECT COUNT(*) FROM sessions;')" = 0
test "$(sqlite3 -bail "$D/restore/verified.sqlite" 'SELECT COUNT(*) FROM team_sessions;')" = 0
install -d -o orderx -g orderx -m 0700 "$D/recovered"; install -o orderx -g orderx -m 0600 "$D/restore/verified.sqlite" "$D/recovered/checkout.sqlite"
start_app 3101 "$D/recovered/checkout.sqlite"; TR1=$(date +%s.%N)
OWNER_TOKEN=$(json "$D/seed.json" owner_token); TEAM_TOKEN=$(json "$D/seed.json" team_token)
on() { curl -s -H "cookie: $2" "http://127.0.0.1:$1$3"; }
OLD_OWNER_ON_COPY=$(on 3101 "seller=$OWNER_TOKEN" /gestao | grep -c 'Visão geral de vendas' || true)
OLD_TEAM_ON_COPY=$(on 3101 "orderx_team=$TEAM_TOKEN" /colaborador | grep -cE 'Consulta de encomendas' || true)
OWNER_ON_SOURCE=$(on 3100 "seller=$OWNER_TOKEN" /gestao | grep -c 'Visão geral de vendas' || true)
REC_ORDERS=$(sqlite3 "file:$D/recovered/checkout.sqlite?mode=ro" 'SELECT count(*) FROM orders'); REC_MEMBERS=$(sqlite3 "file:$D/recovered/checkout.sqlite?mode=ro" "SELECT count(*) FROM team_members WHERE state='active'")
python3 - "$D/seed.json" "$OWNER_USER" "$OWNER_PASS" > "$D/relogin.txt" <<'PY'
import json, sys, os
from playwright.sync_api import sync_playwright
seed = json.load(open(sys.argv[1]))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    pg = b.new_page(); pg.goto("http://127.0.0.1:3101/gestao"); pg.get_by_label("Utilizador").fill(sys.argv[2]); pg.get_by_label("Palavra-passe").fill(sys.argv[3])
    pg.get_by_role("button", name="Entrar", exact=True).click(); pg.wait_for_load_state("networkidle")
    owner_ok = "Visão geral de vendas" in pg.content()
    pg.goto("http://127.0.0.1:3101/gestao/encomendas"); orders_ok = all(r in pg.content() for r in seed["refs"])
    t = b.new_page(); t.goto("http://127.0.0.1:3101/colaborador"); f = t.locator("form").filter(has=t.get_by_role("button", name="Entrar", exact=True))
    f.get_by_label("Utilizador").fill("ana.ensaio"); f.get_by_label("Palavra-passe").fill(seed["team_password"]); f.get_by_role("button", name="Entrar", exact=True).click(); t.wait_for_load_state("networkidle")
    print(json.dumps({"owner_relogin": owner_ok, "orders_visible": orders_ok, "team_relogin": "Consulta de encomendas" in t.content()})); b.close()
PY
stop_app 3101; stop_app 3100
python3 - "$OUT" <<PY
import json, sys
json.dump({
  "service_user": "orderx (system, nologin)", "file_modes": "$MODES", "listening_tcp_hex": "$LISTEN".split(),
  "preflight": "$PREFLIGHT",
  "backup_running_app_ro_dir": "$BACKUP_LIVE", "backup_stopped_app_ro_dir": "$BACKUP_STOPPED", "backup_seconds": round($TB1-$TB, 2),
  "backup_file_mode": "$BACKUP_FILE_MODE", "plaintext_hits_in_encrypted_file": int("$PLAINTEXT_LEAK"),
  "source": {"orders": $ORDERS, "active_members": $MEMBERS, "sessions": $SESS_SRC},
  "recovered": {"orders": $REC_ORDERS, "active_members": $REC_MEMBERS, "sessions_after_revocation": 0, "team_sessions_after_revocation": 0, "fk_errors": 0},
  "old_owner_token_on_copy": int("$OLD_OWNER_ON_COPY"), "old_team_token_on_copy": int("$OLD_TEAM_ON_COPY"), "owner_token_still_valid_on_source": int("$OWNER_ON_SOURCE"),
  "after_recovery": json.loads(open("$D/relogin.txt").read()),
  "restore_to_serving_seconds": round($TR1-$TR, 2), "total_seconds": round($TR1-$T0, 2)}, open(sys.argv[1], "w"), indent=1)
PY
cat "$OUT"
