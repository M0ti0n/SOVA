#!/usr/bin/env python3
"""A SOVA to try by hand, with a full floor: orders, people, warnings, drawings, 3D models, an AI proposal, a part reported in DETEL. KOS, GNEZDO, DETEL and SOKOL are stand-ins that
can be told what to do. Everything is thrown away at the end (Ctrl+C).

    python3 tests/play.py [--app DIR] [--port 8095] [--empty]      --empty: as on the first day, nothing in it

Users, without passwords: Admin (admin), Dispečer (leads the floor), Ogled (only looks). What the other apps do is told with these addresses (curl or a browser):"""
import argparse, os, secrets, shutil, signal, subprocess, sys, tempfile, time, urllib.request
import all as H
DO = {"kos-change": "somebody adds a drawing to N26-0668 and changes a BOM in KOS", "kos-away": "KOS fails", "kos-slow": "KOS answers after 4 seconds", "kos-back": "KOS works again", "bad-part": "an operator reports a part as unusable in DETEL", "recut": "all bad parts are cut again", "detel-away": "DETEL fails", "detel-back": "DETEL works again", "gnezdo-cut": "everything GNEZDO has is cut", "gnezdo-not": "and marked as not cut after all", "gnezdo-lost": "the first sheets of N26-0001 go to the machine; most of its drawings were never imported", "gnezdo-away": "GNEZDO fails", "gnezdo-back": "GNEZDO works again", "sokol-away": "SOKOL fails", "sokol-back": "SOKOL works again", "history": "what SOVA asked KOS, GNEZDO and DETEL"}
def main():
    a = argparse.ArgumentParser(description=__doc__ + "".join(f"\n    /{k:12} {v}" for k, v in DO.items()), formatter_class=argparse.RawDescriptionHelpFormatter); a.add_argument("--app", default=os.path.join(tempfile.gettempdir(), "sova-under-test")); a.add_argument("--port", type=int, default=8095); a.add_argument("--empty", action="store_true"); a = a.parse_args()
    if not os.path.isdir(a.app): raise SystemExit(f"No SOVA in {a.app}: build it with python3 tests/all.py --build static, or give --app")
    role, pw, db, tmp = f"sova_test_{secrets.token_hex(4)}", secrets.token_hex(12), f"sova_test_play_{secrets.token_hex(3)}", tempfile.mkdtemp(prefix="sova-play-"); url = f"http://127.0.0.1:{a.port}"; H.pg(f"psql -qc \"CREATE ROLE {role} LOGIN PASSWORD '{pw}'\""); H.pg(f"createdb -O {role} -E UTF8 -T template0 {db}"); p = None
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        exe = [os.path.join(a.app, "Sova.Api")] if os.access(os.path.join(a.app, "Sova.Api"), os.X_OK) else ["dotnet", os.path.join(a.app, "Sova.Api.dll")]
        p = subprocess.Popen(exe, cwd=tmp, stdout=open(os.path.join(tmp, "sova.log"), "w"), stderr=subprocess.STDOUT, env={**os.environ, "ConnectionStrings__Sova": f"Host=127.0.0.1;Database={db};Username={role};Password={pw}", "Urls": url, "Sova__DataDir": os.path.join(tmp, "data"), "Sova__KosCheck": "0.3", "Sova__GnezdoCheck": "2", "Sova__DrawingReader": os.path.join(H.ROOT, "risbe", "risba.py")})
        for _ in range(120):
            try: urllib.request.urlopen(url + "/api/health", timeout=2); break
            except OSError:
                if p.poll() is not None: raise SystemExit(open(os.path.join(tmp, "sova.log")).read()[-1500:])
                time.sleep(.5)
        os.environ |= {"SOVA_URL": url, "SOVA_DB": f"postgresql://{role}:{pw}@127.0.0.1/{db}", "DRAWINGS": os.path.join(tmp, "orders"), "SHOTS": tmp}
        import screen as S
        if a.empty: S.folder(); k = S.Kos(); S.hopper(k); S.machine(k, id=2, number="N26-0001"); d = S.Detel(); g = S.Gnezdo(); g.part("N26-668 HOPPER", "1606-10-01_P1_2kos", 2, nested=2); f = S.Sokol({"skupno": (S.DIR, "")}); print(f"\nSOVA {url}  empty: sign in as Admin. KOS: {k.url}, key {k.key}. GNEZDO: {g.url}, key {g.key}. DETEL: {d.url}, key {d.key}. SOKOL: {f.url}. Folder with drawings: {S.DIR}")
        else: w = S.World(); k, d, g, f = w.kos, w.detel, w.gnezdo, w.sokol; print(f"\nSOVA {url}  users Admin, Dispečer, Ogled, no passwords")
        n = [100]
        def told(x):
            n[0] += 1
            if x == "kos-change": k.orders[1]["lines"].append(k.line(k.art(8000 + n[0], f"1606-30-{n[0] % 100:02d}", "NOV POKROV", [S.plate(1, "PL 3", 2)]), 1, "Slide gate")); k.articles[8001]["lines"].append(S.plate(9, "PL 6", 3))
            elif x == "kos-away": k.mode = "500"
            elif x == "kos-slow": k.mode, k.delay = None, 4
            elif x == "kos-back": k.mode, k.delay = None, 0
            elif x == "bad-part": d.bad(n[0], "1606-10-02", n=1, why="Previsok rob, ožgano")
            elif x == "recut": d.parts.clear()
            elif x == "detel-away": d.mode = 500
            elif x == "detel-back": d.mode = None
            elif x == "gnezdo-cut": [p.update(cut=p["qty"], sent=p["qty"], nested=p["qty"]) for l in g.projects.values() for p in l]
            elif x == "gnezdo-not": [p.update(cut=0) for l in g.projects.values() for p in l]
            elif x == "gnezdo-lost": g.part("N26-1 STROJ", "1002-10-01_P1", 1, sent=1, file="0044_1.CNC")
            elif x == "gnezdo-away": g.mode = 500
            elif x == "gnezdo-back": g.mode = None
            elif x == "sokol-away": f.mode = 500
            elif x == "sokol-back": f.mode = None
            elif x == "history": return "\n".join(f"KOS {t} {q}" for t, q in k.calls[-40:]) + "\n" + "\n".join(f"GNEZDO {m} {q}" for m, q in g.calls[-10:]) + "\n" + "\n".join(f"DETEL {m} {q}" for m, q in d.calls[-10:]) + "\n"
            else: return "".join(f"/{q}  {v}\n" for q, v in DO.items())
            return f"done: {DO[x]}\n"
        class C(S.BaseHTTPRequestHandler):
            def log_message(self, *x): pass
            def do_GET(self): b = told(self.path.strip("/")).encode(); self.send_response(200); self.send_header("Content-Type", "text/plain; charset=utf-8"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
        c = S.ThreadingHTTPServer(("127.0.0.1", a.port + 1), C); print(f"The other apps: http://127.0.0.1:{a.port + 1}/  " + "  ".join("/" + x for x in DO) + f"\nLog of the server: {tmp}/sova.log\nCtrl+C ends it and removes everything.", flush=True); c.serve_forever()
    except KeyboardInterrupt: pass
    finally:
        if p: p.terminate(); p.wait(15)
        H.pg(f"dropdb --if-exists --force {db}"); H.pg(f"psql -qc 'DROP ROLE IF EXISTS {role}'"); shutil.rmtree(tmp, ignore_errors=True)
if __name__ == "__main__": main()
