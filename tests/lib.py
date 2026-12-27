"""Shared by the harness (all.py) and its suites: a client for SOVA, a KOS that can be told to misbehave, and checks that go on after a failure.
A suite prints one line for each check, "ok  what" or "FAIL what | why"; all.py collects them. "NOTE what | why" is no failure: something a person has to judge, or
a part that was not run."""
import base64, http.cookiejar, json, math, os, random, subprocess, sys, threading, time, traceback, urllib.error, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = os.environ.get("SOVA_URL", "http://127.0.0.1:8095"); DSN = os.environ.get("SOVA_DB", "")
SHOTS = os.environ.get("SHOTS") or os.path.join(ROOT, "tests", "shots"); os.makedirs(SHOTS, exist_ok=True)

# ---- checks ----------------------------------------------------------------------------------------------------------
_n = {"ok": 0, "bad": 0}
def check(what, good, why=""):
    if good: _n["ok"] += 1; print("ok  " + what, flush=True)
    else: _n["bad"] += 1; print("FAIL " + what + " | " + str(why).replace("\n", " ")[:700], flush=True)
    return bool(good)
def note(what, why=""): print("NOTE " + what + " | " + str(why).replace("\n", " ")[:700], flush=True)
def same(what, got, want): return check(what, got == want, f"got {json.dumps(got, ensure_ascii=False, default=str)[:300]}, expected {json.dumps(want, ensure_ascii=False, default=str)[:300]}")
def section(name):
    """with section("..."): an error in it is one failed check; the suite goes on"""
    class S:
        def __enter__(s): print(f"## {name}", flush=True)
        def __exit__(s, t, e, tb):
            if e is None or isinstance(e, (KeyboardInterrupt, SystemExit)): return False
            at = traceback.extract_tb(tb); at = next((f for f in reversed(at) if "/tests/" in f.filename and not f.filename.endswith("lib.py")), at[-1])
            check(f"{name}: runs to its end", False, f"{t.__name__}: {e} (line {at.lineno}: {at.line})"); return True
    return S()
def finish():
    print(f"== {_n['ok']} ok, {_n['bad']} failed", flush=True); sys.exit(1 if _n["bad"] else 0)

# ---- SOVA ------------------------------------------------------------------------------------------------------------
class User:
    def __init__(s, name=None, pw="", signin=True):
        s.name = name; s.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        if name and signin: assert s("POST", "/api/auth/signin", name=name, password=pw)[0] == 200, f"{name} cannot sign in"
    def raw(s, m, p, body=None, headers=None, timeout=60):
        r = urllib.request.Request(URL + p, method=m, data=body, headers={"Content-Type": "application/json", **(headers or {})})
        try:
            with s.op.open(r, timeout=timeout) as a: return a.status, a.read()
        except urllib.error.HTTPError as e: return e.code, e.read()
    def __call__(s, m, p, **d):
        c, t = s.raw(m, p, json.dumps(d).encode() if m in ("POST", "PUT") else None)
        try: return c, json.loads(t) if t else None
        except ValueError: return c, t.decode("utf-8", "replace")
    def do(s, act, **d): return s("POST", "/api/do", act=act, **d)
    def must(s, act, **d):
        r = s.do(act, **d); assert r[0] == 204, f"{act} {d}: {r}"; return r
    @property
    def st(s): r = s("GET", "/api/state"); assert r[0] == 200, r; return r[1]
def is_code(r, status, code=None): return r[0] == status and (code is None or isinstance(r[1], dict) and r[1].get("code") == code)

def sql(q):
    """rows as lists of text, straight from the database of this suite"""
    r = subprocess.run(["psql", DSN, "-qtAX", "-F", "\x1f", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    return [l.split("\x1f") for l in r.stdout.splitlines()]
def one(q): r = sql(q); return r[0][0] if r else None

# ---- KOS -------------------------------------------------------------------------------------------------------------
class Kos:
    """KOS as its MCP connector answers. orders: id -> dict, articles: id -> dict; mode: how it misbehaves."""
    def __init__(s, key="kos_test"):
        s.orders, s.articles, s.mode, s.calls, s.key, s.delay = {}, {}, None, [], key, 0
        kos = s
        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): pass
            def send(self, code, b, ctype="application/json"):
                try: self.send_response(code); self.send_header("Content-Type", ctype); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
                except OSError: pass
            def do_POST(self):
                m = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if self.path != "/mcp": return self.send(404, b"{}")
                if self.headers.get("Authorization") != f"Bearer {kos.key}": return self.send(401, b"{}")
                t, a = m["params"]["name"], m["params"]["arguments"]; kos.calls.append((t, a)); time.sleep(kos.delay)
                mode = kos.mode(t, a) if callable(kos.mode) else kos.mode
                if mode == "500": return self.send(500, b"oops")
                if mode == "404": return self.send(404, b"{}")   # KOS with its AI access turned off
                if mode == "html": return self.send(200, b"<html>login</html>", "text/html")
                if mode == "cut": self.send_response(200); self.send_header("Content-Length", "9999"); self.end_headers(); self.wfile.write(b'{"jsonrpc"'); self.close_connection = True; return
                if mode == "rpcerror": return self.send(200, json.dumps({"jsonrpc": "2.0", "id": 1, "error": {"code": -1, "message": "KOS napaka"}}).encode())
                if isinstance(mode, (list, str, int)) and mode is not None: r = mode
                elif t == "get_order": r = kos.orders.get(a["id"])
                elif t == "get_artikel": r = kos.articles.get(a["id"])
                else:
                    q = a.get("query", "").lower(); l = [o for o in kos.orders.values() if all(w in f"{o['number']} {o['name']} {o.get('customer', '')}".lower() for w in q.split())]
                    r = {"found": len(l), "orders": [{**{k: o.get(k) for k in ("id", "number", "name", "customer", "status")}, "lines": len(o.get("lines", []))} for o in l[:a.get("limit", 50)]]}
                if r is None: return self.send(200, json.dumps({"jsonrpc": "2.0", "id": 1, "result": {"isError": True, "content": [{"type": "text", "text": "Ni najdeno"}]}}).encode())
                self.send(200, json.dumps({"jsonrpc": "2.0", "id": m["id"], "result": {"content": [{"type": "text", "text": json.dumps(r)}], "isError": False}}).encode())
        s.srv = ThreadingHTTPServer(("127.0.0.1", 0), H); s.url = f"http://127.0.0.1:{s.srv.server_port}"; threading.Thread(target=s.srv.serve_forever, daemon=True).start()
    def art(s, id, no, name="DEL", lines=()): s.articles[id] = {"id": id, "drawing_no": no, "name": name, "url": f"http://kos/#/artikel/{id}", "lines": list(lines)}; return id
    def order(s, id, number, name="NAROČILO", lines=(), sklopi=(), customer="KUPEC"):
        s.orders[id] = {"id": id, "number": number, "name": name, "customer": customer, "status": "potrjeno", "sklopi": list(sklopi), "url": f"http://kos/#/narocilo/{id}", "lines": list(lines)}; return id
    def line(s, id, qty=1, sklop=None): a = s.articles[id]; return {"pos": "1", "drawing_no": a["drawing_no"], "name": a["name"], "artikel_id": id, "qty": float(qty), **({"sklop": sklop} if sklop else {})}
def plate(pos, t="PL 5", qty=1, a=100, b=50, **k): return {"pos": str(pos), "type": "material", "kind": "B", "name": t, "qty": float(qty), "length_mm": a, "width_mm": b, **k}
def bar(pos, name="UNP 100", qty=1, a=1000, **k): return {"pos": str(pos), "type": "material", "kind": "A", "name": name, "qty": float(qty), "length_mm": a, **k}
def bolt(pos, name="M12", qty=8): return {"pos": str(pos), "type": "material", "kind": "C", "name": name, "qty": float(qty)}
def sub(pos, id, no, qty=1, name="PODSESTAV"): return {"pos": str(pos), "type": "sub-assembly", "qty": float(qty), "drawing_no": no, "name": name, "artikel_id": id}

def machine(k, id=1, number="N26-0001", name="PESKALNI STROJ", sklopi=("Ohišje", "Transporter", "Filter"), each=8, seed=1, base=None):
    """a made-up machine: sklopi with drawings of all kinds"""
    r = random.Random(seed); lines = []; base = base or id * 10000; pre = 1000 + id
    for a, sk in enumerate(sklopi):
        for n in range(each):
            i = base + a * 100 + n; no = f"{pre}-{a + 1}0-{n + 1:02d}"; ls = []
            for p in range(r.choice([0, 1, 1, 2, 3, 5])):
                c = r.random()
                ls.append(plate(p + 1, r.choice(["PL 3", "PL 5", "PL 8 MN", "PL 10", "PL 0,5"]), r.randint(1, 4), r.randint(40, 2000), r.randint(30, 900)) if c < .6 else bar(p + 1, r.choice(["UNP 100", "CEV K 50x50x3", "L 50x50x5", "_90x30"]), r.randint(1, 4), r.randint(80, 3000)) if c < .85 else bolt(p + 1))
            if n == each - 1 and each > 2: ls.append(sub(9, i - 1, f"{pre}-{a + 1}0-{n:02d}", 2))
            k.art(i, no, r.choice(["STENA", "OKVIR", "NOSILEC", "POKROV"]), ls); lines.append(k.line(i, r.choice([1, 1, 2]), sk))
    return k.order(id, number, name, lines, sklopi)

def start(kos=None):
    """the admin of a new SOVA, connected to this KOS"""
    a = User("Admin")
    if kos: r = a("PUT", "/api/settings/kos", url=kos.url, key=kos.key); assert r[0] == 200, r
    return a
def mcp(key, tool, **args):
    r = User().raw("POST", "/mcp", json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": args}}).encode(), {"Authorization": f"Bearer {key}", "Accept": "application/json, text/event-stream"})
    assert r[0] == 200, r; j = json.loads(r[1])["result"]; t = j["content"][0]["text"]
    return ("error", t) if j.get("isError") else json.loads(t)

# ---- the pages -------------------------------------------------------------------------------------------------------
def texts():
    """the texts of the web app, by their names in i18n.ts"""
    import re
    return {a or b: json.loads(f'"{v}"') for a, b, v in re.findall(r'(?:^|[\s,{])(?:"([\w.]+)"|(\w+)): "((?:[^"\\]|\\.)*)"', open(os.path.join(ROOT, "frontend/src/i18n.ts"), encoding="utf-8").read())}
def browser(p): return p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
def work(u, seed=1, steps=60):
    """moves drawings on as a person would, so that the floor is full of all kinds of states"""
    r = random.Random(seed)
    for _ in range(steps):
        s = u.st; i = r.choice(s["items"]); z = {x["id"]: x for x in s["zones"]}; here = z.get(i["zoneId"]); same_ = [x["id"] for x in s["items"] if (x["ordId"], x["sklop"], x["zoneId"]) == (i["ordId"], i["sklop"], i["zoneId"])][: r.randint(1, 4)]; c = r.random()
        if here and here["kind"] not in ("store", "out") and here["kind"] not in i["done"] and c < .55: u.do("item.start", ids=same_) if c < .2 else u.do("item.confirm", ids=same_, all=r.random() < .8)
        elif c < .65: u.do("item.move", ids=same_, zoneId=r.choice([x["id"] for x in s["zones"] if x["kind"] in ("store", "out")]), location="Regal A3")
        else:
            nxt = next((k for k in i["route"] if k not in i["done"] and (not here or k != here["kind"])), None); to = [x["id"] for x in s["zones"] if x["kind"] == nxt]
            if to: u.do("item.move", ids=same_, zoneId=r.choice(to), confirm=r.random() < .5)
def ai_key(a, propose=False):
    a("PUT", "/api/settings/mcp", on=True, propose=propose); return a("POST", "/api/settings/mcp/keys", name="Test", userId=next(u["id"] for u in a("GET", "/api/users")[1] if u["name"] == "Admin"))[1]["key"]
