# Installing SOVA

SOVA runs on a Linux server (Ubuntu 22.04 or newer, or Debian 12). It can be the server that GNEZDO is on: SOVA has its
own database, folder and port (8095).

## 1. Install

Sign in to the server and run these, one at a time:

```
wget -O sova-install.sh "https://raw.githubusercontent.com/M0ti0n/SOVA/main/INSTALLATION%20GUIDE/install.sh"
```

```
sudo bash sova-install.sh
```

At the end it shows the address, for example `http://192.168.1.10:8095`.

## 2. First sign-in

1. Open the address in a browser and sign in as **Admin**, without a password.
2. Set a password at once: SOVA menu → *Nastavitve* → *Osebno*. Until then anyone on the network can sign in as Admin.
3. *Nastavitve* → *Uporabniki*: add the people. Only they can sign in.
   - **Skrbnik** (admin): everything, and users and connections
   - **SOVA**: runs the floor
   - **Samo ogled** (view only): looks, changes nothing. Good for a screen in the hall.

## 3. Connect KOS

1. In KOS open *Administracija → AI dostop (MCP)*, turn it on and make a key named SOVA.
2. In SOVA open *Nastavitve → Povezava s KOS*, enter the address of KOS (for example `http://192.168.1.11:8080`) and the
   key, and click *Preveri in shrani*.

SOVA only reads from KOS.

## Updating

```
wget -O sova-update.sh "https://raw.githubusercontent.com/M0ti0n/SOVA/main/INSTALLATION%20GUIDE/update.sh"
```

```
sudo bash sova-update.sh
```

## Good to know

| | |
|---|---|
| Messages of SOVA | `journalctl -u sova -n 50` |
| Restart | `sudo systemctl restart sova` |
| Settings of the server | `/opt/sova/config.json` |
| Backups, every night at 2:30, kept 30 days | `/var/backups/sova` |
| A backup right now | `sudo sova-backup` |

The backups are on the same disk as SOVA. Copy the folder to another server too.

To bring a backup back (this replaces everything in SOVA with the backup):

```
sudo systemctl stop sova
```

```
sudo -u postgres dropdb sova
```

```
sudo -u postgres createdb -O sova -E UTF8 -T template0 sova
```

```
sudo cat /var/backups/sova/sova-2026-12-31.dump | sudo -u postgres pg_restore -d sova
```

```
sudo systemctl start sova
```
