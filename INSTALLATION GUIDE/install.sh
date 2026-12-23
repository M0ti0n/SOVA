#!/bin/bash
# SOVA server on Linux (Ubuntu / Debian) with PostgreSQL. It can be the same server as GNEZDO: SOVA gets its own
# database, its own folder (/opt/sova) and its own port, and touches nothing of GNEZDO.
#
# Run:  sudo bash install.sh
# Another port:  sudo SOVA_PORT=8096 bash install.sh
# Safe to run again: the database and the settings are kept (the database password is renewed).
set -euo pipefail

PORT=${SOVA_PORT:-8095}
URL=${SOVA_URL:-https://github.com/M0ti0n/SOVA/releases/latest/download/sova-server-linux.tar.gz}
APP=/opt/sova
CFG=$APP/config.json

if [ "$(id -u)" -ne 0 ]; then echo "Run it with sudo:  sudo bash $0"; exit 1; fi
cd /tmp
step() { echo; echo "=== $* ==="; }
if ! systemctl is-active --quiet sova 2>/dev/null && ss -ltn "sport = :$PORT" | grep -q LISTEN; then
  echo "Port $PORT is used by another program. Choose another:  sudo SOVA_PORT=8096 bash $0"; exit 1
fi

step "1/6 Packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q postgresql curl openssl python3
systemctl enable --now postgresql
for i in $(seq 1 30); do pg_isready -q && break; sleep 1; done
pg_isready

step "2/6 Download"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fL --retry 3 -o "$TMP/sova.tar.gz" "$URL"
tar tzf "$TMP/sova.tar.gz" sova/program/Sova.Api >/dev/null

step "3/6 SOVA's own database"
PW=$(openssl rand -hex 24)
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sova') THEN CREATE ROLE sova LOGIN; END IF;
END \$\$;
ALTER ROLE sova LOGIN PASSWORD '$PW';
SQL
if sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'sova'" | grep -q 1; then
  echo "database sova is there already: kept"
else
  sudo -u postgres createdb -O sova -E UTF8 -T template0 sova
  echo "database sova created"
fi

step "4/6 Program and settings"
id sova >/dev/null 2>&1 || useradd --system --home-dir $APP --shell /usr/sbin/nologin sova
systemctl stop sova 2>/dev/null || true
rm -rf $APP/program
tar xzf "$TMP/sova.tar.gz" -C /opt
[ -f "$CFG" ] || cp $APP/config.example.json "$CFG"
SOVA_PW="$PW" SOVA_PORT="$PORT" SOVA_TZ="$(timedatectl show -p Timezone --value 2>/dev/null || echo UTC)" python3 - "$CFG" <<'PY'
import json, os, sys
p = sys.argv[1]
c = json.load(open(p, encoding="utf-8"))
c["ConnectionStrings"]["Sova"] = "Host=localhost;Port=5432;Database=sova;Username=sova;Password=" + os.environ["SOVA_PW"]
c["Urls"] = "http://0.0.0.0:" + os.environ["SOVA_PORT"]
c.setdefault("Sova", {})["TimeZone"] = os.environ["SOVA_TZ"]
json.dump(c, open(p, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
PY
mkdir -p $APP/data
chown -R root:root $APP; chown -R sova:sova $APP/data "$CFG"
chmod 700 $APP/data; chmod 600 "$CFG"
unset PW

step "5/6 Service, firewall, nightly backup"
cp $APP/sova.service /etc/systemd/system/sova.service
systemctl daemon-reload
systemctl enable sova
systemctl restart sova
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow "$PORT/tcp" >/dev/null; echo "firewall: port $PORT opened"; fi
install -d -o postgres -g postgres -m 700 /var/backups/sova
cat > /usr/local/bin/sova-backup <<'BACKUP'
#!/bin/bash
# SOVA nightly backup: the database and the settings, kept 30 days in /var/backups/sova.
# Its messages:  journalctl -t sova-backup
set -uo pipefail
DIR=/var/backups/sova; DAY=$(date +%F)
log() { logger -t sova-backup "$*"; echo "$*"; }
cd /tmp
if runuser -u postgres -- pg_dump -Fc sova > "$DIR/sova-$DAY.dump.part" && mv "$DIR/sova-$DAY.dump.part" "$DIR/sova-$DAY.dump"; then
  log "database saved: $DIR/sova-$DAY.dump"
else
  rm -f "$DIR/sova-$DAY.dump.part"; log "ERROR: database backup failed"; exit 1
fi
tar czf "$DIR/sova-files-$DAY.tar.gz" -C /opt/sova config.json data && log "settings saved"
find "$DIR" -maxdepth 1 -name 'sova-*' -mtime +30 -delete
BACKUP
chmod 755 /usr/local/bin/sova-backup
echo '30 2 * * * root /usr/local/bin/sova-backup >/dev/null 2>&1' > /etc/cron.d/sova-backup
echo "nightly backup at 2:30 into /var/backups/sova"

step "6/6 Check"
for i in $(seq 1 60); do curl -fs "http://localhost:$PORT/api/health" && break; sleep 1; done; echo
if curl -fs "http://localhost:$PORT/api/health" >/dev/null; then
  echo; echo "SOVA IS RUNNING:  http://$(hostname -I | awk '{print $1}'):$PORT"
  echo "Sign in as Admin (no password) and set a password at once: SOVA menu -> Nastavitve -> Osebno"
else
  echo "SOVA DID NOT ANSWER. Last messages:"; journalctl -u sova -n 60 --no-pager; exit 1
fi
