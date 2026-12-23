"""Tests the server's API on an EMPTY database.
SOVA_URL (default http://127.0.0.1:8095), KOS_URL and KOS_KEY (a KOS with the sample orders: fake_kos.py or fill_kos.py)."""
import json, os, threading, time, urllib.request, urllib.error, http.cookiejar
B = os.environ.get("SOVA_URL", "http://127.0.0.1:8095"); KOS = os.environ.get("KOS_URL", "http://127.0.0.1:8099"); KEY = os.environ.get("KOS_KEY", "kos_test")
n = 0
class User:
    def __init__(s, name=None, pw=""):
        s.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        if name: assert s("POST", "/api/auth/signin", name=name, password=pw)[0] == 200, name
    def __call__(s, m, p, **d):
        r = urllib.request.Request(B + p, method=m, data=json.dumps(d).encode() if m in ("POST", "PUT") else None, headers={"Content-Type": "application/json"})
        try:
            with s.op.open(r, timeout=60) as a: t = a.read(); return a.status, json.loads(t) if t else None
        except urllib.error.HTTPError as e:
            t = e.read(); return e.code, json.loads(t) if t[:1] == b"{" else t.decode()
    def do(s, act, **d): return s("POST", "/api/do", act=act, **d)
    @property
    def st(s): return s("GET", "/api/state")[1]
def ok(c, what):
    global n
    n += 1
    if not c: raise SystemExit(f"FAILED: {what}")
    print("ok ", what)
def code(r, c, k=None):
    if r[0] == c and (k is None or r[1]["code"] == k): return True
    print("got", r); return False

# ---- signing in and rights
x = User()
ok(code(x("GET", "/api/state"), 401), "nobody sees the state without signing in")
ok(x("GET", "/api/auth/state")[1]["fresh"], "a new database says so")
ok(code(x("POST", "/api/auth/signin", name="Nobody", password=""), 401, "wrongSignIn"), "a name nobody added cannot sign in")
a = User("admin")
ok(a("POST", "/api/users", name="Dispatcher", role="sova", password="p1")[0] == 200, "admin adds a dispatcher")
ok(code(a("POST", "/api/users", name="dispatcher", role="viewer"), 400, "userExists"), "the same name twice is refused")
ok(a("POST", "/api/users", name="Hall", role="viewer")[0] == 200, "admin adds a viewer")
ok(code(x("POST", "/api/auth/signin", name="Dispatcher", password="p2"), 401), "a wrong password is refused")
d, v = User("Dispatcher", "p1"), User("Hall")
ok(code(d("GET", "/api/users"), 403, "adminOnly") and code(d("POST", "/api/users", name="X", role="admin"), 403), "a dispatcher cannot manage users")
ok(code(d("PUT", "/api/settings/kos", url=KOS, key=KEY), 403), "a dispatcher cannot change the connection")
ok(code(v.do("person.add", name="X"), 403, "viewOnly") and code(v("POST", "/api/undo"), 403), "a viewer cannot change anything")
ok(v("GET", "/api/state")[0] == 200, "a viewer sees the floor")
me = [u for u in a("GET", "/api/users")[1] if u["name"] == "Admin"][0]["id"]
ok(code(a("PUT", f"/api/users/{me}", role="viewer"), 400, "lastAdmin") and code(a("DELETE", f"/api/users/{me}"), 400, "lastAdmin"), "the last admin stays")

# ---- KOS
ok(code(d("GET", "/api/kos/orders"), 400, "kosNotSet"), "no orders before KOS is connected")
ok(code(a("PUT", "/api/settings/kos", url=KOS, key="kos_wrong"), 400, "kosKey"), "a wrong key is noticed")
ok(code(a("PUT", "/api/settings/kos", url="http://127.0.0.1:1", key=KEY), 400, "kosUnreachable"), "a wrong address is noticed")
ok(a("PUT", "/api/settings/kos", url=KOS + "/", key=KEY)[1]["orders"] == 2, "connected to KOS")
ok("key" not in a("GET", "/api/settings/kos")[1] and a("GET", "/api/settings/kos")[1]["hasKey"], "the key is not shown again")
ok(code(a("PUT", "/api/settings/kos", url="http://127.0.0.1:1"), 400, "kosUnreachable"), "the saved key is not sent to another address")
r = d("GET", "/api/kos/orders?q=0668")[1]["orders"]
ok(len(r) == 1 and r[0]["number"] == "N26-0668" and not r[0]["here"], "finds an order in KOS")
s, o = d("POST", "/api/orders", kosId=r[0]["kosId"]); O = o["id"]
ok(s == 200, "adds it"); ok(code(d("POST", "/api/orders", kosId=r[0]["kosId"]), 400, "orderHere"), "but not twice")
S = d.st; its = {i["sklop"]: i for i in S["items"]}
hop, gate = its["Hopper body"], its["Slide gate"]
dr = {w["no"]: w for i in S["items"] for w in i["drawings"]}
ok(set(dr) == {"1606-10-01", "1606-10-02", "1606-10-03", "1606-10-04", "1606-20-01", "1606-20-02"}, "all drawings, sub-assemblies too")
ok(dr["1606-10-04"]["qty"] == 2 and dr["1606-10-04"]["parent"] == "1606-10-03", "a sub-assembly is counted and knows where it belongs")
ok(dr["1606-10-01"]["n"] == 3 and dr["1606-10-01"]["l"] == 2 and dr["1606-10-03"]["hw"] == 1, "plates, sawn parts and hardware are told apart")
ok(not dr["1606-20-02"]["bom"] and not dr["1606-20-02"]["ok"], "a drawing without a bill of materials is not complete")
p = d("GET", f"/api/drawings/{dr['1606-10-02']['id']}")[1]["parts"]
ok([q["qty"] for q in p] == [4, 8] and "900 × 420" == p[0]["size"], "pieces are counted for the whole order")

# ---- the floor
z = {q["name"]: q["id"] for q in S["zones"]}
def it(sk="Hopper body", zone=None): return [i for i in d.st["items"] if i["sklop"] == sk and (zone is None or i["zoneId"] == z[zone])][0]
ok(d.do("item.move", id=hop["id"], zoneId=z["Laser"])[0] == 204, "to the laser")
def parts(no, on=True, only=None):
    q = d("GET", f"/api/drawings/{dr[no]['id']}")[1]["parts"]
    return d.do("parts.done", ids=[y["id"] for y in q if y["kind"] in "LSX" and (only is None or y["pos"] in only)], done=on)
parts("1606-10-01")
i = it(); w = {y["no"]: y for y in i["drawings"]}
ok(w["1606-10-01"]["ok"] and not w["1606-10-02"]["ok"] and "cut" not in i["done"], "one drawing complete, cutting still open")
ok(d.do("item.move", id=i["id"], zoneId=z["Predmontaža"], split=True)[0] == 204, "only the complete drawing moves on")
A, L = it(zone="Predmontaža"), it(zone="Laser")
ok(len(A["drawings"]) == 1 and len(L["drawings"]) == 3 and {"nest", "cut"} <= set(A["done"]), "the sklop is split")
ok(code(d.do("item.confirm", id=L["id"]), 400, "partsOpen"), "cutting cannot be confirmed with open parts by accident")
for q in ("1606-10-02", "1606-10-03", "1606-10-04"): parts(q)
L = it(zone="Laser"); ok({"nest", "cut"} <= set(L["done"]), "with the last part cutting is done by itself")
ok(all(y["ok"] for y in L["drawings"]) and [y for y in L["drawings"] if y["hw"]][0]["hwd"] == 0, "missing hardware does not hold it back")
parts("1606-10-04", False); ok("cut" not in it(zone="Laser")["done"], "a part taken back opens cutting again"); parts("1606-10-04")
ok(d.do("item.move", id=L["id"], zoneId=z["Predmontaža"])[0] == 204 and len(it()["drawings"]) == 4 and len([i for i in d.st["items"] if i["sklop"] == "Hopper body"]) == 1, "the rest follows and joins")
d.do("item.start", id=it()["id"]); ok(it()["state"] == "work", "work started")
d.do("item.move", id=it()["id"], zoneId=z["Skladišče"], location="Rack A3")
i = it(); ok(i["location"] == "Rack A3" and "store" not in i["route"] and "cut" in i["done"], "stored, with its place; the route stays")
d.do("item.move", id=i["id"], zoneId=z["Predmontaža"]); ok(it()["state"] == "work", "back from storage it goes on where it stopped")
d.do("item.move", id=it()["id"], zoneId=z["Varjenje 1"], confirm=True)
i = it(); ok("pre" in i["done"] and i["zoneId"] == z["Varjenje 1"] and i["state"] == "wait", "confirmed and moved on")
d.do("item.move", id=i["id"], zoneId=z["Strojna obdelava"]); i = it()
ok(i["route"].index("mach") == i["route"].index("weld") + 1, "a step that was not planned is added to the route")

# ---- assembled here or shipped welded: the whole order
d.do("order.set", id=O, delivery="weld"); ok(all("post" not in i["route"] for i in d.st["items"]), "shipped welded: no card goes to assembly")
d.do("order.set", id=O, delivery="asm"); ok(all("post" in i["route"] for i in d.st["items"]), "assembled here: all of them do")
d.do("order.set", id=O, delivery="open"); d.do("item.move", id=it()["id"], zoneId=z["Končna montaža"]); ok(d.st["orders"][0]["delivery"] == "asm", "moving to assembly decides it")

# ---- undo
def core(): s = d.st; s.pop("undo"); return s
b = core(); d.do("item.move", id=it()["id"], zoneId=z["Izhodna kontrola"], confirm=True); d.do("zone.stop", id=z["Laser"], stop="fault", note="head"); d.do("order.set", id=O, priority=5)
c = core(); ok(c["orders"][0]["priority"] == 5 and b != c, "three changes")
for _ in range(3): assert d("POST", "/api/undo")[0] == 204
ok(core() == b, "undone one by one, everything as before")
k = 0
while d("POST", "/api/undo")[0] == 204: k += 1
s = core(); i2 = {i["sklop"]: i for i in s["items"]}
ok(k > 15 and i2["Hopper body"]["zoneId"] is None and i2["Hopper body"]["done"] == {} and len(i2["Hopper body"]["drawings"]) == 4, f"and back to the start ({k} steps), splits and joins too")
ok(code(d("POST", "/api/undo"), 400, "nothingToUndo"), "then there is nothing left")
d.do("person.add", name="Welder 1"); P = d.st["people"][0]["id"]; a.do("person.rename", id=P, name="Welder A")
ok(code(d("POST", "/api/undo"), 400, "changedSince"), "somebody else's later change is not lost by an undo")
h = d("GET", "/api/events")[1]; ok(h[0]["act"] == "person.rename" and h[0]["by"] == "Admin" and any(e["act"] == "undo" for e in h) or len(h) == 60, "the history keeps it all")

# ---- people and zones
ok(code(d.do("person.absence", id=P, kind="vacation", **{"from": "2026-12-24", "to": "2026-12-20"}), 400, "endBeforeStart"), "a vacation cannot end before it starts")
ok(d.do("person.absence", id=P, kind="vacation", **{"from": "2026-12-24", "to": "2027-01-04"})[0] == 204 and d.st["people"][0]["absTo"] == "2027-01-04", "vacation from and to")
d.do("person.zone", id=P, zoneId=z["Laser"]); d.do("item.move", id=it()["id"], zoneId=z["Laser"])
ok(code(d.do("zone.delete", id=z["Laser"]), 400, "zoneNotEmpty"), "a zone with work in it is not deleted")
d.do("item.move", id=it()["id"], zoneId=None); ok(d.do("zone.delete", id=z["Laser"])[0] == 204 and d.st["people"][0]["zoneId"] is None, "an empty one is; its people are free")
d("POST", "/api/undo"); ok(d.st["people"][0]["zoneId"] == z["Laser"], "undo brings the zone and its people back")
d.do("zone.set", id=z["Laser"], x=95, y=-5, w=20, h=20); q = [y for y in d.st["zones"] if y["id"] == z["Laser"]][0]
ok((q["x"], q["y"], q["w"]) == (80, 0, 20), "a zone stays inside the hall")
ok(code(d.do("zone.set", id=z["Laser"], x="a", y=1, w=1, h=1), 400, "badRequest") and code(d.do("nonsense"), 400) and code(d.do("item.move", id=999, zoneId=1), 404), "nonsense is refused")

# ---- reading the order again
parts("1606-10-01")
r = d("POST", f"/api/orders/{O}/refresh"); ok(r[0] == 200 and r[1] == {"added": 0, "removed": 0, "changed": 0}, "nothing new in KOS: nothing changes")
ok({y["no"]: y for y in it()["drawings"]}["1606-10-01"]["ok"], "what was done stays done")
try: urllib.request.urlopen(urllib.request.Request(KOS + "/test-change", data=b"{}")); fake = True
except urllib.error.HTTPError: fake = False   # the real KOS
if fake:
    r = d("POST", f"/api/orders/{O}/refresh")[1]; w = {y["no"]: y for i in d.st["items"] for y in i["drawings"]}
    ok(r == {"added": 1, "removed": 1, "changed": 1} and "1606-20-02" not in w and "1605-10-01" in w, "a drawing added and one removed in KOS")
    q = {y["pos"]: y for y in d("GET", f"/api/drawings/{w['1606-10-01']['id']}")[1]["parts"]}
    ok(set(q) == {"1", "3"} and q["1"]["qty"] == 3 and not q["1"]["done"] and q["3"]["done"], "more pieces of a part: it is open again; the others stay done")

# ---- live, many at once
got = []
def listen():
    with v.op.open(B + "/api/live", timeout=20) as f:
        for l in f:
            if l.startswith(b"data"): got.append(l)
            if len(got) > 1: return
t = threading.Thread(target=listen, daemon=True); t.start(); time.sleep(.5); d.do("order.set", id=O, priority=2); t.join(5)
ok(len(got) > 1, "another browser hears about a change")
ts = [threading.Thread(target=lambda j=j: d.do("person.add", name=f"P{j}")) for j in range(20)]; [t.start() for t in ts]; [t.join() for t in ts]
ok(len(d.st["people"]) == 21, "20 changes at once: none lost")
ok(d.do("order.archive", id=O)[0] == 204 and not d.st["orders"], "an order leaves the floor"); d("POST", "/api/undo"); ok(len(d.st["orders"]) == 1, "and comes back")

# ---- buildings
H = d.st["halls"][0]["id"]; ok(len(d.st["halls"]) == 1 and all(y["hallId"] == H for y in d.st["zones"]), "one building at the start, with all zones")
d.do("hall.add", name="Hall 2"); d.do("hall.add", name="Hall 3"); hs = d.st["halls"]
ok(all(p["x"] + p["w"] <= q["x"] or q["x"] + q["w"] <= p["x"] or p["y"] + p["h"] <= q["y"] or q["y"] + q["h"] <= p["y"] for p in hs for q in hs if p is not q), "new buildings do not stand on another one")
d.do("zone.set", id=z["Plazma"], hallId=hs[1]["id"]); d.do("zone.add", kind="weld", name="Welding there", hallId=hs[1]["id"]); ok(sum(y["hallId"] == hs[1]["id"] for y in d.st["zones"]) == 2, "zones in another building")
ok(code(d.do("hall.delete", id=hs[1]["id"]), 400, "hallNotEmpty") and code(d.do("zone.add", kind="weld", name="x"), 400) and code(d.do("zone.set", id=z["Plazma"], hallId=999), 404), "a building with zones stays; a zone needs a building")
d.do("hall.delete", id=hs[2]["id"]); [d("POST", "/api/undo") for _ in range(5)]; ok(len(d.st["halls"]) == 1 and all(y["hallId"] == H for y in d.st["zones"]) and code(d.do("hall.delete", id=H), 400), "undo takes it all back; the last building stays")

# ---- a copy of the database
b = a("POST", "/api/admin/backups")[1]; l = a("GET", "/api/admin/backups")[1]
ok(b["size"] > 5000 and l["files"][0]["name"] == b["name"], "a copy of the database is made and listed")
ok(code(d("GET", "/api/admin/backups"), 403, "adminOnly") and code(d("GET", f"/api/admin/backups/{b['name']}"), 403) and code(a("GET", "/api/admin/backups/..%2Fkeys"), 404), "only admins get it, and nothing else from there")

# ---- signing out
u = [u for u in a("GET", "/api/users")[1] if u["name"] == "Dispatcher"][0]["id"]
a("PUT", f"/api/users/{u}", role="viewer"); ok(d("GET", "/api/state")[0] == 401, "changed rights end the old sign-in")
a("DELETE", f"/api/users/{u}"); ok(code(x("POST", "/api/auth/signin", name="Dispatcher", password="p1"), 401), "a removed user cannot come back")
ok(a("POST", "/api/auth/password", current="", password="new")[0] == 200 and a("GET", "/api/state")[0] == 200 and code(x("POST", "/api/auth/signin", name="Admin", password=""), 401), "the admin gets a password")
print(f"\n{n} checks passed")
