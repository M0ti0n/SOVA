#!/usr/bin/env python3
"""The whole test harness: one command, and a report.

    python3 tests/all.py                      everything
    python3 tests/all.py import search        only these suites
    python3 tests/all.py --list               what there is
    python3 tests/all.py --long               more random work (about 10 minutes more)

Each suite gets a SOVA of its own, on a free port, with an empty database that is removed afterwards. It never uses the database "sova", so it can
run on a computer where SOVA is installed. Needs PostgreSQL on this computer, Python 3 with playwright (and ezdxf for the drawings) and Chrome.
  --app DIR    the program to test (default: /opt/sova/program, or what --build made)
  --build      builds it first from this folder (needs .NET 10 and Node)
  --kos DIR    a copy of the KOSOVNICE repository, --detel DIR: one of DETEL, --gnezdo DIR: GNEZDO's server package, unpacked; all for the suite "together". --sokol DIR: SOKOL for Linux, unpacked, for "sokol". Without them it says what was not run.
               DETEL is built with --build (or give a built one in DETEL_APP)
  --jobs N     how many suites at once (default 2)
The report: tests/report/index.html, with pictures."""
import argparse, base64, glob, html, os, re, secrets, shutil, signal, socket, subprocess, sys, tempfile, threading, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); OUT = os.path.join(HERE, "report")
# name, file, what it is about, seconds allowed; the old ones stop at the first failure, the new ones go on
SUITES = [
    ("static", "static_test.py", "Texts, icons and names: nothing used that does not exist", 120),
    ("import", "import_test.py", "Orders and BOMs from KOS: odd, broken, changed, huge, missing", 600),
    ("koschange", "koschange_test.py", "The note at an order that was changed in KOS", 300),
    ("gnezdo", "gnezdo_test.py", "Nested and cut in GNEZDO: matched, confirmed, taken back, undone, lost drawings", 600),
    ("sokol", "sokol_test.py", "Search over the whole file server; the page Povezave (--sokol DIR: the real one)", 600),
    ("data", "data_test.py", "Random work with checks after each step, undo, many people at once", 1500),
    ("rights", "rights_test.py", "Every call of the server: who may, and what it does with nonsense", 600),
    ("search", "search_test.py", "Every search, compared with an independent calculation", 600),
    ("numbers", "numbers_test.py", "The same numbers in Operacije, Napredek, Naročila, the AI access and the database", 600),
    ("robot", "robot_test.py", "Opens and presses everything on a phone, a tablet and a PC", 1500),
    ("layout", "layout_test.py", "Texts and buttons stay where they belong: every screen in ten sizes", 1800),
    ("workday", "workday_test.py", "Intended use: one order from KOS to dispatch, by four people at once", 900),
    ("novice", "novice_test.py", "Unintended use: what somebody does who does not know SOVA", 1200),
    ("tools", "tools_test.py", "Every drawing and 3D tool against known values: mouse, finger, pen, five zooms", 900),
    ("together", "together_test.py", "SOVA with the real KOS, DETEL and GNEZDO (--kos, --detel, --gnezdo)", 900),
    ("audit", "audit_test.py", "What the audit of 27 December 2026 found, so that it does not come back", 600),
    ("cover", "cover_test.py", "Is there a test for every function? What is new and has none", 120),
    ("log", "log_test.py", "The diagnostic log: what is written, what never is, report, download, switch", 300),
    ("speed", "speed_test.py", "A full floor: 12 machines, about 1,900 drawings", 600),
    ("api", "api_test.py", "The server, step by step", 300),
    ("ui", "ui_test.py", "A day of work, clicked through", 300),
    ("touch", "touch_test.py", "The floor with fingers and a pen", 300),
    ("scan", "scan_test.py", "The camera", 600),
    ("drawing", "drawing_test.py", "Drawings from the orders folder", 600),
    ("model", "model_test.py", "3D models from the orders folder", 600),
]
def port():
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); return s.getsockname()[1]
def pg(cmd, **k):
    pre = ["su", "postgres", "-c"] if os.geteuid() == 0 else ["sudo", "-n", "-u", "postgres", "bash", "-c"]
    r = subprocess.run([*pre, f"cd /tmp; {cmd}"], capture_output=True, text=True, **k)
    if r.returncode: raise SystemExit(f"PostgreSQL: {cmd}\n{r.stderr}")
    return r.stdout
class Run:
    def __init__(s, suite, app, role, pw, long): s.name, s.file, s.about, s.limit = suite; s.app, s.role, s.pw, s.long = app, role, pw, long; s.checks, s.notes, s.out, s.state, s.t, s.log = [], [], "", "", 0, ""
    def go(s):
        t0 = time.time(); db = f"sova_test_{s.name}_{secrets.token_hex(3)}"; tmp = tempfile.mkdtemp(prefix=f"sova-{s.name}-"); P = port(); procs = []; s.shots = os.path.join(OUT, s.name); os.makedirs(s.shots, exist_ok=True)
        env = {**os.environ, "SOVA_URL": f"http://127.0.0.1:{P}", "SOVA_DB": f"postgresql://{s.role}:{s.pw}@127.0.0.1/{db}", "SHOTS": s.shots, "SOVA_LOG": os.path.join(tmp, "sova.log"), "PYTHONUNBUFFERED": "1", "LONG": "1" if s.long else "", "SOVA_DATA": os.path.join(tmp, "data"), "DRAWINGS": os.path.join(tmp, "orders"), "WORK": tmp}
        env.setdefault("CHROME", next((x for x in map(shutil.which, ("google-chrome", "chromium", "chromium-browser")) if x), ""))
        try:
            pg(f"createdb -O {s.role} -E UTF8 -T template0 {db}")
            exe = [os.path.join(s.app, "Sova.Api")] if os.access(os.path.join(s.app, "Sova.Api"), os.X_OK) else ["dotnet", os.path.join(s.app, "Sova.Api.dll")]
            own = {k: v for k, v in env.items() if k != "SOVA_CONFIG"}
            procs.append(subprocess.Popen(exe, cwd=tmp, stdout=open(env["SOVA_LOG"], "w"), stderr=subprocess.STDOUT, start_new_session=True, env={**own, "ConnectionStrings__Sova": f"Host=127.0.0.1;Database={db};Username={s.role};Password={s.pw}", "Urls": env["SOVA_URL"], "Sova__DataDir": env["SOVA_DATA"], "Sova__KosCheck": "0.3" if s.name in ("koschange", "workday", "together") else "0", "Sova__GnezdoCheck": "0.4" if s.name in ("gnezdo", "together") else "60", "Sova__DrawingReader": os.path.join(ROOT, "risbe", "risba.py"), "Sova__Python": os.environ.get("SOVA_PYTHON") or sys.executable}))
            for _ in range(120):
                try: urllib.request.urlopen(env["SOVA_URL"] + "/api/health", timeout=2); break
                except OSError:
                    if procs[0].poll() is not None: raise RuntimeError("SOVA does not start")
                    time.sleep(.5)
            if s.name in ("api", "ui", "touch", "scan", "drawing", "model"):
                K = port(); procs.append(subprocess.Popen([sys.executable, "fake_kos.py", str(K)], cwd=HERE, start_new_session=True)); env |= {"KOS_URL": f"http://127.0.0.1:{K}", "KOS_KEY": "kos_test"}; time.sleep(.7)
            r = subprocess.run([sys.executable, s.file], cwd=HERE, env=env, capture_output=True, text=True, timeout=s.limit * (3 if s.long else 1)); s.out = r.stdout + r.stderr; s.code = r.returncode
        except subprocess.TimeoutExpired as e: s.out = "".join(x.decode() if isinstance(x, bytes) else x or "" for x in (e.stdout, e.stderr)); s.code = 124; s.out += f"\nFAIL the suite ends in time | more than {s.limit} s"
        except Exception as e: s.code = 99; s.out += f"\nFAIL the suite runs | {e}"
        finally:
            for p in procs:
                try: os.killpg(p.pid, signal.SIGTERM); p.wait(15)
                except (ProcessLookupError, subprocess.TimeoutExpired):
                    try: os.killpg(p.pid, signal.SIGKILL)
                    except ProcessLookupError: pass
            try: s.log = open(env["SOVA_LOG"], errors="replace").read()
            except OSError: pass
            subprocess.run([*(["su", "postgres", "-c"] if os.geteuid() == 0 else ["sudo", "-n", "-u", "postgres", "bash", "-c"]), f"cd /tmp; dropdb --if-exists --force {db}"], capture_output=True); shutil.rmtree(tmp, ignore_errors=True)
        s.parse(); s.t = time.time() - t0
    def parse(s):
        part = ""
        open(os.path.join(OUT, s.name, "output.txt"), "w").write(s.out)   # all it said, for a suite that stopped early
        for l in s.out.splitlines():
            if l.startswith("## "): part = l[3:]
            elif l.startswith("NOTE "): w, _, y = l[5:].partition(" | "); s.notes.append((part, w.strip(), y))
            elif l.startswith("ok  "): s.checks.append((part, l[4:].strip(), True, ""))
            elif l.startswith("FAIL"): w, _, y = l.split(":" if l.startswith("FAILED:") else " ", 1)[1].partition(" | "); s.checks.append((part, w.strip(), False, y))
        if s.code and not any(not c[2] for c in s.checks): s.checks.append((part, "the suite runs to its end", False, " ".join(s.out.strip().splitlines()[-14:])[-1500:]))
        # an error the server did not expect is a bug, whatever the suite says
        bad = [m for m in re.findall(r"^(?:fail|crit): .*?(?=^\w{4}: |\Z)", s.log, re.M | re.S)]
        if s.name != "api": s.checks.append(("the server's log", "no unexpected error in the server's log", not bad, f"{len(bad)}: " + " ".join(bad[0].split())[:600] if bad else ""))
    @property
    def bad(s): return [c for c in s.checks if not c[2]]
def report(runs, version, t):
    e = html.escape; n = sum(len(r.checks) for r in runs); bad = sum(len(r.bad) for r in runs)
    def pics(r): return "".join(f'<figure><a href="{r.name}/{e(os.path.basename(p))}"><img loading="lazy" src="{r.name}/{e(os.path.basename(p))}"></a><figcaption>{e(os.path.basename(p)[:-4])}</figcaption></figure>' for p in sorted(glob.glob(os.path.join(OUT, r.name, "*.png")))[:60])
    def rows(r):
        o, last = "", None
        for part, w, good, why in r.checks:
            if part != last: o += f'<tr><th colspan="2">{e(part)}</th></tr>' if part else ""; last = part
            o += f'<tr class="{"" if good else "bad"}"><td>{"✓" if good else "✗"}</td><td>{e(w)}{f"<pre>{e(why)}</pre>" if why else ""}</td></tr>'
        return o + "".join(f'<tr class="note"><td>?</td><td>{e(w)}{f"<pre>{e(why)}</pre>" if why else ""}</td></tr>' for _, w, why in r.notes)
    open(os.path.join(OUT, "index.html"), "w").write(f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SOVA test report</title><style>
:root{{color-scheme:light dark}}body{{font:16px/1.5 system-ui,sans-serif;max-width:1100px;margin:auto;padding:24px}}h1 small{{font-weight:400;font-size:16px}}.sum{{font-size:20px;font-weight:600}}.g{{color:light-dark(#1d7a1d,#7fd67f)}}.b{{color:light-dark(#b3261e,#ff8a80)}}details{{border:1px solid #8885;border-radius:8px;margin:8px 0;padding:8px 14px}}summary{{cursor:pointer}}summary b{{display:inline-block;min-width:90px}}summary span{{float:right}}table{{border-collapse:collapse;width:100%}}td,th{{text-align:left;padding:3px 8px;vertical-align:top}}td:first-child{{width:22px}}.bad{{background:#f003}}pre{{white-space:pre-wrap;overflow-wrap:anywhere;margin:2px 0;font-size:13px}}figure{{display:inline-block;margin:6px;vertical-align:top}}figure img{{max-width:210px;max-height:230px;border:1px solid #8886}}figcaption{{font-size:12px;max-width:210px}}</style>
<h1>SOVA {e(version)} <small>test report, {time.strftime("%Y-%m-%d %H:%M")}, {t / 60:.0f} min</small></h1><p class="sum {"b" if bad else "g"}">{f"{bad} of {n} checks failed" if bad else f"All {n} checks passed"}</p>
{"".join(f'<details {"open" if r.bad else ""}><summary><b>{r.name}</b> {e(r.about)}<span class="{"b" if r.bad else "g"}">{f"{len(r.bad)} failed of " if r.bad else ""}{len(r.checks)}{f" · {len(r.notes)} to judge" if r.notes else ""} · {r.t:.0f} s</span></summary><table>{rows(r)}</table>{pics(r)}{f"<details><summary>Log of the server</summary><pre>{e(r.log[-6000:])}</pre></details>" if r.bad else ""}</details>' for r in runs)}</html>""")
def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); a.add_argument("suites", nargs="*"); a.add_argument("--app"); a.add_argument("--build", action="store_true"); a.add_argument("--jobs", type=int, default=2); a.add_argument("--long", action="store_true"); a.add_argument("--list", action="store_true"); a.add_argument("--kos"); a.add_argument("--detel"); a.add_argument("--gnezdo"); a.add_argument("--sokol"); a = a.parse_args()
    for n, v in (("KOS_DIR", a.kos), ("DETEL_DIR", a.detel), ("GNEZDO_DIR", a.gnezdo), ("SOKOL_DIR", a.sokol)):
        if v: os.environ[n] = os.path.abspath(v)
    if a.list: return print("\n".join(f"{n:9} {w}" for n, _, w, _ in SUITES))
    if bad := [x for x in a.suites if x not in [s[0] for s in SUITES]]: raise SystemExit(f"No such suite: {', '.join(bad)} (see --list)")
    app = a.app or "/opt/sova/program"
    if a.build:
        app = os.path.join(tempfile.gettempdir(), "sova-under-test"); shutil.rmtree(app, ignore_errors=True)
        for cmd, cwd in ((["npm", "ci", "--no-audit", "--no-fund"], "frontend"), (["npm", "run", "build"], "frontend"), (["dotnet", "publish", "-c", "Release", "-p:NuGetAudit=false", "-o", app], "backend/src/Sova.Api")):
            if cmd[1] == "ci" and os.path.isdir(os.path.join(ROOT, "frontend", "node_modules")): continue
            subprocess.run(cmd, cwd=os.path.join(ROOT, cwd), check=True)
        if a.detel and not os.environ.get("DETEL_APP"):
            d = os.environ["DETEL_DIR"]; to = os.environ["DETEL_APP"] = os.path.join(tempfile.gettempdir(), "detel-under-test"); shutil.rmtree(to, ignore_errors=True)
            for cmd, cwd in ((["npm", "ci", "--no-audit", "--no-fund"], "frontend"), (["npm", "run", "build"], "frontend"), (["dotnet", "publish", "-c", "Release", "-p:NuGetAudit=false", "-o", to], "backend/src/Detel.Api")): subprocess.run(cmd, cwd=os.path.join(d, cwd), check=True)
    if not glob.glob(os.path.join(app, "Sova.Api*")): raise SystemExit(f"No SOVA in {app}: use --app or --build")
    shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT); role = f"sova_test_{secrets.token_hex(4)}"; pw = secrets.token_hex(12); t0 = time.time()
    pg(f"psql -qc \"CREATE ROLE {role} LOGIN PASSWORD '{pw}'\"")
    runs = [Run(s, app, role, pw, a.long) for s in SUITES if not a.suites or s[0] in a.suites]; todo = list(runs); lock = threading.Lock()
    def work():
        while True:
            with lock:
                if not todo: return
                r = todo.pop(0)
            r.go()
            with lock:
                print(f"{'FAILED' if r.bad else 'ok':7}{r.name:9} {len(r.checks) - len(r.bad)}/{len(r.checks)} checks, {r.t:.0f} s", flush=True)
                for p, w, _, y in r.bad: print(f"        ✗ {p + ': ' if p and p != w else ''}{w}\n          {y[:400]}", flush=True)
                for p, w, y in r.notes: print(f"        ? {w}\n          {y[:400]}", flush=True)
    try:
        # speed is measured with nothing beside it
        alone = [r for r in todo if r.name == "speed"]; todo[:] = [r for r in todo if r.name != "speed"]
        l = [threading.Thread(target=work) for _ in range(max(1, a.jobs))]; [x.start() for x in l]; [x.join() for x in l]; todo.extend(alone); work()
    finally: pg(f"psql -qc 'DROP ROLE IF EXISTS {role}'")
    v = re.search(r"<Version>(.*?)</Version>", open(os.path.join(ROOT, "backend/src/Sova.Api/Sova.Api.csproj")).read()).group(1); report(runs, v, time.time() - t0)
    n = sum(len(r.bad) for r in runs); print(f"\n{sum(len(r.checks) for r in runs)} checks, {n} failed, {(time.time() - t0) / 60:.1f} min. Report: {os.path.join(OUT, 'index.html')}"); sys.exit(1 if n else 0)
if __name__ == "__main__": main()
