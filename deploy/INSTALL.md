# ORDERX — instalação mais curta (VM Linux única)

**Release da aplicação:** utilizar exclusivamente o SHA completo aprovado no gate de entrega actual. Este procedimento destina-se ao candidato integrado que inclui `scripts/configure-owner.mjs`; não utilizar HEAD não validado nem o candidato histórico `25754005534c788a760399dd80eea2dcbef7992d` (que não tem esse script).
**Ficheiros de operação:** utilizar `deploy/` e `docs/entrega/snapshot.py` do mesmo SHA aprovado. O runbook histórico permanece no Git. Não é uma autorização de deployment.
Antes de instalar: exigir evidência do build, regressão integral, migração/backup/restauro, segurança F3 e controlo perimetral; aprovar host e domínio. Não abrir tráfego público enquanto estes gates estiverem pendentes.
Pré-requisitos autorizados pelo operador: VM Linux (ex.: 2 GiB, disco local), domínio com registo A/AAAA para o IP, portas 80/443 abertas, SSH por chave, volume/destino externo de backup montado em `/mnt/orderx-backup`, par de chaves `age` com a **chave privada fora da VM**. Estimativa: 30–45 min. Pormenor e rollback: `docs/entrega/03-operacao.md`.

```bash
# Executar numa sessão Bash, como root, interrompendo qualquer falha.
set -euo pipefail
# 1. Sistema (Debian/Ubuntu, como root)
apt-get update
apt-get install -y git python3 sqlite3 age nginx certbot curl xz-utils openssl sudo
curl -fsSL https://nodejs.org/dist/v24.22.3/node-v24.22.3-linux-x64.tar.xz | tar xJ -C /opt
ln -sf /opt/node-v24.22.3-linux-x64/bin/node /usr/bin/node; ln -sf /opt/node-v24.22.3-linux-x64/bin/npm /usr/bin/npm
useradd --system --home-dir /var/lib/orderx --shell /usr/sbin/nologin orderx
install -d -o orderx -g orderx -m 0700 /var/lib/orderx
install -d -m 0700 /etc/orderx; install -d -m 0755 /srv/orderx/releases /opt/orderx-ops

# 2. Release imutável
read -r -p "SHA completo aprovado no gate: " SHA
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "SHA inválido" >&2; exit 1; }
REL=/srv/orderx/releases/$SHA
git clone https://github.com/rightware-corporations/checkout.git "$REL"
git -C "$REL" checkout --detach "$SHA" && test "$(git -C "$REL" rev-parse HEAD)" = "$SHA"
test "$(git -C "$REL" rev-parse HEAD)" = "$SHA"
test -f "$REL/scripts/configure-owner.mjs"
test -f "$REL/scripts/preflight-production.mjs"
test -f "$REL/deploy/orderx.service"
cd "$REL"
npm ci
BUILD_DIR=$(mktemp -d)
CHECKOUT_DB="$BUILD_DIR/build.sqlite" npm run build
rm -rf -- "$BUILD_DIR"
install -d -o orderx -g orderx -m 0700 "$REL/.next/cache"
ln -sfn "$REL" /srv/orderx/current

# 3. Configuração secreta (nunca em Git nem em evidências)
OPS="$REL"  # mesmos ficheiros e SHA da aplicação
install -m 0600 "$OPS/deploy/runtime.env.example" /etc/orderx/runtime.env
sed -i "s|^SELLER_PASSWORD=.*|SELLER_PASSWORD=$(openssl rand -base64 32)|" /etc/orderx/runtime.env
#   ORDERX_ENABLE_STOCK_MANAGEMENT=0 mantém-se até decisão H-STOCK-01. Entregar a senha ao cliente por canal separado.

# 4. Serviço (o preflight corre em cada arranque e recusa configuração insegura)
install -m 0644 "$OPS/deploy/orderx.service" /etc/systemd/system/orderx.service
systemd-analyze verify /etc/systemd/system/orderx.service && systemctl daemon-reload && systemctl enable --now orderx
curl -sf -o /dev/null http://127.0.0.1:3000/gestao && echo app-ok   # first request creates the database
# Unidade endurecida (RC01): exposição offline 1.3 OK; validar no host (o ensaio não tinha systemd):
systemd-analyze security orderx | tail -1
systemctl is-active orderx && ! journalctl -u orderx -b --no-pager | grep -qE 'SIGSYS|Bad system call|status=31'
# Se o arranque falhar com SIGSYS, retirar as linhas SystemCallFilter da unidade, registar e escalar.
ss -ltnp | grep -E ':3000\b' | grep -q '127.0.0.1:3000'   # só loopback

# 4b. Conta individual (obrigatória para este candidato; revoga sessões)
#     Executar antes de abrir o proxy. A senha é lida directamente pelo processo
#     orderx, não é argumento de sudo nem fica no histórico. O ambiente do
#     processo continua acessível ao root e, conforme o SO, ao mesmo utilizador.
systemctl stop orderx
sudo -u orderx -- bash -c '
  set -e
  export CHECKOUT_DB=/var/lib/orderx/checkout.sqlite
  read -r -p "Utilizador: " ORDERX_OWNER_USERNAME
  read -r -s -p "Palavra-passe (16+): " ORDERX_OWNER_PASSWORD
  echo
  export ORDERX_OWNER_USERNAME ORDERX_OWNER_PASSWORD
  exec node /srv/orderx/current/scripts/configure-owner.mjs create
'
# Só depois de criação bem-sucedida (set -e): retirar o segredo legado.
sed -i '/^SELLER_PASSWORD=/d' /etc/orderx/runtime.env
systemctl start orderx
curl -sf -o /dev/null http://127.0.0.1:3000/gestao
# Confirmar no journal: preflight auth=owner. Validar entrada individual no smoke.

# 5. Backup horário cifrado — manter o proxy sem encaminhamento público para a aplicação.
install -m 0755 "$OPS/deploy/orderx-backup.sh" "$OPS/docs/entrega/snapshot.py" /opt/orderx-ops/
mountpoint -q /mnt/orderx-backup
read -r -p 'Chave pública age: ' AGE_RECIPIENT
[[ "$AGE_RECIPIENT" == age1* ]] || { echo 'Chave pública inválida' >&2; exit 1; }
printf 'CHECKOUT_DB=/var/lib/orderx/checkout.sqlite\nAGE_RECIPIENT=%s\nBACKUP_DIR=/mnt/orderx-backup\n' "$AGE_RECIPIENT" > /etc/orderx/backup.env
chmod 0600 /etc/orderx/backup.env
chown orderx:orderx /mnt/orderx-backup && chmod 0700 /mnt/orderx-backup
install -m 0644 "$OPS/deploy/orderx-backup.service" "$OPS/deploy/orderx-backup.timer" /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now orderx-backup.timer && systemctl start orderx-backup && ls /mnt/orderx-backup

```

## 6. Gate de recuperação e segurança — parar aqui antes de encaminhar tráfego público

Numa máquina autorizada com a chave privada fora da VM, em directório privado 0700, conferir `sha256sum -c SHA256SUMS`, decifrar com `age -d -i key.txt -o restored.sqlite checkout.age` e executar `python3 snapshot.py restored.sqlite verified.sqlite` (valida integridade e FKs). Revogar sessões **apenas na cópia verificada**, com chaves estrangeiras activas (as sessões de equipa referenciam sessions com ON DELETE CASCADE):

```bash
set -euo pipefail
sqlite3 -bail verified.sqlite 'PRAGMA foreign_keys=ON; BEGIN IMMEDIATE; DELETE FROM sessions; COMMIT;'
FK_ERRORS=$(sqlite3 -bail verified.sqlite 'PRAGMA foreign_key_check;')
test -z "$FK_ERRORS"
test "$(sqlite3 -bail verified.sqlite 'SELECT COUNT(*) FROM sessions;')" = 0
test "$(sqlite3 -bail verified.sqlite 'SELECT COUNT(*) FROM team_sessions;')" = 0
```

Arrancar o SHA correspondente em loopback contra a cópia, reconciliar os pedidos, medir recuperação e registar evidência. Não restaurar sobre a base operacional neste ensaio. Verificar também F3, limitação perimetral por origem confiável, autorização do host/domínio, flags aprovadas e os restantes gates de release. Se qualquer condição falhar, manter o acesso restrito.

## 7. HTTPS, limitação perimetral e smoke em acesso controlado

Só executar após os gates anteriores e aprovação explícita do operador. Perímetro testado: `deploy/nginx-orderx.conf` (+ `nginx-orderx-proxy.inc`, `nginx-orderx-access.inc`), ensaio `tests/ops/perimeter_nginx_test.py` com nginx 1.24 contra o build de produção — evidência `docs/evidence/rc01/perimeter-nginx.json`. Limites: 10 POST de autenticação/min por cliente (burst 5, 429) e 6/s no total (burst 12) — mantém a fila KDF abaixo da saturação. O `Caddyfile` modelo **não** limita pedidos (o pacote Caddy não inclui módulo rate-limit) e não deve ser usado para tráfego público.

```bash
set -euo pipefail
: "${OPS:?directório da release aprovada}"
read -r -p 'Confirma ensaio de restauro e gates de segurança (GATES_OK): ' GATE
[[ "$GATE" == GATES_OK ]] || { echo 'Manter acesso restrito' >&2; exit 1; }
read -r -p 'Domínio: ' DOMINIO; read -r -p 'IP do operador para o smoke: ' OPIP
install -d -m 0755 /var/www/letsencrypt
# 7a. Só HTTP (ACME) para emitir o certificado.
sed -n '/^server {/,/^}/p' "$OPS/deploy/nginx-orderx.conf" | head -n 7 | sed "s/DOMINIO/$DOMINIO/" > /etc/nginx/conf.d/orderx.conf
rm -f /etc/nginx/sites-enabled/default; nginx -t && systemctl reload nginx
certbot certonly --webroot -w /var/www/letsencrypt -d "$DOMINIO" --deploy-hook 'systemctl reload nginx'
# 7b. Configuração completa, com acesso restrito ao operador.
install -m 0644 "$OPS/deploy/nginx-orderx-proxy.inc" /etc/nginx/orderx-proxy.inc
sed "s/# allow 198.51.100.10;   # operator/allow $OPIP;/" "$OPS/deploy/nginx-orderx-access.inc" > /etc/nginx/orderx-access.inc
sed "s/DOMINIO/$DOMINIO/g" "$OPS/deploy/nginx-orderx.conf" > /etc/nginx/conf.d/orderx.conf
# Atrás de balanceador/CDN: descomentar set_real_ip_from com os CIDR exactos desse proxy; nunca redes de clientes.
nginx -t && systemctl reload nginx
"$OPS/deploy/smoke.sh" "https://$DOMINIO"
```

Go-live (só com autorização): substituir o conteúdo de `/etc/nginx/orderx-access.inc` por `allow all;`, `nginx -t`, `systemctl reload nginx`.

Completar S3–S7 de docs/entrega/04-smoke-aceite.md, registar o SHA, resultados e aceite. Só retirar a restrição de acesso mediante autorização de go-live; o smoke parcial não basta.

Alertas mínimos: `systemctl is-failed orderx orderx-backup`, idade de `/mnt/orderx-backup/LAST_OK` < 2 h, espaço livre, expiração TLS.
Limitação de tentativas de login: assegurada pelo perímetro nginx do passo 7 (F3 fechado na aplicação em FULL-QA-10). Ensaios reproduzíveis em ambiente descartável: `tests/ops/recovery_drill.sh` (backup com base só de leitura, restauro, revogação, recuperação) e `tests/ops/update_rollback_drill.sh` (actualização, rollback só de binário e com snapshot).
Alternativa sem gerir VM: Render + Persistent Disk (`CHECKOUT_DB=/var/data/checkout.sqlite`, start `npm run preflight && npm start`); backup e restauro continuam obrigatórios.
