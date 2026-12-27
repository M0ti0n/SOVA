#!/bin/bash
# The version of SOVA on this server: check, update, go back. A copy of the database is made before every change.
#
#   sudo bash /opt/sova/update.sh --check     which version runs, which ones are out; changes nothing
#   sudo bash /opt/sova/update.sh             the newest version
#   sudo bash /opt/sova/update.sh 0.1.0       that version, also an older one
#
# Users, settings and data are kept. When an older version cannot work with the database as a newer one left it, the copy
# made before that update is put back too; the script says so and asks first (SOVA_YES=da answers for scripts).
# When the new version does not start, the version before is put back by itself.
set -euo pipefail

# this file is replaced by the update: run from a copy, so that bash never reads a half-changed script
if [ -z "${SOVA_UPDATE_COPY:-}" ]; then
  COPY=$(mktemp /tmp/sova-update.XXXXXX); cp "$0" "$COPY"
  SOVA_UPDATE_COPY=$COPY SOVA_UPDATE_FROM=$0 exec bash "$COPY" "$@"
fi
TMP=$(mktemp -d); trap 'rm -rf "$TMP" "$SOVA_UPDATE_COPY"' EXIT

APP=/opt/sova; BACKUPS=/var/backups/sova; REPO=M0ti0n/SOVA; WANT=${1:-}; WANT=${WANT#v}
SELF="sudo bash ${SOVA_UPDATE_FROM:-$APP/update.sh}"
die() { echo; echo "NAPAKA: $*"; exit 1; }
[ "$(id -u)" -eq 0 ] || { echo "Zaženi s sudo:  $SELF $*"; exit 1; }
[ -f $APP/config.json ] || die "SOVA ni nameščena v $APP (glej install.sh)."
[[ "$WANT" =~ ^(--check|[0-9]+\.[0-9]+\.[0-9]+)?$ ]] || die "Ne razumem »$WANT«. Primeri:  $SELF --check   $SELF   $SELF 0.1.0"
cd /tmp

PORT=$(python3 -c "import json;print(json.load(open('$APP/config.json'))['Urls'].rsplit(':',1)[1])")
health() { curl -fs --max-time 5 "http://localhost:$PORT/api/health"; }
starts() { systemctl start sova || true; for _ in $(seq 1 "${SOVA_WAIT:-60}"); do health >/dev/null && return 0; sleep 1; done; return 1; }
version() { grep -oE '"Sova\.Api/[0-9.]+"' "$1/Sova.Api.deps.json" 2>/dev/null | head -1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' || echo "?"; }
older() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ]; }
db() { runuser -u postgres -- "$@"; }
# the database steps (numbered SQL files): the last one a program knows, and the last one the database has
knows() { grep -aoE '[0-9]{3}-[a-z0-9-]+\.sql' "$1/Sova.Api.dll" | sort -u | tail -1 | cut -c1-3; }
has() { db psql -tAc "SELECT coalesce(max(left(name, 3)), '000') FROM migration" "${1:-sova}"; }
restore() {   # into a new database first: when it fails, the one in use is still there
  db dropdb --if-exists sova_restore; db createdb -O sova -E UTF8 -T template0 sova_restore
  db pg_restore --exit-on-error -d sova_restore < "$1" && db dropdb --force sova && db psql -q -c "ALTER DATABASE sova_restore RENAME TO sova"
}

NOW=$(version $APP/program)
WEB=https://github.com/$REPO
# from GitHub's ordinary pages, not its API: that one answers only 60 times an hour for a whole office
newest() { curl -fsS --retry 2 --max-time 20 -o /dev/null -w '%{redirect_url}' "$WEB/releases/latest" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+$'; }
list() {
  curl -fs --retry 2 --max-time 20 "$WEB/releases.atom" | python3 -c "
import re, sys
for e in re.findall(r'<entry>.*?</entry>', sys.stdin.read(), re.S):
    v = re.search(r'/releases/tag/v([0-9]+[.][0-9]+[.][0-9]+)\"', e); d = re.search(r'<updated>(....)-(..)-(..)', e)
    if v and d: print(v[1], f'{int(d[3])}. {int(d[2])}. {d[1]}')" | sort -rV
}
if [ "$WANT" = --check ] || [ -z "${SOVA_URL:-}" ]; then NEWEST=$(newest) || die "GitHub ne odgovarja (internet?). Nič ni spremenjeno. Nameščena je $NOW."; fi

if [ "$WANT" = --check ]; then
  echo "Nameščena:   $NOW$(health >/dev/null && echo ", teče" || echo ", NE TEČE (journalctl -u sova -n 40)")"
  echo "Najnovejša:  $NEWEST"
  LIST=$(list) || LIST=""; [ -z "$LIST" ] || { echo; echo "Zadnje različice:"; }
  while read -r v d; do [ -z "$v" ] || echo "  $v   $d$([ "$v" != "$NOW" ] || echo "   <- nameščena")"; done <<<"$LIST"
  echo
  if older "$NOW" "$NEWEST"; then echo "Posodobitev:  $SELF"; else echo "SOVA je posodobljena."; fi
  exit 0
fi

if [ -z "${SOVA_URL:-}" ]; then
  if [ -z "$WANT" ] && ! older "$NOW" "$NEWEST"; then echo "Nameščena je $NOW, novejše ni. Nič ni spremenjeno."; exit 0; fi
  WANT=${WANT:-$NEWEST}
  [ "$WANT" != "$NOW" ] || { echo "Različica $NOW je že nameščena. Nič ni spremenjeno."; exit 0; }
  SOVA_URL=$WEB/releases/download/v$WANT/sova-server-linux.tar.gz
  CODE=$(curl -sIL --retry 2 --max-time 30 -o /dev/null -w '%{http_code}' "$SOVA_URL" || true)
  [ "$CODE" != 404 ] || die "Različice $WANT ni. Zadnje različice: $(list | cut -d' ' -f1 | tr '\n' ' ')"
fi

echo "=== 1/3 Prenos ==="
curl -fL --retry 3 -o "$TMP/sova.tar.gz" "$SOVA_URL" || die "Prenos ni uspel. Nič ni spremenjeno."
tar xzf "$TMP/sova.tar.gz" -C "$TMP" && [ -x "$TMP/sova/program/Sova.Api" ] || die "Paket ni cel. Nič ni spremenjeno."
NEW=$(version "$TMP/sova/program"); BACK=0; ! older "$NEW" "$NOW" || BACK=1
echo "$NOW -> $NEW"

# going back over a change of the database: the newest copy the older version understands
OLDDB=""; KNOWS=$(knows "$TMP/sova/program"); HAS=$(has)
if [[ "$HAS" > "$KNOWS" ]]; then
  while read -r f; do n=${f##*-db}; n=${n%.dump}; if [[ ! "$n" > "$KNOWS" ]]; then OLDDB=$f; break; fi; done < <(ls -t $BACKUPS/before-update-*-db[0-9][0-9][0-9].dump 2>/dev/null || true)
  [ -n "$OLDDB" ] || die "Različica $NEW ne zna delati s to bazo, kopije od prej pa v $BACKUPS ni. Nič ni spremenjeno."
  echo
  echo "POZOR: novejša različica je spremenila bazo, zato $NEW potrebuje bazo od prej."
  echo "Baza bo vrnjena na stanje:  $(date -r "$OLDDB" '+%-d. %-m. %Y ob %H:%M')"
  echo "Vse, kar je bilo v SOVI narejeno po tem, se bo izgubilo (premiki, potrditve, opombe, uporabniki)."
  echo "Sedanja baza se prej shrani, tako da se lahko vrneš tudi nazaj."
  A=${SOVA_YES:-}; [ -n "$A" ] || { echo -n "Nadaljujem? Vpiši da: "; { read -r A </dev/tty; } 2>/dev/null || true; }
  [ "${A,,}" = da ] || { echo "Nič ni spremenjeno."; exit 1; }
fi

echo "=== 2/3 Varnostna kopija baze ==="
systemctl stop sova
SAVED=$BACKUPS/before-update-$NOW-$(date +%F-%H%M%S)-db$HAS.dump
if ! db pg_dump -Fc sova > "$SAVED"; then rm -f "$SAVED"; systemctl start sova; die "Kopija baze ni uspela. SOVA $NOW teče naprej."; fi
echo "shranjeno: $SAVED"

echo "=== 3/3 Namestitev in zagon ==="
rm -rf $APP/program.old $APP/risbe.old
mv $APP/program $APP/program.old; [ ! -d $APP/risbe ] || mv $APP/risbe $APP/risbe.old
mv "$TMP/sova/program" $APP/program; [ ! -d "$TMP/sova/risbe" ] || mv "$TMP/sova/risbe" $APP/risbe
cp $APP/sova.service "$TMP/service.old"
cp "$TMP/sova/sova.service" "$TMP/sova/config.example.json" $APP/
# the scripts only ever get newer: an older version must still find its way forward again
[ $BACK = 1 ] || for f in update.sh https.sh drawings-folder.sh; do [ ! -f "$TMP/sova/$f" ] || cp "$TMP/sova/$f" $APP/; done
[ -f $APP/update.sh ] || cp "$SOVA_UPDATE_COPY" $APP/update.sh
for f in program risbe sova.service config.example.json update.sh https.sh drawings-folder.sh; do [ ! -e $APP/$f ] || chown -R root:root $APP/$f; done
chmod 755 $APP/program; [ ! -d $APP/risbe ] || chmod 755 $APP/risbe; chmod 644 $APP/*.sh
[ ! -f $APP/risbe/setup.sh ] || bash $APP/risbe/setup.sh
cp $APP/sova.service /etc/systemd/system/sova.service; systemctl daemon-reload
if { [ -z "$OLDDB" ] || restore "$OLDDB"; } && starts; then
  rm -rf $APP/program.old $APP/risbe.old
  # the diagnostic log does not belong into every nightly copy
  [ ! -f /usr/local/bin/sova-backup ] || grep -q data/logs /usr/local/bin/sova-backup || sed -i 's#--exclude=data/backups#--exclude=data/backups --exclude=data/logs#' /usr/local/bin/sova-backup
  echo; echo; [ $BACK = 1 ] && echo "VRNJENO: $NOW -> $NEW" || echo "POSODOBLJENO: $NOW -> $NEW"
  echo "V brskalnikih osveži SOVO (Ctrl+F5)."
  exit 0
fi

echo; echo "RAZLIČICA $NEW SE NI ZAGNALA. Zadnja sporočila:"; journalctl -u sova -n 30 --no-pager || true
echo; echo "Vračam $NOW ..."
systemctl stop sova || true
rm -rf $APP/program; mv $APP/program.old $APP/program
if [ -d $APP/risbe.old ]; then rm -rf $APP/risbe; mv $APP/risbe.old $APP/risbe; fi
cp "$TMP/service.old" $APP/sova.service; cp $APP/sova.service /etc/systemd/system/sova.service; systemctl daemon-reload
if { [ "$(has 2>/dev/null)" = "$HAS" ] && [ -z "$OLDDB" ]; } || restore "$SAVED"; then
  if starts; then echo; echo "SOVA $NOW spet teče, podatki so ostali. Pošlji sporočila zgoraj."; exit 1; fi
fi
die "Tudi $NOW se ne zažene. Kopija baze je v $SAVED."
