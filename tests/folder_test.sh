#!/bin/bash
# drawings-folder.sh with a real SMB server (sudo, a throwaway server: installs Samba, changes /etc/fstab). SOVA must have the order N26-0668.
set -euo pipefail
cd "$(dirname "$0")/.."; run() { bash "INSTALLATION GUIDE/drawings-folder.sh" "$@"; }
ok() { echo "ok  $*"; }; J=$(mktemp); api() { curl -sS --max-time 40 -b $J -c $J -H 'Content-Type: application/json' -X "$1" "http://localhost:8095/api$2" ${3:+-d "$3"}; }
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1; apt-get install -y -q samba cifs-utils >/dev/null
/opt/sova/risbe-env/bin/python tests/sample_drawings.py /srv/smb/orders; mkdir -p "/srv/smb/by year/NAROCILA 2025/N25-0001 STARO/RISBE" "/srv/smb/by year/NAROCILA 2026" "/srv/smb/nothing/slike"; for n in $(seq -w 3000); do mkdir -p "/srv/smb/orders/N24-$n STROJ/RISBE"; done; cp -r "/srv/smb/orders/N26-0668 HOPPER" "/srv/smb/by year/NAROCILA 2026/"; chmod -R a+rX /srv/smb
useradd -M reader 2>/dev/null || true; printf 'skrivno geslo#1\nskrivno geslo#1\n' | smbpasswd -s -a reader >/dev/null
printf '[global]\nmap to guest = never\n[narocila]\npath = /srv/smb/orders\nvalid users = reader\nread only = no\n[RISBE NOVE]\npath = /srv/smb\nvalid users = reader\n' > /etc/samba/smb.conf; systemctl restart smbd
api POST /auth/signin '{"name":"Admin","password":""}' >/dev/null; O=$(api GET /state | python3 -c "import json,sys;print(next(o['id'] for o in json.load(sys.stdin)['orders'] if o['number']=='N26-0668'))")
# GitHub's machines have a disk of their own on /mnt that is not always there; an ordinary server does not
grep -v '^#' /etc/fstab; systemctl --no-pager list-units --all 'mnt*' | head -5; sed -i -E 's#^([^\#]\S*\s+/mnt\s)#\#\1#' /etc/fstab; systemctl daemon-reload
api PUT /settings/drawings '{"path":""}' >/dev/null; cp /etc/fstab /tmp/fstab
export SOVA_SMB_USER=reader SOVA_SMB_PASSWORD='skrivno geslo#1'
bad() { if SOVA_SHARE="$1" run > /tmp/out 2>&1; then cat /tmp/out; echo "must fail"; exit 1; fi; grep -E "$2" /tmp/out || { cat /tmp/out; exit 1; }; cmp /etc/fstab /tmp/fstab; }
SOVA_SMB_PASSWORD=narobe bad '\\127.0.0.1\narocila' "zavrnil uporabnika"; bad '\\127.0.0.1\ni-te-mape' "te mape tam ni"; bad 'P:\narocila' "ni pot do mape"; bad '\\127.0.0.1\RISBE NOVE\nothing' "map naročil .* tu ni"
systemctl stop smbd; bad '\\127.0.0.1\narocila' "ne odgovarja"; systemctl start smbd; sleep 2
[ ! -e /etc/sova-risbe ]; ok "wrong password, no such folder, a drive letter, the wrong folder: says which, changes nothing"

SOVA_SHARE='\\127.0.0.1\narocila' run; [ "$(stat -c %a /etc/sova-risbe)" = 600 ]
files() { api GET "/orders/$O/files"; }; has() { files > /tmp/files; grep -q '"1606-10-01 Plosca.dxf"' /tmp/files; }
S=$SECONDS; has; echo "3000 orders: found in $((SECONDS - S)) s"; [ $((SECONDS - S)) -lt 10 ]; curl -fsS -b $J -o /tmp/f "http://localhost:8095/api/orders/$O/file?name=scan001.pdf"; cmp /tmp/f "/srv/smb/orders/N26-0668 HOPPER/RISBE/scan001.pdf"; ok "SOVA finds and opens the drawings over there"
if touch /mnt/narocila/x 2>/dev/null; then exit 1; fi; runuser -u nobody -- ls /mnt/narocila >/dev/null; ok "nobody on this server can write there, KOS can read too"

unset SOVA_SHARE; echo | run > /tmp/out; grep -q "že povezana:  //127.0.0.1/narocila" /tmp/out; grep -q DELUJE /tmp/out; [ "$(grep -c /mnt/narocila /etc/fstab)" = 1 ]; ok "a connection that is there already is used"
systemctl stop smbd; S=$SECONDS; files > /tmp/out; cat /tmp/out; echo; grep -q '"code":"drawingsFolder"' /tmp/out; echo "answered after $((SECONDS - S)) s"; [ $((SECONDS - S)) -lt 30 ]; curl -fs http://localhost:8095/api/health >/dev/null; api GET /state > /tmp/state; grep -q N26-0668 /tmp/state; ok "that server is off: SOVA says so and everything else works"
systemctl start smbd; for i in $(seq 30); do has && break; sleep 3; done; has; ok "and when it is back, so are the drawings"

SOVA_SHARE='//127.0.0.1/RISBE NOVE/by year/' run > /tmp/out; cat /tmp/out; grep -q "v podmapah" /tmp/out; has; [ "$(grep -c /mnt/narocila /etc/fstab)" = 1 ]; ok "a path with spaces, orders inside folders by year"
umount -l /mnt/narocila || true; systemctl daemon-reload; systemctl restart mnt-narocila.automount; has; ok "connects by itself after a restart"

if run Skupno > /tmp/out 2>&1; then exit 1; fi; SOVA_SHARE='\\127.0.0.1\RISBE NOVE' run skupno > /tmp/out; cat /tmp/out; grep -q "vpiši:  /mnt/sova/skupno" /tmp/out; runuser -u sova -- ls "/mnt/sova/skupno/by year" >/dev/null; if touch /mnt/sova/skupno/x 2>/dev/null; then exit 1; fi
[ "$(stat -c %a /etc/sova-mapa-skupno)" = 600 ]; has; [ "$(grep -c /mnt/narocila /etc/fstab)" = 1 ]; [ "$(runuser -u postgres -- psql -tAc "SELECT value FROM setting WHERE key = 'drawings.root'" sova)" = /mnt/narocila ]; ok "another folder, for the files SOKOL finds: beside the orders, which stay as they are"
echo; echo "another server works"
