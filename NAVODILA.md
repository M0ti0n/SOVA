# SOVA

Pregled proizvodnje v delavnici: hala od zgoraj, delovne cone, ljudje v njih in naročila, ki potujejo skozi. Teče na
vašem strežniku, uporabniki jo odprejo v brskalniku. Namestitev je opisana v
[INSTALLATION GUIDE](INSTALLATION%20GUIDE/README.md).

## Kako je razdeljeno

**Del → risba → sklop → naročilo.** Del je pozicija v kosovnici. Risba je **kompletna**, ko so vsi njeni razrezani in
žagani deli potrjeni. Kartica v hali je en sklop naročila (naročilo brez sklopov ima eno kartico, »Brez sklopa«).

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

* **Hala** in **Potek** sta vedno odprta. Vsaka risba se odpre v svojem zavihku, zato jih je lahko odprtih več hkrati.
* Risbo zapreš z **×** na zavihku. Pika na zavihku pomeni, da oznake na risbi še niso shranjene; pred zapiranjem SOVA
  vpraša, ali jih shrani.
* Odprti zavihki ostanejo tudi po osvežitvi strani. Neshranjene oznake ne.

## Naročila

* **+ Dodaj naročilo iz KOS:** poišči po številki, nazivu ali kupcu in klikni **Dodaj**. SOVA prebere sklope, risbe s
  podsestavi in dele. V KOS nikoli ničesar ne spremeni.
* Klik na naročilo pokaže vse njegove sklope in kje so.
* Iskanje najde naročilo, sklop ali risbo. Številko risbe lahko vpišeš po delih; presledki, pike in vezaji niso pomembni.
* Gumb **…** ob naročilu odpre njegove nastavitve:
  * **Prioriteta** od 1 do 5 (5 je prva). Po njej so razvrščena naročila in kartice v conah.
  * **Ko bo zvarjeno:** sestavi tukaj, odpremi kot varjene dele ali še ni odločeno. Velja za celo naročilo in jo lahko
    kadarkoli spremeniš.
  * **Opozarjaj na vijake in opremo**, če se naročilo sestavlja tukaj. To je samo opomnik.
  * **Osveži iz KOS**, ko se naročilo v KOS spremeni. Kar je potrjeno, ostane potrjeno. Če je kosov dela več kot prej, je
    del spet odprt.
  * **Odstrani iz hale**, ko je naročilo končano. V bazi ostane.

## Hala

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

* **Sklop povleci v cono.** S prstom ali pisalom kartico najprej na kratko **pridrži**, da se dvigne, nato jo povleci; hiter
  poteg pomika seznam. Pri robu zaslona se hala pomika sama. Drugi prst vlečenje prekliče.
* **Brez vlečenja:** klikni kartico in izberi **Pošlji v**.
* Če risbe niso kompletne ali korak ni potrjen, SOVA vpraša. Lahko premakneš **samo kompletne risbe**; ostale pridejo za
  njimi in se v isti coni spet združijo. Nič ni nikoli zaklenjeno, vedno lahko premakneš vse.
* **Skladišče** in **Zunaj** nista korak poti. SOVA vpraša za lokacijo (regal, dvorišče) ali podjetje (cinkanje). Ko se
  sklop vrne, nadaljuje, kjer je ostal.
* **Stanje cone:** v pogledu cone klikni **Stanje** in jo ustavi z razlogom: okvara, ni materiala, ni ljudi, vzdrževanje.
* **Uredi halo:** dodaj, premakni, povečaj, preimenuj ali izbriši cone.
* **Razveljavi** (ali Ctrl+Z) vrne tvoje zadnje dejanje, tudi več korakov nazaj. Če je isto stvar medtem spremenil nekdo
  drug, SOVA to pove in ne spremeni ničesar.

## Kartica sklopa

* **Začni** in **Potrdi** za korak, v katerem je sklop.
* **Risbe:** klik odpre dele. Del potrdiš, ko je razrezan, nažagan ali prispel. Dele, razrezane drugje, potrdiš enako.
* **Vrsta dela** (pločevina, žagano, oprema, neznano, ni potrebno) pride iz KOS in jo lahko popraviš. Oprema ne zadržuje
  risbe, »ni potrebno« pa sploh ne šteje.
* **Risba je kompletna:** za risbe, ki v KOS nimajo kosovnice.
* **Uredi pot:** kateri koraki veljajo za ta sklop. Če ga povlečeš v cono, ki je ni v poti, se korak doda sam.

## Risbe

V sklopu klikni risbo in nato **Odpri risbo**. SOVA jo poišče v mapi naročila, v mapi RISBE, po številki. Risbe »…ZR«
išče tudi pod osnovno številko. V nastavitvah naročila (…) vidiš, katere risbe **nimajo datoteke** in katere datoteke ne
ustrezajo nobeni risbi.

| Orodje | |
|---|---|
| **Izberi** | premikaš list ali izbereš oznako |
| **Mera** | razdalja med točkama, črtama ali krožnicama |
| **Ø in R** | premer kroga ali polmer loka |
| **Kot** | kot med dvema črtama |
| **Pomožna črta** | ravna črta čez cel list; nanjo se lovijo tudi mere |
| **Opomba** | puščica z besedilom |
| **Merilo** | izbereš dve točki znane mere in vpišeš pravo vrednost |

* **Vedno velja mera, zapisana na risbi.** Mere iz SOVE so vijolične. Na skenih so približne in imajo znak **≈**.
* **Merilo:** pri DWG in DXF ga SOVA prebere sama, za vsak pogled posebej. Primerjaj ga z glavo risbe. Pri PDF in skenu ga
  najprej nastavi z orodjem Merilo.
* **Shrani:** dokler ne shraniš, vidiš oznake samo ti (črtkan okvir). Shranjene vidijo vsi. Shranjuje in briše jih lahko
  skrbnik ali SOVA, meri pa lahko vsak. V datoteko risbe se nič ne zapiše.
* **Popravek:** z **Izberi** klikni svojo neshranjeno oznako in povleci točko ali napis.

**Miška:** kolešček poveča, vlečenje premika list. **Prst:** en prst premika, dva povečata. Za točko prst **pridrži**: nad
njim se pokaže povečevalo; zapelji na pravo mesto in spusti. Drugi prst prekliče. **Pisalo:** riše takoj, prsti pa potem
samo še premikajo list.

## Ta naprava

**Nastavitve → Ta naprava** velja za to napravo, ne za uporabnika:

* **Način dela:** Samodejno (priporočeno), Miška in tipkovnica, Prsti ali Pisalo.
* **Velikost gumbov:** Običajna ali Velika, za rokavice.
* **Videz:** svetel ali temen.

## Ljudje

* Osebo povleci v cono. Klik nanjo odpre **dopust ali odsotnost** od–do; konec lahko ostane prazen.
* Kdor je odsoten, ostane v svoji coni, a se ne šteje. SOVA ne hrani razloga odsotnosti.

## Potek in Opozorila

* **Potek** je ista slika kot tabela: napredek, deli, risbe in koraki vsakega sklopa.
* **Opozorila** SOVA izračuna sproti: cona stoji ali je brez ljudi, ozko grlo, nekompleten sklop v predmontaži ali
  varjenju, preskočen korak, risbe brez kosovnice, sklop, ki stoji, in sklopi, pripravljeni za naprej.
* **Napredek:** vsak korak poti šteje enako, gnezdenje in razrez rasteta z vsakim končanim delom.

## Povezava s KOS

V KOS odpri **Administracija → AI dostop (MCP)**, ga vklopi in naredi ključ z imenom SOVA. V SOVI odpri **Nastavitve →
Povezava s KOS**, vpiši naslov in ključ ter klikni **Preveri in shrani**.
