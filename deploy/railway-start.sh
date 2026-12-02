#!/bin/sh
set -eu
umask 077
node scripts/railway-bootstrap.mjs
# Never pass bootstrap credentials into the application process.
unset ORDERX_ADMIN_USERNAME ORDERX_ADMIN_PASSWORD ORDERX_BOOTSTRAP_ADMIN
node scripts/preflight-production.mjs
exec node node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port "$PORT"
