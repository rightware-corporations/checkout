#!/bin/sh
set -eu
umask 077
: "${ORDERX_COMMERCIAL_DB:?missing database}"
: "${ORDERX_ORIGIN:?missing origin}"
: "${ORDERX_VOLUME:?missing volume}"
test "${ORDERX_COMMERCIAL:-}" = 1
test "$(node -p 'process.versions.node.split(".")[0]')" = 24
test -z "${VERCEL:-}${ORDERX_ADMIN_EMAIL:-}${ORDERX_ADMIN_PASSWORD:-}"
test "${ORDERX_DEMO:-0}" != 1
test "${ORDERX_VERCEL_PREVIEW_ONLY:-0}" != 1
test -d "$ORDERX_VOLUME" && test -w "$ORDERX_VOLUME" || exit 1
test "$(realpath "$ORDERX_VOLUME")" = "$(dirname "$(realpath "$ORDERX_COMMERCIAL_DB")")"
node -e 'const u=new URL(process.env.ORDERX_ORIGIN); if(u.origin!==process.env.ORDERX_ORIGIN || u.protocol!=="https:" && !["localhost","127.0.0.1"].includes(u.hostname)) process.exit(1)'
node scripts/commercial-db.mjs check "$ORDERX_COMMERCIAL_DB"
exec node node_modules/next/dist/bin/next start -H "${HOST_BIND:-0.0.0.0}" -p "${PORT:-3000}"
