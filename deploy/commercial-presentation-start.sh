#!/bin/sh
set -eu
umask 077
: "${ORDERX_COMMERCIAL_DB:?missing database}"
: "${ORDERX_VOLUME:?missing volume}"
test "$(node -p 'process.versions.node.split(".")[0]')" = 24
test "$(basename "$ORDERX_COMMERCIAL_DB")" = presentation.sqlite
test "${ORDERX_COMMERCIAL:-}" = 1
test -z "${VERCEL:-}${ORDERX_ADMIN_EMAIL:-}${ORDERX_ADMIN_PASSWORD:-}"
test "${ORDERX_DEMO:-0}" != 1
test "${ORDERX_VERCEL_PREVIEW_ONLY:-0}" != 1
test -d "$ORDERX_VOLUME" && test -w "$ORDERX_VOLUME"
test "$(realpath "$ORDERX_VOLUME")" = "$(dirname "$(realpath "$ORDERX_COMMERCIAL_DB")")"
if [ ! -e "$ORDERX_COMMERCIAL_DB" ]; then
  node scripts/commercial-presentation.mjs
fi
unset ORDERX_PRESENTATION_SEED ORDERX_PRESENTATION_ADMIN_PASSWORD ORDERX_PRESENTATION_OWNER_PASSWORD
exec sh deploy/commercial-start.sh
