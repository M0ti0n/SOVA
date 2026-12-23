# Namestitev SOVE

SOVA teče na strežniku Linux (Ubuntu 22.04 ali novejši, ali Debian 12). Lahko je isti strežnik kot za GNEZDO: SOVA ima
svojo bazo, svojo mapo in svoja vrata (8095).

## 1. Namestitev

Prijavi se na strežnik in zaženi, eno za drugo:

```
wget -O sova-install.sh "https://raw.githubusercontent.com/M0ti0n/SOVA/main/INSTALLATION%20GUIDE/install.sh"
```

```
sudo bash sova-install.sh
```

Na koncu se izpiše naslov, na primer `http://192.168.1.10:8095`.

## 2. Prva prijava

1. Odpri naslov v brskalniku in se prijavi kot **Admin**, brez gesla.
2. Takoj nastavi geslo: meni SOVA → *Nastavitve* → *Osebno*. Do takrat se lahko kot Admin prijavi vsak v omrežju.
3. *Nastavitve* → *Uporabniki*: dodaj ljudi. Samo oni se lahko prijavijo.

## 3. Povezava s KOS

1. V KOS odpri *Administracija → AI dostop (MCP)*, ga vklopi in naredi ključ z imenom SOVA.
2. V SOVI odpri *Nastavitve → Povezava s KOS*, vpiši naslov KOS (na primer `http://192.168.1.11:8080`) in ključ ter klikni
   *Preveri in shrani*.

SOVA iz KOS samo bere.

## Posodobitev

```
wget -O sova-update.sh "https://raw.githubusercontent.com/M0ti0n/SOVA/main/INSTALLATION%20GUIDE/update.sh"
```

```
sudo bash sova-update.sh
```

## Dobro je vedeti

| | |
|---|---|
| Sporočila SOVE | `journalctl -u sova -n 50` |
| Ponovni zagon | `sudo systemctl restart sova` |
| Nastavitve strežnika | `/opt/sova/config.json` |
| Varnostne kopije, vsako noč ob 2:30, hranijo se 30 dni | `/var/backups/sova` |
| Varnostna kopija takoj | `sudo sova-backup` |

Kopije so na istem disku kot SOVA, zato mapo kopiraj še na drug strežnik.

Obnovitev iz kopije (vse v SOVI se zamenja s kopijo):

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
