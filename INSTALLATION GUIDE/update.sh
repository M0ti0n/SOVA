#!/bin/bash
# Updates SOVA to the newest release (or a given version), after a database backup. Users, settings and data are kept.
# Run:  sudo bash update.sh          (newest)
#       sudo bash update.sh 0.1.0    (that version)
set -euo pipefail
APP=/opt/sova; VER=${1:-}
URL=${SOVA_URL:-https://github.com/M0ti0n/SOVA/releases/latest/download/sova-server-linux.tar.gz}
[ -n "$VER" ] && URL="https://github.com/M0ti0n/SOVA/releases/download/v${VER#v}/sova-server-linux.tar.gz"
if [ "$(id -u)" -ne 0 ]; then echo "Zaženi s sudo:  sudo bash $0"; exit 1; fi
if [ ! -f $APP/config.json ]; then echo "SOVA ni nameščena v $APP (glej install.sh)."; exit 1; fi
cd /tmp
PORT=$(python3 -c "import json;print(json.load(open('$APP/config.json'))['Urls'].rsplit(':',1)[1])")
health() { curl -fs "http://localhost:$PORT/api/health"; }
echo "zdaj: $(health || echo 'ne teče')"
echo "=== 1/3 Prenos ==="
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
curl -fL --retry 3 -o "$TMP/sova.tar.gz" "$URL"
tar tzf "$TMP/sova.tar.gz" sova/program/Sova.Api >/dev/null
echo "=== 2/3 Varnostna kopija baze ==="
SAVED=/var/backups/sova/before-update-$(date +%F-%H%M%S).dump
runuser -u postgres -- pg_dump -Fc -f "$SAVED" sova; echo "shranjeno: $SAVED"
echo "=== 3/3 Namestitev in zagon ==="
systemctl stop sova
rm -rf $APP/program.old; mv $APP/program $APP/program.old
tar xzf "$TMP/sova.tar.gz" -C /opt
chown -R root:root $APP/program $APP/risbe
bash $APP/risbe/setup.sh
cp $APP/sova.service /etc/systemd/system/sova.service; systemctl daemon-reload
systemctl start sova
for i in $(seq 1 60); do health >/dev/null && break; sleep 1; done
if health; then echo; echo "POSODOBLJENO. V brskalnikih osveži SOVO."; rm -rf $APP/program.old
else echo "SOVA SE NI ZAGNALA:"; journalctl -u sova -n 40 --no-pager; echo "Prejšnji program je v $APP/program.old, prejšnja baza v $SAVED"; exit 1; fi
