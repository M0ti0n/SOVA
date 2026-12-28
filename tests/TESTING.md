# Testing SOVA: instructions for the testing agent

You test SOVA, the web app that shows a workshop's floor: work zones, people, and orders on their way through. Its orders come from KOS (KOSOVNICE), the parts
that came out bad come from DETEL, the app at the machines. Follow this file from top to bottom. There are two halves: **what runs by itself** (parts 1 and 2) and
**what you do by hand** (parts 3 to 8), because a script does not see what is confusing. Part 9 says how to report.

The app is in Slovenian; the glossary is at the end. What SOVA promises is in [NAVODILA.md](../NAVODILA.md): read it first, it is your list of what must be true.

## Rules

1. **Do not change the app.** Report only. No fixes, no commits outside of `tests/`, no build and no release.
2. **Never on real data.** Everything here starts its own SOVA, KOS, GNEZDO and DETEL with empty databases. Do not point them at a server people work on.
3. A failed check is a suspicion. Repeat it by hand before you call it a bug. When the check is wrong, correct it in `tests/` and list that apart. Never make a check weaker so that it passes.
4. Always a bug: an error in the browser's console, an answer 5xx, an unexpected error in the server's log, a text such as `undefined`, `null`, `{n}` or `e.kosKey` on the screen.
5. No real names, orders or addresses in your report or in files of this repository: it is public.

## 1. Everything that runs by itself

What the computer needs is in [README.md](README.md). Then, from the root of the repository:

```
python3 tests/all.py --build --kos ../KOSOVNICE --detel ../DETEL --gnezdo ../gnezdo --sokol ../sokol
```

`--kos` and `--detel` are copies of those repositories, `--gnezdo` is GNEZDO's server package, unpacked (`gnezdo-server-linux.tar.gz` of a release); all for the suite `together`. `--sokol` is SOKOL for Linux, unpacked (`sokol-linux-x64.tar.gz` of a release), for the suite `sokol`; without it a stand-in answers. Without them everything else still runs, and that suite says that it was not run:
write this in your report as **not tested**, not as passed. It takes 15 to 30 minutes. The report is `tests/report/index.html`, with pictures.

Each line of the report is one of three things: **✓** passed, **✗** failed, **?** *to judge*. A **?** is no failure: the test saw something that only a person can
judge, or could not run a part. Give your opinion on each one.

Then run each failed suite again alone, and `data` and `robot` with another `SEED`:

```
python3 tests/all.py --app /tmp/sova-under-test layout novice
```

```
SEED=23 python3 tests/all.py --app /tmp/sova-under-test data robot
```

## 2. What the suites cover

| Area | Suites | How |
|---|---|---|
| Intended use | `workday` | One order from KOS to dispatch: an admin, a dispatcher, a foreman with a tablet and the screen in the hall at once. After each part of the day the server, the database, the AI access and the screens must say the same |
| Unintended use | `novice` | Wrong names, empty and absurd input, pressing twice, wrong order of steps to every zone with every answer, dragging to nowhere, Back, reload, two windows, signed out in the middle, no network, wrong pictures for the camera |
| Text and buttons in their place | `layout` | About 65 screens and windows in ten sizes, long names, large buttons. See part 6 |
| Drawing and 3D tools | `tools` `drawing` `model` | Every tool against values that are known, on views 1:5, 1:10 and 2:1, at five zooms, with mouse, finger and pen; saved, read again, seen by others |
| Other apps | `together` `import` `koschange` `gnezdo` `sokol` `cover` | The real KOS, GNEZDO and DETEL; then stand-ins that answer nonsense, slowly or not at all |
| Is anything left out? | `cover` | Reads all functions from the source and fails when one has no test. For a new function add a test, not an exception |
| The rest | `rights` `search` `numbers` `robot` `data` `log` `speed` `static` `api` `ui` `touch` `scan` | [README.md](README.md) |

## 3. A SOVA to try by hand

```
python3 tests/play.py
```

It starts a SOVA with a full floor on `http://127.0.0.1:8095` (after about 30 seconds) and prints the addresses that tell the other apps what to do, for example
`http://127.0.0.1:8096/bad-part`. `--empty` gives SOVA as it is on the first day. Users, without passwords: **Admin**, **Dispečer** (leads the floor), **Ogled** (only looks).
Take a picture at each step and look at it. Work with what you see on the screen, not with the source.

## 4. Intended use: a day at work

`play.py --empty`. Do it once as described, in order. After each step ask: is it on the other window (open one as Ogled) within two seconds, and can it be undone?

| # | Who | Do | Must happen |
|---|---|---|---|
| 1 | Admin | Sign in. Administracija: add Dispečer (SOVA) and Ogled (Samo ogled). Povezave (KOS, GNEZDO, DETEL, SOKOL) and Mapa z risbami: what `play.py` printed | Each says that it is connected, with a number |
| 2 | Dispečer | Ljudje: add three people, drag two to Laser and Varjenje, give the third a vacation until next week | They stand in the zones; the third is grey and is not counted |
| 3 | Dispečer | + Dodaj naročilo iz KOS: 0668. Priority 5 in the order's … | The order with its sklopi, the star 5, nothing started |
| 4 | Dispečer | Open both sklopi. Look at the suggested route of each drawing | Plates go to nesting and cutting, bars to the saw, both to both; see the table in NAVODILA, *Koraki dela* |
| 5 | Dispečer | Drag *Hopper body* to Gnezdenje, then on with the button → that SOVA suggests | Only drawings that belong there go along; SOVA says which stayed |
| 6 | Foreman (tablet, fingers) | In the zone Laser: Začni, then Potrdi for one drawing only | Only that one is confirmed; the bar of the order grows |
| 7 | — | `/bad-part` | Within 40 seconds a warning on every screen: drawing, reason, machine. A press on it opens the drawing. `/recut`: it is gone |
| 7a | — | `/gnezdo-cut` | Within seconds the parts GNEZDO has are confirmed, by GNEZDO, also in the history; nothing moves. Take one back by hand: it stays so. `/gnezdo-not`: open again, but not what a person confirmed |
| 8 | Foreman | Žaga → Prihaja → Potrdi nažagano | Bars are done also where the drawing is still at the laser |
| 9 | Dispečer | Send an incomplete drawing to Varjenje | SOVA asks, names the missing parts, offers only the complete ones, and lets you do it all the same |
| 10 | Dispečer | Skladišče with a place; Zunaj with a company; back again | The place is on the card; back in its zone it goes on where it was |
| 11 | Dispečer | Stop Laser with *Okvara stroja* and a note; then room for 1 drawing | Red on all screens, with the note. When it is full SOVA asks |
| 12 | — | `/kos-change` | *Spremenjeno v KOS* appears, nothing else changes. Osveži: the new drawing is there, what was confirmed stays |
| 13 | Dispečer | Open the drawing 1606-10-01, measure the plate, save; open the 3D model, measure two holes | 850 × 400; the holes 340 mm apart. Ogled sees the saved dimension |
| 14 | Phone | Skeniraj without a camera: type 1606-10-02; then *Številke ni ali je ne preberem* with plate, 5 mm, 900 × 420 | The drawing with its buttons; the right part is first in the list |
| 15 | Dispečer | Take everything on to Odprema with the suggested buttons | Assembly asks for the whole sklop; the question whether to assemble or ship welded comes once |
| 16 | Ogled | the tabs Napredek and Naročila, Cel zaslon, Natisni → Za kupca | 100 % in all three. The customer's list has no priority and nothing about what stands |
| 17 | Dispečer | Odstrani iz hale, then Razveljavi | Gone everywhere, and back |
| 18 | Admin | Zgodovina, Diagnostični dnevnik (report a problem, download), Varnostna kopija | The whole day is there, with who and when; no password and no key in the log |

## 5. Unintended use

### 5.1 Somebody who has never seen SOVA

`play.py`, a new browser profile. **Forget NAVODILA and this file; use only what the screen says.** You are a person from the shop who is not used to computers. Give
yourself these tasks, one at a time, and write for each: how many presses, how many of them wrong, where you hesitated, what you expected to find and where. More than two wrong
presses, or a word you had to guess, is a finding.

1. Where is drawing 1606-10-02 now, and what is still missing?
2. I have finished welding this drawing. Tell SOVA.
3. Ana is ill until Friday.
4. The laser is broken.
5. Which order is the most urgent, and what holds it up?
6. I moved the wrong card. Put everything back as it was.
7. How long is this plate? Show it to the others.
8. I have a part without a number in my hand: 120 × 120, 8 mm thick.
9. The boss wants the state of one order on paper.
10. Make the buttons larger. I have gloves on.
11. Get out of here: from every window and every screen back to the floor.
12. What does each colour, number and small picture on a card mean? Write your guesses, then compare with NAVODILA.

### 5.2 Somebody who presses the wrong thing, or is in a hurry

The suite `novice` does this by machine. Repeat by hand with your own ideas, at least these. The rule is always the same: **nothing is lost or half done, SOVA says what is
wrong in plain Slovenian, and there is a way on.**

- Press twice, and press again while the first is still working: Dodaj, Shrani, Začni, Potrdi, Sprejmi, Naredi kopijo, Preveri in shrani. Use `/kos-slow`.
- Close each window with ✕, Esc and a press beside it, with something typed in it. Is it lost without a word?
- Answer each question wrongly, or with Prekliči. Is it clear from the text alone what each answer does?
- Do the steps backwards: ship first, weld what was never cut, confirm an empty zone, delete a zone with people in it, remove the stage everything goes through.
- Two people at once: both move the same card; one removes an order while the other has it open; undo what somebody else has changed since.
- Turn the tablet in the middle of a drag, a measurement and an open window. Put the browser in the background for ten minutes and come back.
- Turn off the network in the middle (developer tools → offline). What was pressed must not happen later behind your back.
- Fields: nothing, spaces, 500 letters, `<b>`, a smiley, letters for numbers, a comma for a point, a vacation that ends before it begins.
- In a drawing: every tool on empty paper, on the wrong kind of line, the same point twice, a scale of 0, another tool after the first point, another file with marks that are not saved.
- `/kos-away` and `/detel-away` while you work. The floor must go on; the message must say which app does not answer.

## 6. Do texts and buttons stay in their place?

The suite `layout` opens every screen in ten sizes and measures, for each text and each button: text sticks out of its button or card; text on text; something lies over a text or a
button; two buttons on each other; outside of the window where nothing scrolls; cut without dots; what is chosen in a field cannot be read. Then it checks that buttons stay where they are when
another tab, tool or page is chosen and when a part is confirmed. Every fault has a picture in the report: **look at each one** and say how bad it is for a person.

It proves at the start that it sees each kind of fault. Only some sizes: `SIZES=phone,pc python3 tests/all.py layout`; only what moves: `SIZES=still`.

By eye, which no script does: go through the pictures, and through these at 360 × 740, 1180 × 820 and 1600 × 950, light and dark, with *Velika* buttons too:

- Does a button jump away just when you want to press it: when a message appears, a list grows, somebody else changes something, a second line of text comes?
- Is a message on top of what you need next? Is an open menu or window cut by the edge of the screen? Does the keyboard of the phone cover the field you type in?
- Browser zoom 80 %, 125 %, 150 %. A zone made as small as it goes. A name of 60 letters for a zone, a person, a stage, a building.
- Do things that belong together line up? Is it clear what is a button and what is only text?
- The dimension's number on a drawing: readable at every zoom, not on another number?

## 7. The tools, by hand

Drawing: open *1606-10-01 Plosca.dxf*. The plate is 850 × 400, four holes Ø 22 at 60 mm from the edges, a slot of 250 + two half circles R 30. Use a mouse, then touch, then a pen if you have one.

| Tool | Try | Must say |
|---|---|---|
| Mera | both long edges; two holes; a hole and an edge | 400; 730 and 280; 60 (from the center) |
| Mera X/Y | two opposite corners, the dimension above, then beside | 850, then 400 |
| Ø in R | a hole; the end of the slot | Ø 22; R 30 |
| Lok | the end of the slot; a whole hole | 94,25; it says 69,12 as the circumference |
| Kot | a long and a short edge; two long edges | 90°; it says that they are parallel |
| Pomožna črta | through two holes, then measure from it to the edge | 60 |
| Opomba | point, type, OK | the text exactly as typed |
| Merilo | *1606-10-01.pdf*: a known side, 850 | 1:5, then the other side is 400 |
| Briši, Razveljavi | an unsaved mark; a saved one | gone at once and back again; a saved one needs a second press |
| Lovljenje | each kind off, then on | the point no longer goes to it, then again |
| Lupa, En pogled | *Pozicije.dxf*: P2, P4; a double click on a view | it goes there; only that view, the rest dimmed |

A measurement must be the same at every zoom, after the window was turned, after a reload and for somebody else. On a drawing without a scale SOVA must not give a number before it knows one.

3D: *1606-10-01 Plošča.stp* is 400 × 200 × 8 with holes Ø 18, 340 × 140 apart. Vrti, Mera (hole to hole 340, 140; thickness 8), Naravnost, all seven views of Pogled, Cel model.
*Sestav.step*: 11 pieces of 5 kinds; Razstavi and back; a part in the list and in the model; Samo ta del; Nazaj na sestav; Odpri risbo. On a phone with one and with two fingers.

(Turning a laser program by 90°, *Zavrti*, is a tool of DETEL, not of SOVA. It is tested in the DETEL repository.)

## 8. With the other apps

`together` starts the real ones. By hand, with `play.py` or with the real ones side by side:

| Between | Check | SOVA may |
|---|---|---|
| KOS → SOVA | Order, sklopi, drawings inside drawings, pieces × pieces, materials. In KOS change a name, a quantity, a BOM; rename a sklop; delete a drawing; delete the order | only read |
| KOS away | off, slow, wrong key, key revoked, AI access turned off, another program at that address | go on with what it knows and say what is wrong |
| DETEL → SOVA | A part reported, corrected, cut again; the same drawing in two orders: SOVA must name both and not guess; a drawing SOVA does not have | only read |
| SOKOL → SOVA | Find a drawing of an old order by number, name and folder, with and without dashes and č; each kind; open DWG, DXF, PDF, STEP; a file in a folder SOVA does not have; `/sokol-away` in between; a drawing of an order without a file: *Poišči s SOKOLOM* | only ask; only drawings and models may ever be given |
| DETEL away | off for a minute, key revoked, an older version | keep the last known parts |
| GNEZDO → SOVA | A project named N26-0879, N26-879, with a machine's name behind it, two projects of one order, N26-0879-2 (another one). Parts P1, P01, P1A + P1B, without a position, ZR. Nested, sent, cut, not cut after all, a job deleted; the same part confirmed or taken back by hand before and after; undo in between | only read: GNEZDO must not change |
| GNEZDO away | off, a key taken away, an older version (it cannot list its projects: SOVA must not say that parts are missing when it cannot know) | keep what it knew and say what is wrong |
| Orders folder | An order without a folder, without RISBE, a file replaced while it is open, a file in use, 300 files, a name with č and spaces, the folder unplugged | only read: compare the folder before and after |
| AI program → SOVA (MCP) | All nine tools with sensible and senseless questions, the tenth only when it is allowed; a revoked key; the same question to KOS and SOVA | the AI must not be able to change anything |
| The same facts everywhere | One drawing: KOS, SOVA's floor (Operacije), Napredek, Naročila, warnings, AI | — |

## 9. The report

**What is not a bug** (decided by the owner): nothing is ever locked, SOVA only asks; there are no dates to meet and no QR codes; assembled or shipped welded is one choice for the whole
order; a sklop is only a group; an admin without a password gives no warning; hardware is only a reminder; taking a sklop to the
final assembly is the answer that the order is assembled here; Esc closes a window as Prekliči does. If you think a decision hurts people, say so apart, as an opinion.

For each finding, the worst first:

```
### <number>. <what goes wrong, in one sentence>
Severity: data is lost | wrong result | does not work | looks wrong | confusing | small
Where: <screen, size, user>, <file and line in the source, when known>
Steps: <so that somebody else can repeat it>
Expected / what happens:
Proof: <a picture, the check and its output, or the server's log>
Sure: seen by hand | only by the test
```

Then, in this order:

1. The version and the commit; which suites ran, how many checks, which did not run and why.
2. Your opinion on each **?**.
3. The table of the twelve tasks from 5.1: presses, wrong presses, where you hesitated.
4. What you could not test. At least: a real tablet with gloves and a pen, a real camera on real marked parts, a real AI model, a day with real people.
5. Mistakes in the tests that you corrected.
6. What works well and should stay as it is.

## Glossary

| | |
|---|---|
| naročilo, sklop, risba, del | order, group of drawings, drawing, part |
| hala, cona, stavba | floor, work zone, building |
| tabs Napredek, Naročila; Opozorila, Zgodovina | table of progress, the order as a tree, warnings, history |
| gnezdenje, razrez, žaga, krivljenje | nesting, cutting, saw, bending |
| predmontaža, varjenje, barvanje, končna montaža | tacking, welding, painting, final assembly |
| izhodna kontrola, odprema, skladišče, zunaj | final check, dispatch, storage, outside |
| Začni, Potrdi, Razveljavi, Prekliči, Shrani, Zapri | start, confirm, undo, cancel, save, close |
| kosovnica | bill of materials (BOM) |
