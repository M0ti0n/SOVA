# SOVA plan

## Main ideas

- **The floor is the main screen.** Zones are added and arranged by the user. Each zone has a phase (nesting,
  cutting, machining, bending, preassembly, welding, painting, final assembly, exit check, dispatch) and people.
  Several zones can share a phase.
- **A drawing is what moves.** Each drawing has its own place, route and state. A sklop is only a group of drawings that
  belong to the same subassembly. A card on the floor is the drawings of one sklop that are in the same zone; it can be
  dragged whole, or its drawings one by one.
- **From the final assembly on the sklop goes together:** assembly, painting (done after it), exit check, dispatch.
- **The stages are the user's own** (table `stage`, Settings → Koraki dela): names, order, whether drawings go through singly
  or the sklop together, whether complete drawings are needed, and whether new drawings get the stage. Nesting, cutting, final
  assembly and dispatch mean something to the program, so they cannot be deleted.
- **A route is a suggestion, not a rule** (the owner's decision). It follows where the drawing really goes: a stage it is taken
  on from is finished, one that was jumped over goes off the route, a new one is added. Only stages marked as required
  ("Obvezen") are asked about and stay visible when skipped. Suggestions come, in this order, from an earlier drawing made of
  the same parts (at least 70 % of the bill of materials, table `advice`), from the rules of the stages, and from an AI helper.
- **The AI helper only proposes,** with a reason; a person accepts or refuses. It is any model with an OpenAI-compatible
  address, meant to run on the company's own server, and off until an address is set. It never touches nesting, cutting, sawing
  or the stages of the whole sklop, and is not asked about drawings that are like an earlier one.
- **Nobody types routes in.** Each stage has a rule (all drawings, those with sheet metal, those with sawn parts, none), and the
  bill of materials from KOS decides: kind B is sheet metal, kind A is sawn. The usual ways, as the owner described them: sheet
  metal: nesting → laser or plasma → press brake → preassembly → welding → storage or assembly; pipes, flat bar, bar: saw, and
  on from there. With both, the card goes the way of the sheet metal and the saw works beside it. Exceptions are settled while
  moving: "not needed" takes the stage off the route.
- **Every drawing has a route**, the list of stages it passes. Leaving a stage needs its checkpoint. It can be
  skipped, but the skip stays visible. A single piece that belongs to no other drawing gets no preassembly and welding.
- **Zones show what comes next** (a queue worked out from routes and priority) and **how much fits**, counted in drawings, or
  in sklopi where they go together. Full zones only ask; nothing is locked.
- **SOVA only reads from KOS and GNEZDO.** It never writes to them.
- **Progress, not dates.** Every screen leads with how far the work is: parts, drawings, sklopi, order. SOVA does not
  warn about late orders and shows no due dates on the main screens.
- **AI agents connect over MCP** (`POST /mcp`, `Mcp.cs`), the same way as in KOS: an admin switches it on and makes a key for each
  program, and the agent works as that user. All tools read. The only one that writes, `propose_stages`, needs its own switch and
  leaves a proposal a person decides on. Agents never move, start or confirm anything: one person runs the floor. An agent
  connected to KOS and SOVA sees an order from its bill of materials to where each drawing stands.
- **3D models (STEP) are read in the browser,** as the drawings from the orders folder: nothing is made on the server. The reader (`frontend/src/step`) is that of
  GNEZDO's 3D Extractor, and measuring must give the same numbers; what is different is written at the top of each file. A model never counts as a drawing.
  Thickness and bends are left to DETEL.
- **The diagnostic log** (`DiagLog.cs`, `diag.ts`) is the same as in GNEZDO and KOS: one JSON line per event in a file per day, everybody reports and downloads,
  an admin switches it. A new screen or tool writes a line with `diag()`; never a password, a key or a reason for an absence.
- **Rules first, AI later.** Rules find bottlenecks, missing parts and work standing still. An AI agent then reads the
  same facts to explain them and suggest a fix.
- **It follows orders, not people.** Zones show who is assigned, but there are no performance figures per person.

## Three levels (decided)

The floor works like a map: **all buildings → the floor of a building → one work zone**. Every zone stands in one building
(table `hall`; x, y, w, h in percent of the site). The first level shows each building with its zones in small, so work, people
and trouble are seen at a glance, and cards can be dropped there too. The last level shows the zone's sklopi large, with the
buttons for its step. Everything on a level can be reached by a click; the wheel and two fingers are a shortcut.

- The way of a sklop prefers a zone in the building it is in.
- Not yet: several floors in one building, a drawn plan of the site as a background.
- **Zones, later (decided to wait):** limits of the machine (largest sheet, thickest plate, crane load), a responsible person,
  work places inside a zone (welding table 1 and 2), skills (who may work there).

## What is tracked (decided)

| Level | Example | Done when |
|---|---|---|
| Part (a position in the drawing's bill of materials) | P2, S235 3 mm, 4 pcs | cut or sawn; hardware: arrived |
| Drawing | 1606-10-02 Sloped wall | all its cut and sawn parts are done: the drawing is **complete** |
| Sklop (an assembly of the machine) | Hopper body | all its drawings are done |
| Order (the machine) | N26-0668 | all its sklopi are done |

The parts of one drawing have different materials, thicknesses and kinds, so they are ready at different times.
SOVA shows the stage of each part, which parts a drawing still misses, and which drawings a sklop still misses.

**Preassembly and welding need complete drawings.** When drawings are moved there too early, SOVA offers to move
only the complete drawings. Moving everything is still possible, but it stays marked as not complete.

## Progress (decided)

- **Parts, drawings, sklopi and orders** each have a progress bar and plain counts, such as "Parts 13/20".
- A drawing's progress counts every stage of its route the same. Nesting and cutting grow with each finished part.
- The progress of a sklop and of an order is the average of their drawings.

### An order as a tree (built)

The tab "Naročila" (until 0.1.10 "Stroj") shows one order the way the BOM goes: full assembly -> sklop -> part. A part is one drawing; the positions on it
show only when it is opened. A drawing under another drawing stays in the same sklop, with a note, not as a fourth level. Every
drawing counts the same (weight was considered; counting is easier to check by eye). The same page is the screen for a TV and the
sheet for a meeting or a customer. Not built: where the work of an order is now, as sklopi x stages with circles.

## Order settings (decided)

Settings that are rarely touched stay out of the way: the **…** button on an order opens a small window with them. Now
that is the choice below and the hardware reminder. New special settings go there too.

## Assembled here or shipped as welded parts (decided)

The same machine is sometimes assembled here and sometimes shipped as welded parts for the customer to assemble. This
is often not known at the start. It is decided along the way, depending on the due date, room in the assembly zone and
so on. So:

- The choice is made **for the whole order**, never for single sklopi: *not decided yet* (the default), *assemble
  here*, or *ship as welded parts*.
- It can be changed at any time, until all sklopi of the order are in exit check or dispatch. Every change goes into
  the history.
- All sklopi follow it: *ship as welded parts* takes final assembly off their routes, *assemble here* puts it back. A
  sklop already in exit check or dispatch stays there; the dispatcher sends it back if needed.
- While an undecided order has sklopi in preassembly or welding, Watch shows how far
  the order is and whether final assembly is free. The settings window also compares the time with and without assembly
  to the due date. The dispatcher decides.
- Moving a sklop of an undecided order to exit check asks for the decision. Moving one to final assembly decides
  *assemble here* for the order.

**Hardware** (bolts, bearings, electrical components) is often supplied by the customer and **never blocks anything**.
At most there is one reminder per order, while an order to be assembled here has sklopi in welding or final assembly.
The dispatcher can dismiss it for that order and turn it on again.

## Drawings and nest reports (decided)

- The dispatcher can open every drawing of an order, and the nest report of every sheet its parts are on.
- The dispatcher can confirm by hand that a part or a whole sheet is cut. A sheet carries parts of several orders,
  so confirming a sheet marks its parts in all of them.
- A confirmation by hand is stored in SOVA only and shown as "confirmed by hand". GNEZDO is not changed.

## Who does what (decided)

- **KOS owns the orders.** Orders are picked from KOS and never typed into SOVA.
- **One person, the dispatcher (the "SOVA"), runs the floor.** They direct parts to the work zones and enter their
  status as they go. Other users can look but not change anything.
- **GNEZDO reports nesting and cutting.** The dispatcher can still correct a status by hand, for example for a
  part that was cut outside GNEZDO. A correction is marked as such in the history.
- **An AI agent checks the drawings**, for example whether all parts of an order were processed in GNEZDO. It
  reports what it finds to the dispatcher and changes nothing itself.

The check has two layers. A plain rule compares the laser parts in KOS with GNEZDO, which is exact and always on.
The AI agent takes what a rule cannot settle: unusual part names, a drawing without laser parts, or a drawing
whose parts list looks incomplete.

The colors and the layout of the prototype are approved as the starting point.

## Where the data comes from

| Data | Source | State |
|---|---|---|
| Orders, customer, sklopi, drawings, pieces | KOS, MCP connector (`/mcp`: `list_orders`, `get_order`) | exists |
| Bill of materials of a drawing | KOS, MCP connector (`get_artikel`) | exists |
| Laser parts: missing, nested, sent, cut | GNEZDO, status API (`GET /api/v1/projects`, `GET /api/v1/projects/{code}`) | built (`Gnezdo.cs`); the list of projects is missing in GNEZDO 1.2.9 |
| The drawing as a picture | KOS draws the sheets, but only for signed-in users, and only Inventor A4/A3 for now | KOS needs a read-only way in for SOVA |
| Nest report of a sheet | GNEZDO makes it in the browser; the status API gives only job and sheet number | GNEZDO needs a read-only call for the sheet's layout |
| Due dates, hours per phase | nowhere yet | SOVA stores them |
| Zones, people, routes, checkpoints, history | SOVA | SOVA stores them |

The order number (`N26-0654`) links the apps: it is the order in KOS and the project in GNEZDO.
A project in GNEZDO **starts** with that number; zeros in front and what follows do not matter: `N26-0879`, `N26-879`, `N26-879 MACHINE 1` (`order_key` in
`008-gnezdo.sql`, the same in `Gnezdo.cs`). For that SOVA needs the list of projects, `GET /api/v1/projects` → `{"projects":[{"code":"N26-879 MACHINE 1","name":"…"}]}`.
A GNEZDO without it (1.2.9) answers 404; then SOVA tries the number with and without zeros, alone and with the order's name from KOS, and says nothing about
an order it does not find. SOVA asks for each active order once a minute.

Nesting and cutting checkpoints close by themselves when GNEZDO reports them done. The dispatcher confirms the others.

- **What GNEZDO says** is in the table `nested`, one row for a part, not in `part`: it is no work on the floor and must not stand in the way of undo. Only when a part is
  cut (all pieces the BOM needs, without those reported as unusable in DETEL) is it confirmed, as an event of GNEZDO nobody can undo. `undo_event` knows such
  events: what a person did before can still be undone, and what GNEZDO confirmed stays.
- **A person is right.** Taking a part back by hand is kept in `not_cut` with the pieces cut until then; only more pieces cut there confirm it again. What a person confirmed
  GNEZDO never takes back.
- GNEZDO takes back its own only when the pieces are still on a nest or sent, but no longer cut (*Sheet not cut*). When a job or project is deleted there, SOVA keeps what it knew.
- Several parts here can be one there (a mirrored drawing cut under its base drawing, the same drawing in two sklopi): counted together, and confirmed when there is enough for all.
- **Lost drawings** are the reason for it all: sheet metal in the BOM that GNEZDO does not have. Said only when the first sheets of the order are at the machine, or the drawing is
  past nesting; before that every new order would be a warning.

## Data SOVA keeps

See `backend/src/Sova.Api/Data/001-start.sql`.

## Technology

The same as GNEZDO: .NET, React with TypeScript, PostgreSQL. One service on a Linux server, which can be GNEZDO's, with
its own database and port. People open it in a browser on the company network.

- Every act is one transaction and one `event`. A trigger in the database keeps each changed row before and after, so
  every act can be undone without code of its own.
- **A new column in a tracked table** (`zone`, `person`, `ord`, `item`, `drawing`, `part`): the same SQL file also sets
  `undoable = false` on older events, because their saved rows do not have the column.
- KOS hangs up after every answer, so each call to it gets its own connection.

## Users (decided)

Only people an admin added can sign in. Three rights: **admin** (users, connections, and everything else), **SOVA** (runs
the floor) and **view only**. The interface is in Slovenian, as in KOSOVNICE.

Administration (users in a table, copies of the database) and the tabs work as in GNEZDO and KOSOVNICE, so whoever knows one
program knows all three. The floor, the flow and the tree are fixed tabs; each open drawing is a tab that can be closed. No reminder
about an admin without a password (the owner's decision).

## Build order

1. Floor, zones, people, and orders with their drawings and parts read from KOS (done, 0.1.0)
2. Live nesting and cutting status from GNEZDO (built after 0.1.10); nest reports are still to come
3. A phone and tablet view for the dispatcher walking the floor, with scanning of drawing numbers
4. Watch rules, then the AI agent

## Priority (decided)

Every order can get a priority from 1 to 5, where 5 comes first. It is set in the order's settings and shown as a star
with the number. Orders and the cards in every zone are sorted by it.

## Zones and people that are not available (decided)

- A zone can be **stopped** with a reason (machine fault, no material, no people, maintenance, other) and a note. It is
  shown on the floor and in Watch.
- A person can be on **vacation or absent** from one date to another, or with no known end. They stay in their zone,
  marked as away, and are not counted while away. SOVA stores only "vacation" or "absent", never why someone is absent.

## Storage and outside work (decided)

- Two kinds of zones are not steps of a route: **storage** (temporary, or for finished work) and **outside work** (at
  another company, for example galvanizing). There can be several of each.
- A sklop can go there at any point. SOVA asks for the location or the company, and shows it on the card, in the search
  and in Flow. Its route and finished steps stay as they were.

## Undo (decided)

Every move, confirmation and setting can be undone, several steps back. In the real app an undo is a new entry in the
history, so nothing disappears from it.

## Finding a drawing by its number (decided)

The drawings are very mixed: newer ones with a uniform title block, old CAD drawings, and scans of old hand-drawn
blueprints. Most are only printed here, not made here. So nothing may depend on a code printed on the drawing.

- **Typing** the number, or a part of it, finds the drawing. Spaces, dots and dashes do not matter.
- **Scanning with a phone** reads only the drawing number, not the whole drawing. SOVA compares what it read with the
  numbers it knows from KOS and shows the closest ones to pick from, so a badly read digit does no harm. When a number
  cannot be read, it is typed.
- Built ("Skeniraj"). On most parts the number is **written by hand with a white marker**, rarely traced, so a reader for print is not enough
  (tesseract read 2 of 160 handwritten numbers). The reader is the text line model of PP-OCRv6 small (Apache-2.0), cut to digits and
  Latin letters by `tests/cut_model.py`, run in the browser with ONNX Runtime Web and served by SOVA itself.
- Before it, the background is taken away, so that only what is darker or lighter than its surroundings stays, and rows of digits
  (and, for handwriting, whatever stands close together) are searched for. After it, every known number near the reading gets a
  score, how much worse it is than the free reading. A number is sure after four lines read, two of them exactly, and only when no other known
  number comes close (`LEAD` in `match.ts`); otherwise a person picks. A wrong digit is often another drawing of the same order: keep this.
- Measured on made-up pictures (digits written by many people, white on steel, 520 pictures, 400 numbers known around each): print, plots
  and traced steel 120 of 120; handwriting opened by itself 220 of 360, asked with the right one offered 135, asked without it 5,
  wrong 1 of 400. No real part was tried yet.
- Built: a part without a readable number (`Find.cs`, `/api/find`, the MCP tool `find_part`). No AI is needed for it: the BOM has the shape,
  thickness, material and size of every part, and each answer comes with the question that would narrow it down the most. On a made-up floor with
  1,150 parts, two sizes 4 % off and one or two answers leave one part (median); the right one was in the first five in 150 of 150.
- Idea, not built: **by its outline from a photo.** GNEZDO has the exact outline and holes of every laser part. A photo of the flat part with an A4 sheet
  next to it gives the scale and takes out the slant; the outline, its size and the holes are then compared with GNEZDO's. This is measuring, so it
  can be exact where a language model only guesses. It needs a read-only outline in GNEZDO's status API.
- Idea, not built: the AI helper looks at the photo and fills in the first answers (shape, bent or not, readable characters). Needs a model that can see.
- The camera works only over HTTPS: `INSTALLATION GUIDE/https.sh` (same Caddy and certificate as GNEZDO and KOS, port 8444).

## Unusable parts from DETEL (decided)

- The operators report an unusable part in DETEL, the app at the machines. SOVA reads the open reports (`GET /api/v1/bad-parts`, a key from DETEL) and
  shows them among the warnings, red, one for each drawing. They are closed in DETEL, when the part is cut again.
- With GNEZDO connected, an unusable piece does not count as cut, so its part is open again until it is recut. A part confirmed by a person stays.

## Search over the file server with SOKOL (decided)

- SOKOL knows the names of all files on the file server. SOVA asks it (`POST /api/search`, SOKOL's `docs/SEARCH.md`) and opens what was found from a folder of its own server. The
  other way SOKOL offers, sending SOVA the whole list (`docs/PROTOCOL.md` there), is not used: one address is all there is to set up, and DETEL does it the same way.
- Since 0.4.0 SOKOL has a page for the browser like the others; for SOVA nothing changed, and SOKOL has a test that keeps it so. SOVA needs only `POST /api/search`; SOKOL asks for
  no key. Should it ever, one is sent as `Authorization: Bearer …` when an admin wrote it, and `401` or `403` is said as "wants a key".
- `Sokol.cs` and `Sokol.tsx` follow those of DETEL; a fix in one belongs in the other. Different here: STEP models too, and a tab instead of the press brake's canvas.
- Only DWG, DXF, PDF, STEP. A path is checked part by part, links are not followed, and what is not in the orders folder needs a folder an admin connected.
- The orders folder is found in SOKOL's list by the names of its newest folders. Two places that fit equally well (a copy) are not guessed between.
- A found file belongs to no order, so marks on it are not saved.
- All connections are on one settings page, *Povezave* (the owner's decision), as in DETEL.

## Ideas, not decided

- **Report a problem** on a sklop, drawing or part: what is wrong, a photo, send back for rework.

Left out on purpose: planning by dates, time and performance per worker, machine efficiency figures, costs, stock.

## Viewing and inspecting drawings (built, before real drawings were tried)

- SOVA reads the files itself, **read-only**, from the order's folder on the file server (`<orders>/<order number …>/RISBE`),
  with the rules KOS uses for printing (`kos/risbe.py`: order folder, file names, ZR). No call in KOS is needed.
- PDF is shown as it is; DWG and DXF are drawn (DWG through ODA). What cannot be drawn can be downloaded.
- **Tools on the drawing:** dimension, diameter, radius, angle, and aid lines, with snapping. The geometry is
  GNEZDO's (`frontend/src/import/measure.ts` and `draw.ts` there, `frontend/src/draw/geo.ts` here). It needs lines, so it
  works on DWG, DXF and PDF made by CAD.
- **Scale:** each view of a sheet has its own. From DWG and DXF it is read from the view, and the drawing's own
  dimensions decide when they agree on another one; otherwise the user clicks two points of a known dimension.
  SOVA refuses to measure from one view to another.
- **Scans** have no lines to snap to and are often warped: measuring there is only approximate and is marked with ≈.
- The dimension written on the drawing always counts, not the measured one. Every measured value looks different from
  the drawing's own dimensions.
- What is drawn is kept in SOVA (table `mark`), never in the file. It is temporary until someone who runs the floor presses
  *Shrani*; then everybody sees it. Everybody can measure. (Proposed and built so; not confirmed by the owner yet.)
- `risbe/risba.py` prepares DWG and DXF on the server: the picture, the lines and the scales. The Inventor part comes from
  KOS. The results are kept in `data/cache` and left out of the backup.
- **To check with real drawings:** the scale of Inventor views, DWG through ODA, old drawings with many sheets in one file.
- **Mouse, fingers and pen from the start.** Only the geometry comes from GNEZDO; its screen leans on right click, Ctrl,
  Shift and Esc, so the controls are written new:
  - Fingers: one moves the sheet, two zoom, also while a tool is on. With a tool on, a finger that rests brings up a
    **magnifier above it** with a cross; sliding moves the cross, lifting places the point. A second finger cancels.
  - Pen: places points directly, fingers then only move and zoom, so a resting palm draws nothing.
  - `findSnap` takes its reach as a number: wider for a finger than for a mouse or a pen. The snap found is shown by name.
  - A placed point can be dragged to correct it. Buttons on the screen for Undo, Cancel, Done and Delete; big enough for
    a thumb. Numbers through the number keypad.
  - **Settings (decided):** SOVA tells mouse, finger and pen apart by itself at every touch, so nothing has to be chosen.
    An override and the button size (normal / large, for gloves) are kept **per device**, not per user: the same person
    uses a PC and a tablet. Override: automatic / mouse and keyboard / fingers / pen (fingers then never draw).
    With a keyboard, the drawing also has shortcuts (Esc, Enter, Delete, Ctrl+Z), always next to buttons.

## Open questions

1. Open source or not? Left open on purpose: SOVA and KOS are made mostly for one company. Until it is decided there is
   no license file, and none is added. If the repository becomes private, `install.sh` and `update.sh` can no longer
   download from it and need another way.
2. How many hours do the steps take, roughly? Without them every step counts the same in the progress.
