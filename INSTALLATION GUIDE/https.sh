#!/bin/bash
# HTTPS for SOVA (no "Not secure" bar; it can be installed as an app; a phone's camera needs it): Caddy in front of SOVA
# with the server's own certificate authority (CA). The same Caddy and CA as the https.sh of GNEZDO and KOS, so PCs that
# already trust them need nothing more.
#
#   https://<server name>:8444  and  https://<server address>:8444   ->  SOVA
#   http://<server>:8095 keeps working.
#
# Run:  sudo bash https.sh                       (asks; Enter takes the server's name and address)
#       sudo HTTPS_NAMES="nc-server 192.168.1.10" HTTPS_PORT=8444 bash https.sh
#
# SOVA's part is /etc/caddy/sova.caddy, pulled in by one "import" line in /etc/caddy/Caddyfile; nothing else in there is
# changed. If GNEZDO's https.sh is run again later (it writes the whole Caddyfile anew), run this script again too.
set -euo pipefail

APP=/opt/sova
CADDYFILE=/etc/caddy/Caddyfile
SITE=/etc/caddy/sova.caddy
CA_SRC=/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt
CA_WEB=/var/www/sova-ca
CA_SYS=/usr/local/share/ca-certificates/caddy-local-root.crt
HTTPS_PORT=${HTTPS_PORT:-8444}

if [ "$(id -u)" -ne 0 ]; then echo "Zaženi s sudo:  sudo bash $0"; exit 1; fi
if [ ! -f $APP/config.json ]; then echo "SOVA ni nameščena v $APP (glej install.sh)."; exit 1; fi
cd /tmp
PORT=$(python3 -c "import json;print(json.load(open('$APP/config.json'))['Urls'].rsplit(':',1)[1])")
if ! grep -qs ":$HTTPS_PORT" $SITE && ss -ltn "sport = :$HTTPS_PORT" | grep -q LISTEN; then
  echo "Vrata $HTTPS_PORT uporablja drug program. Izberi druga:  sudo HTTPS_PORT=8445 bash $0"; exit 1
fi
DEF="$(hostname) $(hostname -I | awk '{print $1}')"
NAMES=${HTTPS_NAMES:-}
if [ -z "$NAMES" ]; then
  read -rp "Ime in naslov strežnika za https, s presledkom vmes [$DEF]: " NAMES || true
  NAMES=${NAMES:-$DEF}
fi
SITES=$(for n in $NAMES; do printf 'https://%s:%s, ' "$n" "$HTTPS_PORT"; done | sed 's/, $//')
FIRST=${NAMES%% *}

echo "=== 1/3 Caddy ==="
command -v caddy >/dev/null || { export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1; apt-get update -q; apt-get install -y -q caddy; }
caddy version

echo "=== 2/3 Nastavitve ==="
SAVED=$(mktemp -d); trap 'rm -rf "$SAVED"' EXIT
for f in $CADDYFILE $SITE; do [ ! -f $f ] || cp $f "$SAVED/"; done
cat > $SITE <<CADDY
# SOVA over HTTPS (https.sh): a certificate from the server's own CA, as GNEZDO and KOS
$SITES {
	tls internal
	reverse_proxy 127.0.0.1:$PORT
}
CADDY
# GNEZDO and KOS go through the same Caddy: when something is wrong, everything is as it was
put_back() { for f in $CADDYFILE $SITE; do if [ -f "$SAVED/$(basename $f)" ]; then cp "$SAVED/$(basename $f)" $f; else rm -f $f; fi; done; }
OWN=0
if ! grep -qs local_certs $CADDYFILE; then
  # no HTTPS of GNEZDO or KOS on this server: a Caddyfile of our own, which also hands out the CA certificate
  OWN=1
  [ ! -f $CADDYFILE ] || [ -f $CADDYFILE.orig ] || cp $CADDYFILE $CADDYFILE.orig
  HTTP_SITES=$(for n in $NAMES; do printf 'http://%s, ' "$n"; done | sed 's/, $//')
  cat > $CADDYFILE <<CADDY
# Caddy for SOVA (https.sh)
{
	# certificates from the server's own CA (office network, no internet needed)
	local_certs
}

# plain http: the CA certificate for the PCs
$HTTP_SITES {
	handle /ca.crt {
		root * $CA_WEB
		file_server
	}
	handle {
		redir https://{host}:$HTTPS_PORT{uri}
	}
}
CADDY
fi
grep -qxF "import $SITE" $CADDYFILE || printf '\n# SOVA (https.sh)\nimport %s\n' $SITE >> $CADDYFILE
if ! caddy validate --config $CADDYFILE --adapter caddyfile > "$SAVED/log" 2>&1; then
  tail -5 "$SAVED/log"; put_back
  echo "NAPAKA: nastavitve za Caddy niso veljavne. Vse je ostalo, kot je bilo."; exit 1
fi
echo "v redu"

echo "=== 3/3 Zagon in certifikat ==="
systemctl enable -q caddy
# a reload keeps the open connections of all apps; when it is refused (a port in use, for example), say why and try a restart
if ! systemctl reload-or-restart caddy 2>/dev/null; then
  echo "Caddy nastavitev ni prevzel v prvem poskusu:"; journalctl -u caddy -n 6 --no-pager -o cat | cut -c1-300
  sleep 2
  if ! systemctl reload-or-restart caddy 2>/dev/null && ! systemctl restart caddy; then
    put_back; systemctl restart caddy || true
    echo "NAPAKA: Caddy se s temi nastavitvami ne zažene. Vse je ostalo, kot je bilo."; exit 1
  fi
fi
if command -v ufw >/dev/null && ufw status | grep "Status: active" >/dev/null; then
  ufw allow "$HTTPS_PORT/tcp" comment "SOVA HTTPS" >/dev/null; [ $OWN = 0 ] || ufw allow 80/tcp comment "Caddy (CA)" >/dev/null
  echo "požarni zid: vrata $HTTPS_PORT so odprta"
fi
for i in $(seq 1 30); do [ -f $CA_SRC ] && break; sleep 1; done
if [ ! -f $CA_SRC ]; then echo "Caddy ni naredil certifikata:"; journalctl -u caddy -n 30 --no-pager; exit 1; fi
mkdir -p $CA_WEB; cp $CA_SRC $CA_WEB/ca.crt; chmod 644 $CA_WEB/ca.crt
# the server itself trusts it too, so that SOVA can read from KOS over https
if ! cmp -s $CA_SRC $CA_SYS; then install -m 644 $CA_SRC $CA_SYS; update-ca-certificates >/dev/null 2>&1; systemctl restart sova; fi
OK=0
for i in $(seq 1 30); do curl -fs --cacert $CA_SRC --resolve "$FIRST:$HTTPS_PORT:127.0.0.1" "https://$FIRST:$HTTPS_PORT/api/health" && OK=1 && break; sleep 1; done; echo
if [ $OK = 0 ]; then echo "HTTPS SE NE ODZIVA. Zadnja sporočila:"; journalctl -u caddy -n 30 --no-pager; exit 1; fi

IP=$(hostname -I | awk '{print $1}')
echo
echo "HTTPS DELUJE:  $(echo "$SITES" | sed 's/, /  /g')"
if [ $OWN = 0 ]; then echo "Računalniki, ki že zaupajo certifikatu GNEZDA ali KOS, ne potrebujejo nič novega."; fi
echo "Na računalniku, ki certifikata še nima, enkrat (PowerShell, nato klikni Da):"
echo "  Invoke-WebRequest http://$IP/ca.crt -OutFile \$env:TEMP\\streznik-ca.crt; Import-Certificate -FilePath \$env:TEMP\\streznik-ca.crt -CertStoreLocation Cert:\\CurrentUser\\Root"
echo "Nato povsem zapri Edge in odpri  https://$FIRST:$HTTPS_PORT"
echo "Tablica in telefon: glej navodila za namestitev, poglavje HTTPS."
