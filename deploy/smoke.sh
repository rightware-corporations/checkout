#!/bin/sh
# Non-destructive smoke (S1/S2 partial). Usage: deploy/smoke.sh https://dominio
# Writes nothing to ORDERX; complete S3-S7 manually from docs/entrega/04-smoke-aceite.md.
set -u
base=${1:?https://dominio}; base=${base%/}; fail=0
case "$base" in http://*|https://*) ;; *) echo 'FAIL invalid base URL'; exit 1;; esac
umask 077
scratch=$(mktemp -d) || exit 1
trap 'rm -rf -- "$scratch"' EXIT
# No redirects, cookies or credentials; bound every network request.
request() {
  curl -sS --connect-timeout 5 --max-time 15 --path-as-is -D "$scratch/headers" -o "$scratch/body" -w '%{http_code}' "$1"
}
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1 (got $2, want $3)"; fail=1; fi; }
check_header() {
  if grep -qiE "$2" "$scratch/headers"; then echo "PASS $1"; else echo "FAIL $1"; fail=1; fi
}
check_absent() {
  if grep -qiE "$2" "$scratch/headers"; then echo "FAIL $1"; fail=1; else echo "PASS $1"; fi
}
if status=$(request "$base/"); then
  check 'landing 200' "$status" 200
  check_header 'header nosniff' '^x-content-type-options:[[:space:]]*nosniff[[:space:]]*$'
  check_header 'header frame deny' '^x-frame-options:[[:space:]]*deny[[:space:]]*$'
  check_absent 'no x-powered-by' '^x-powered-by:'
  if grep -qiE 'maqueta|amora|ENC-100' "$scratch/body"; then echo 'FAIL demo data on landing'; fail=1; else echo 'PASS landing without demo data'; fi
  case "$base" in https://*) check_header 'header HSTS' '^strict-transport-security:[[:space:]]*max-age=[1-9][0-9]*([;[:space:]]|$)' ;; esac
else echo 'FAIL landing transport'; fail=1; fi
for p in /gestao /colaborador; do
  if status=$(request "$base$p"); then check "login $p" "$status" 200; else echo "FAIL transport $p"; fail=1; fi
done
for p in /gestao/encomendas /gestao/clientes /gestao/stock /gestao/produtos /gestao/relatorios /gestao/actividade /gestao/actividade/seguranca /gestao/equipa /gestao/instancia; do
  if status=$(request "$base$p"); then
    case "$status" in 303|307) echo "PASS guest $p redirect";; *) echo "FAIL guest $p ($status)"; fail=1;; esac
  else echo "FAIL transport $p"; fail=1; fi
done
for p in '/gestao/encomendas/exportar' '/gestao/stock/exportar?tipo=saldos' '/gestao/relatorios/exportar?secao=resumo'; do
  if status=$(request "$base$p"); then
    check "guest CSV $p" "$status" 401
    check_header "CSV no-store $p" '^cache-control:.*(^|[[:space:],])no-store([[:space:],]|$)'
    check_absent "CSV no attachment $p" '^content-disposition:'
  else echo "FAIL transport $p"; fail=1; fi
done
for p in /maqueta/index.html /%6Daqueta/index.html /maqueta%2Fdados.js /manus-routes.json /gestao/revisao; do
  if status=$(request "$base$p"); then check "hidden $p" "$status" 404; else echo "FAIL transport $p"; fail=1; fi
done
case "$base" in https://*)
  http="http://${base#https://}"
  if r=$(curl -sS --connect-timeout 5 --max-time 15 -o /dev/null -w '%{http_code} %{redirect_url}' "$http/"); then
    case "$r" in "301 $base/"|"308 $base/") echo 'PASS http->https same destination';; *) echo 'FAIL http->https destination'; fail=1;; esac
  else echo 'FAIL HTTP transport'; fail=1; fi
  # Every HTTPS request above verifies the certificate using curl defaults.
  ;;
  *) echo 'NOT_RUN TLS/HSTS/HTTP redirect (HTTP target only)';;
esac
[ "$fail" = 0 ] && echo 'SMOKE S1/S2 PARTIAL PASS' || echo 'SMOKE FAIL'; exit "$fail"
