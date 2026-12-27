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

if [ "$(id -u)" -ne 0 ]; then echo "Zaženi s sudo:  sudo bash $0"; exit 1; fi
cd /tmp
step() { echo; echo "=== $* ==="; }
if ! systemctl is-active --quiet sova 2>/dev/null && ss -ltn "sport = :$PORT" | grep -q LISTEN; then
  echo "Vrata $PORT uporablja drug program. Izberi druga:  sudo SOVA_PORT=8096 bash $0"; exit 1
fi

step "1/6 Paketi"
export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_SUSPEND=1   # installing a package must not restart other programs on this server (GNEZDO, its database)
apt-get update -q
apt-get install -y -q postgresql curl openssl python3
systemctl enable --now postgresql
for i in $(seq 1 30); do pg_isready -q && break; sleep 1; done
pg_isready

step "2/6 Prenos"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fL --retry 3 -o "$TMP/sova.tar.gz" "$URL"
tar tzf "$TMP/sova.tar.gz" sova/program/Sova.Api >/dev/null

step "3/6 Baza podatkov za SOVO"
PW=$(openssl rand -hex 24)
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'sova') THEN CREATE ROLE sova LOGIN; END IF;
END \$\$;
ALTER ROLE sova LOGIN PASSWORD '$PW';
SQL
if sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'sova'" | grep -q 1; then
  echo "baza sova že obstaja: ostane"
else
  sudo -u postgres createdb -O sova -E UTF8 -T template0 sova
  echo "baza sova je narejena"
fi

step "4/6 Program in nastavitve"
id sova >/dev/null 2>&1 || useradd --system --home-dir $APP --shell /usr/sbin/nologin sova
systemctl stop sova 2>/dev/null || true
rm -rf $APP/program $APP/risbe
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
bash $APP/risbe/setup.sh

step "5/6 Storitev, požarni zid, nočna kopija"
cp $APP/sova.service /etc/systemd/system/sova.service
systemctl daemon-reload
systemctl enable sova
systemctl restart sova
if command -v ufw >/dev/null && ufw status | grep "Status: active" >/dev/null; then ufw allow "$PORT/tcp" >/dev/null; echo "požarni zid: vrata $PORT so odprta"; fi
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
  log "baza shranjena: $DIR/sova-$DAY.dump"
else
  rm -f "$DIR/sova-$DAY.dump.part"; log "NAPAKA: varnostna kopija baze ni uspela"; exit 1
fi
tar czf "$DIR/sova-files-$DAY.tar.gz" -C /opt/sova --exclude=data/cache --exclude=data/backups --exclude=data/logs config.json data && log "nastavitve shranjene"
find "$DIR" -maxdepth 1 -name 'sova-*' -mtime +30 -delete
BACKUP
chmod 755 /usr/local/bin/sova-backup
echo '30 2 * * * root /usr/local/bin/sova-backup >/dev/null 2>&1' > /etc/cron.d/sova-backup
echo "varnostna kopija vsako noč ob 2:30 v /var/backups/sova"

step "6/6 Preverjanje"
for i in $(seq 1 60); do curl -fs "http://localhost:$PORT/api/health" && break; sleep 1; done; echo
if curl -fs "http://localhost:$PORT/api/health" >/dev/null; then
  echo; echo "SOVA TEČE:  http://$(hostname -I | awk '{print $1}'):$PORT"
  echo "Prijavi se kot Admin (brez gesla) in takoj nastavi geslo: meni SOVA -> Nastavitve -> Osebno"
else
  echo "SOVA NE ODGOVARJA. Zadnja sporočila:"; journalctl -u sova -n 60 --no-pager; exit 1
fi
