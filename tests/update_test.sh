#!/bin/bash
# update.sh on an installed SOVA (sudo, a throwaway server). $1: a folder with sova/ of a made-up version 9.9.9 that also changes
# the database (900-test.sql). Going back uses the real 0.1.0 from GitHub.
set -euo pipefail
cd "$(dirname "$0")/.."; NEXT=$1; U="bash /opt/sova/update.sh"
ok() { echo "ok  $*"; }; ver() { curl -fs http://localhost:8095/api/health | grep -oE '[0-9]+\.[0-9]+\.[0-9]+'; }
q() { runuser -u postgres -- psql -tAc "$1" sova; }; last() { q "SELECT max(name) FROM migration"; }; is() { [ "$1" = "$2" ] || { echo "expected '$2', got '$1'"; exit 1; }; }
cd /tmp
tar czf /tmp/next.tar.gz -C "$NEXT" sova
# start as on a server that has the real 0.1.0: its database (without the later steps) and its program
q "DROP TRIGGER track ON hall; ALTER TABLE zone DROP COLUMN hall_id; DROP TABLE hall; DROP TABLE stage; DROP FUNCTION parts_open; DROP TABLE advice; DROP TABLE ai_key; DROP TABLE bad_part; DROP TABLE kos_change; DROP TABLE nested; DROP TABLE not_cut; DROP FUNCTION order_key; DROP FUNCTION sign_of; ALTER TABLE drawing DROP COLUMN sign; DROP INDEX drawing_no; ALTER TABLE zone DROP COLUMN capacity; ALTER TABLE drawing DROP COLUMN single; ALTER TABLE event DROP COLUMN items, ADD COLUMN item_id bigint; DELETE FROM migration WHERE name > '002-drawings.sql'"
SOVA_URL=https://github.com/M0ti0n/SOVA/releases/download/v0.1.0/sova-server-linux.tar.gz $U > /tmp/out 2>&1 || { cat /tmp/out; exit 1; }
is "$(last)" 002-drawings.sql; rm -f /var/backups/sova/before-update-*; ZONES=$(q "SELECT count(*) FROM zone"); ok "0.1.0 from GitHub, as the first servers have it"
FIRST=$(ver); BASE=$(last); q "INSERT INTO person (name) VALUES ('before the update')"; P=$(q "SELECT count(*) FROM person")

$U --check | tee /tmp/out; grep -q "Nameščena:   $FIRST, teče" /tmp/out; grep -qE '^  [0-9]+\.[0-9]+\.[0-9]+ ' /tmp/out; is "$(ver)" "$FIRST"; ok "--check tells the version and the list, and changes nothing"
if $U 7.7.7 > /tmp/out 2>&1; then exit 1; fi; grep -q "Različice 7.7.7 ni. Zadnje različice: [0-9]" /tmp/out; if $U nazaj > /tmp/out 2>&1; then exit 1; fi; is "$(ver)" "$FIRST"; ok "a version that does not exist"

SOVA_URL=file:///tmp/next.tar.gz $U; is "$(ver)" 9.9.9; is "$(last)" 900-test.sql; is "$(q "SELECT count(*) FROM person")" "$P"; is "$(q "SELECT count(*) FROM zone JOIN hall ON hall.id = hall_id WHERE hall.name = 'Hala 1'")" "$ZONES"; ok "updates; the database is changed, the data stays"
q "INSERT INTO person (name) VALUES ('after the update')"
if SOVA_YES=ne $U 0.1.0 > /tmp/out 2>&1; then exit 1; fi; cat /tmp/out; grep -q "Nič ni spremenjeno" /tmp/out; is "$(ver)" 9.9.9; is "$(q "SELECT count(*) FROM person")" $((P + 1)); ok "going back over a changed database asks first; without a yes nothing happens"
python3 - <<'PY'   # as a person at a terminal: sees the question and types the answer
import os, pty, sys
seen = b""; pid, fd = pty.fork()
if pid == 0: os.environ.pop("SOVA_YES", None); os.execvp("bash", ["bash", "/opt/sova/update.sh", "0.1.0"])
while True:
    try: x = os.read(fd, 4096)
    except OSError: break
    if not x: break
    asked = b"Nadaljujem?" in seen; seen += x
    if not asked and b"Nadaljujem?" in seen: os.write(fd, b"da\n")
print(seen.decode(errors="replace")[-900:]); sys.exit(0 if b"Nadaljujem?" in seen and os.waitpid(pid, 0)[1] == 0 else 1)
PY
is "$(ver)" 0.1.0; is "$(last)" "$BASE"; is "$(q "SELECT count(*) FROM person WHERE name = 'before the update'")" 1; is "$(q "SELECT count(*) FROM person")" "$P"; is "$(runuser -u postgres -- psql -lqt | grep -c sova_restore || true)" 0; ok "goes back to 0.1.0 with the database from before"
$U 0.1.0 > /tmp/out; grep -q "je že nameščena" /tmp/out; $U --check > /tmp/out; grep -q "Nameščena:   0.1.0, teče" /tmp/out;   # not through a pipe: grep -q would close it too early
 ok "the script is still there and knows where it is"

# a version that changes the database and then does not answer
rm -rf /tmp/bad && cp -r "$NEXT" /tmp/bad && cd /tmp/bad/sova/program && mv Sova.Api real
printf '#!/bin/bash\nsed "s/:8095/:18095/" "$SOVA_CONFIG" > /tmp/c.json\nSOVA_CONFIG=/tmp/c.json exec "$(dirname "$0")/real"\n' > Sova.Api && chmod 755 Sova.Api && cd /tmp && tar czf /tmp/bad.tar.gz -C /tmp/bad sova
if SOVA_WAIT=15 SOVA_URL=file:///tmp/bad.tar.gz $U > /tmp/out 2>&1; then echo "must fail"; exit 1; fi; tail -5 /tmp/out; grep -q "SOVA 0.1.0 spet teče" /tmp/out; is "$(ver)" 0.1.0; is "$(last)" "$BASE"; is "$(q "SELECT count(*) FROM person")" "$P"; ok "a version that does not start: the one before is put back, with its database"
echo "not a package" > /tmp/no.tar.gz; if SOVA_URL=file:///tmp/no.tar.gz $U > /tmp/out 2>&1; then exit 1; fi; is "$(ver)" 0.1.0; ok "a broken download changes nothing"
ls -la /var/backups/sova; echo; echo "updates work"
