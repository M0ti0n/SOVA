# SOVA plan

## Main ideas

- **The floor is the main screen.** Zones are added and arranged by the user. Each zone has a phase (nesting,
  cutting, machining, bending, preassembly, welding, painting, final assembly, exit check, dispatch) and people.
  Several zones can share a phase.
- **A card is one sklop of an order**, not the whole order: one order is often in several zones at once. A sklop
  can be split when only some of its pieces are ready, and joins again when the pieces meet.
- **Every sklop has a route**, the list of phases it passes. Leaving a phase needs its checkpoint. It can be
  skipped, but the skip stays visible.
- **SOVA only reads from KOS and GNEZDO.** It never writes to them.
- **Rules first, AI later.** Rules find late orders, bottlenecks and missing parts. An AI agent then reads the
  same facts to explain them and suggest a fix.
- **It follows orders, not people.** Zones show who is assigned, but there are no performance figures per person.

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
| Due dates, hours per phase | nowhere yet | SOVA stores them |
| Zones, people, routes, checkpoints, history | SOVA | SOVA stores them |

The order number (`N26-0654`) links the apps: it is the order in KOS and the project in GNEZDO.
GNEZDO's status API answers for one order at a time, so SOVA asks for each active order every few minutes.

Nesting and cutting checkpoints close by themselves when GNEZDO reports them done. The dispatcher confirms the others.

## Data SOVA keeps

- `zone`: name, phase, position and size on the floor
- `person`: name, zone
- `order`: number, due date, link to KOS
- `work_item`: order, sklop, pieces, route, current zone, state (waiting, working, done)
- `event`: work item, time, what happened, who recorded it. Only ever added to, so the history is complete and
  the current state can be checked against it.

## Proposed technology (not decided)

The same as GNEZDO: .NET, React with TypeScript, PostgreSQL, Docker Compose. It can run on the same server, with
its own database.

## Build order

1. Floor, zones, people, and orders read from KOS (proposed content of 0.1.0)
2. Live nesting and cutting status from GNEZDO
3. A phone and tablet view for the dispatcher walking the floor
4. Watch rules, then the AI agent

## Open questions

1. Can the dispatcher open a sklop card and send single drawings on, or do sklopi always move as a whole?
2. Which zones does the hall have, and where?
3. Is the interface in Slovenian, in English, or both?
4. Technology as proposed above?
5. License: AGPL-3.0, like GNEZDO?
