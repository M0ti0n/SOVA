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
S = d.st
dr = {w["no"]: w for i in S["items"] for w in i["drawings"]}
ok(set(dr) == {"1606-10-01", "1606-10-02", "1606-10-03", "1606-10-04", "1606-20-01", "1606-20-02"}, "all drawings, sub-assemblies too")
ok(dr["1606-10-04"]["qty"] == 2 and dr["1606-10-04"]["parent"] == "1606-10-03", "a sub-assembly is counted and knows where it belongs")
ok(dr["1606-10-01"]["n"] == 3 and dr["1606-10-01"]["l"] == 2 and dr["1606-10-03"]["hw"] == 1, "plates, sawn parts and hardware are told apart")
ok(not dr["1606-20-02"]["bom"] and not dr["1606-20-02"]["ok"], "a drawing without a bill of materials is not complete")
p = d("GET", f"/api/drawings/{dr['1606-10-02']['id']}")[1]["parts"]
ok([q["qty"] for q in p] == [4, 8] and "900 × 420" == p[0]["size"], "pieces are counted for the whole order")

# ---- the floor
z = {q["name"]: q["id"] for q in S["zones"]}
def D(no): return [i for i in d.st["items"] if i["drawings"][0]["no"] == no][0]
def ids(*no): return [D(x)["id"] for x in no]
HOP = ("1606-10-01", "1606-10-02", "1606-10-03", "1606-10-04")
def at(no): return next((n for n, x in z.items() if x == D(no)["zoneId"]), None)
def move(to, *no, **k): return d.do("item.move", ids=ids(*no), zoneId=to and z[to], **k)
ok(len(S["items"]) == 6 and all(len(i["drawings"]) == 1 for i in S["items"]) and [i["drawings"][0]["no"] for i in S["items"]][:4] == ["1606-10-01", "1606-10-02", "1606-10-03", "1606-10-04"], "every drawing is on its way by itself, in the order of KOS")
END = ["post", "exit", "ship"]; BOTH = ["nest", "cut", "saw", "bend", "pre", "weld"] + END
ok(D("1606-10-02")["route"] == ["nest", "cut", "bend", "pre", "weld"] + END, "sheet metal: nesting, cutting, bending, preassembly, welding")
ok(D("1606-10-03")["route"] == ["saw", "pre", "weld"] + END, "pipes and bars: to the saw"); ok(D("1606-10-01")["route"] == BOTH, "both: to the laser and to the saw")
ok(D("1606-20-01")["route"] == ["nest", "cut", "bend"] + END and "weld" in D("1606-10-04")["route"], "a single piece is not welded, one that belongs to another drawing is")
ok(move("Laser", *HOP)[0] == 204 and [at(x) for x in HOP] == ["Laser"] * 4 and at("1606-20-01") is None, "a whole sklop to the laser")
def parts(no, on=True, only=None):
    q = d("GET", f"/api/drawings/{dr[no]['id']}")[1]["parts"]
    return d.do("parts.done", ids=[y["id"] for y in q if y["kind"] in "LSX" and (only is None or y["pos"] in only)], done=on)
parts("1606-10-01", only=("1", "2")); ok({"nest", "cut"} <= set(D("1606-10-01")["done"]) and "saw" not in D("1606-10-01")["done"], "its sheet metal is cut, its bars are not sawn yet")
parts("1606-10-01", only=("1",), on=False); ok("cut" not in D("1606-10-01")["done"], "a plate taken back opens the cutting"); parts("1606-10-01", only=("1",))
move("Krivljenje", "1606-10-01"); ok(code(d.do("item.sawn", ids=ids("1606-10-01")), 400, "partsOpen") and d.do("item.sawn", ids=ids("1606-10-01"), all=True)[0] == 204 and "saw" in D("1606-10-01")["done"] and D("1606-10-01")["drawings"][0]["ok"] and at("1606-10-01") == "Krivljenje", "sawn, while the drawing is already at the press brake")
move("Laser", "1606-10-01"); ok({"nest", "saw"} == set(D("1606-10-01")["done"]), "back to the laser: it is cut again, the bars stay sawn")
parts("1606-10-01"); ok({"nest", "cut"} <= set(D("1606-10-01")["done"]) and "cut" not in D("1606-10-02")["done"], "with its last part the cutting of that drawing is done, not of the others")
ok(move("Varjenje 1", "1606-10-01")[0] == 204 and at("1606-10-01") == "Varjenje 1" and at("1606-10-02") == "Laser", "one drawing moves on, the others stay")
ok(code(d.do("item.confirm", ids=ids("1606-10-02", "1606-10-03")), 400, "partsOpen"), "cutting cannot be confirmed with open parts by accident")
for q in HOP[1:]: parts(q)
ok(D("1606-10-03")["drawings"][0]["hw"] > D("1606-10-03")["drawings"][0]["hwd"] and D("1606-10-03")["drawings"][0]["ok"], "missing hardware does not hold a drawing back")
parts("1606-10-04", False); ok("cut" not in D("1606-10-04")["done"], "a part taken back opens cutting again"); parts("1606-10-04")
move("Varjenje 1", "1606-10-02"); move("Varjenje 2", "1606-10-03"); d.do("item.start", ids=ids("1606-10-01"))
ok(D("1606-10-01")["state"] == "work" and D("1606-10-02")["state"] == "wait", "in the same zone one is in work and one waits")
move("Skladišče", "1606-10-01", location="Rack A3"); i = D("1606-10-01")
ok(i["location"] == "Rack A3" and "store" not in i["route"] and "cut" in i["done"], "stored, with its place; the route stays")
move("Varjenje 1", "1606-10-01"); ok(D("1606-10-01")["state"] == "work", "back from storage it goes on where it stopped")
move("Varjenje 2", "1606-10-04", drop=["bend", "pre"]); i = D("1606-10-04"); ok("bend" not in i["route"] and "pre" not in i["route"] and "weld" in i["route"], "not needed: off the route instead of skipped")
ok(d.do("item.confirm", ids=ids("1606-10-01"))[0] == 204 and "weld" in D("1606-10-01")["done"] and "weld" not in D("1606-10-02")["done"], "one drawing is welded")
move("Strojna obdelava", "1606-10-02", confirm=True); i = D("1606-10-02")
ok("weld" in i["done"] and i["route"].index("mach") == i["route"].index("weld") + 1, "confirmed and moved; a stage that was not planned is added to its route")
ok(code(d.do("item.move", ids=[], zoneId=z["Laser"]), 404) and code(d.do("item.move", ids=ids("1606-10-01") + [99999], zoneId=z["Laser"]), 404), "drawings that are not there")
e = d("GET", f"/api/events?items={D('1606-10-02')['id']}")[1]; ok(len(e) >= 3 and all("sklop" in x["args"] for x in e) and e[0]["args"]["drawing"] == "1606-10-02", "each drawing has its own history")

# ---- the route, for one or for several
d.do("item.route", ids=ids("1606-20-01"), route=["cut", "nest", "ship"]); ok(D("1606-20-01")["route"] == ["cut", "nest", "ship"], "a route of its own")
d.do("item.route", ids=ids("1606-20-01", "1606-20-02"), route=["nest", "cut", "bend", "ship"]); ok(D("1606-20-01")["route"] == ["cut", "nest", "bend", "ship"] and D("1606-20-02")["route"] == ["nest", "cut", "bend", "ship"], "for several at once: each keeps its order")
ok(code(d.do("item.route", ids=ids("1606-10-01"), route=["cut"]), 400, "routeNeedsCurrent") and code(d.do("item.route", ids=ids("1606-20-01"), route=["fly"]), 400), "the stage it is in stays; an unknown one is refused")

# ---- the stages, set by the user
sg = lambda: {x["name"]: x for x in d.st["stages"]}; names = lambda: [x["name"] for x in d.st["stages"]]
ok(names().index("Barvanje") == names().index("Končna montaža") + 1 and sg()["Barvanje"]["whole"], "painting comes after the assembly, with the whole sklop")
ok(d.do("stage.add", name="Peskanje", icon="blast", ready=True, rule="all")[0] == 204 and names()[7:9] == ["Peskanje", "Končna montaža"], "a new stage goes before the assembly")
ok(code(d.do("stage.add", name="peskanje"), 400, "stageExists") and code(d.do("stage.add", name=" "), 400, "nameNeeded") and code(v.do("stage.add", name="X"), 403), "not twice, not without a name, not by a viewer")
d.do("stage.move", id=sg()["Peskanje"]["id"], by=-1); ok(names()[6:8] == ["Peskanje", "Varjenje"], "moved up"); d.do("stage.move", id=sg()["Peskanje"]["id"], by=1)
K = sg()["Peskanje"]["key"]; d.do("zone.add", hallId=S["halls"][0]["id"], kind=K, name="Peskarna"); pz = [y["id"] for y in d.st["zones"] if y["name"] == "Peskarna"][0]
ok(code(d.do("stage.delete", id=sg()["Peskanje"]["id"]), 400, "stageInUse") and code(d.do("stage.delete", id=sg()["Razrez"]["id"]), 400, "stageFixed"), "a stage with a zone stays, and so do the ones SOVA counts with")
d.do("stage.apply"); ok(K in D("1606-20-02")["route"] and K not in D("1606-10-01")["route"], "the usual route again, only for drawings nobody started")
d.do("stage.set", id=sg()["Peskanje"]["id"], name="Peskanje in čiščenje", rule="sawn"); ok(sg()["Peskanje in čiščenje"]["ready"] and sg()["Peskanje in čiščenje"]["rule"] == "sawn" and code(d.do("stage.set", id=sg()["Peskanje in čiščenje"]["id"], rule="blue"), 400), "renamed; the rest stays")
d.do("zone.delete", id=pz); d.do("stage.delete", id=sg()["Peskanje in čiščenje"]["id"]); ok(all(K not in i["route"] for i in d.st["items"]) and len(names()) == 11, "deleted, also from the routes")
d("POST", "/api/undo"); ok(K in D("1606-20-02")["route"] and len(names()) == 12, "undo brings it back everywhere"); d.do("stage.delete", id=sg()["Peskanje in čiščenje"]["id"])

# ---- how much fits
d.do("zone.set", id=z["Varjenje 1"], capacity=3); q = lambda n: [y for y in d.st["zones"] if y["name"] == n][0]["capacity"]; ok(q("Varjenje 1") == 3 and q("Varjenje 2") is None, "a zone has room for so many"); d.do("zone.set", id=z["Varjenje 1"], capacity=None); ok(q("Varjenje 1") is None, "or no limit")

# ---- assembled here or shipped welded: the whole order
d.do("order.set", id=O, delivery="weld"); ok(all("post" not in i["route"] for i in d.st["items"]), "shipped welded: nothing goes to assembly")
d.do("order.set", id=O, delivery="asm"); ok(all("post" in i["route"] for i in d.st["items"]) and D("1606-10-01")["route"][-3:] == ["post", "exit", "ship"], "assembled here: everything does")
d.do("order.set", id=O, delivery="open"); move("Končna montaža", *HOP); ok(d.st["orders"][0]["delivery"] == "asm", "moving to assembly decides it")

# ---- undo
def core(): s = d.st; s.pop("undo"); return s
b = core(); move("Izhodna kontrola", *HOP, confirm=True); d.do("zone.stop", id=z["Laser"], stop="fault", note="head"); d.do("order.set", id=O, priority=5)
c = core(); ok(c["orders"][0]["priority"] == 5 and b != c, "three changes")
for _ in range(3): assert d("POST", "/api/undo")[0] == 204
ok(core() == b, "undone one by one, everything as before")
k = 0
while d("POST", "/api/undo")[0] == 204: k += 1
s = core()
ok(k > 25 and all(i["zoneId"] is None and i["done"] == {} for i in s["items"]) and D("1606-10-01")["route"] == BOTH and len(s["stages"]) == 11, f"and back to the start ({k} steps)")
ok(code(d("POST", "/api/undo"), 400, "nothingToUndo"), "then there is nothing left")
d.do("person.add", name="Welder 1"); P = d.st["people"][0]["id"]; a.do("person.rename", id=P, name="Welder A")
ok(code(d("POST", "/api/undo"), 400, "changedSince"), "somebody else's later change is not lost by an undo")
h = d("GET", "/api/events")[1]; ok(h[0]["act"] == "person.rename" and h[0]["by"] == "Admin" and any(e["act"] == "undo" for e in h) or len(h) == 60, "the history keeps it all")

# ---- people and zones
ok(code(d.do("person.absence", id=P, kind="vacation", **{"from": "2026-12-24", "to": "2026-12-20"}), 400, "endBeforeStart"), "a vacation cannot end before it starts")
ok(d.do("person.absence", id=P, kind="vacation", **{"from": "2026-12-24", "to": "2027-01-04"})[0] == 204 and d.st["people"][0]["absTo"] == "2027-01-04", "vacation from and to")
d.do("person.zone", id=P, zoneId=z["Laser"]); move("Laser", "1606-10-01")
ok(code(d.do("zone.delete", id=z["Laser"]), 400, "zoneNotEmpty"), "a zone with work in it is not deleted")
move(None, "1606-10-01"); ok(d.do("zone.delete", id=z["Laser"])[0] == 204 and d.st["people"][0]["zoneId"] is None, "an empty one is; its people are free")
d("POST", "/api/undo"); ok(d.st["people"][0]["zoneId"] == z["Laser"], "undo brings the zone and its people back")
d.do("zone.set", id=z["Laser"], x=95, y=-5, w=20, h=20); q = [y for y in d.st["zones"] if y["id"] == z["Laser"]][0]
ok((q["x"], q["y"], q["w"]) == (80, 0, 20), "a zone stays inside the hall")
ok(code(d.do("zone.set", id=z["Laser"], x="a", y=1, w=1, h=1), 400, "badRequest") and code(d.do("nonsense"), 400) and code(d.do("item.move", ids=[999], zoneId=1), 404), "nonsense is refused")

# ---- reading the order again
parts("1606-10-01")
r = d("POST", f"/api/orders/{O}/refresh"); ok(r[0] == 200 and r[1] == {"added": 0, "removed": 0, "changed": 0}, "nothing new in KOS: nothing changes")
ok(D("1606-10-01")["drawings"][0]["ok"], "what was done stays done")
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

# ---- the route is a suggestion: it follows the drawing
stg = {x["key"]: x for x in d.st["stages"]}; ok([k for k, x in stg.items() if x["must"]] == ["weld", "post", "exit"], "three stages are never left out silently")
R = lambda no: D(no)["route"]; N = "1606-10-02"; U = R(N)
if at(N): move(None, N)
parts(N); move("Krivljenje", N); move("Varjenje 1", N); ok("bend" in D(N)["done"] and "pre" not in R(N), "taken on from bending, it is bent; preassembly was not needed")
move("Izhodna kontrola", N); ok("weld" in R(N) and "weld" not in D(N)["done"], "but welding stays in the route when it was left out")
move("Varjenje 1", N); d.do("item.confirm", ids=ids(N)); move("Strojna obdelava", N); ok(R(N)[R(N).index("weld") + 1] == "mach", "after welding it is machined: one more stage"); d.do("item.confirm", ids=ids(N))
move("Skladišče", N, location="A1"); move("Krivljenje", N); ok(R(N).index("bend") < R(N).index("weld") and "weld" not in D(N)["done"], "back to bending: what comes after is done again")
move("Varjenje 1", N); d.do("item.confirm", ids=ids(N)); move("Strojna obdelava", N); move("Končna montaža", N); T = R(N)

# ---- what an earlier drawing took is suggested for the next one like it
ko = d.st["orders"][0]["id"]; kid = [q for q in d("GET", "/api/kos/orders")[1]["orders"] if q["number"] == d.st["orders"][0]["number"]][0]["kosId"]
d.do("order.archive", id=ko)
n0 = d("POST", "/api/orders", kosId=kid); ok(n0[0] in (200, 201), "the same machine once more"); q = D(N)
ok([k for k in q["route"] if k in ("nest", "cut", "bend", "weld", "mach")] == ["nest", "cut", "bend", "weld", "mach"] and "pre" not in q["route"] and q["drawings"][0]["past"]["no"] == N and q["drawings"][0]["past"]["alike"] == 1, "a drawing like an earlier one gets the route that one took")
ok(D("1606-10-04")["drawings"][0]["past"] is None and q["done"] == {} and q["zoneId"] is None, "others keep the usual one; nothing counts as done")

# ---- the AI helper: only proposes
import time
from fake_ai import fake_ai
AI, asked = fake_ai({"1606-10-03": '```json\n{"add":["mach","cut","fly"],"remove":["bend"],"reason":"Okvir ima navoje."}\n```', "1606-10-04": '{"add":["mach"],"remove":["bend"],"reason":"Uho ima izvrtino H7."}', "1606-20-01": "I do not know."})
ok(code(d("PUT", "/api/settings/ai", url=AI, model="big"), 403, "adminOnly") and code(a("PUT", "/api/settings/ai", url="127.0.0.1:1", model="x"), 400, "aiSilent"), "only an admin sets it; an address without an answer is refused")
ok(a("PUT", "/api/settings/ai", url=AI)[1] == {"models": ["small", "big"], "saved": False} and code(a("PUT", "/api/settings/ai", url=AI, model="huge"), 400, "aiModel"), "shows the models that are there")
ok(a("PUT", "/api/settings/ai", url=AI, model="big", key="secret")[1]["saved"], "connected"); g0 = a("GET", "/api/settings/ai")[1]; ok(g0["url"].endswith("/v1") and g0["hasKey"] and "secret" not in json.dumps(g0), "the key does not leave the server")
for _ in range(80):
    if a("GET", "/api/settings/ai")[1]["waiting"] == 0: break
    time.sleep(.5)
P = lambda no: D(no)["drawings"][0]["ai"]
ok(N not in json.dumps([r["messages"][1]["content"].split("Bill")[0] for r in asked]) and len(asked) == 5, f"asked about each drawing once, not about the one it knows ({len(asked)})")
ok(P("1606-10-03") == {"add": ["mach"], "remove": [], "reason": "Okvir ima navoje."} and P("1606-10-04")["remove"] == ["bend"] and P("1606-20-01") is None, "of the answer only what makes sense")
ok("mach" not in R("1606-10-03") and "sheet metal" in asked[0]["messages"][1]["content"] + asked[1]["messages"][1]["content"] and asked[0]["response_format"]["json_schema"]["schema"]["properties"]["add"]["items"]["enum"] == ["mach", "bend", "pre", "weld"], "nothing changes by itself")
pid = lambda no: D(no)["drawings"][0]["id"]
ok(code(v.do("advice.take", ids=[pid("1606-10-04")]), 403) and d.do("advice.take", ids=[pid("1606-10-04")])[0] == 204 and "mach" in R("1606-10-04") and "bend" not in R("1606-10-04") and P("1606-10-04") is None, "accepted: the route changes")
d("POST", "/api/undo"); ok("bend" in R("1606-10-04") and P("1606-10-04") is not None, "undo brings the proposal back")
d.do("advice.no", ids=[pid("1606-10-03")]); ok(P("1606-10-03") is None and "mach" not in R("1606-10-03"), "refused: gone, nothing changed")

# ---- AI agents: POST /mcp
import subprocess, sys
def rpc(key, method, _raw=None, _h=None, **p):
    m = _raw if _raw is not None else json.dumps({"jsonrpc": "2.0", "id": 7, "method": method, "params": p}).encode()
    q = urllib.request.Request(B + "/mcp", data=m, method="POST", headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream", **({"Authorization": "Bearer " + key} if key else {}), **(_h or {})})
    try:
        with urllib.request.urlopen(q) as r: b = r.read(); return r.status, json.loads(b) if b else None
    except urllib.error.HTTPError as e: b = e.read(); return e.code, json.loads(b) if b[:1] == b"{" else None
def tool(key, name, **p):
    r = rpc(key, "tools/call", name=name, arguments=p)[1]["result"]; t = r["content"][0]["text"]
    return ("error", t) if r["isError"] else json.loads(t)
uid = lambda n: [q for q in a("GET", "/api/users")[1] if q["name"] == n][0]["id"]; me = {n: d1("GET", "/api/auth/state")[1]["user"] for n, d1 in (("d", d), ("v", v))}
ok(code(d("GET", "/api/settings/mcp"), 403, "adminOnly") and code(d("POST", "/api/settings/mcp/keys", name="x", userId=1), 403) and rpc("x", "ping")[0] == 404, "off at the start, and only an admin gives keys")
a("PUT", "/api/settings/mcp", on=True); K = a("POST", "/api/settings/mcp/keys", name="Office", userId=me["d"]["id"])[1]["key"]; KV = a("POST", "/api/settings/mcp/keys", name="Screen", userId=me["v"]["id"])[1]["key"]
g0 = a("GET", "/api/settings/mcp")[1]; ok(K.startswith("sova_") and len(K) > 40 and K not in json.dumps(g0) and [q["name"] for q in g0["keys"]] == ["Office", "Screen"], "a key is shown once")
ok(rpc(None, "ping")[0] == 401 and rpc(K[:-1] + "x", "ping")[0] == 401 and rpc(K, "ping", _h={"Origin": "http://evil.example"})[0] == 403 and rpc(K, "ping") == (200, {"jsonrpc": "2.0", "id": 7, "result": {}}), "without the key nothing; not from a page of another site")
i0 = rpc(K, "initialize", protocolVersion="2025-06-18", capabilities={}, clientInfo={"name": "t", "version": "1"})[1]["result"]
ok(i0["protocolVersion"] == "2025-06-18" and i0["serverInfo"]["name"] == "sova" and "sklop" in i0["instructions"] and rpc(K, "", _raw=b'{"jsonrpc":"2.0","method":"notifications/initialized"}')[0] == 202, "says hello")
ok(rpc(K, "", _raw=b"{")[0] == 400 and rpc(K, "", _raw=b"[]")[0] == 400 and rpc(K, "resources/list")[1]["error"]["code"] == -32601, "nonsense is refused")
T = lambda k: [q["name"] for q in rpc(k, "tools/list")[1]["result"]["tools"]]; ok(len(T(K)) == 9 and "propose_stages" not in T(K), "nine tools, all of them only read")
l0 = tool(K, "list_orders")["orders"]; ok(len(l0) == 1 and l0[0]["drawings"] == 6 and l0[0]["delivery"], "orders")
number = l0[0]["number"]; g1 = tool(K, "get_order", number=number.lower().replace("-", " ")); dl = {q["drawing_no"]: q for z1 in g1["sklopi"] for q in z1["drawings"]}
ok(len(dl) == 6 and dl[N]["state"] == "not started" and dl[N]["next_stage"] == "Gnezdenje", "an order, also when its number is written differently")
ok(tool(K, "get_order", number="N99-1")[0] == "error" and tool(K, "get_drawing", drawing_no="0")[0] == "error" and tool(K, "get_zone", zone="Luna")[0] == "error" and tool(K, "fly")[0] == "error" and tool(K, "search")[0] == "error", "a wrong name is an answer the model can read")
dr = {i["drawings"][0]["no"]: i["drawings"][0] for i in d.st["items"]}; move("Laser", N, "1606-10-01"); parts(N); d.do("item.start", ids=ids("1606-10-01")); w0 = tool(K, "get_drawing", drawing_no=N, order=number)["drawings"][0]
ok(w0["drawing"]["state"] == "ready to move on" and w0["drawing"]["where"].startswith("Laser") and w0["drawing"]["next_stage"] == "Krivljenje" and w0["parts"][0]["kind"] == "sheet metal" and w0["history"][0]["details"] and w0["drawing"]["route_like"], "a drawing with its parts, route and history")
z1 = tool(K, "get_zone", zone="krivljenje")["coming_next"]; ok([q["item"]["drawing"]["drawing_no"] for q in z1 if q["can_start_now"]] == [N], "what comes to a zone, and what can start")
z2 = {q["item"]["drawing"]["drawing_no"] for q in tool(K, "get_zone", zone="Žaga")["coming_next"]}; ok({"1606-10-01", "1606-10-03"} <= z2, "the saw sees bars of a drawing at the laser")
f0 = {q["zone"]: q for h in tool(K, "get_floor")["buildings"] for q in h["zones"]}; ok(f0["Laser"]["drawings"] == 2 and f0["Laser"]["in_work"] == 1 and f0["Laser"]["ready_to_move_on"] == 1 and f0["Krivljenje"]["could_start_now"] == 1, "the floor")
w1 = tool(K, "list_warnings")["warnings"]; ok(any(q["what"] == "ready to move on" and N in q["drawings"] for q in w1) and any(q["what"] == "drawings without a BOM" for q in w1) == any(not i["drawings"][0]["bom"] and not i["drawings"][0]["confirmed"] for i in d.st["items"]), "warnings")
ok(any(q["what"] == "item.start" for q in tool(K, "get_history", hours=1)["events"]) and tool(K, "search", query="hopper 10-02")["drawings_found"] == 1, "history and search")
# unusable parts, reported in DETEL
import http.server
DT = {"parts": [], "code": 200}
class D_(http.server.BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def do_GET(s):
        c = 401 if s.headers.get("Authorization") != "Bearer detel_test" else 404 if s.path != "/api/v1/bad-parts?days=0" else DT["code"]; b_ = json.dumps({"parts": DT["parts"]} if c == 200 else {"code": "x"}).encode()
        s.send_response(c); s.send_header("Content-Type", "application/json"); s.send_header("Content-Length", str(len(b_))); s.end_headers(); s.wfile.write(b_)
ds_ = http.server.ThreadingHTTPServer(("127.0.0.1", 0), D_); threading.Thread(target=ds_.serve_forever, daemon=True).start(); DU = f"http://127.0.0.1:{ds_.server_port}"
part = lambda i, **k: {"id": i, "status": "open", "order": number, "sklop": "x", "drawing": N, "drawing_name": "SLOPED WALL", "position": "P1", "pieces": 2, "reason": "Zvito od toplote", "machine": "Laser", "job": "21", "sheet": "21_1", "material": "S235", "thickness_mm": 5, "reported_by": "Operater 1", "reported_at": "2026-12-25T10:00:00.5Z", **k}
DT["parts"] = [part(1), part(2, position="P2", pieces=1, reason="Slab rob"), {k: q for k, q in part(3, one_of_orders=[number, "N26-9999"], position="").items() if k != "order"}, part(4, order="N99-1", drawing="999-1"), part(5, status="recut")]
sd = lambda **k: a("PUT", "/api/settings/detel", **k); ok(code(sd(url=DU, key="x"), 400, "detelKey") and code(sd(url="http://127.0.0.1:9", key="x"), 400, "detelAway") and code(sd(url=KOS, key="detel_test"), 400) and code(d("GET", "/api/settings/detel"), 403, "adminOnly"), "DETEL is connected only when it answers")
ok(sd(url=DU, key="detel_test") == (200, {"parts": 4}) and a("GET", "/api/settings/detel")[1] == {"url": DU, "hasKey": True, "problem": None, "parts": 4}, "the unusable parts are read, the key is not given out")
q = {b["id"]: b for b in d.st["bad"]}; ok(set(q) == {1, 2, 3, 4} and q[1]["item"] == ids(N)[0] and q[4]["item"] is None and q[3]["order"] is None and q[3]["orders"] == [number, "N26-9999"] and q[1]["mat"] == "S235 5 mm", "each at its drawing; an order that is not known is not guessed")
w2 = [q for q in tool(K, "list_warnings")["warnings"] if q["what"] == "part to be cut again"]; ok(len(w2) == 3 and w2[0]["severity"] == "problem" and any(q.get("order") == number and "2 x P1: Zvito od toplote (Laser, sheet 21_1, S235 5 mm)" in q["detail"] and "Slab rob" in q["detail"] for q in w2) and any("order" not in q and q["one_of_orders"] == [number, "N26-9999"] for q in w2), "a connected AI sees them among the warnings")
DT["code"] = 500; ok(code(sd(url=DU), 400, "detelAway") and len(d.st["bad"]) == 4, "while DETEL is away the last known ones stay"); DT["code"] = 200; DT["parts"] = DT["parts"][:1]; ok(sd(url=DU) == (200, {"parts": 1}) and [b["id"] for b in d.st["bad"]] == [1], "those cut again are gone")
DT["parts"] = []; t0 = time.time()
while d.st["bad"] and time.time() - t0 < 40: time.sleep(1)
ok(d.st["bad"] == [], "SOVA asks by itself"); ok(sd(url="") == (200, {"parts": 0}) and a("GET", "/api/settings/detel")[1]["hasKey"] is False, "disconnected")
# which part is this?
F = lambda **k: v("POST", "/api/find", **k)[1]; who = lambda r: [(q["no"], q["pos"]) for q in r["parts"]]
r = F(number="16?6-1O-02"); ok({q["no"] for q in r["parts"]} == {N} and r["drawings"] == 1, "a part by what can be read of its number"); r = F(number="1606-10-07"); ok({"1606-10-01", N} <= {q["no"] for q in r["parts"] if q["off"] == 1} and [q["off"] for q in r["parts"]] == sorted(q["off"] for q in r["parts"]), "a badly read number finds the near ones")
r = F(); ok(r["total"] >= 7 and r["next"]["key"] == "shape" and {"plate", "channel", "angle"} <= {q["value"] for q in r["next"]["options"]} and sum(q["n"] for q in r["next"]["options"]) == r["total"], "the first question is what it is, with how many there are of each")
r = F(shape="plate"); ok(r["next"]["key"] == "thickness" and [q["value"] for q in r["next"]["options"]] == sorted((q["value"] for q in r["next"]["options"]), key=float), "then how thick"); ok((F(shape="plate", skip=["thickness"])["next"] or {}).get("key") != "thickness", "what nobody knows is not asked again")
r = F(shape="plate", thickness=5.1, sizes=[412, 893]); ok(who(r)[0] == (N, "1") and all(q["name"].startswith("PL 5") for q in r["parts"]), "by thickness and rough sizes, in any order"); ok(F(thickness=5, sizes=[2000])["total"] == 0 and F(shape="channel", sizes=[1195, 100])["parts"][0]["no"] == "1606-10-03", "nothing when nothing fits; a profile by its length and height")
r = tool(K, "find_part", shape="plate", thickness_mm=15, sizes_mm=[92, 149]); ok(r["parts"][0]["drawing_no"] == "1606-10-04" and tool(K, "find_part")[0] == "error" and tool(K, "find_part", shape="plate")["best_next_question"]["about"] == "thickness", "the same for a connected AI")
ok(tool(K, "propose_stages", order=number, drawing_no="1606-20-01", add=["Strojna obdelava"], reason="x")[0] == "error", "proposing is off until an admin allows it")
a("PUT", "/api/settings/mcp", propose=True); ok("propose_stages" in T(K) and "propose_stages" not in T(KV), "then the dispatcher's key can, the viewer's cannot")
R0 = R("1606-20-01"); q = tool(K, "propose_stages", order=number, drawing_no="1606-20-01", add=["Strojna obdelava"], remove=["bend"], reason="Vrata imajo navoje.")
ok(q["proposed"] and R("1606-20-01") == R0 and P("1606-20-01")["reason"] == "Vrata imajo navoje.", "a proposal; the route stays"); ok(tool(K, "propose_stages", order=number, drawing_no="1606-20-01", add=["Razrez"], reason="x")[0] == "error" and tool(K, "propose_stages", order=number, drawing_no="1606-20-01", add=["Krivljenje"], reason="x")[0] == "error", "not for cutting, not for what is there already")
d.do("advice.no", ids=[pid("1606-20-01")]); ok("refused" in tool(K, "propose_stages", order=number, drawing_no="1606-20-01", add=["mach"], remove=["bend"], reason="Vseeno.")[1], "what a person refused is not proposed again")
br = subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "public", "sova_mcp_bridge.py"), B + "/mcp"], input='{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n{"jsonrpc":"2.0","method":"notifications/initialized"}\n', text=True, capture_output=True, env={**os.environ, "SOVA_KEY": K}, timeout=60)
ok(len(br.stdout.splitlines()) == 1 and len(json.loads(br.stdout)["result"]["tools"]) == 10, "the bridge for programs that start a command")
a("DELETE", f"/api/settings/mcp/keys/{g0['keys'][1]['id']}"); ok(rpc(KV, "ping")[0] == 401 and rpc(K, "ping")[0] == 200, "a revoked key stops at once"); a("PUT", "/api/settings/mcp", on=False); ok(rpc(K, "ping")[0] == 404, "switched off: nobody connects")


a("PUT", "/api/settings/ai", url=""); ok(a("GET", "/api/settings/ai")[1]["url"] == "", "switched off")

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
