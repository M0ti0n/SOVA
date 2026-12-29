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
3. Meni SOVA → *Administracija*: dodaj ljudi. Samo oni se lahko prijavijo.

## 3. Povezave

Vse so v SOVI na eni strani: *Nastavitve → Povezave*. SOVA iz drugih programov samo bere.

**KOS**

1. V KOS odpri *Administracija → AI dostop (MCP)*, ga vklopi in naredi ključ z imenom SOVA.
2. V SOVI pri KOS vpiši naslov, na katerem KOS odpiraš v brskalniku (na primer `http://192.168.1.11:8080`), in ključ ter klikni *Preveri in shrani*.
   Naslov s `https` dela po koraku 5.

**GNEZDO** (neobvezno): SOVA izve, kateri deli so v gnezdih, poslani na stroj in izrezani, ter izrezane potrdi sama. Ključ narediš v GNEZDU pod *Settings →
Administration → Status API keys*. Projekti v GNEZDU se morajo začeti s številko naročila.

**DETEL** (neobvezno): slabi kosi, ki jih operaterji prijavijo ob strojih, se pokažejo med opozorili. Ključ narediš v DETLU pod *Nastavitve → Povezave →
Dostop za SOVO in AI*.

**SOKOL** (neobvezno): iskanje risb po vsem strežniku z datotekami. Ključa ne potrebuje; vpiši samo naslov, na primer `http://192.168.1.10:8098`. V SOKOLU
morajo biti izbrane mape, ki jih pregleduje (od različice 0.4 na njegovi strani v brskalniku). Lahko je na drugem strežniku, tudi na Windows.

* Risbe iz mape z naročili (korak 4) se odprejo takoj. Da se odprejo tudi druge, na strežniku SOVE priklopi še mapo, ki jo pregleduje SOKOL. Ime (tu `skupno`) si izbereš
  sam:

```
sudo bash /opt/sova/drawings-folder.sh skupno
```

* Vpiši pot do mape v skupni rabi (piše v SOVI pri SOKOLU) in uporabnika, ki jo sme brati. Povezava je samo za branje.
* Pot, ki jo skripta izpiše, na primer `/mnt/sova/skupno`, vpiši v SOVI pri SOKOLU v polje te mape in shrani. Če je ista mapa na tem strežniku že povezana za
  DETEL (`/mnt/detel/…`), vpiši kar tisto pot.
* Kar se odpre tu, lahko vidi vsak, ki se sme prijaviti v SOVO. Pokaže samo DWG, DXF, PDF in STEP; če so med PDF tudi dokumenti, ki jih drugi ne smejo videti, daj
  uporabniku za to mapo pravico samo do map z risbami.

## 4. Risbe

Risbe ostanejo na svojem strežniku (Windows ali NAS). SOVA jih samo bere, spremeniti ali izbrisati jih ne more. Pričakuje
mape `številka naročila …`, v njih pa mapo `RISBE`. Mape naročil so lahko tudi razporejene v podmape, na primer po letih.

1. Na tistem strežniku naredi uporabnika, na primer `sova-branje`, ki lahko mapo naročil **samo bere**.
2. Na strežniku SOVE zaženi skripto, ki mapo poveže:

```
wget -O sova-risbe.sh "https://raw.githubusercontent.com/M0ti0n/SOVA/main/INSTALLATION%20GUIDE/drawings-folder.sh"
```

```
sudo bash sova-risbe.sh
```

Vpraša za pot (na primer `\\streznik\narocila`), uporabnika in geslo, povezavo preizkusi in na koncu izpiše **DELUJE**. Če kaj
ne gre, pove razlog in ne spremeni ničesar. Ko se geslo spremeni, jo zaženi znova.

* Mapa je na strežniku SOVE vidna kot `/mnt/narocila`. **KOSOVNICE uporabljajo isto mapo**: če je tam že povezana, jo skripta
  ponudi in ne sprašuje za geslo.
* Računalniki in tablice dostopa do strežnika z risbami ne potrebujejo.
* Če je tisti strežnik ugasnjen, se ne odprejo samo risbe. Vse drugo v SOVI dela.
* Katere vrste risb delujejo, piše v SOVI: *Nastavitve → Mapa z risbami*.

**DWG:** če na istem strežniku datoteke DWG že odpira GNEZDO, SOVA uporabi isti pretvornik in ni treba narediti ničesar.
Sicer zaženi GNEZDOVO skripto
[dwg-converter.sh](https://github.com/M0ti0n/GNEZDO/blob/main/INSTALLATION%20GUIDE/dwg-converter.sh); navodila so na njenem
začetku.

PDF, slike in DXF delujejo brez njega.

## 5. HTTPS (priporočeno)

Brez tega brskalnik kaže »Ni varno« in SOVE ni mogoče namestiti kot aplikacijo. SOVA uporabi isti Caddy in isti
certifikat strežnika kot GNEZDO in KOS, na vratih 8444:

```
wget -O sova-https.sh "https://raw.githubusercontent.com/M0ti0n/SOVA/main/INSTALLATION%20GUIDE/https.sh"
```

```
sudo bash sova-https.sh
```

Enter sprejme ime in naslov strežnika. SOVA je nato na `https://STREZNIK:8444`; `http://STREZNIK:8095` dela še naprej.

* **Računalniki, ki že zaupajo certifikatu GNEZDA ali KOS, ne potrebujejo nič novega.** Za druge skripta na koncu izpiše
  ukaz, ki ga na vsakem zaženeš enkrat. Nato povsem zapri Edge.
* **Tablica ali telefon z Androidom** (imena menijev se med napravami malo razlikujejo):
  1. V Chromu odpri `http://NASLOV-STREZNIKA/ca.crt` in shrani datoteko.
  2. Odpri *Nastavitve → Varnost → Več varnostnih nastavitev → Namesti iz pomnilnika naprave → Certifikat CA*, potrdi
     opozorilo in izberi datoteko.
  3. V Chromu odpri `https://NASLOV-STREZNIKA:8444`. Kot aplikacija: meni ⋮ → *Dodaj na začetni zaslon*.
* **Kot aplikacija na računalniku:** Edge ⋯ → *Aplikacije* → *Namesti to spletno mesto kot aplikacijo*.
* Če GNEZDOV `https.sh` pozneje zaženeš znova, znova zaženi tudi tega: GNEZDO nastavitve za Caddy napiše na novo.

## Različica: preveri, posodobi, vrni prejšnjo

Pri različici 0.1.0 najprej enkrat prenesi skripto. Od naslednje različice naprej je že zraven in se posodablja sama:

```
sudo wget -O /opt/sova/update.sh "https://raw.githubusercontent.com/M0ti0n/SOVA/main/INSTALLATION%20GUIDE/update.sh"
```

**Preveri**, katera različica teče in katere so na voljo (nič ne spremeni):

```
sudo bash /opt/sova/update.sh --check
```

**Posodobi** na najnovejšo:

```
sudo bash /opt/sova/update.sh
```

**Vrni** ali izberi točno določeno različico:

```
sudo bash /opt/sova/update.sh 0.1.0
```

* Pred vsako spremembo skripta shrani bazo v `/var/backups/sova`. Uporabniki, nastavitve in podatki ostanejo.
* Če je novejša različica spremenila bazo, starejša z njo ne zna delati. Skripta takrat vrne tudi bazo od prej: **kar je bilo
  v SOVI narejeno po posodobitvi, se izgubi**. Prej to pove in vpraša; brez odgovora `da` ne naredi ničesar.
* Če se nova različica ne zažene, skripta sama vrne prejšnjo.
* Nato v brskalnikih osveži SOVO (Ctrl+F5). Različico vidiš tudi v SOVI: *Nastavitve → O programu*.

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

## Pomočnik AI (neobvezno)

SOVA se poveže z vsakim modelom, ki ima naslov v obliki OpenAI (`…/v1`). Na strežniku z grafično kartico ga da na primer
Ollama:

```
curl -fsSL https://ollama.com/install.sh | sh
```

```
ollama pull qwen3:14b
```

Ta model potrebuje približno 10 GB pomnilnika na grafični kartici. Nato v SOVI **Nastavitve → Pomočnik AI**, naslov
`http://localhost:11434`, **Poveži in pokaži modele**, izberi model in **Shrani in začni**. SOVA ne potrebuje nobene druge
nastavitve; brez tega dela vse ostalo enako.
