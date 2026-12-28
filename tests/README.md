# Testing SOVA

One command tests the whole app and writes a report. It is meant for a person or for an AI agent that audits SOVA. **The agent starts with
[TESTING.md](TESTING.md)**: what to run, what to try by hand, as intended and as somebody would who does not know SOVA, and how to report.

```
python3 tests/all.py --build
```

It builds SOVA from this folder, starts it on a free port with an empty database of its own for each suite, and removes everything
afterwards. It never touches the database `sova`, the KOS, DETEL or GNEZDO people use, or the orders folder: the tests bring their own. All data is made up.

The report is `tests/report/index.html`: every check, the reason when it failed, the server's log and the pictures. The same is printed.

## What it needs

- Linux with PostgreSQL running, and the right to use it as `postgres` (root, or `sudo` without a password)
- .NET 10 SDK and Node 22 or newer, for `--build`; the suite `numbers` always needs `frontend/node_modules` (`npm ci` in `frontend`)
- Python 3.11 or newer with `playwright` and `ezdxf`, and Chrome or Chromium. `CHROME=/path` when it is not found

Do not run it on the computer people work on: a full run keeps the processor and PostgreSQL busy.

## Running less, or more

| | |
|---|---|
| `python3 tests/all.py --list` | the suites |
| `python3 tests/all.py import search` | only these |
| `python3 tests/all.py --app DIR` | a SOVA that is already published to DIR, without building |
| `python3 tests/all.py --kos DIR --detel DIR --gnezdo DIR --sokol DIR` | with copies of the KOSOVNICE and DETEL repositories and GNEZDO's server package, unpacked, for the suite `together`; `--sokol`: SOKOL for Linux, unpacked, for the suite `sokol` |
| `SIZES=phone,pc python3 tests/all.py layout` | only these sizes; `SIZES=still`: only what must not move |
| `python3 tests/play.py` | no test: a SOVA with a full floor to try by hand, and other apps that do what you tell them |
| `python3 tests/all.py --long` | more random work |
| `python3 tests/all.py --jobs 1` | one after another, on a slow computer |
| `SEED=12 python3 tests/all.py robot` | other random presses; the same number repeats them |

## The suites

| Suite | What it looks for |
|---|---|
| `static` | texts, icons and names that are used but do not exist; texts nobody uses |
| `import` | orders and BOMs from KOS: odd, broken, renamed, changed, huge, missing; KOS that is slow or answers nonsense |
| `koschange` | the note "Spremenjeno v KOS": there when a refresh would change something, and only then |
| `data` | random work with checks after every step, undo back to the start, many people at once |
| `rights` | every call of the server as nobody, viewer, dispatcher and admin; nonsense in every field; sign-in; keys for AI programs |
| `search` | the list beside the floor, orders in KOS, "Kateri del je to?", the AI access, the history, each against an independent calculation |
| `numbers` | the same percent, parts, drawings and warnings in Operacije, Napredek, Naročila, the AI access and the database |
| `robot` | opens every screen on a phone, a tablet and a PC, light and dark, and presses at random: errors, broken or cut text, contrast, small buttons |
| `layout` | text out of its button or card, text on text, something over a button, buttons on each other, outside of the window, cut names; about 65 screens in ten sizes; buttons that move when something is pressed |
| `workday` | intended use: one order from KOS to dispatch by four people at once, compared on the screens, the server, the database and the AI access |
| `novice` | unintended use: wrong and absurd input, pressing twice, every wrong order of steps with every answer, dragging to nowhere, Back, reload, two windows, no network |
| `tools` | every drawing and 3D tool against known values, on three scales, at five zooms, with mouse, finger and pen |
| `gnezdo` | which project and part belong to which order and part, what is confirmed by itself, a person who says otherwise, undo, lost drawings, GNEZDO away |
| `sokol` | the search over the file server: what is found, what may be opened and what never, on a PC and a phone, SOKOL away; the page Povezave |
| `together` | the real KOS, GNEZDO and DETEL beside SOVA: changes, bad parts, apps that are away, keys that are taken away. Only with `--kos`, `--gnezdo` and `--detel` |
| `audit` | what the audit of 27 December 2026 found, so that it does not come back |
| `cover` | whether every act, call, AI tool, refusal, drawing tool, settings page, warning and window has a test; and the refusals no other suite brings about |
| `log` | the diagnostic log: what is written and what never is (passwords, keys), reporting, downloading, the switch |
| `speed` | 12 machines, about 1,900 drawings |
| `model` | 3D models (STEP): sizes and measures that are known, inches, feet, assemblies, broken files, a phone |
| `api` `ui` `touch` `scan` `drawing` | the older tests: a day of work step by step. They stop at their first failure |

In the report **✗** is a failed check and **?** is something for a person to judge, or a part that was not run.

What no suite can tell: real photos of real marked parts, a real tablet and pen, a real AI model, and whether the app is pleasant to use. How to look at those
by hand, the rules for whoever audits, and the form of the report are in [TESTING.md](TESTING.md).

## Writing a test

`lib.py` has the checks, the user and the made-up KOS; `screen.py` a person at the screen (`Person`), an open drawing (`Sheet`), a full floor (`World`) and the measuring
of the layout. A new act, call, tool, settings page, warning or window makes `cover` fail until some suite uses it.
