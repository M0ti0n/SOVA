# SOVA: rules for working on this repository

- Read `docs/PLAN.md` first. When a decision is made, move it out of "Open questions" and write it down there.
- SOVA only reads from KOS, GNEZDO, DETEL, SOKOL, the orders folder with the drawings and the folders connected for SOKOL's search. Never add anything that writes to them.
- Keep the look of the family: Barlow fonts, GNEZDO's shell (top bar, left rail, docked panel) and icon style.
  SOVA's top bar is burnt orange (`#a8430f`).
- Lead with progress (parts, drawings, sklopi, orders), not with dates. Rarely used settings go behind a … button.

## Commits and builds

- Commit finished work and push it. **Never make a build (packages, a release, a version tag) until the owner
  gives the go.**
- A build: the version in `Sova.Api.csproj` and `frontend/package.json`, the heading in `CHANGES.md`, then GitHub →
  Actions → *Build* → *Run workflow* on `main`. GitHub installs and tests the package and publishes the release only when
  everything passes. A push alone only tests.
- Before a push, run `tests/api_test.py`, `tests/ui_test.py`, `tests/touch_test.py`, `tests/scan_test.py` and `tests/drawing_test.py`, each on an empty database.
- The whole test harness is `python3 tests/all.py --build` ([tests/README.md](tests/README.md)). It is for audits and not part of the build; whoever audits starts with
  [tests/TESTING.md](tests/TESTING.md). New calls of the server go into `CALLS` in `tests/rights_test.py`; anything new without a test makes the suite `cover` fail.
- Everything must work with a mouse, a finger and a pen: no action only by hover, right click, double click or a key.
- **SOVA is in Slovenian**, like KOSOVNICE: the app (all texts in `frontend/src/i18n.ts`), `NAVODILA.md`, the installation
  guide and the installer's messages. Use the words KOSOVNICE uses (naročilo, sklop, risba, skrbnik). Code, comments,
  `README.md` and `CHANGES.md` are in English.
- When something the user sees changes, change `NAVODILA.md` too.
- Every change gets a line in `CHANGES.md` under `## Next build`. A build moves those lines under its own
  heading, `## SOVA x.y.z · <date>`.

## What stays out of the repository

The repository is public. Leave out company names, real people's names, other software's product names, server
addresses, API keys and real orders. Sample data uses neutral names such as "Welder 1".

## Wording

English text uses American spelling ("color") and plain words.
