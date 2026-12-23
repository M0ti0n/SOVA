<img src="assets/sova-icon.svg" width="96" alt="SOVA icon: an owl on a branch">

# SOVA

A visual overview of production in a metal workshop. You see the hall from above, with its work zones, the
people in them and the orders moving through, from the first drawing to dispatch.

SOVA (*owl*) is the third app of a family:

| App | What it does |
|---|---|
| [KOS](https://github.com/M0ti0n/KOSOVNICE) (was KOSOVNICE) | bills of materials and orders |
| [GNEZDO](https://github.com/M0ti0n/GNEZDO) | nesting and cutting |
| **SOVA** | where every order is, and what is stuck |

**Status: planning.** There is a clickable prototype with sample data, and no real app yet.

## Try the prototype

Download [`prototype/index.html`](prototype/index.html) and open it in a browser. Nothing needs installing.

- Drag a *sklop* (a production group of an order) from **Orders** onto a work zone.
- Click a card to see its drawings, route, checkpoints and history.
- Open a drawing to see the stage of each part, and the nest sheet it is on.
- **…** on an order opens its settings.
- Drag people between zones. Click a person to enter vacation or absence, or a zone's name to stop it.
- Drag a sklop to **Storage** or **Outside** and enter where it is.
- Search for a drawing by its number.
- **Edit layout** adds, moves, resizes and renames zones.
- **Watch** lists bottlenecks, missing drawings and work standing still.
- **Flow** shows the same data as a table.

The plan is in [docs/PLAN.md](docs/PLAN.md).
