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

**Newest build: 0.1.3.** Every change is in [CHANGES.md](CHANGES.md).

The user interface is in **Slovenian**. The user manual (Slovenian) is in [NAVODILA.md](NAVODILA.md).

## Install

SOVA runs on a Linux server with PostgreSQL, for example the one GNEZDO is on. People open it in a browser. See the
[INSTALLATION GUIDE](INSTALLATION%20GUIDE/README.md).

## For developers

| | |
|---|---|
| `backend/src/Sova.Api` | the server: ASP.NET Core (.NET 10) with PostgreSQL. It serves the web app too |
| `backend/src/Sova.Api/Data` | the database, as numbered SQL files; each runs once, by itself, when SOVA starts |
| `frontend` | the web app: React and TypeScript. `npm run build` puts it into the server's `wwwroot` |
| `risbe` | prepares DXF and DWG drawings for the browser: Python with ezdxf; DWG through the free ODA File Converter |
| `tests` | `api_test.py`, `ui_test.py`, `touch_test.py` (fingers and a pen), `scan_test.py` (the camera) and `drawing_test.py` need a SOVA with an empty database, and `fake_kos.py` |

## The first prototype

The sketch the app was made from, in English and with made-up data. The app itself has moved on.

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
