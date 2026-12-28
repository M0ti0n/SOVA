#!/bin/bash
# The drawings are on another server (Windows or a NAS): connects its orders folder to this server, for reading only, as
# /mnt/narocila, and tells SOVA. It is the same place KOS (KOSOVNICE) uses for printing drawings: one connection for both,
# and when KOS has it already, SOVA uses that one.
#
# Run:  sudo bash drawings-folder.sh          (asks; safe to run again, e.g. after a password change)
#       sudo bash drawings-folder.sh skupno   another folder, whose files SOKOL finds -> /mnt/sova/skupno (any name)
# Needs a user of that server who may READ the folder; best one of its own, not an administrator.
#
# For scripts: SOVA_SHARE='\\server\share\folder' SOVA_SMB_USER=... SOVA_SMB_PASSWORD=...
set -euo pipefail

NAME=${1:-}
[ -z "$NAME" ] || [[ "$NAME" =~ ^[a-z0-9-]{1,30}$ ]] || { echo "Ime naj bo iz malih črk brez šumnikov, številk in vezaja, npr. skupno."; exit 1; }
MP=/mnt/narocila; CRED=/etc/sova-risbe
if [ -n "$NAME" ]; then MP=/mnt/sova/$NAME; CRED=/etc/sova-mapa-$NAME; fi

if [ "$(id -u)" -ne 0 ]; then echo "Zaženi s sudo:  sudo bash $0"; exit 1; fi
if ! id sova >/dev/null 2>&1; then echo "SOVA ni nameščena (glej install.sh)."; exit 1; fi
cd /tmp
step() { echo; echo "=== $* ==="; }
T=$(mktemp -d); trap 'umount "$T/m" 2>/dev/null || true; rm -rf "$T"' EXIT; mkdir "$T/m"; chmod 711 "$T"   # sova goes through it to look; the password in it only root reads

# not 'ls | grep -q': with thousands of folders grep stops reading, ls fails, and a good connection would look broken
filled() { [ -n "$(timeout 60 "$@" ls $MP 2>/dev/null | head -1)" ]; }
# what is in the folder, as SOVA sees it; exit 1: nothing that looks like an order
look() {
  if [ -n "$NAME" ]; then
    N=$(runuser -u sova -- timeout 90 ls "$1" 2>/dev/null | wc -l); echo "  v mapi je: $N"; [ "$N" -gt 0 ]; return
  fi
  runuser -u sova -- timeout 90 python3 - "$1" <<'PY'
import os, re, sys
def dirs(p):
    try: return [d for d in os.scandir(p) if d.is_dir()]
    except OSError as e: print(f"  mape ni mogoče brati: {e.strerror}"); sys.exit(1)
order = lambda n: re.match(r"^\s*[^\W\d_]*\d+\s?[-_]\s?\d+", n) and not re.match(r"^\s*(19|20)\d\d[-_ ]+(19|20)\d\d\b", n)
top = dirs(sys.argv[1]); here = [d for d in top if order(d.name)]; groups = sorted((d for d in top if not order(d.name)), key=lambda d: d.name, reverse=True)[:60]
inside = [] if here else [d for g in groups for d in dirs(g.path) if order(d.name)]
found = here or inside
new = sorted(found, key=lambda d: d.stat().st_mtime, reverse=True)[:30]
r = [d.name for d in new if any(x.name.strip().upper() == "RISBE" for x in dirs(d.path))]
if not found:
    print(f"  map naročil (npr. N26-0668 ...) tu ni. V mapi je: {', '.join(d.name for d in top[:8]) or 'nič'}"); sys.exit(1)
print(f"  map naročil: {len(found)}{'' if here else ' (v podmapah, npr. po letih)'}")
print(f"  od zadnjih {len(new)} jih ima mapo RISBE: {len(r)}" + (f", npr. {r[0]}" if r else ""))
PY
}
use_it() {
  step "SOVA"
  [ -n "$NAME" ] || runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 sova -c "INSERT INTO setting (key, value) VALUES ('drawings.root', '$MP') ON CONFLICT (key) DO UPDATE SET value = '$MP'"
  # the service lives in a view of the disk of its own: make sure that it sees the folder too
  if ! filled nsenter -t "$(systemctl show -p MainPID --value sova)" -m runuser -u sova --; then systemctl restart sova; fi
  if [ -n "$NAME" ]; then echo "DELUJE. V SOVI odpri  Nastavitve -> Povezave -> SOKOL  in pri tej mapi vpiši:  $MP"; return; fi
  echo "DELUJE. SOVA bere risbe iz $MP (Nastavitve -> Mapa z risbami)."
  echo "Za KOSOVNICE je mapa ista: Nastavitve -> Tiskanje -> Risbe naročila -> Mapa z naročili = $MP"
}

if [ -z "${SOVA_SHARE:-}" ] && awk -v m=$MP '$1 !~ /^#/ && $2 == m {f=1} END {exit !f}' /etc/fstab && filled env; then
  echo "Mapa $MP je že povezana:  $(awk -v m=$MP '$1 !~ /^#/ && $2 == m {print $1; exit}' /etc/fstab | sed 's/\\040/ /g')"
  if look $MP; then
    read -rp "Uporabim to? Enter = da, n = povežem drugo: " A
    if [ "${A,,}" != n ]; then use_it; exit 0; fi
  fi
fi

step "1/4 Podpora za mape na drugih strežnikih"
if ! command -v mount.cifs >/dev/null; then export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1; apt-get update -q; apt-get install -y -q cifs-utils; fi
modprobe cifs 2>/dev/null || { DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1 apt-get install -y -q "linux-modules-extra-$(uname -r)"; modprobe cifs; }
echo "v redu"

step "2/4 Kje so risbe"
SHARE=${SOVA_SHARE:-}; WUSER=${SOVA_SMB_USER:-}; WPW=${SOVA_SMB_PASSWORD:-}
if [ -z "$SHARE" ]; then
  [ -z "$NAME" ] || echo "To je mapa, ki jo pregleduje SOKOL: njeno pot vidiš v SOVI pod Nastavitve -> Povezave -> SOKOL."
  echo "Mapa$([ -n "$NAME" ] || echo ", v kateri so mape naročil"), kot jo vidiš v Windows. Črka diska (npr. P:) ne zadošča; pravo pot"
  echo "pokaže ukaz  net use  v PowerShellu."
  read -rp "Pot, npr. \\\\streznik\\narocila : " SHARE
fi
SHARE=$(tr '\\' '/' <<<"$SHARE" | sed -E 's/^[[:space:]"]+//; s/[[:space:]"]+$//; s#^(smb:)?/*##; s#/+#/#g; s#/$##')
HOST=${SHARE%%/*}
if ! [[ "$SHARE" == */?* ]] || [[ "$HOST" == *:* ]]; then echo "To ni pot do mape na drugem strežniku. Primer: \\\\streznik\\narocila"; exit 1; fi
if ! getent ahostsv4 "$HOST" >/dev/null; then
  echo "Ta strežnik ne najde imena »$HOST«. Na svojem računalniku zaženi:  ping -4 $HOST"
  read -rp "Naslov, ki ga izpiše (npr. 192.168.1.20): " IP || true
  if ! getent ahostsv4 "${IP:-?}" >/dev/null; then echo "Tudi »${IP:-}« ne najdem. Nič ni spremenjeno."; exit 1; fi
  SHARE=$IP/${SHARE#*/}
fi
[ -n "$WUSER" ] || read -rp "Uporabnik, ki sme brati to mapo (tudi DOMENA\\uporabnik): " WUSER
if [ -z "$WPW" ]; then read -rsp "Njegovo geslo (se ne izpiše): " WPW; echo; fi
WDOM=""; if [[ "$WUSER" == *\\* ]]; then WDOM=${WUSER%%\\*}; WUSER=${WUSER#*\\}; fi
( umask 077; { echo "username=$WUSER"; echo "password=$WPW"; [ -z "$WDOM" ] || echo "domain=$WDOM"; } > "$T/cred" ); unset WPW

step "3/4 Preizkus"
# everybody on this server may read it (KOS too), nobody can write: the connection itself is read-only
OPTS="ro,uid=sova,gid=sova,file_mode=0444,dir_mode=0555,iocharset=utf8,soft,echo_interval=10,nosuid,nodev,noexec"
VER=""
for V in 3.1.1 3.0 2.1 2.0; do
  if timeout 40 mount -t cifs "//$SHARE" "$T/m" -o "credentials=$T/cred,$OPTS,vers=$V" 2>"$T/err"; then VER=$V; break; fi
  # only when the server speaks another version is another try worth it: a wrong password would lock the user
  grep -qE "error\((5|22|95|112)\)" "$T/err" || break
done
if [ -z "$VER" ]; then
  echo "NE GRE: //$SHARE"
  case "$(cat "$T/err")" in
    *"error(13)"*) echo "Strežnik je zavrnil uporabnika: napačno ime ali geslo, ali pa uporabnik te mape ne sme brati." ;;
    *"error(2)"*) echo "Strežnik odgovarja, a te mape tam ni. Preveri pot (ime v skupni rabi, ne pot na disku)." ;;
    *"error(11"[0-9]")"*|*"error(101)"*|"") echo "Strežnik ne odgovarja: je prižgan in ali požarni zid prepušča skupno rabo map (vrata 445)?" ;;
    *) tail -3 "$T/err" ;;
  esac
  echo "Nič ni spremenjeno."; exit 1
fi
echo "povezano (SMB $VER), samo za branje"
if ! look "$T/m"; then echo "Povezava dela, a to ni prava mapa ali pa jo $WUSER ne sme brati. Nič ni spremenjeno."; exit 1; fi
umount "$T/m"

step "4/4 Stalna povezava"
[ ! -f $CRED ] || cp -p $CRED "$T/cred.old"
install -m 600 "$T/cred" $CRED
cp /etc/fstab /etc/fstab.bak-sova
AUTO=$(systemd-escape -p --suffix=automount $MP)
systemctl stop "$AUTO" 2>/dev/null || true; umount -l $MP 2>/dev/null || true
mkdir -p $MP
awk -v m=$MP '/^[[:space:]]*#/ || $2 != m' /etc/fstab.bak-sova > /etc/fstab
# after a restart it is connected when somebody first needs it; a server that is off never holds up the start
echo "//${SHARE// /\\040} $MP cifs credentials=$CRED,$OPTS,vers=$VER,_netdev,nofail,x-systemd.automount,x-systemd.mount-timeout=15 0 0" >> /etc/fstab
systemctl daemon-reload
systemctl start "$AUTO" 2>"$T/err" || true
if ! filled env; then
  echo "Stalna povezava ne dela:"; cat "$T/err"; journalctl -n 40 --no-pager -o cat | grep -iE "cifs|mount|depend" | tail -8 || true
  systemctl stop "$AUTO" 2>/dev/null || true; umount -l $MP 2>/dev/null || true
  cp /etc/fstab.bak-sova /etc/fstab; if [ -f "$T/cred.old" ]; then cp -p "$T/cred.old" $CRED; else rm -f $CRED; fi
  systemctl daemon-reload; systemctl start "$AUTO" 2>/dev/null || true
  echo "Vse je spet, kot je bilo."; exit 1
fi
echo "//$SHARE  ->  $MP"
use_it
