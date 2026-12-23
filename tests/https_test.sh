#!/bin/bash
# HTTPS on an installed SOVA (sudo, a throwaway server: it rewrites /etc/caddy). Needs fake_kos.py on 8099.
set -euo pipefail
cd "$(dirname "$0")/.."
N=$(hostname); IP=$(hostname -I | awk '{print $1}'); J=$(mktemp); ok() { echo "ok  $*"; }
run() { HTTPS_NAMES="$N $IP" bash "INSTALLATION GUIDE/https.sh"; }
api() { curl -fsS -b $J -c $J -H 'Content-Type: application/json' -X "$1" "https://$N:8444/api$2" ${3:+-d "$3"}; }

run
curl -fs "https://$N:8444/api/health" >/dev/null; curl -fs "https://$IP:8444/api/health" >/dev/null; ok "by name and by address, with a certificate this server trusts"
curl -fs "http://$IP/ca.crt" | openssl x509 -noout -subject; ok "hands out the certificate for the PCs"
[ "$(curl -s -o /dev/null -w '%{redirect_url}' "http://$N/")" = "https://$N:8444/" ]; curl -fs "http://$N:8095/api/health" >/dev/null; ok "plain http still works"
curl -fs "https://$N:8444/favicon.ico" >/dev/null; for i in $(curl -fs "https://$N:8444/sova.webmanifest" | python3 -c "import json,sys;print(*(i['src'] for i in json.load(sys.stdin)['icons']))"); do curl -fs "https://$N:8444$i" >/dev/null; done; ok "has an icon for an installed app"
api POST /auth/signin '{"name":"Admin","password":""}' >/dev/null; api GET /state >/dev/null; ok "signs in"
(timeout 4 curl -sN -b $J "https://$N:8444/api/live" || true) | grep -q '^data: '; ok "live updates come through"
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -d '{"name":"x","password":"x"}' "https://$IP:8444/api/auth/signin"; journalctl -u sova --no-pager | tail -20 | grep "refused from" | grep -vq "127.0.0.1"; ok "knows which computer it is talking to"

# some of GitHub's machines have a program of their own on 443: GNEZDO's stand-in goes elsewhere then
G=443; systemctl stop caddy; if ss -ltn 'sport = :443' | grep -q LISTEN; then ss -ltnp 'sport = :443'; G=7443; fi; systemctl start caddy
# GNEZDO's https.sh was run again: a whole new Caddyfile, without SOVA; and KOS on 8443
cat > /etc/caddy/Caddyfile <<CADDY
{
	local_certs
}
https://$N:$G {
	tls internal
	respond "GNEZDO"
}
https://$N:8443 {
	tls internal
	reverse_proxy 127.0.0.1:8099
}
CADDY
cp /etc/caddy/Caddyfile /tmp/before; run; run
[ "$(curl -fs "https://$N:$G/")" = GNEZDO ]; curl -fs "https://$N:8444/api/health" >/dev/null; [ "$(grep -c sova.caddy /etc/caddy/Caddyfile)" = 1 ]; head -n "$(wc -l < /tmp/before)" /etc/caddy/Caddyfile | cmp - /tmp/before; ok "joins GNEZDO's Caddy, changes nothing of GNEZDO, and can be run again"

for i in $(seq 4); do cp /tmp/before /etc/caddy/Caddyfile; run > /tmp/out 2>&1 || { cat /tmp/out; exit 1; }; grep -A7 "prvem poskusu" /tmp/out || true; [ "$(curl -fs "https://$N:$G/")" = GNEZDO ]; done; ok "four more times in a row"
api PUT /settings/kos "{\"url\":\"https://$N:8443\",\"key\":\"kos_test\"}" >/dev/null
[ "$(api GET /state | grep -o '"url": *"https://[^"]*' | grep -c "https://$N:8443/#/")" -ge 1 ]; ok "reads from KOS over https, and its links open over https"

echo "gibberish {" >> /etc/caddy/Caddyfile; cp /etc/caddy/Caddyfile /tmp/before; cp /etc/caddy/sova.caddy /tmp/site
if run; then echo "must refuse"; exit 1; fi
cmp /etc/caddy/Caddyfile /tmp/before; cmp /etc/caddy/sova.caddy /tmp/site; curl -fs "https://$N:$G/" >/dev/null; curl -fs "https://$N:8444/api/health" >/dev/null; ok "a faulty Caddyfile: refuses, puts everything back, and all keeps running"
echo; echo "https works"
