# Changes

## Next build

- **Measuring: more views with a piece left out are recognized.** An Inventor view drawn with a break is now known by its break marks too, not only by a dimension that says
  more than is drawn. Before, a view without such a dimension could be measured too short with no warning

## SOVA 0.1.11 · 2026-12-29

- **The tabs have new names and a new order:** Naročila (was Stroj), Napredek (was Potek), Operacije (was Hala). SOVA still opens with Operacije
- **SOKOL is connected** (its button is on the left below Opozorili): search over the whole file server, also in old orders. Drawings (DWG, DXF, PDF) and 3D models (STEP) open in a tab
  with the same tools; what is measured there is not saved, because the file belongs to no order. A drawing without a file has a button that looks for it with SOKOL. SOKOL needs no key (tested with 0.3.0 and with the coming 0.4.0); for one that does there is a field.
  What SOVA can open is what its own server can read: the orders folder by itself, others when an admin connects them (`drawings-folder.sh` with a name)
- **All connections are on one page:** Nastavitve → **Povezave** has KOS, GNEZDO, DETEL and SOKOL, and each says whether it works
- **GNEZDO is connected** (Nastavitve → Povezave; needs a key from GNEZDO). SOVA knows of every laser and plasma part whether it is imported, in a job, nested, sent to the
  machine or cut, how many pieces, and on which sheet. It only reads
- What is cut in GNEZDO is confirmed in SOVA by itself, and cutting and nesting close when all parts are. SOVA moves nothing. A person can always say otherwise, and undo works as before
- New warnings: sheet metal of the BOM that nobody imported into GNEZDO (a lost drawing), and too few pieces there. Only when the first sheets of the order are at the machine, or the
  drawing is past nesting
- A project in GNEZDO belongs to the order its name starts with: N26-0879, N26-879 and "N26-879 MACHINE 1" are the same. Names with something behind the number are found
  only when GNEZDO can list its projects (not yet in 1.2.9), or when it is the order's name in KOS
- An unusable piece reported in DETEL opens its part again until it is recut. DETEL's reports find their order also when it is written without zeros or with a name behind it
- The AI access knows all that (`get_drawing`, `list_warnings`)

## SOVA 0.1.10 · 2026-12-28

- The owl in the top bar is 36 px, the same as the icons of the other apps in the family
- The top bar is 54 px high (it was 48), and the tabs are taller with it. On a phone, on an upright tablet and with large buttons it stays as it was

## SOVA 0.1.9 · 2026-12-28

- **3D models.** STEP files in the RISBE folder open in SOVA: turn, zoom, look straight at a face, measure (corners, edges, holes, faces, between two of them),
  take an assembly apart, show one part alone and open its drawing. A model is listed at its drawing, that of the whole machine in the order's settings.
  It is read and measured as in GNEZDO's 3D Extractor. A model never counts as the drawing: a drawing without its own file stays "Brez datoteke"
- Models in inches and feet are shown in mm, also when the parts of one file have different units. Names with č, š and ž are right
- In an assembly whose parts are all the same gray, each part gets a color of its own; an edge behind a thin sheet does not show through it
- Cones, balls, pipe bends and freeform faces are shown round. Models with thousands of parts are drawn biggest parts first while they move
- Drawings: **Mera X/Y** measures along X or Y only, as DIMLINEAR in AutoCAD: two points, then the place of the dimension (above or below: X, beside: Y).
  **Mera** stays the shortest distance
- Drawings: **Lovljenje** chooses what a point snaps to: ends, middles, centers, crossings, onto a line, aid lines, dimension lines. Dimension lines are off at first.
  In drawings of other programs and in PDFs they are recognized by their arrowheads
- Drawings: **Briši** deletes a measurement, an aid line or a note with a tap; a saved one, which everybody sees, with two. *Razveljavi* brings the last unsaved one back
- Drawings: **Lok** measures the length along an arc, as *Arc L* in GNEZDO's Import 2D, in the scale of its view. For a full circle it says the circumference
- Drawings: the magnifier **finds a position** by its balloon or title, or any text, and shows the part its line points to; **En pogled** (or a double tap) shows one
  view alone, with arrows to the next. As in DETEL
- **Diagnostic log**, as in GNEZDO and KOS (Nastavitve → Diagnostični dnevnik): what the server and the browsers did and every error, with who and when. Report a
  problem in a few words, download the log as a zip and send it. On from the start, kept 30 days and at most 200 MB, only an admin switches it off. Passwords,
  keys, contents of files and why somebody is absent are never in it. The nightly backup leaves it out
- After the audit of 27 December:
  - A button pressed twice does one thing: a person, a user or an order is added once. The second half of a double click on *Začni* no longer confirms
  - **Merilo** takes only a length that can be true and says what to type. For two holes SOVA says that it measured between the centers, and how much is between the edges
  - A press on the warning about an unusable part opens the drawing; the window of a drawing says where it is
  - The question about missing parts names them (position, material, size). It also comes when tacking or welding is confirmed while a part is not cut
  - A required step is asked about also when a drawing goes there straight from the list
  - The zone view has a button for each drawing also at nesting, cutting and the saw
  - The history of a move says which step it finished, which required ones were skipped, and when it decided that the order is assembled here; SOVA also says that at once
  - A warning when KOS or DETEL does not answer, for the AI access too. Adding an order says what is wrong and offers to try again
  - **Back** in the browser closes the window, the drawing or the zone before it leaves SOVA. Esc cancels a drag, a press closes a message, Enter opens a typed drawing number
  - A card picked up in the panel beside the floor no longer scrolls the floor away before it gets there
  - Who is absent is not counted in the zone. **Drevo in tiskanje** in the window of an order
  - Phone with large buttons: the three buttons above the floor are readable. The buttons of the top bar and the drawing tools stay in their place, the window of *Lovljenje*
    can be reached on a phone lying down, zones show their cards with the panel open and with large buttons, the path lies under the cards, long names stay inside

## SOVA 0.1.8 · 2026-12-25

- **"Spremenjeno v KOS" at an order.** SOVA looks every two minutes whether an order was changed in KOS (its BOMs every half an hour) and puts a small
  note at it. A click says how many drawings are new, gone or changed, and warns when some would go together with their progress. The note is there
  only when a refresh would really change something; nothing changes until somebody clicks "Osveži iz KOS". A connected AI sees it too
- A refresh also counts drawings with another name, number of pieces or parent as changed

## SOVA 0.1.7 · 2026-12-25

- **Inventor drawings with several views are shown right.** Inventor puts all views of a sheet in the same place of the model; each window now shows only its own view,
  not all of them over each other. Also when something was drawn in the model with AutoCAD later. Such drawings open several times faster
- The signs for a diameter (Ø), a square (□) and others from Inventor's symbol font are shown as signs, not as the letters n and o
- A view drawn with a break (a piece of a long part left out) is recognized: SOVA says so when it is measured and writes the size as ≥, because it is too short
- The sheets of a drawing are in the same order as in the CAD program
- Drawings: a dimension drawn while others are being saved is kept
- An answer of DETEL that SOVA cannot use never stops SOVA

## SOVA 0.1.6 · 2026-12-25

- **Unusable parts among the warnings.** SOVA can be connected with DETEL, the app at the machines (Nastavitve → Povezava z DETLOM). A part an operator
  reported there as unusable shows in Opozorila with its order, drawing, reason, machine and sheet, until it is cut again. A click opens the drawing. A
  connected AI sees them in `list_warnings`. SOVA only reads from DETEL
- **Measuring in drawings finds the scale of blocks.** A part drawn as a block in 1:10, or two views in different scales in one drawing, measured
  1:1 without a warning. The scale now comes from the block, also a turned, mirrored or nested one, from the dimensions, also typed ones, and
  from the window of a sheet. When a view does not say its scale, SOVA asks for one known dimension; when nothing confirms it, SOVA says so

## SOVA 0.1.5 · 2026-12-25

Fixes after an audit of the whole app:

- **Refresh from KOS keeps the work.** When a sklop is renamed in KOS, a drawing is put into another sklop, or its artikel is made anew, the drawing
  stays in its zone with its done stages and parts. Before, it came back as new and the work was lost
- Sub-assemblies come in to any depth; before, everything below the ninth level was left out without a word. A BOM that never ends is refused
- When KOS answers with something that is no order, or with a number that cannot be true, SOVA says what and at which drawing
- A part taken back opens cutting or sawing again also when the drawing is in storage or outside, and when it leaves a stage that needs it complete
- "Confirm and move" cannot confirm cutting while parts are open, also not through the API
- Taking back "remove from the floor" after the order was added again is refused with the reason, not with "the database does not answer"
- A zone that is deleted no longer leaves drawings of removed orders "in work" nowhere; moving a drawing back whose stage is not on its route works
- Search in the order list: without č, š, ž, and several words in any order. The AI access does the same
- The AI access no longer lists drawings as standing still in a zone that is stopped
- On a phone or a tablet everything is large enough for a finger, also without the large buttons
- In the view of all buildings the names of the zones are readable, upright when the zone is narrow. In Potek each place is on one line; long
  numbers stay inside their warning
- Nonsense sent to the server is refused instead of ending in an error; passwords with characters nobody can type are refused
- For developers: a test harness for the whole app with one command and a report (`tests/all.py`, see `tests/README.md`)

## SOVA 0.1.4 · 2026-12-24

- **Which part is this?** For a part without a readable number SOVA asks what narrows it down the most (what it is, how thick, of what, where it
  was found), takes rough sizes and a partly readable number (`16?6-20`), and lists the parts on the floor that fit, the best first. A connected
  AI has the same search as the tool `find_part`, for a photo or a description of a part

- **Skeniraj: the camera reads the drawing number,** printed, traced by the laser or **written by hand with a marker**, and offers what can be
  done with that drawing: open it, start or confirm its stage, move it on, confirm its parts, show it on the floor. With the position
  after the number (`…_P3`) also that part. When it is not sure it never picks by itself, it asks which of the nearest numbers it is.
  Live camera over HTTPS; without it from a photo. Everything is read on the device; no picture leaves it

## SOVA 0.1.3 · 2026-12-24

- **An order as a tree (new tab "Stroj"):** the machine, its sklopi, and in each a square for every drawing, in the color of the stage
  it is in. A sklop opens into its drawings, a drawing into its parts. A red line leads to what holds the order up. Also from the
  tree icon next to an order
- The tree on the **full screen**, for a TV or a meeting: it fits itself to the screen, follows the shop live, and can change orders by
  itself. It **prints**, usually on one A4 page, for us or for the customer (without priority and without what holds it up)
- A shipped drawing counts as 100 %, also when a step before it was never confirmed

## SOVA 0.1.2 · 2026-12-24

- **AI access (MCP), as in KOS:** an AI program connects to `http://<server>:8095/mcp` with a key and answers questions about the
  floor: orders, drawings, zones, what comes next, warnings, history. It only reads; proposing stages has a switch of its own,
  and a person accepts each proposal. Administracija → AI dostop

## SOVA 0.1.1 · 2026-12-24

After the update of a server that has 0.1.0: add the zones Žaga and Krivljenje with *Uredi halo*, and for orders that are already
in SOVA use *Uporabi za risbe, ki še niso začete* in Koraki dela once.

- **Drawings move by themselves.** Each drawing has its own place, route and state; a sklop is only their group. Drag the whole
  card, one drawing, or tick a few. From the final assembly on the sklop goes together, and SOVA says which drawings are missing
- **Your own stages:** Settings → Koraki dela. Add, rename, reorder and remove them, choose a picture, and say whether drawings
  go through singly or the sklop together. Painting now comes after the assembly
- **The route comes from the bill of materials:** sheet metal goes to nesting, cutting, bending, preassembly and welding; pipes and
  bars go to the new stage Žaga (saw); a drawing with both is at the laser and at the saw at once. The rules are in Koraki dela.
  Drag a whole sklop, and only the drawings that go there move
- **The route is a suggestion** and follows where a drawing really goes. SOVA asks only about stages marked "Obvezen" (required);
  at the start these are welding, final assembly and the exit check. A button takes drawings to the suggested next zone
- **SOVA learns from your orders:** a drawing with the same or a very similar bill of materials as an earlier one gets the route
  that one really took, and says which one it was
- **AI helper (optional):** a model on your own server looks at each new drawing and proposes stages with a reason; somebody
  accepts or refuses. Settings → Pomočnik AI. Off until an address is set
- **What comes next:** a zone lists the drawings on their way to it, by priority, and which could start now
- **How much fits:** a zone can have room for so many drawings (or sklopi); SOVA asks before it gets too full, and warns after
- The table (Potek) opens each sklop into its drawings
- Fixed: when one question followed another, the second window closed by itself
- What was done before this version can no longer be undone; the history stays
- **HTTPS:** `INSTALLATION GUIDE/https.sh` puts SOVA on `https://<server>:8444`, behind the same Caddy and the same certificate
  as GNEZDO and KOS. SOVA can also read from KOS over https, and says plainly when it does not trust a certificate
- SOVA can be installed as an app, on a PC, a tablet and a phone, with its icon
- **`update.sh`** comes with SOVA (`/opt/sova/update.sh`): `--check` tells the version and lists all of them, without anything it
  updates, with a version number it goes to that one, also back. It puts the matching database back when an older version needs
  it, after asking, and returns to the version before when the new one does not start
- No more reminder that the admin has no password; after the first sign-in the sign-in page no longer says how to get in
- The installer no longer lets Ubuntu restart other programs on the server after it installs a package
- **Drawings on another server:** `drawings-folder.sh` connects the orders folder of a Windows server or a NAS, for reading only,
  tries it out, and tells SOVA. KOS uses the same connection. Orders sorted into folders, by year for example, are found too
- DWG: uses the converter GNEZDO's `dwg-converter.sh` has set up on the same server
- **Administration** as in GNEZDO and KOS: users are changed right in their table (name, rights, password), and a copy of the
  database can be made and downloaded
- **Tabs** as in GNEZDO and KOS: the floor, the flow and every open drawing. Several drawings can be open; a dot shows marks that
  are not saved. The menus are under the name of the app and under the user's name
- **Three levels, like zooming a map:** all buildings with their zones in small, the floor of one building, and one work zone with
  big cards, drawings, people and buttons. A click, the wheel or two fingers go in and out. Several buildings, each with its own
  zones; a held card opens the building it rests on, so one drag goes from building to building. The zones there are now are put
  in "Hala 1"
- A zone's state (stopped, and why) is set in the zone's own view
- Fixed: the zone under a dragged card flickered, and a drop could miss it
- Settings say for each section whom it is for, and choices of a few are buttons instead of lists
- Links into KOS open on the address KOS has in the settings, also after it changes

## SOVA 0.1.0 · 2026-12-23

The first build: the real app, with a server and a database.

- **Floor:** the hall from above, with work zones to add, move, resize, rename and stop with a reason
- **Orders from KOS:** picked from a list, with their sklopi, drawings, sub-assemblies and parts; refreshing keeps what is done
- **Parts and drawings:** plates, sawn parts and hardware are told apart; parts are confirmed one by one, a drawing at a time, or a whole sklop
- **Moving:** by dragging with a mouse, a finger or a pen, or with *Send to*. SOVA asks when drawings are not complete or a step is open, and can move only the complete drawings. Nothing is ever locked
- **Assembled here or shipped as welded parts:** one choice for the whole order, at any time
- **Priority** 1 to 5, storage and outside work with a location, people with vacation and absence
- **Progress** of parts, drawings, sklopi and orders, a table of the whole flow, and warnings worked out live
- **Drawings:** read straight from the orders folder, never changed. PDF, DWG, DXF and pictures open in the browser; an order
  lists drawings without a file and files that belong to no drawing
- **Tools on a drawing:** dimension, diameter and radius, angle, aid line, note and scale, with snapping as in GNEZDO. For a
  mouse, fingers (with a magnifier) and a pen. Kept in SOVA, seen by everybody once saved
- **Settings of a device:** how you work (automatic, mouse and keyboard, fingers, pen) and large buttons for gloves
- **Undo**, many steps back, and a history of who did what
- **Users:** only people an admin added can sign in; three kinds of rights
- **Live:** all open screens update by themselves
- In Slovenian, with a manual ([NAVODILA.md](NAVODILA.md)); light and dark

Not in it yet: cutting status and nest reports from GNEZDO, scanning drawing numbers with a phone, the AI agent.
