# SOVA plan

## Main ideas

- **The floor is the main screen.** Zones are added and arranged by the user. Each zone has a phase (nesting,
  cutting, machining, bending, preassembly, welding, painting, final assembly, exit check, dispatch) and people.
  Several zones can share a phase.
- **A card is one sklop of an order**, not the whole order: one order is often in several zones at once. A sklop
  can be split when only some of its drawings are complete, and joins again when they meet.
- **Every sklop has a route**, the list of phases it passes. Leaving a phase needs its checkpoint. It can be
  skipped, but the skip stays visible.
- **SOVA only reads from KOS and GNEZDO.** It never writes to them.
- **Rules first, AI later.** Rules find late orders, bottlenecks and missing parts. An AI agent then reads the
  same facts to explain them and suggest a fix.
- **It follows orders, not people.** Zones show who is assigned, but there are no performance figures per person.

## What is tracked (decided)

| Level | Example | Done when |
|---|---|---|
| Part (a position in the drawing's bill of materials) | P2, S235 3 mm, 4 pcs | cut or sawn; hardware: arrived |
| Drawing | 1606-10-02 Sloped wall | all its cut and sawn parts are done: the drawing is **complete** |
| Sklop (an assembly of the machine) | Hopper body | all its drawings are done |
| Order (the machine) | N26-0668 | all its sklopi are done |

The parts of one drawing have different materials, thicknesses and kinds, so they are ready at different times.
SOVA shows the stage of each part, which parts a drawing still misses, and which drawings a sklop still misses.

**Preassembly and welding need complete drawings.** When a sklop is moved there too early, SOVA offers to move
only the complete drawings. Moving everything is still possible, but it stays marked as not complete.

## Delivery of an order (decided)

The same machine can be ordered in different ways, so every order has a delivery type:

| Delivery | Final assembly | Hardware (bolts, bearings, electrical components) |
|---|---|---|
| Assembled, hardware from customer | yes | SOVA waits for it to arrive from the customer |
| Assembled, hardware from us | yes | SOVA waits for it to be in stock |
| Welded parts only | no, the customer assembles | not needed, shown but never waited for |

Hardware never holds back preassembly or welding. It is needed only before final assembly, and SOVA warns about it
while the sklop is still in welding.

KOS does not know the delivery type, so the dispatcher chooses it when picking the order.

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
| Laser parts: missing, nested, sent, cut | GNEZDO, status API (`POST /api/v1/projects/{order}/check`) | exists |
| The drawing as a picture | KOS draws the sheets, but only for signed-in users, and only Inventor A4/A3 for now | KOS needs a read-only way in for SOVA |
| Nest report of a sheet | GNEZDO makes it in the browser; the status API gives only job and sheet number | GNEZDO needs a read-only call for the sheet's layout |
| Due dates, hours per phase | nowhere yet | SOVA stores them |
| Zones, people, routes, checkpoints, history | SOVA | SOVA stores them |

The order number (`N26-0654`) links the apps: it is the order in KOS and the project in GNEZDO.
GNEZDO's status API answers for one order at a time, so SOVA asks for each active order every few minutes.

Nesting and cutting checkpoints close by themselves when GNEZDO reports them done. The dispatcher confirms the others.

## Data SOVA keeps

- `zone`: name, phase, position and size on the floor
- `person`: name, zone
- `order`: number, due date, delivery type, link to KOS
- `work_item`: order, sklop, drawings on it, route, current zone, state (waiting, working, done)
- `drawing` and `part`: what KOS lists for the order, with the stage of each part and where it came from (GNEZDO or
  by hand)
- `event`: work item, time, what happened, who recorded it. Only ever added to, so the history is complete and
  the current state can be checked against it.

## Proposed technology (not decided)

The same as GNEZDO: .NET, React with TypeScript, PostgreSQL, Docker Compose. It can run on the same server, with
its own database.

## Build order

1. Floor, zones, people, and orders with their drawings and parts read from KOS (proposed content of 0.1.0)
2. Live nesting and cutting status and nest reports from GNEZDO; drawing pictures from KOS
3. A phone and tablet view for the dispatcher walking the floor
4. Watch rules, then the AI agent

## Open questions

1. Can one order mix delivery types, with some sklopi assembled and others only welded?
2. Which zones does the hall have, and where?
3. Is the interface in Slovenian, in English, or both?
4. Technology as proposed above?
5. License: AGPL-3.0, like GNEZDO?
