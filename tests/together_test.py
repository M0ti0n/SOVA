"""SOVA with the real apps beside it, not stand-ins: KOSOVNICE (KOS), DETEL, and the files GNEZDO leaves in the machine's folder. Each is started here from its own
repository with an empty database, so nothing real is touched. KOS_DIR, DETEL_DIR, DETEL_APP (see all.py: --kos, --detel). What each app is asked: only its public
calls. GNEZDO itself is not started: SOVA has no connection to it, its work reaches SOVA through DETEL."""
import atexit, hashlib, importlib.util, sqlite3
import all as H
from screen import *
KD, DD, DA, WORK = os.environ.get("KOS_DIR"), os.environ.get("DETEL_DIR"), os.environ.get("DETEL_APP"), os.environ.get("WORK", "/tmp"); procs = []; ORD = "N26-0668"
def stop(p):
    if p and p.poll() is None: p.terminate(); p.wait(15)
atexit.register(lambda: [stop(p) for p in procs])
def run(cmd, url, log, **env):
    p = subprocess.Popen(cmd, cwd=WORK, stdout=open(os.path.join(WORK, log), "a"), stderr=subprocess.STDOUT, env={**{k: v for k, v in os.environ.items() if not k.startswith(("SOVA", "ConnectionStrings", "Urls"))}, **env}); procs.append(p)
    for _ in range(160):
        try: urllib.request.urlopen(url, timeout=2); return p
        except urllib.error.HTTPError: return p
        except OSError: time.sleep(.25)
        assert p.poll() is None, open(os.path.join(WORK, log)).read()[-900:]
    raise AssertionError(f"{log}: does not start")
class App(User):
    """a signed-in admin of another app"""
    def __init__(s, base): s.name = "Admin"; s.base = base; s.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())); r = s("POST", "/api/auth/signin", name="Admin", password=""); assert r[0] in (200, 204), r
    def raw(s, m, p, body=None, headers=None, timeout=60):
        r = urllib.request.Request(s.base + p, method=m, data=body, headers={"Content-Type": "application/json", **(headers or {})})
        try:
            with s.op.open(r, timeout=timeout) as a: return a.status, a.read()
        except urllib.error.HTTPError as e: return e.code, e.read()
def wait(f, what, s=45):
    t = time.time()
    while time.time() - t < s:
        r = f()
        if r: return check(what, True)
        time.sleep(.3)
    return check(what, False, f"not within {s} s")
if not KD or not os.path.exists(os.path.join(KD, "server.py")): note("SOVA with the real KOS and DETEL was not run", "give --kos DIR (a copy of the KOSOVNICE repository) and --detel DIR (DETEL)"); check("the suite was started", True); finish()
folder(); S = User("Admin"); P = H.port(); K = f"http://127.0.0.1:{P}"; data = os.path.join(WORK, "kosdata"); os.makedirs(data); start_kos = lambda: run([sys.executable, os.path.join(KD, "server.py"), "--host", "127.0.0.1", "--port", str(P), "--data", data, "--config", os.path.join(WORK, "none.ini")], K, "kos.log"); kos = start_kos()
with section("KOS: connected, an order read"):
    key = subprocess.run([sys.executable, "fill_kos.py", K], cwd=HERE, capture_output=True, text=True); assert key.returncode == 0, key.stderr + key.stdout; key = key.stdout.split()[-1]; k = App(K)
    check("a wrong key is refused, with the reason", is_code(S("PUT", "/api/settings/kos", url=K, key="kos_wrong"), 400, "kosKey")); r = S("PUT", "/api/settings/kos", url=K, key=key); check("the key from KOS is taken", r[0] == 200, r); l = S("GET", "/api/kos/orders?q=0668")[1]["orders"]; same("the order is found by a part of its number", [o["number"] for o in l], [ORD]); r = S("POST", "/api/orders", kosId=l[0]["kosId"]); check("it is read", r[0] == 200, r); oid = r[1]["id"]
    st = S.st; same("all its drawings, also the one inside another", sorted(d["no"] for i in st["items"] for d in i["drawings"]), sorted(d for d in sample.DRAWINGS if d.startswith("1606")))
    bad = []; raw = App.__new__(App); raw.op = urllib.request.build_opener(); raw.base = K; ask = lambda tool, **a: json.loads(json.loads(raw.raw("POST", "/mcp", json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": a}}).encode(), {"Authorization": f"Bearer {key}", "Accept": "application/json"})[1])["result"]["content"][0]["text"]); of = {}
    ids = [y["artikel_id"] for y in ask("get_order", id=l[0]["kosId"])["lines"]]
    for x in ids: y = ask("get_artikel", id=x); of[y["drawing_no"]] = y["lines"]; ids += [q["artikel_id"] for q in y["lines"] if q.get("artikel_id")]
    for i in st["items"]:
        for d in i["drawings"]:
            full = S("GET", f"/api/drawings/{d['id']}")[1]; want = [(y["pos"], y["name"], y["qty"]) for y in of[d["no"]] if y["type"] == "material"]; got = full["parts"]
            if len(got) != len(want) or any(str(g["pos"]) != str(w[0]) or not g["name"].startswith(w[1]) or g["qty"] != w[2] * full["qty"] for g, w in zip(got, want)): bad.append((d["no"], full["qty"], [(g["pos"], g["name"], g["qty"]) for g in got], want))
    check("every part has the position, the material and the pieces of the BOM in KOS", not bad, bad[:2]); same("a drawing without a BOM is known as such", next(d["bom"] for i in st["items"] for d in i["drawings"] if d["no"] == "1606-20-02"), False)
kosdb = lambda: hashlib.sha256("\n".join(x for x in sqlite3.connect(f"file:{data}/kosovnice.sqlite?mode=ro", uri=True).iterdump() if x.startswith(('INSERT INTO "narocil', 'INSERT INTO "artik', 'INSERT INTO "bom', 'INSERT INTO "materials"', 'INSERT INTO "nar', 'INSERT INTO "lines'))).encode()).hexdigest()
with section("KOS: somebody works in it"):
    was = kosdb(); n = next(x for x in (lambda r: r if isinstance(r, list) else r.get("rows") or r.get("items") or r.get("narocila"))(k("GET", "/api/narocila")[1]) if x["number"] == ORD)["id"]; one_ = lambda: k("GET", f"/api/narocila/{n}")[1]; o = one_(); S.must("parts.done", ids=[p["id"] for i in st["items"] for d in i["drawings"] if d["no"] == "1606-10-01" for p in S("GET", f"/api/drawings/{d['id']}")[1]["parts"]], done=True); same("SOVA's work changes nothing in KOS", kosdb(), was)
    o["name"] = "HOPPER WITH GATE 2"; r = k("PUT", f"/api/narocila/{n}", **o); check("(KOS takes the change of the name)", r[0] == 200, r); change = lambda: next(x for x in S.st["orders"] if x["id"] == oid).get("kosChange"); wait(lambda: change() is not None, "a name changed in KOS is announced in SOVA"); r = S("POST", f"/api/orders/{oid}/refresh"); check("read again", r[0] == 200, r); same("the new name is there and the note is gone", (next(x["name"] for x in S.st["orders"]), change()), ("HOPPER WITH GATE 2", None))
    o = one_(); o["lines"][0]["qty"] = 3; r = k("PUT", f"/api/narocila/{n}", **o); wait(lambda: change() is not None, "more pieces in KOS are announced"); S("POST", f"/api/orders/{oid}/refresh"); d = next(d for i in S.st["items"] for d in i["drawings"] if d["no"] == "1606-10-01"); check("three instead of one: the drawing that was complete is open again", not d["ok"], d)
    o = one_(); sk = o.get("sklopi") or []; sk[0]["name"] = "Ohišje"; o["sklopi"] = sk; place = {i["drawings"][0]["no"]: i["zoneId"] for i in S.st["items"]}; r = k("PUT", f"/api/narocila/{n}", **o); wait(lambda: change() is not None, "a renamed sklop is announced"); S("POST", f"/api/orders/{oid}/refresh"); check("the sklop has its new name, the drawings are where they were", any(i["sklop"] == "Ohišje" for i in S.st["items"]) and place == {i["drawings"][0]["no"]: i["zoneId"] for i in S.st["items"]}, sorted({i["sklop"] for i in S.st["items"]}))
with section("KOS: gone, back, the key taken away"):
    stop(kos); r = S("GET", "/api/kos/orders?q="); check("KOS is off: said in words", is_code(r, 400) or r[0] in (502, 503) and "code" in r[1], r); check("the floor works on without KOS", S.do("item.move", ids=[S.st["items"][0]["id"]], zoneId=S.st["zones"][0]["id"])[0] == 204); kos = start_kos(); wait(lambda: S("GET", "/api/kos/orders?q=")[0] == 200, "KOS is back: SOVA goes on by itself"); t = k("GET", "/api/mcp")[1]; tid = next((x["id"] for x in (t.get("tokens") or []) if x.get("name") == "SOVA"), None); r = k("DELETE", f"/api/mcp/tokens/{tid}"); r2 = S("GET", "/api/kos/orders?q="); check("the key is taken away in KOS: SOVA says it is the key", r[0] in (200, 204) and r2[1].get("code") == "kosKey", (r, r2)); r = k("POST", "/api/mcp/tokens", name="SOVA 2", user_id=k("GET", "/api/auth/state")[1]["user"]["id"]); key = r[1]["token"]; check("a new key, and it works again", S("PUT", "/api/settings/kos", url=K, key=key)[0] == 200)
with section("one AI program that reads KOS and SOVA"):
    ak = ai_key(S); a, b_ = ask("list_orders", query="0668", limit=5)["orders"][0], mcp(ak, "get_order", number=ORD); check("both know the order under the same number and name", a["number"] == ORD and a["name"] in json.dumps(b_, ensure_ascii=False), (a, str(b_)[:200]))
if not DD or not DA: note("the real DETEL was not run", "give --detel DIR (and --build, or a built DETEL in DETEL_APP)"); finish()
# ---- DETEL, with the programs and the job files GNEZDO makes
db = f"sova_test_detel_{os.urandom(3).hex()}"; role, pw_ = re.search(r"//(.*?):(.*?)@", DSN).groups(); H.pg(f"createdb -O {role} -E UTF8 -T template0 {db}"); atexit.register(lambda: H.pg(f"dropdb --if-exists --force {db}")); Q = H.port(); DU = f"http://127.0.0.1:{Q}"; exe = [os.path.join(DA, "Detel.Api")] if os.access(os.path.join(DA, "Detel.Api"), os.X_OK) else ["dotnet", os.path.join(DA, "Detel.Api.dll")]
start_detel = lambda: run(exe, DU + "/api/health", "detel.log", ConnectionStrings__Detel=f"Host=127.0.0.1;Database={db};Username={role};Password={pw_}", Urls=DU, Detel__DataDir=os.path.join(WORK, "detel-data")); M = os.path.join(WORK, "machines"); sys.path.append(os.path.join(DD, "tests")); spec = importlib.util.spec_from_file_location("detel_sample", os.path.join(DD, "tests", "sample.py")); ds = importlib.util.module_from_spec(spec); spec.loader.exec_module(ds); ds.programs(M)
det = start_detel()
with section("DETEL: a part comes out bad at the laser"):
    d = App(DU); m = {x["name"]: x["id"] for x in d("GET", "/api/machines")[1]}; r = d("PUT", f"/api/machines/{m['Laser']}", dir=os.path.join(M, "laser")); check("(DETEL reads the laser's folder with GNEZDO's programs)", r[0] == 200 and r[1]["programs"] > 0, r); r = d("PUT", "/api/settings/kos", url=K, key=key); check("(DETEL reads the same KOS)", r[0] == 200, r); time.sleep(3)
    r = d("POST", "/api/settings/keys", name="SOVA"); dk = r[1]["key"]; check("a key made in DETEL for SOVA", r[0] == 200 and dk.startswith("detel_"), r[0]); check("a wrong key is refused with the reason", is_code(S("PUT", "/api/settings/detel", url=DU, key="detel_x"), 400, "detelKey")); r = S("PUT", "/api/settings/detel", url=DU, key=dk); check("SOVA is connected with DETEL", r[0] == 200, r)
    A = {"machine": m["Laser"], "file": "21_1.CNC"}; d("POST", "/api/do", act="sheet.run", **A); r = d("POST", "/api/do", act="scrap.add", part="1606-10-01_P1_2kos", n=1, why="Zvito od toplote", **A); check("(the operator reports it)", r[0] in (200, 204), r); t0 = time.time(); wait(lambda: S.st["bad"], "it is in SOVA within 40 seconds", 40); x = S.st["bad"][0]; check("with the drawing, the position, the pieces, the reason, the machine and the plate", "1606-10-01" in json.dumps(x) and "Zvito od toplote" in json.dumps(x, ensure_ascii=False) and "21_1" in json.dumps(x) and "Laser" in json.dumps(x), x)
    with sync_playwright() as pw:
        b = browser(pw); p = Person(b, "Admin"); p.rail("watch"); e = p.left.locator(".find", has_text="1606-10-01").filter(has_text="Zvito od toplote"); e.first.wait_for(); p.g.screenshot(path=f"{SHOTS}/bad-part.png"); check("on the screen it is a warning, with the right order", ORD in e.first.inner_text(), e.first.inner_text()); check("no error in the browser", not p.errors, p.errors[:2]); b.close()
    stop(det); time.sleep(32); check("DETEL is off: what was known stays", len(S.st["bad"]) == 1, S.st["bad"]); check("and the settings say that it does not answer", S("GET", "/api/settings/detel")[1]["problem"] == "detelAway", S("GET", "/api/settings/detel")); det = start_detel(); d = App(DU)
    i = d("GET", "/api/state")[1]["scrap"][0]["id"]; r = d("POST", "/api/do", act="scrap.close", id=i); check("(cut again)", r[0] in (200, 204), r); wait(lambda: not S.st["bad"], "cut again in DETEL: SOVA stops warning by itself"); same("and there is no problem with the connection any more", S("GET", "/api/settings/detel")[1]["problem"], None)
    i = next(x["id"] for x in d("GET", "/api/settings/keys")[1] if x["name"] == "SOVA"); r = d("DELETE", f"/api/settings/keys/{i}"); wait(lambda: S("GET", "/api/settings/detel")[1]["problem"] == "detelKey", "the key is taken away in DETEL: SOVA says it is the key"); check("SOVA goes on without it", S.do("person.add", name="Še dela")[0] == 204)
finish()
