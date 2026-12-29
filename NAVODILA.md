# SOVA

Pregled proizvodnje v delavnici: hala od zgoraj, delovne cone, ljudje v njih in naročila, ki potujejo skozi. Teče na
vašem strežniku, uporabniki jo odprejo v brskalniku. Namestitev je opisana v
[INSTALLATION GUIDE](INSTALLATION%20GUIDE/README.md).

## Kako je razdeljeno

**Del → risba → sklop → naročilo.** Del je pozicija v kosovnici. Risba je **kompletna**, ko so vsi njeni razrezani in
žagani deli potrjeni.

**Skozi halo potuje risba.** Vsaka ima svojo pot, svoje mesto in svoje stanje. Sklop je samo skupina risb, ki spadajo
skupaj (ohišje, transporter …). Risbe istega sklopa v isti coni so na eni kartici, na primer »3 od 8 risb«. Od končne
montaže naprej gre sklop skupaj; to nastaviš v [korakih dela](#koraki-dela).

## Prijava in uporabniki

* Prijavijo se lahko samo ljudje, ki jih doda skrbnik (meni **SOVA → Administracija**).
* **Skrbnik** lahko vse in ureja uporabnike ter povezavo s KOS. **SOVA** vodi halo: premika, potrjuje in razporeja.
  **Samo ogled** ne more ničesar spremeniti, zato je primeren za zaslon v hali.
* Klik na svoje ime desno zgoraj odpre meni: **Spremeni geslo** in **Odjava**. Prijava velja 30 dni v istem brskalniku.
* Ko skrbnik nekomu spremeni ime, geslo ali pravice, se mora ta prijaviti znova.

### Administracija

Vidijo jo samo skrbniki.

* **Uporabniki:** v tabeli popraviš ime, pravice in geslo, novega dodaš v vrstici pod njo. Sebe ne moreš odstraniti in
  vedno ostane vsaj en skrbnik.
* **Varnostna kopija baze:** **Naredi kopijo zdaj** in nato **Prenesi**. Na strežniku ostane zadnjih 10 kopij. Strežnik
  naredi svojo kopijo tudi vsako noč. Prenesene kopije hrani kot geslo.

## Zavihki

* **Naročila**, **Napredek** in **Operacije** so vedno odprti:
  * **Naročila:** eno naročilo kot drevo, od stroja do risbe.
  * **Napredek:** tabela vseh naročil.
  * **Operacije:** hala s conami, kjer se dela. Ta zavihek se odpre prvi.
* Vsaka risba se odpre v svojem zavihku, zato jih je lahko odprtih več hkrati.
* Risbo zapreš z **×** na zavihku. Pika na zavihku pomeni, da oznake na risbi še niso shranjene; pred zapiranjem SOVA
  vpraša, ali jih shrani.
* Odprti zavihki ostanejo tudi po osvežitvi strani. Neshranjene oznake ne.

## Seznam naročil (levo)

* **+ Dodaj naročilo iz KOS:** poišči po številki, nazivu ali kupcu in klikni **Dodaj**. SOVA prebere sklope, risbe s
  podsestavi in dele. V KOS nikoli ničesar ne spremeni.
* Klik na naročilo pokaže vse njegove sklope in kje so.
* Iskanje najde naročilo, sklop ali risbo. Številko risbe lahko vpišeš po delih; presledki, pike in vezaji niso pomembni.
  Pišeš lahko brez č, š in ž ter več besed v poljubnem vrstnem redu (»stroj 0668«).
* Gumb **…** ob naročilu odpre njegove nastavitve:
  * **Prioriteta** od 1 do 5 (5 je prva). Po njej so razvrščena naročila in kartice v conah.
  * **Ko bo zvarjeno:** sestavi tukaj, odpremi kot varjene dele ali še ni odločeno. Velja za celo naročilo in jo lahko
    kadarkoli spremeniš. Če še ni odločeno, SOVA vpraša, ko gre sklop naprej od varjenja mimo montaže. Če ga pelješ v montažo,
    je s tem odločeno, da se sestavi tukaj; SOVA to pove in zapiše v zgodovino.
  * **Opozarjaj na vijake in opremo**, če se naročilo sestavlja tukaj. To je samo opomnik.
  * **Osveži iz KOS**, ko se naročilo v KOS spremeni. Kar je potrjeno, ostane potrjeno. Če je kosov dela več kot prej, je
    del spet odprt. Če v KOS preimenuješ sklop ali risbo prestaviš v drug sklop, risba ostane v svoji coni z vsem, kar je narejeno.
  * **Drevo in tiskanje** odpre zavihek **Naročila**, kjer ga tudi natisneš.
  * **Odstrani iz hale**, ko je naročilo končano. V bazi ostane.
* **Spremenjeno v KOS:** oznaka pri naročilu pove, da je bilo v KOS spremenjeno, odkar ga je SOVA prebrala. Klik pokaže, koliko risb je novih,
  odstranjenih in spremenjenih. SOVA pogleda vsaki 2 minuti, kosovnice risb pa vsake pol ure. Sama ne spremeni ničesar: naročilo osvežiš, ko ti ustreza.

## Operacije: hala

### Trije pogledi

1. **Vse stavbe:** vsaka stavba s conami v malem. Vidiš, kje je delo, koliko sklopov in ljudi je v stavbi in kje je težava
   (rdeč rob in številka).
2. **Stavba:** tloris s conami in karticami. Tu običajno delaš.
3. **Cona:** vsi sklopi v njej na velikih karticah, z risbami in gumbi, ter ljudje. Puščici **‹ ›** odpreta sosednjo cono.

* **Noter:** klikni stavbo ali cono. **Ven:** gumb **Oddalji** ali ime v vrstici nad halo.
* Enako dela kolešček miške ali dva prsta, kot na zemljevidu. Kjer se seznam pod miško pomika, drži še Ctrl.
* **V drugo stavbo z enim potegom:** kartico drži nad **Vse stavbe**, nato nad stavbo; ko se odpre, jo spusti v cono. Na
  pogledu vseh stavb jo lahko spustiš tudi kar na malo cono.
* **Uredi stavbe** (na pogledu vseh stavb): dodaj, premakni, povečaj, preimenuj ali izbriši stavbo. Izbrišeš lahko samo
  stavbo brez con. Cono preseliš v drugo stavbo z **Uredi halo** in izbiro stavbe na coni.

### Delo v hali

* **Sklop povleci v cono,** z njim gredo vse risbe na kartici. **Eno risbo** povleci iz seznama na kartici sklopa ali iz
  pogleda cone. S prstom ali pisalom kartico najprej na kratko **pridrži**, da se dvigne, nato jo povleci; hiter
  poteg pomika seznam. Pri robu zaslona se hala pomika sama. Drugi prst (na računalniku Esc) vlečenje prekliče.
* **Brez vlečenja:** klikni kartico in izberi **Pošlji v**. Če prej označiš nekaj risb, gredo samo te.
* Če risbe niso kompletne ali korak ni potrjen, SOVA vpraša in pove, kateri deli manjkajo. Lahko premakneš **samo kompletne risbe**; ostale
  pridejo za njimi. V korak, skozi katerega gre sklop skupaj, SOVA ponudi **cel sklop** in pove, kje so ostale risbe. Nič ni nikoli zaklenjeno, vedno lahko premakneš vse.
* **Skladišče** in **Zunaj** nista korak poti. SOVA vpraša za lokacijo (regal, dvorišče) ali podjetje (cinkanje). Ko se
  sklop vrne, nadaljuje, kjer je ostal.
* **Stanje cone:** v pogledu cone klikni **Stanje** in jo ustavi z razlogom: okvara, ni materiala, ni ljudi, vzdrževanje.
* **Prostor:** na istem mestu vpišeš, koliko risb (v montaži: sklopov) gre naenkrat v cono. Cona potem kaže na primer
  »2/3«. Ko je polna, SOVA vpraša, a premakneš lahko vseeno. Prazno pomeni brez omejitve.
* **Prihaja:** v pogledu cone spodaj vidiš risbe, ki pridejo naslednje, po prioriteti, in katere **lahko začnejo** (kompletne
  in s potrjenim korakom prej). Od tam jih povlečeš v cono. V tlorisu je njihovo število ob imenu cone (**+3**).
* **Uredi halo:** dodaj, premakni, povečaj, preimenuj ali izbriši cone.
* **Razveljavi** (ali Ctrl+Z) vrne tvoje zadnje dejanje, tudi več korakov nazaj. Če je isto stvar medtem spremenil nekdo
  drug, SOVA to pove in ne spremeni ničesar.
* **Nazaj** v brskalniku ali na telefonu zapre, kar je odprto: okno, risbo (njen zavihek ostane), kartico, pogled cone. Šele potem zapusti SOVO.

## Kartica sklopa

* **Začni** in **Potrdi** za korak, v katerem so risbe. Gumba veljata za vse risbe na kartici ali samo za označene; v pogledu
  cone ima vsaka risba svoj gumb. Če pri predmontaži ali varjenju kak del še ni potrjen, SOVA vpraša.
* **Barva na levem robu kartice** je barva naročila, ista kot v seznamu in na črti poti. **★5** je prioriteta, **3 od 7 risb** pove, koliko
  risb sklopa je na tej kartici. Rdeč rob cone pomeni, da je zanjo kakšno rdeče opozorilo.
* **Drugje iz tega sklopa** pokaže, kje so ostale risbe.
* **Risbe:** klik odpre dele. Del potrdiš, ko je razrezan, nažagan ali prispel. Dele, razrezane drugje, potrdiš enako.
* **Vrsta dela** (pločevina, žagano, oprema, neznano, ni potrebno) pride iz KOS in jo lahko popraviš. Oprema ne zadržuje
  risbe, »ni potrebno« pa sploh ne šteje.
* **Risba je kompletna:** za risbe, ki v KOS nimajo kosovnice.
* **Uredi pot:** kateri koraki veljajo za risbo ali za vse označene. Če jo povlečeš v cono, ki je ni v poti, se korak doda
  sam.

## Naročila: naročilo kot drevo

Zavihek **Naročila** pokaže eno naročilo tako, kot je v kosovnici: **stroj → sklop → risba**. Namenjen je velikim naročilom, na
primer celim strojem. Odpreš ga na zavihku ali z ikono drevesa ob naročilu.

* **Kvadratek je ena risba.** Barva pove, v katerem koraku je: siva še ni začeta, močnejša kot je barva, dlje je risba, zelena je
  končana. Legenda zgoraj pokaže tudi, koliko risb je v katerem koraku.
* **Klik na sklop** pokaže njegove risbe z imeni in s tem, kje so. **Klik na risbo** odpre njene dele.
* **Rdeča črta** vodi od stroja do sklopov, kjer nekaj stoji: v coni že 4 dni nihče ni začel, cona je ustavljena, manjkajo deli
  ali je preskočen obvezen korak. Povzetek je v okvirju **Kaj zadržuje**.
* **Izdelana** je risba, ko so končani vsi koraki, ki jih gre skozi sama (običajno do varjenja). Odstotek šteje vse risbe enako;
  odpremljena risba je 100 %.
* **Cel zaslon:** za televizor ali sestanek. Slika se sama prilagodi zaslonu in sproti spreminja. **Menjaj naročila** vsakih 20
  sekund pokaže naslednje. Nazaj z **Zapri** ali Esc.
* **Natisni:** običajno en list A4, sklopi so odprti ali zaprti, kot so na zaslonu. Če je odprtih zelo veliko, gre na več listov.
  **Za kupca** je brez prioritete in brez zastojev.

## Skeniraj: kamera prebere številko risbe

Gumb **Skeniraj** (ikona kamere zgoraj) odpre kamero telefona, tablice ali računalnika. Številko risbe daj v okvir: na papirju ali
na delu, natisnjeno, gravirano ali **napisano z markerjem**. SOVA jo primerja s številkami risb, ki so v hali, in ko je gotova, pokaže risbo in kaj lahko z njo narediš:

* **Odpri risbo** ali **Vsi deli**,
* **Začni** in **Potrdi** korak, v katerem je,
* premik v predlagani naslednji korak ali v katerokoli cono (**Pošlji v**),
* **Potrdi vse dele** ali **Risba je kompletna**,
* **Pokaži v hali**. **Razveljavi** je zgoraj, **Skeniraj naslednjo** pa vrne kamero.

Če je za številko risbe še pozicija, na primer `1606-10-02_P3`, se pokaže tudi **ta del** in ga lahko potrdiš posebej.

* **Preden potrdiš, poglej sličico:** pokaže, kar je kamera videla, zraven najdene številke.
* Če SOVA ni prepričana, ne izbere sama. Pod **Katera je?** ponudi najbližje številke, dotakni se prave. Pri ročno napisanih je to
  pogosto, ker se risbe enega naročila razlikujejo le v eni številki. Številko lahko tudi **vpišeš**.
* Ročno napisane bere najbolje, če so številke **narazen, dovolj velike in v eni vrsti**, bel marker na čistem temnem jeklu. Če ne gre,
  približaj, uporabi **Luč** (če jo naprava ima) ali poglej malo postrani, da se ne blešči.
* **Kamera v živo dela samo prek https** (naslov SOVE, ki se začne s `https://`). Brez https uporabi **Slikaj**: SOVA poišče številko na
  fotografiji; če je ne najde, jo premakni v okvir in povečaj.
* Slike ostanejo na napravi. SOVA jih ne shrani in ne pošlje nikamor.

### Del brez številke

Če številke ni ali je ne preberete ne kamera ne ti, izberi **Številke ni ali je ne preberem**. SOVA vpraša, kar najbolj zoži izbor: kaj je to
(pločevina, kotnik, cev …), kako debel je, iz česa je, kje je bil. Odgovoriš z dotikom, ali izbereš **Ne vem**.

* **Največ pomagata dve približni meri** v mm. Meter zadošča, mera je lahko nekaj odstotkov napačna in vrstni red ni pomemben.
* Če se da prebrati del številke, ga vpiši. Za neberljiv znak napiši `?`, na primer `16?6-20`.
* Seznam pokaže možne dele, najboljši je prvi. Dotakni se ga, odpri risbo in **primerjaj**. **Nazaj na seznam** te vrne k ostalim.
* Mere so iz kosovnice v KOS. Upognjen del ima tam ravno (razvito) mero, zato pri njem vpiši samo dolžino pregiba.
* Išče med deli, ki so v hali. Odpremljenih in vijakov ne kaže.

Isto iskanje ima tudi **umetna inteligenca, povezana prek MCP** (orodje `find_part`): pokažeš ji sliko dela, ona vpraša za debelino in mere
ter predlaga možne risbe.

## Koraki dela

**Nastavitve → Koraki dela** (skrbnik ali SOVA): koraki so vaši. Dodaš jih, preimenuješ, prestaviš s puščicama ali odstraniš
in jim izbereš sliko. Potem v hali z **Uredi halo** dodaš cono za nov korak. Za vsak korak določiš:

* **Kako gre skozi:** vsaka risba zase (razrez, varjenje) ali cel sklop skupaj (montaža, barvanje, kontrola, odprema).
* **Potrebuje kompletne risbe:** SOVA opozori, če risbi še manjkajo deli.
* **Kdo gre sem:** vse risbe, risbe s pločevino, risbe s cevmi in profili ali nihče sam od sebe (samo ročno).

**Poti ni treba vpisovati.** SOVA jo določi sama iz kosovnice v KOS:

| Risba ima | Običajna pot |
|---|---|
| samo pločevino | Gnezdenje → Razrez → Krivljenje → Predmontaža → Varjenje → montaža |
| cevi, ploščato, profile | Žaga → Predmontaža → Varjenje → montaža |
| oboje | na razrezu in na žagi **hkrati**, skupaj od predmontaže naprej |
| en sam kos | brez predmontaže in varjenja |

* **Pot je predlog.** Risbo povleci, kamor res gre, in pot se prilagodi: korak, iz katerega jo odpelješ, je s tem končan,
  korak, ki si ga preskočil, izgine s poti, nov korak se doda.
* **Obvezen** korak ne izgine potiho. Če ga preskočiš, SOVA vpraša: **potrdi**, **ni potrebno** (gre s poti) ali
  **preskoči** (ostane rdeče opozorilo). Na začetku so obvezni varjenje, končna montaža in izhodna kontrola.
* **Predlog: → Laser** na kartici in v coni pelje risbe naprej z enim klikom, v cono, ki dela in ima najmanj.
* **SOVA se uči iz vaših naročil.** Ko je risba po kosovnici enaka ali zelo podobna prejšnji, dobi pot, po kateri je šla
  tista. Na kartici piše, po kateri risbi in koliko sta si podobni.
* Ko povlečeš cel sklop, gredo zraven samo risbe, ki imajo ta korak na poti. Za ostale SOVA pove, da so ostale.
* **Žaga** pod **Prihaja** vidi vse cevi in profile, tudi risb, ki so ravno na laserju. Potrdi jih z **Potrdi nažagano**.

**Uporabi za risbe, ki še niso začete** da to pot tudi risbam naročil, ki so že v seznamu, a še niso v delu. Gnezdenja,
razreza, žage, končne montaže in odpreme ni mogoče odstraniti, lahko pa jih preimenuješ ali izpustiš s poti.

## Pomočnik AI

Neobvezno. **Nastavitve → Pomočnik AI** (skrbnik): vpiši naslov modela, izberi model in shrani. Model potem v ozadju pogleda
vsako novo risbo (ime, kosovnico in besedila v datoteki DWG ali DXF) in predlaga korake, ki jih pravila ne vidijo, na primer
strojno obdelavo ali krivljenje.

* Pri naročilu se pokaže **Predlogi AI (3)**. Vsak predlog ima razlog. **Sprejmi** spremeni pot, **Ne** ga zavrne.
* Nič se ne spremeni samo od sebe. Model se lahko zmoti, zato preberi razlog.
* Risb, ki so podobne prejšnjim, ne sprašuje: za te je znana prava pot.
* Naslov naj bo na vašem strežniku. Z naslovom na internetu gredo imena risb in kosovnice ven iz podjetja.

## AI dostop (MCP)

Pomočnik AI zgoraj dela sam v ozadju. **AI dostop** je za drugo smer: AI program, ki ga uporabljaš (na primer Claude Desktop
ali program za lokalne modele), se poveže na SOVO in odgovarja na vprašanja: »Kaj danes stoji?«, »Kje je risba 1606-10-02?«,
»Kaj lahko začne na varjenju?«. Deluje enako kot v KOS, zato lahko isti program vidi oba.

**AI samo bere.** Ima 9 orodij: naročila, naročilo, risba, iskanje, kateri del je to, vsa hala, cona, opozorila in zgodovina. Ničesar ne premakne,
ne začne in ne potrdi. Če skrbnik obkljuka **AI sme predlagati korake**, dobi še eno: predlog korakov za risbo, ki ga nekdo
sprejme ali zavrne (Predlogi AI).

Vklop (skrbnik), **SOVA → Administracija → AI dostop (MCP)**:

1. Obkljukaj **MCP vklopljen**.
2. Vpiši, za kaj je ključ, izberi uporabnika in klikni **Ustvari ključ**. Ključ se pokaže samo enkrat, zato ga takoj kopiraj.
3. Vpiši ga v AI program. Stran pokaže naslov in celotno nastavitev za program, ki rabi most (`sova_mcp_bridge.py`, potreben je
   Python).

Ključ je kot geslo: kdor ga ima, bere vse v SOVI, tudi imena ljudi. **Prekliči ključ** ga ustavi takoj. Pri spletnem AI gredo
vprašanja in prebrani podatki k ponudniku, z lokalnim modelom ostanejo v podjetju.

## Risbe

V sklopu klikni risbo in nato **Odpri risbo**. SOVA jo poišče v mapi naročila, v mapi RISBE, po številki. Risbe »…ZR«
išče tudi pod osnovno številko. V nastavitvah naročila (…) vidiš, katere risbe **nimajo datoteke** in katere datoteke ne
ustrezajo nobeni risbi.

| Orodje | |
|---|---|
| **Izberi** | premikaš list ali izbereš oznako |
| **Mera** | najkrajša razdalja med točkama ali črtama, tudi poševno. Pri luknjah meri od središča; spodaj napiše še, koliko je med robovoma |
| **Mera X/Y** | izbereš dve točki in pokažeš, kam gre mera: nad ali pod njima meri vodoravno (X), levo ali desno navpično (Y) |
| **Ø in R** | premer kroga ali polmer loka |
| **Lok** | dolžina po loku, spodaj še polmer in kot; za cel krog napiše obseg |
| **Kot** | kot med dvema črtama |
| **Pomožna črta** | ravna črta čez cel list; nanjo se lovijo tudi mere |
| **Opomba** | puščica z besedilom |
| **Merilo** | izbereš dve točki znane mere in vpišeš pravo vrednost |
| **Briši** | tapneš mero, črto ali opombo, da jo izbrišeš. Pri shranjeni tapneš dvakrat, ker izgine vsem. **Razveljavi** vrne zadnjo neshranjeno |

**Lovljenje** (spodaj, ko je orodje izbrano) vklopi ali izklopi, na kaj se točka lovi: konci, sredine, središča, presečišča, na črto, pomožne črte in
kotirne črte. Na kotirne črte se na začetku ne lovi. Velja za to napravo.

**Pozicije in pogledi**

* **Lupa** nad risbo pokaže pozicije, ki imajo na risbi balonček ali svoj naslov (*Poz. 2*). Klikni pozicijo: risba se poveča tja, pika pokaže, na kateri del
  kaže črta balončka. Če je pozicija na več mestih, klikni še enkrat. V polje lahko vpišeš tudi drugo besedilo, na primer mero ali material.
* **En pogled** (ali dvojni klik na pogled) pokaže samo en pogled, ostalo zatemni. Puščici gresta na sosednjega, **Cel list** nazaj.
* Lupa deluje, kadar so v datoteki prava besedila (DWG, DXF, večina PDF), En pogled pa pri DWG in DXF. Na skenu ne.

**Merjenje**

* **Vedno velja mera, zapisana na risbi.** Mere iz SOVE so vijolične. Na skenih so približne in imajo znak **≈**.
* **Merilo:** pri DWG in DXF ga SOVA prebere sama, za vsak pogled posebej. Primerjaj ga z glavo risbe. Pri PDF in skenu ga
  najprej nastavi z orodjem Merilo. Velja tudi za pogled v DWG ali DXF, ki o merilu nima podatka: SOVA to pove in počaka na znano mero.
  Če napiše, da risba merila ne potrjuje, najprej primerjaj eno zapisano mero.
* **Shrani:** dokler ne shraniš, vidiš oznake samo ti (črtkan okvir). Shranjene vidijo vsi. Shranjuje in briše jih lahko
  skrbnik ali SOVA, meri pa lahko vsak. V datoteko risbe se nič ne zapiše.
* **Popravek:** z **Izberi** klikni svojo neshranjeno oznako in povleci točko ali napis.

**Miška:** kolešček poveča, vlečenje premika list. **Prst:** en prst premika, dva povečata. Za točko prst **pridrži**: nad
njim se pokaže povečevalo; zapelji na pravo mesto in spusti. Drugi prst prekliče. **Pisalo:** riše takoj, prsti pa potem
samo še premikajo list.

## 3D modeli

Datoteke **STEP** (`.step`, `.stp`) v mapi RISBE SOVA pokaže v 3D. Model s številko risbe je pri tej risbi (**3D: …** pod Odpri risbo), model
celega stroja ali sklopa pa v nastavitvah naročila (…). Model ne nadomesti risbe: risba brez svoje datoteke ostane »brez datoteke«.

| Orodje | |
|---|---|
| **Vrti** | vlečenje vrti model; klik na del ga označi |
| **Mera** | izbereš eno ali dve stvari: oglišče, rob, luknjo ali ploskev |
| **Naravnost** | klik na ploskev obrne pogled naravnost nanjo |
| **Pogled** | spredaj, zadaj, z leve, z desne, od zgoraj, od spodaj, prostorsko |
| **Razstavi** | dele sestava razmakne; še en klik jih sestavi nazaj |

* **Mera** pove dolžino roba, premer luknje ali polmer loka, pri dveh izbranih pa razdaljo ali kot med njima. Pri dveh luknjah je to razdalja
  med osema in stena med njima. Luknjo izbereš tudi s klikom vanjo. Mere so iste kot v GNEZDU.
* **Sestav:** ob modelu je seznam delov s številom kosov. Klik na del ga označi, tudi če je skrit za drugimi. **Samo ta del** pokaže le njega,
  **Odpri risbo** pa odpre njegovo risbo, če se ime dela začne s številko risbe.
* Zelo velik model med vrtenjem pokaže najprej največje dele. Ko se ustavi, dopolni vse ostale.

**Miška:** vlečenje vrti, desni gumb premika, kolešček poveča. **Prst:** en prst vrti, dva premikata in povečata. **Pisalo** dela kot miška.

## Ta naprava

**Nastavitve → Ta naprava** velja za to napravo, ne za uporabnika:

* **Način dela:** Samodejno (priporočeno), Miška in tipkovnica, Prsti ali Pisalo.
* **Velikost gumbov:** Običajna ali Velika, za rokavice.
* **Videz:** svetel ali temen.

## Ljudje

* Osebo povleci v cono. Klik nanjo odpre **dopust ali odsotnost** od–do; konec lahko ostane prazen.
* Kdor je odsoten, ostane v svoji coni, a se ne šteje. SOVA ne hrani razloga odsotnosti.

## Napredek in Opozorila

* **Napredek** je ista slika kot tabela: napredek, deli, risbe in koraki vsakega sklopa. Puščica pred sklopom odpre njegove
  risbe.
* **Opozorila** SOVA izračuna sproti: cona stoji ali je brez ljudi, ozko grlo ali prepolna, nekompletne risbe tam,
  kjer morajo biti kompletne, sklop v montaži, ki ni skupaj, preskočen korak, risbe brez kosovnice, risbe, ki stojijo, in
  risbe, pripravljene za naprej. Tudi, če KOS, GNEZDO ali DETEL ne odgovarja: hala dela naprej z zadnjimi podatki.
* **Slab kos za ponovni razrez** pride iz DETLA: operater ob stroju je kos prijavil kot neuporaben. Opozorilo pove naročilo, risbo, razlog, stroj in
  tablo ter ostane, dokler kos ni ponovno izrezan. Klik odpre risbo. Če je risba v več naročilih in program ne pove, za katero gre, so našteta vsa.
* **Delov ni v GNEZDU:** pločevina iz kosovnice, ki je nihče ni uvozil, z risbo in pozicijo. SOVA na to opozori, ko so prve table naročila že poslane na
  stroj ali ko je risba že mimo gnezdenja, da pri novem naročilu ne opozarja prezgodaj. Enako pove, če je v GNEZDU manj kosov, kot jih je v kosovnici.
  Če je bil del razrezan drugje, ga potrdi ročno in opozorila ni več.
* **Odstotek napredka:** vsak korak poti šteje enako, gnezdenje in razrez rasteta z vsakim končanim delom.

## Diagnostični dnevnik

**Nastavitve → Diagnostični dnevnik**, enako kot v GNEZDU in KOS. SOVA zapisuje, kaj se dogaja na strežniku in v brskalnikih: premike, potrditve,
odprte risbe in 3D modele, skeniranje, prijave, klice AI, počasne klice (nad 2 sekundi) in vsako napako, s tem kdo in kdaj.

* **Ko gre kaj narobe:** pod **Prijavi težavo** na kratko napiši, kaj se je zgodilo, in klikni **Prijavi**. Nato pod **Prenesi dnevnik** izberi, koliko dni
  naj zajame, prenesi datoteko zip in jo pošlji. Tako ni treba opisovati vsakega koraka.
* **V dnevniku so** imena naročil, risb in uporabnikov. **Ni** gesel, ključev, vsebine datotek in razlogov za odsotnost.
* Ostane na strežniku, 30 dni in največ 200 MB. Prijavi in prenese ga lahko vsak, vklopi ali izklopi pa samo skrbnik. Vklopljen je od začetka.

**Zgodovina** je nekaj drugega: pove, kdo je na hali kaj naredil, in ostane za vedno.

## Povezave

**Nastavitve → Povezave** (samo skrbnik): vsi programi, iz katerih SOVA bere, so na eni strani. Ob imenu piše **povezano**, **ne dela** (z razlogom) ali **ni povezano**.
Vpiši naslov in ključ ter klikni **Preveri in shrani**. SOVA iz njih samo bere. Če kateri ne odgovarja, dela SOVA naprej z zadnjimi podatki.

| Program | Kaj SOVA dobi | Kje narediš ključ z imenom SOVA |
|---|---|---|
| **KOS** | naročila, sklope, risbe in kosovnice | v KOS: *Administracija → AI dostop (MCP)*, ga vklopi |
| **GNEZDO** | kateri deli so v gnezdih, na stroju in izrezani | v GNEZDU: *Settings → Administration → Status API keys*, brez kljukice *May mark sheets as cut* |
| **DETEL** | slabe kose, ki jih prijavijo operaterji | v DETLU: *Nastavitve → Povezave → Dostop za SOVO in AI* |
| **SOKOL** | iskanje po vsem strežniku z datotekami | samo naslov, ki je napisan v nastavitvah SOKOLA pri »Drugi programi«; polje za ključ pusti prazno. Če v SOKOLU spremeniš kratko ime mape, v SOVI znova vpiši njeno pot |

### GNEZDO

SOVA vpraša GNEZDO enkrat na minuto.

* **Ime projekta v GNEZDU se mora začeti s številko naročila.** Ničle in to, kar je za številko, niso pomembni: `N26-0879`, `N26-879`,
  `N26-0879 STROJ 1` in `N26-879 STROJ 1` so isto naročilo. Če ima naročilo več projektov, jih SOVA šteje skupaj. `N26-0879-2` je drugo naročilo.
  Starejše GNEZDO ne pove, katere projekte ima: takrat SOVA najde le projekt brez dodanega imena ali z enakim imenom kot v KOS.
* **Pri vsakem delu iz pločevine** (klik na risbo) piše, kje je: ni uvožen, uvožen, v nalogi, v gnezdu, poslan na stroj, se reže, izrezan, s številom
  kosov in imenom table. Pozicija 1 iz kosovnice je v GNEZDU `P1`; `P1A` in `P1B` sta skupaj pozicija 1. Zrcaljena risba (ZR) se lahko reže pod osnovno.
* **Izrezane dele potrdi SOVA sama**, v zgodovini piše GNEZDO. Ko so izrezani vsi deli risbe, je končan tudi razrez; ko so vsi v gnezdih, gnezdenje.
  Risbe SOVA nikoli ne premakne sama.
* **Popraviš lahko vedno.** Če potrditev prekličeš, ostane preklicana, dokler v GNEZDU ni izrezanih več kosov. Kar potrdiš ročno, GNEZDO ne spremeni.
* Če je tabla v GNEZDU pomotoma označena kot izrezana in to popraviš tam, SOVA dele spet odpre. Enako, če operater v DETLU kos prijavi kot slab. Če je
  naloga v GNEZDU izbrisana, potrjeno ostane.

### SOKOL: iskanje po strežniku

Ko je SOKOL povezan, je njegov gumb levo pod Opozorili. Išče po vseh mapah na strežniku z datotekami, tudi po starih naročilih. Kaže risbe **DWG**, **DXF** in
**PDF** ter 3D modele **STEP**.

1. Vpiši številko, ime ali mapo, lahko več besed skupaj. `16061002` najde tudi `1606-10-02`. Dokler ne vpišeš ničesar, so tu zadnje spremenjene datoteke.
2. Klikni datoteko. Pokaže se, kje je. Izberi **Odpri**: odpre se v svojem zavihku, z istimi orodji za merjenje kot risbe naročil.

* Taka risba ne spada k nobenemu naročilu, zato se mere in opombe na njej **ne shranijo**.
* **Pazi, katera risba je prava:** v starih mapah so tudi stare različice. Mapa in datum pišeta pod imenom.
* Če risba naročila nima datoteke, je pri njej gumb **Poišči s SOKOLOM**.
* Svetlejše datoteke SOVA najde, odpreti pa jih ne more, ker njen strežnik te mape ne vidi. Skrbnik jo poveže po
  [navodilih za namestitev](INSTALLATION%20GUIDE/README.md#3-povezave).
