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

Nesting and cutting checkpoints close by themselves when GNEZDO reports them done. People confirm the others.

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
3. Checkpoints on a tablet or phone in the workshop
4. Watch rules, then the AI agent

## Open questions

1. Who confirms a checkpoint: each worker or one foreman?
2. Is a sklop always the right card, or are single drawings needed too?
3. Which zones does the hall have, and where?
4. Is the interface in Slovenian, in English, or both?
5. Technology as proposed above?
6. License: AGPL-3.0, like GNEZDO?
