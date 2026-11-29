# ORDERX — instalação mais curta (VM Linux única)

**Release da aplicação:** `25754005534c788a760399dd80eea2dcbef7992d` (OX-REL-02, validado: 57 unitários, build Node 24.22.3, comercial, clientes, visual 390/1440).
**Ficheiros de operação:** pasta `deploy/` e `docs/entrega/snapshot.py` do commit da branch que contém este ficheiro.
Pré-requisitos autorizados pelo operador: VM Linux (ex.: 2 GiB, disco local), domínio com registo A/AAAA para o IP, portas 80/443 abertas, SSH por chave, volume/destino externo de backup montado em `/mnt/orderx-backup`, par de chaves `age` com a **chave privada fora da VM**. Estimativa: 30–45 min. Pormenor e rollback: `docs/entrega/03-operacao.md`.

```sh
# 1. Sistema (Debian/Ubuntu, como root)
apt-get update && apt-get install -y git python3 age caddy curl xz-utils
curl -fsSL https://nodejs.org/dist/v24.22.3/node-v24.22.3-linux-x64.tar.xz | tar xJ -C /opt
ln -sf /opt/node-v24.22.3-linux-x64/bin/node /usr/bin/node; ln -sf /opt/node-v24.22.3-linux-x64/bin/npm /usr/bin/npm
useradd --system --home-dir /var/lib/orderx --shell /usr/sbin/nologin orderx
install -d -o orderx -g orderx -m 0700 /var/lib/orderx
install -d -m 0700 /etc/orderx; install -d -m 0755 /srv/orderx/releases /opt/orderx-ops

# 2. Release imutável
SHA=25754005534c788a760399dd80eea2dcbef7992d; REL=/srv/orderx/releases/$SHA
git clone https://github.com/rightware-corporations/checkout.git "$REL"
git -C "$REL" checkout --detach "$SHA" && test "$(git -C "$REL" rev-parse HEAD)" = "$SHA"
cd "$REL" && npm ci && CHECKOUT_DB=$(mktemp -d)/build.sqlite npm run build
install -d -o orderx -g orderx -m 0700 "$REL/.next/cache"
ln -sfn "$REL" /srv/orderx/current

# 3. Configuração secreta (nunca em Git nem em evidências)
OPS=<clone da branch com deploy/>   # ex.: git clone --branch feat/orderx-full-integration ... /root/orderx-ops-src
install -m 0600 "$OPS/deploy/runtime.env.example" /etc/orderx/runtime.env
sed -i "s|^SELLER_PASSWORD=.*|SELLER_PASSWORD=$(openssl rand -base64 32)|" /etc/orderx/runtime.env
#   ORDERX_ENABLE_STOCK_MANAGEMENT=0 mantém-se até decisão H-STOCK-01. Entregar a senha ao cliente por canal separado.

# 4. Serviço (o preflight corre em cada arranque e recusa configuração insegura)
install -m 0644 "$OPS/deploy/orderx.service" /etc/systemd/system/orderx.service
systemd-analyze verify /etc/systemd/system/orderx.service && systemctl daemon-reload && systemctl enable --now orderx
curl -sf -o /dev/null http://127.0.0.1:3000/gestao && echo app-ok   # first request creates the database

# 4b. Conta individual do proprietário (recomendado; substitui SELLER_PASSWORD e revoga sessões)
#     Valores lidos do terminal, nunca em argumentos, histórico ou ficheiros.
read -r -p "Utilizador: " ORDERX_OWNER_USERNAME; read -r -s -p "Palavra-passe (16+): " ORDERX_OWNER_PASSWORD; echo
sudo -u orderx env CHECKOUT_DB=/var/lib/orderx/checkout.sqlite ORDERX_OWNER_USERNAME="$ORDERX_OWNER_USERNAME" ORDERX_OWNER_PASSWORD="$ORDERX_OWNER_PASSWORD" node /srv/orderx/current/scripts/configure-owner.mjs create
unset ORDERX_OWNER_USERNAME ORDERX_OWNER_PASSWORD
sed -i '/^SELLER_PASSWORD=/d' /etc/orderx/runtime.env && systemctl restart orderx   # preflight passa a indicar auth=owner

# 5. HTTPS (Caddy obtém e renova o certificado; HTTP→HTTPS automático)
sed "s/orderx.example.invalid/DOMINIO/" "$OPS/deploy/Caddyfile" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy

# 6. Backup horário cifrado
install -m 0755 "$OPS/deploy/orderx-backup.sh" "$OPS/docs/entrega/snapshot.py" /opt/orderx-ops/
printf 'CHECKOUT_DB=/var/lib/orderx/checkout.sqlite\nAGE_RECIPIENT=%s\nBACKUP_DIR=/mnt/orderx-backup\n' "age1...chave-publica" > /etc/orderx/backup.env; chmod 0600 /etc/orderx/backup.env
chown orderx:orderx /mnt/orderx-backup && chmod 0700 /mnt/orderx-backup
install -m 0644 "$OPS/deploy/orderx-backup.service" "$OPS/deploy/orderx-backup.timer" /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now orderx-backup.timer && systemctl start orderx-backup && ls /mnt/orderx-backup

# 7. Smoke não destrutivo, depois S3–S7 manuais de docs/entrega/04-smoke-aceite.md
"$OPS/deploy/smoke.sh" https://DOMINIO
```

Ensaio de restauro (obrigatório antes de abrir tráfego): numa máquina com a chave privada, `sha256sum -c SHA256SUMS`, `age -d -i key.txt -o restored.sqlite checkout.age`, `python3 snapshot.py restored.sqlite verified.sqlite` (valida integridade e FKs), apagar `sessions` e arrancar a release em loopback contra a cópia.

Alertas mínimos: `systemctl is-failed orderx orderx-backup`, idade de `/mnt/orderx-backup/LAST_OK` < 2 h, espaço livre, expiração TLS.
Limitação de tentativas de login: o Caddy padrão não a inclui. Com senha aleatória de 32 bytes o risco de força bruta é desprezável; registar a aceitação ou adicionar fail2ban/plugin no perímetro.
Alternativa sem gerir VM: Render + Persistent Disk (`CHECKOUT_DB=/var/data/checkout.sqlite`, start `npm run preflight && npm start`); backup e restauro continuam obrigatórios.
