#!/bin/bash
# RC01 update/rollback drill — DISPOSABLE ENVIRONMENT ONLY. Follows docs/entrega/03-operacao.md
# "Actualização e rollback": releases side by side, final verified backup before switching,
# atomic symlink swap, smoke, then both rollback paths:
#   R1 binary-only (old release on the database already opened by the new one),
#   R2 old release + pre-update snapshot (orders created after the update are absent → reconcile).
# Usage (root): tests/ops/update_rollback_drill.sh <old_release_dir> <new_release_dir> <evidence_json>
set -euo pipefail
OLD=${1:?old}; NEW=${2:?new}; OUT=${3:?evidence}
export PATH=/opt/node24/bin:/usr/sbin:/usr/bin:/sbin:/bin
D=/srv/orderx-drill-upd; rm -rf -- "$D"; install -d -m 0755 "$D"; install -d -o orderx -g orderx -m 0700 "$D/lib" "$D/backup" "$D/r2"; install -d -m 0700 "$D/etc" "$D/keys"
DB=$D/lib/checkout.sqlite
sed -e "s|^SELLER_PASSWORD=.*|SELLER_PASSWORD=$(openssl rand -hex 24)|" -e "s|^CHECKOUT_DB=.*|CHECKOUT_DB=$DB|" "$NEW/deploy/runtime.env.example" > "$D/etc/runtime.env"; chmod 0600 "$D/etc/runtime.env"
envargs() { grep -v '^#' "$D/etc/runtime.env" | grep '=' | sed "s|^CHECKOUT_DB=.*|CHECKOUT_DB=$1|"; }
start() { runuser -u orderx -- env -i PATH="$PATH" $(envargs "$1") sh -c "umask 077; cd '$D/current' && node scripts/preflight-production.mjs && exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3200" >> "$D/app.log" 2>&1 &
  for i in $(seq 40); do curl -s -o /dev/null http://127.0.0.1:3200/gestao && return 0; sleep 1; done; tail -20 "$D/app.log"; return 1; }
stop() { pkill -u orderx -f next-server || true; pkill -u orderx -f "next start" || true; sleep 2; }
swap() { ln -sfn "$1" "$D/current.next" && mv -Tf "$D/current.next" "$D/current"; }
smoke() { python3 - "$@" <<'PY'
import json, sys, os
from playwright.sync_api import sync_playwright
user, password, refs = sys.argv[1], sys.argv[2], sys.argv[3:]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"]); pg = b.new_page()
    pg.goto("http://127.0.0.1:3200/gestao"); pg.get_by_label("Utilizador").fill(user); pg.get_by_label("Palavra-passe").fill(password)
    pg.get_by_role("button", name="Entrar", exact=True).click(); pg.wait_for_load_state("networkidle"); ok = "Visão geral de vendas" in pg.content()
    pg.goto("http://127.0.0.1:3200/gestao/encomendas"); html = pg.content()
    print(json.dumps({"owner_login": ok, "orders_present": [r in html for r in refs]})); b.close()
PY
}
buy() { python3 - "$1" <<'PY'
import sys, os, re
from playwright.sync_api import sync_playwright, expect
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"]); g = b.new_page()
    g.goto("http://127.0.0.1:3200/c/" + sys.argv[1])
    for k, v in {"name": "Cliente Pos Actualizacao", "phone": "841234567", "province": "Maputo", "city": "Matola", "address": "Rua"}.items(): g.locator(f'[name="{k}"]').fill(v)
    g.get_by_role("button", name="Encomendar agora").click(); expect(g.get_by_role("heading", name="Encomenda recebida")).to_be_visible(); print(g.locator("small").inner_text()); b.close()
PY
}
tables() { sqlite3 "file:$1?mode=ro" "SELECT group_concat(name,' ') FROM (SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name)"; }

swap "$OLD"; start "$DB"
U=dona.actualiza; P=$(openssl rand -base64 24)
runuser -u orderx -- env -i PATH="$PATH" CHECKOUT_DB="$DB" ORDERX_OWNER_USERNAME="$U" ORDERX_OWNER_PASSWORD="$P" node "$D/current/scripts/configure-owner.mjs" create
python3 "$NEW/tests/ops/drill_seed.py" http://127.0.0.1:3200 "$U" "$P" > "$D/seed.json"
REFS=$(python3 -c "import json;print(' '.join(json.load(open('$D/seed.json'))['refs']))")
SLUG=$(sqlite3 "file:$DB?mode=ro" 'SELECT slug FROM links LIMIT 1')
TABLES_OLD=$(tables "$DB")

# Update: stop, final verified backup, atomic swap, start new, smoke.
age-keygen -o "$D/keys/key.txt" 2>/dev/null; R=$(age-keygen -y "$D/keys/key.txt")
T0=$(date +%s.%N); stop
runuser -u orderx -- env -i PATH="$PATH" CHECKOUT_DB="$DB" AGE_RECIPIENT="$R" BACKUP_DIR="$D/backup" BACKUP_REQUIRE_MOUNT=0 sh -c "sed 's|/opt/orderx-ops/snapshot.py|$NEW/docs/entrega/snapshot.py|' '$NEW/deploy/orderx-backup.sh' | sh" > /dev/null
PRE=$(ls -1d "$D/backup"/orderx-* | sort | tail -1)
swap "$NEW"; start "$DB"; T1=$(date +%s.%N)
TABLES_NEW=$(tables "$DB")
SMOKE_NEW=$(smoke "$U" "$P" $REFS)
POST_REF=$(buy "$SLUG")

# R1: binary-only rollback on the database opened by the new release.
stop; swap "$OLD"; start "$DB"
R1=$(smoke "$U" "$P" $REFS "$POST_REF"); R1_FK=$(sqlite3 "file:$DB?mode=ro" 'PRAGMA foreign_key_check;' | wc -l)

# R2: old release + pre-update snapshot in a separate directory (the live DB is preserved).
stop; T2=$(date +%s.%N)
(cd "$PRE" && sha256sum -c --quiet SHA256SUMS)
age -d -i "$D/keys/key.txt" -o "$D/r2/restored.sqlite" "$PRE/checkout.age"
python3 "$NEW/docs/entrega/snapshot.py" "$D/r2/restored.sqlite" "$D/r2/checkout.sqlite"
sqlite3 -bail "$D/r2/checkout.sqlite" 'PRAGMA foreign_keys=ON; BEGIN IMMEDIATE; DELETE FROM sessions; COMMIT;'
chown orderx:orderx "$D/r2/checkout.sqlite"; chmod 0600 "$D/r2/checkout.sqlite"
start "$D/r2/checkout.sqlite"; T3=$(date +%s.%N)
R2=$(smoke "$U" "$P" $REFS "$POST_REF"); stop
python3 - "$OUT" <<PY
import json, sys
old, new = set("$TABLES_OLD".split()), set("$TABLES_NEW".split())
json.dump({"old_release": "$(git -C "$OLD" rev-parse HEAD)", "new_release": "$(git -C "$NEW" rev-parse HEAD)",
  "update_downtime_seconds": round($T1-$T0, 2), "tables_added_by_new": sorted(new-old), "tables_removed": sorted(old-new),
  "smoke_after_update": json.loads('$SMOKE_NEW'), "order_created_after_update": "$POST_REF" != "",
  "R1_binary_only_rollback": {**json.loads('$R1'), "fk_violations": int("$R1_FK")},
  "R2_old_release_plus_pre_update_snapshot": {**json.loads('$R2'), "restore_to_serving_seconds": round($T3-$T2, 2),
     "note": "last entry is the order created after the update: expected absent, to reconcile from the preserved live DB"}},
  open(sys.argv[1], "w"), indent=1)
PY
cat "$OUT"
