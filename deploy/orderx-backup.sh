#!/bin/sh
# Hourly encrypted SQLite snapshot (docs/entrega/03-operacao.md). Env from /etc/orderx/backup.env:
#   CHECKOUT_DB, AGE_RECIPIENT (public key; private key kept OFF the host), BACKUP_DIR (external mount).
# Optional KEEP (default 192 = 24 hourly + 7 days margin) limits retained verified copies.
set -eu
umask 077
: "${CHECKOUT_DB:?}" "${AGE_RECIPIENT:?}" "${BACKUP_DIR:?}"
[ "${BACKUP_REQUIRE_MOUNT:-1}" = 0 ] || mountpoint -q "$BACKUP_DIR"
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
python3 /opt/orderx-ops/snapshot.py "$CHECKOUT_DB" "$stage/db"
dir=$(mktemp -d "$BACKUP_DIR/orderx-$(date -u +%Y%m%dT%H%M%SZ)-XXXX")
age -r "$AGE_RECIPIENT" -o "$dir/checkout.age.part" "$stage/db"
mv "$dir/checkout.age.part" "$dir/checkout.age"
(cd "$dir" && sha256sum checkout.age > SHA256SUMS && sha256sum -c --quiet SHA256SUMS)
touch "$BACKUP_DIR/LAST_OK"
ls -1d "$BACKUP_DIR"/orderx-* | sort | head -n -"${KEEP:-192}" | while read -r old; do
  [ -f "$old/SHA256SUMS" ] && rm -rf -- "$old"
done
echo "backup ok $dir"
