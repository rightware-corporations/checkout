#!/bin/sh
# Non-destructive smoke (S1/S2 partial). Usage: deploy/smoke.sh https://dominio
# Writes nothing; complete S3-S7 manually from docs/entrega/04-smoke-aceite.md.
set -u
base=${1:?https://dominio}; fail=0
code() { curl -s -o /dev/null -w '%{http_code}' --path-as-is "$base$1"; }
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1 (got $2, want $3)"; fail=1; fi; }
check "landing 200" "$(code /)" 200
check "login 200" "$(code /gestao)" 200
for p in /gestao/encomendas /gestao/clientes /gestao/stock /gestao/produtos; do check "guest $p redirect" "$(code $p)" 307; done
for p in /maqueta/index.html /%6Daqueta/index.html /maqueta%2Fdados.js /manus-routes.json /gestao/revisao; do check "hidden $p" "$(code $p)" 404; done
h=$(curl -sI "$base/")
for k in "x-content-type-options: nosniff" "x-frame-options: deny"; do
  echo "$h" | grep -qi "^$k" && echo "PASS header $k" || { echo "FAIL header $k"; fail=1; }; done
echo "$h" | grep -qi "^x-powered-by" && { echo "FAIL x-powered-by present"; fail=1; } || echo "PASS no x-powered-by"
curl -s "$base/" | grep -qiE "maqueta|amora|ENC-100" && { echo "FAIL demo data on landing"; fail=1; } || echo "PASS landing without demo data"
case "$base" in https://*)
  echo "$h" | grep -qi "^strict-transport-security" && echo "PASS HSTS" || { echo "FAIL HSTS"; fail=1; }
  http="http://${base#https://}"
  r=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$http/")
  case "$r" in 30[18]\ https://*) echo "PASS http->https ($r)";; *) echo "FAIL http->https ($r)"; fail=1;; esac
  curl -s -o /dev/null --fail "$base/" && echo "PASS TLS certificate valid" || { echo "FAIL TLS"; fail=1; };;
esac
[ $fail = 0 ] && echo "SMOKE PASS" || echo "SMOKE FAIL"; exit $fail
