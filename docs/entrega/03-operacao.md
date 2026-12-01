# Operação candidata · Linux, systemd e Caddy
Executar no destino apenas após autorização. Preparar Linux suportado com Git, Python 3/sqlite3, age, Caddy e Node 24 validado disponível em /usr/bin/node. Requer domínio com DNS para o host, portas públicas 80/443, SSH por chave restrito ao operador. Porta 3000 apenas em loopback. Reservar espaço para DB, WAL, dois releases, snapshot e crescimento. Configurar alertas para espaço livre, erros HTTP, reinícios, idade do último backup e expiração TLS.

## Instalar release imutável
Como administrador criar utilizador de serviço sem login (useradd --system --home-dir /var/lib/orderx --shell /usr/sbin/nologin orderx); instalar /var/lib/orderx com dono orderx e modo 0700. Criar /srv/orderx/releases para o operador de release e /etc/orderx com modo 0700 root. Obter SHA aprovado da integração, conferir registo Manus. Como operador de build, com acesso de leitura ao repo:
```sh
set -eu
: "${SHA:?SHA completo aprovado}"
REL=/srv/orderx/releases/$SHA
git clone https://github.com/rightware-corporations/checkout.git "$REL"
git -C "$REL" checkout --detach "$SHA"
test "$(git -C "$REL" rev-parse HEAD)" = "$SHA"
cd "$REL"
node -e "if(process.versions.node.split('.')[0]!=='24')process.exit(1);require('node:sqlite')"
npm ci
BUILD_DB_DIR=$(mktemp -d)
CHECKOUT_DB="$BUILD_DB_DIR/build.sqlite" ORDERX_REVIEW=0 npm run build
```
Guardar log e versões. Tornar release legível pela conta orderx, sem escrita no código. Criar .next/cache gravável por orderx se necessário. Como administrador instalar ficheiro /etc/orderx/runtime.env modo 0600 root com NODE_ENV=production, ORDERX_REVIEW=0, CHECKOUT_DB=/var/lib/orderx/checkout.sqlite e SELLER_PASSWORD aleatória longa fornecida pelo gestor de segredos. Nunca versionar valores reais. Fixar o symlink current só após build e ensaio em cópia isolada. Em primeira instalação criar DB nova apenas se o operador confirmar ausência de dados a migrar.
```sh
ln -s "$REL" /srv/orderx/current.next
mv -Tf /srv/orderx/current.next /srv/orderx/current
```
Instalar orderx.service em /etc/systemd/system/, validar com systemd-analyze verify, executar systemctl daemon-reload e systemctl enable --now orderx. Manter a aplicação acessível apenas em loopback até ensaio de recuperação, gate F3, controlo perimetral e autorização do host. Só depois incorporar bloco Caddyfile no proxy existente substituindo o domínio reservado; validar com caddy validate --config /etc/caddy/Caddyfile antes de recarregar. O modelo não implementa restrição de acesso: preparar manutenção/acesso controlado para validar S1–S7 e obter autorização de go-live antes de admitir clientes. Confirmar TLS, renovação, redireccionamento e limite de tentativas de login no perímetro. O bloqueio de /maqueta requer que a integração resolva as ligações na landing. Revalidar política de logs para não reter cookies, formulários, contactos nem URLs sensíveis.

## Backup e restauro
Proposta sujeita ao cliente: cópia horária, 24 horárias e 7 diárias, RPO até 1 h se a cópia externa estiver verificada, RTO alvo 2 h a medir. Reservar destino externo cifrado e chave privada recuperável pelo operador secundário. Em cada janela, o job com acesso de leitura à DB executa:
```sh
set -eu
umask 077
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
python3 /opt/orderx-ops/snapshot.py /var/lib/orderx/checkout.sqlite "$stage/db"
: "${AGE_RECIPIENT:?chave publica do cofre}"
: "${BACKUP_DIR:?destino externo privado montado}"
mountpoint -q "$BACKUP_DIR"
file=$(mktemp -d "$BACKUP_DIR/orderx-XXXXXXXX")/checkout.age
age -r "$AGE_RECIPIENT" -o "$file.part" "$stage/db"
mv "$file.part" "$file"
(cd "$(dirname "$file")" && sha256sum checkout.age > SHA256SUMS)
```
Instalar snapshot.py do pacote em /opt/orderx-ops/. Agendar o job e alertar se falhar; aplicar retenção só a cópias completas verificadas. Registar fora da VM o SHA da release, hora UTC, caminho do objecto e digest por canal protegido. O backup inclui sessões e dados pessoais. Também guardar configuração, segredo sob custódia separada, release e acesso DNS. Documentação [API de backup SQLite](https://sqlite.org/backup.html).

Ensaio: em directório novo 0700, conferir checksum com sha256sum -c no directório da cópia, decifrar com age -d -i "$KEY" -o "$STAGE/restored.sqlite" "$FILE", executar snapshot.py sobre o ficheiro decifrado para validar integridade e chaves externas. Arrancar a release correspondente em loopback contra uma cópia, sem tráfego público, e reconciliar contagens e último pedido autorizado. Medir perda temporal e tempo de retorno. Ao restaurar para operação: bloquear escritas no proxy, parar serviço, preservar **directório completo** actual incluindo WAL/SHM sob outro nome no mesmo filesystem. Preparar directório novo 0700 com DB recuperada, dono orderx e ficheiro 0600. Revogar sessões na cópia com `sqlite3 -bail "$STAGE/restored.sqlite" 'PRAGMA foreign_keys=ON; BEGIN IMMEDIATE; DELETE FROM sessions; COMMIT;'` antes de a instalar. As sessões de equipa dependem de `sessions` via ON DELETE CASCADE; confirmar contagens zero nas duas tabelas da release integrada e `PRAGMA foreign_key_check` vazio antes de arrancar. Não executar sobre a base activa. Iniciar, fazer smoke em manutenção, só então reabrir. Se disco for mountpoint, manter o mount e mover o conjunto de ficheiros para quarentena com serviço parado. Nunca colocar DB recuperada junto de sidecars antigos.

## Actualização e rollback
Preparar nova release lado a lado, testar contra snapshot em staging, verificar espaço e apontar SHA antigo/novo. Fechar escrita, drenar pedidos e parar serviço, criar backup final verificável. Trocar symlink atomicamente, arrancar nova versão, smoke em acesso restrito. Reabrir após reconciliação. Em falha antes de reabrir, parar serviço e repor o par release anterior + snapshot imediatamente anterior. Após entradas novas, congelar e preservar DB actual, quantificar pedidos posteriores; restaurar para ambiente separado e reconciliar com o operador antes de qualquer substituição. Regresso só de binário exige prova de compatibilidade do esquema. Se recuperação falhar manter manutenção e escalar para integração. Rotação de segredo: em manutenção parar serviço, trocar segredo, apagar sessões da DB correcta, reiniciar e testar login/logout.