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

## 4. Risbe

SOVA odpira risbe iz mape naročil na strežniku Windows. Pričakuje mape `številka naročila …` in v njih mapo `RISBE`.
Datotek nikoli ne spreminja.

1. Na strežniku Windows naredi uporabnika, na primer `sova-branje`, ki lahko mapo naročil **samo bere**.
2. Na strežniku SOVE namesti podporo za mape Windows in naredi mapo, kamor bo priklopljena:

```
sudo apt-get install -y cifs-utils
```

```
sudo mkdir -p /mnt/narocila
```

3. Shrani ime in geslo tega uporabnika. Odpri datoteko:

```
sudo nano /etc/sova-risbe
```

   Vpiši dve vrstici in shrani (Ctrl+O, Enter, Ctrl+X):

   ```
   username=sova-branje
   password=GESLO
   ```

```
sudo chmod 600 /etc/sova-risbe
```

4. Dodaj priklop. Zamenjaj `STREZNIK` in `narocila` s svojima; presledek v imenu mape napiši kot `\040`:

```
echo '//STREZNIK/narocila /mnt/narocila cifs ro,credentials=/etc/sova-risbe,uid=sova,iocharset=utf8,soft,nofail,_netdev,x-systemd.automount 0 0' | sudo tee -a /etc/fstab
```

```
sudo systemctl daemon-reload
```

```
sudo mount /mnt/narocila
```

```
ls /mnt/narocila
```

   Izpisati se morajo mape naročil.

5. V SOVI odpri *Nastavitve → Mapa z risbami*, vpiši `/mnt/narocila` in klikni *Preveri in shrani*. Pod tem piše, katere
   vrste risb delujejo.

**Za DWG** prenesi brezplačni *ODA File Converter* za Ubuntu (datoteka `.deb`, 64-bit) z
<https://www.opendesign.com/guestfiles/oda_file_converter> na strežnik in ga namesti. V zadnjem ukazu vpiši pravo ime
datoteke:

```
sudo apt-get install -y xvfb
```

```
sudo apt-get install -y ./ODAFileConverter.deb
```

PDF, slike in DXF delujejo brez njega.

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
