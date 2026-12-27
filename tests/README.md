# Testing SOVA

One command tests the whole app and writes a report. It is meant for a person or for an AI agent that audits SOVA.

```
python3 tests/all.py --build
```

It builds SOVA from this folder, starts it on a free port with an empty database of its own for each suite, and removes everything
afterwards. It never touches the database `sova`, KOS, GNEZDO or the orders folder: KOS is a made-up one inside the test. All data is made up.

The report is `tests/report/index.html`: every check, the reason when it failed, the server's log and the pictures. The same is printed.

## What it needs

- Linux with PostgreSQL running, and the right to use it as `postgres` (root, or `sudo` without a password)
- .NET 10 SDK and Node 22 or newer, for `--build`; the suite `numbers` always needs `frontend/node_modules` (`npm ci` in `frontend`)
- Python 3.11 or newer with `playwright` (and `ezdxf` for the suites `drawing` and `model`), and Chrome or Chromium. `CHROME=/path` when it is not found

Do not run it on the computer people work on: a full run keeps the processor and PostgreSQL busy.

## Running less, or more

| | |
|---|---|
| `python3 tests/all.py --list` | the suites |
| `python3 tests/all.py import search` | only these |
| `python3 tests/all.py --app DIR` | a SOVA that is already published to DIR, without building |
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
| `numbers` | the same percent, parts, drawings and warnings in Hala, Potek, Stroj, the AI access and the database |
| `robot` | opens every screen on a phone, a tablet and a PC, light and dark, and presses at random: errors, broken or cut text, contrast, small buttons |
| `log` | the diagnostic log: what is written and what never is (passwords, keys), reporting, downloading, the switch |
| `speed` | 12 machines, about 1,900 drawings |
| `model` | 3D models (STEP): sizes and measures that are known, inches, feet, assemblies, broken files, a phone |
| `api` `ui` `touch` `scan` `drawing` | the older tests: a day of work step by step. They stop at their first failure |

What no suite can tell: real drawings and photos of real marked parts, a real tablet and pen, a real AI model, SOVA together with a real KOS
and GNEZDO, and whether the app is pleasant to use. Look at those by hand.

## For the agent that audits

1. **Do not change the app.** Report only. Fixes come after the owner has read the report.
2. Run everything once, then run each failed suite again alone. Say which failures come back every time and which do not.
3. **A failed check is a suspicion, not yet a bug.** A check itself can be wrong: when a suite stops early or fails everywhere, look
   at the test first. Try `data` and `robot` with other seeds too (`SEED=7`): their work is random, and another order of steps finds other bugs. Correct mistakes in `tests/` as you find them, and list them apart from the bugs of the app. Never make a check weaker only
   to get it to pass.
4. Read the source for each failure and try it by hand, in the browser or with `curl`.
5. Look at the pictures in the report too. The robot does not see an ugly or confusing screen.
6. Then look for what the suites do not cover, and add it to the report.

For each bug write:

```
### <number>. <what goes wrong, in one sentence>
Severity: data is lost | wrong result | does not work | looks wrong | small
Where: <screen or call>, <file and line in the source, when known>
Steps: <so that somebody else can repeat it>
Expected / what happens:
Proof: <the check and its output, a picture, or the server's log>
Sure: seen by hand | only by the test
```

Put the worst first. At the end: which suites ran to their end, which did not and why, and the version and commit that was tested.
