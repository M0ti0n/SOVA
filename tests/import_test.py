"""Orders and BOMs from KOS, compared with an independent calculation from what KOS sent."""
import concurrent.futures as cf
from lib import *
k = Kos(); a = start(k); add = lambda i: a("POST", "/api/orders", kosId=i); refresh = lambda o: a("POST", f"/api/orders/{o}/refresh")
KIND = {"A": "S", "B": "L", "C": "H"}; STG = {s["key"]: s for s in a.st["stages"]}; ORDER = [s["key"] for s in a.st["stages"]]
def num(x): x = round(float(x), 6); return int(x) if x == int(x) else x
def expect(k, oid):
    """what SOVA must have, read from KOS's data by other rules than SOVA's code: (sklop, drawing) -> pieces, parent, parts, route"""
    out, order = {}, []
    def go(sk, id, qty, parent, path):
        if id in path: return
        art = k.articles[id]; key = (sk, art["drawing_no"])
        if key not in out: out[key] = {"qty": 0, "parent": parent, "id": id}; order.append(key)
        out[key]["qty"] += qty
        for l in art["lines"]:
            if l["type"] == "sub-assembly": go(sk, l["artikel_id"], qty * l["qty"], art["drawing_no"], path + [id])
    names = list(k.orders[oid]["sklopi"])
    for l in k.orders[oid]["lines"]:
        if l.get("sklop", "") not in names: names.append(l.get("sklop", ""))
    for sk in names:
        for l in k.orders[oid]["lines"]:
            if l.get("sklop", "") == sk: go(sk, l["artikel_id"], l["qty"], "", [])
    for (sk, no), d in out.items():
        ls = k.articles[d["id"]]["lines"]; mats = [l for l in ls if l["type"] == "material"]; kinds = [KIND.get(l["kind"], "X") for l in mats]; made = [l for l in mats if KIND.get(l["kind"], "X") != "H"]
        d["parts"] = sorted((l["pos"], KIND.get(l["kind"], "X"), l["name"], num(l["qty"] * d["qty"])) for l in mats)
        sheet = "L" in kinds or "S" not in kinds and ("X" in kinds or not ls); sawn = "S" in kinds
        single = not any(l["type"] == "sub-assembly" for l in ls) and not d["parent"] and len(made) == 1 and made[0]["qty"] <= 1
        d["route"] = [x for x in ORDER if {"all": True, "sheet": sheet, "sawn": sawn, "never": False}[STG[x]["rule"]] and not (single and x in ("pre", "weld"))]
        d["qty"] = num(d["qty"])
    return out, order
def have(o):
    out = {}
    for iid, sk, no, qty, parent, route, sort in sql(f"SELECT i.id, i.sklop, d.no, trim_scale(d.qty), d.parent, array_to_string(i.route, ','), i.sort FROM item i JOIN drawing d ON d.item_id = i.id WHERE i.ord_id = {o} ORDER BY i.sort, i.id"):
        parts = sorted((p, kd, n, num(q)) for p, kd, n, q in sql(f"SELECT p.pos, p.kind, p.name, p.qty FROM part p JOIN drawing d ON d.id = p.drawing_id WHERE d.item_id = {iid}"))
        out[(sk, no)] = {"qty": num(qty), "parent": parent, "parts": parts, "route": route.split(",") if route else []}
    return out
def compare(what, oid, o, routes=True):
    want, order = expect(k, oid); got = have(o); same(f"{what}: the same drawings", sorted(got), sorted(want)); same(f"{what}: in the order of KOS", list(got), order)
    for f in ("qty", "parent", "parts") + (("route",) if routes else ()):
        bad = [(x, got[x][f], want[x][f]) for x in want if x in got and got[x][f] != want[x][f]]; check(f"{what}: {dict(qty='pieces', parent='what each belongs to', parts='parts with their numbers', route='routes by the rules')[f]}", not bad, bad[:3])
def snap(o=None):
    w = f"= {o}" if o else "IS NOT NULL"; it = f"(SELECT id FROM item WHERE ord_id {w})"
    return [sql(f"SELECT to_jsonb(t) - 'synced_at' FROM ord t WHERE id {w} ORDER BY id"), sql(f"SELECT to_jsonb(t) FROM item t WHERE ord_id {w} ORDER BY id"), sql(f"SELECT to_jsonb(t) FROM drawing t WHERE item_id IN {it} ORDER BY id"), sql(f"SELECT to_jsonb(p) FROM part p JOIN drawing d ON d.id = p.drawing_id WHERE d.item_id IN {it} ORDER BY p.id")]
item = lambda o, no, sk=None: next(i for i in a.st["items"] if i["ordId"] == o and i["drawings"][0]["no"] == no and sk in (None, i["sklop"]))
zone = lambda kind: next(z["id"] for z in a.st["zones"] if z["kind"] == kind)

with section("a machine"):
    machine(k, id=1, each=12); r = add(1); same("the order is added", r[0], 200); M = r[1]["id"]; compare("the machine", 1, M); ids = {l["artikel_id"] for l in k.orders[1]["lines"]}
    same("each BOM is asked for once", len([c for c in k.calls if c[0] == "get_artikel"]), len(ids)); o = next(x for x in a.st["orders"] if x["id"] == M)
    same("name, number, customer and link", [o["number"], o["name"], o["customer"], o["url"]], ["N26-0001", "PESKALNI STROJ", "KUPEC", k.url + "/#/narocilo/1"]); before = snap(M); r = refresh(M); same("refreshing without a change in KOS changes nothing", [r[1], snap(M) == before], [{"added": 0, "removed": 0, "changed": 0}, True])
with section("sub-assemblies"):
    k.art(501, "S-3", "VIJAČENI DEL", [plate(1, qty=2)]); k.art(502, "S-2", "PODSKLOP", [plate(1), sub(2, 501, "S-3", 3)]); k.art(503, "S-1", "SKLOP", [bar(1), sub(2, 502, "S-2", 2), sub(3, 501, "S-3", 1), bolt(4)])
    k.order(2, "N26-0002", "TRI RAVNI", [k.line(503, 5, "A"), k.line(501, 7, "A"), k.line(501, 1, "B")], ["A", "B"]); o = add(2)[1]["id"]; compare("three levels", 2, o); same("pieces through all levels: 5·2·3 + 5·1 + 7", have(o)[("A", "S-3")]["qty"], 42); same("and their parts", have(o)[("A", "S-3")]["parts"][0][3], 84)
    k.art(510, "C-1", "KROG A", [plate(1), sub(2, 511, "C-2")]); k.art(511, "C-2", "KROG B", [plate(1), sub(2, 510, "C-1")]); k.art(512, "C-3", "SAM V SEBI", [plate(1), sub(2, 512, "C-3")]); k.order(3, "N26-0003", "KROG", [k.line(510), k.line(512)]); r = add(3); same("a drawing inside itself does not hang the import", r[0], 200); compare("circle", 3, r[1]["id"])
    for n in range(14): k.art(520 + n, f"G-{n:02d}", "GLOBOKO", [plate(1)] + ([sub(2, 521 + n, f"G-{n + 1:02d}")] if n < 13 else []))
    k.order(4, "N26-0004", "GLOBOKO", [k.line(520)]); r = add(4); check("14 levels deep: nothing is lost without a word", len(have(r[1]["id"])) == 14, f"{len(have(r[1]['id']))} of 14 drawings came")
with section("odd data"):
    odd = ["STENA \"A\" & <b>B</b>", "ŽELEZNA ŠČITNA ČELJUST ČŠŽ đć", "名前 🔧", "'; DROP TABLE item; --", "<img src=x onerror=alert(1)>", "  presledki  ", "x" * 3000, "vrsta\n2\tzamik", "{0} {n} %s \\ /", ""]
    for n, w in enumerate(odd): k.art(600 + n, f"O-{n}", w, [plate(1, w or "PL 5"), {"pos": "2", "type": "material", "name": "BREZ VRSTE", "qty": 1}, {"type": "material", "kind": "B", "name": "PL 5", "qty": 2, "mat": "S355", "diameter_mm": 120, "inner_diameter_mm": 60}])
    k.order(5, "N26-0005 čšž", odd[3], [k.line(600 + n) for n in range(len(odd))], customer=odd[4]); r = add(5); same("an order full of odd names is added", r[0], 200); o = r[1]["id"]; same("every name comes through as it is", [x[0] for x in sql(f"SELECT to_jsonb(d.name)::text FROM drawing d JOIN item i ON i.id = d.item_id WHERE i.ord_id = {o} ORDER BY i.sort")], [x[0] for x in ([json.dumps(w.strip(), ensure_ascii=False)] for w in odd)])
    d = a("GET", f"/api/drawings/{item(o, 'O-1')['drawings'][0]['id']}")[1]; same("kinds, material and round sizes", [(p["kind"], p["name"], p["size"]) for p in d["parts"]], [("L", odd[1], "100 × 50"), ("X", "BREZ VRSTE", ""), ("L", "PL 5, S355", "⌀120/60")])
    k.art(620, "Q-0", "KOLIČINE", [plate(1, qty=0), plate(2, qty=0.5), {**plate(3), "qty": None}, {**plate(4), "qty": "3"}, plate(5, qty=-2), {**plate(6), "length_mm": "100", "width_mm": None}, plate(7, qty=1e15)]); k.order(6, "N26-0006", "KOLIČINE", [k.line(620, 2)]); r = add(6); same("odd quantities do not stop the import", r[0], 200)
    if r[0] == 200: q = [p["qty"] for p in a("GET", f"/api/drawings/{item(r[1]['id'], 'Q-0')['drawings'][0]['id']}")[1]["parts"]]; same("zero, half, missing, huge", [q[0], q[1], q[2], q[6]], [0, 1, 2, 2e15])
    for n, (w, art) in enumerate({"a zero character in a name": dict(name="A\u0000B", lines=[plate(1)]), "half of a character pair": dict(name="A\ud800B", lines=[plate(1)]), "a number beyond all limits": dict(name="VELIKO", lines=[plate(1, qty=7e28)]), "lines that are not lines": dict(name="X", lines=["a", 5, None, [1]]), "lines that are not a list": dict(name="X", lines={"a": 1})}.items()):
        k.art(630 + n, f"Z-{n}", art["name"], art["lines"] if isinstance(art["lines"], list) else []); k.articles[630 + n]["lines"] = art["lines"]; k.order(30 + n, f"N26-003{n}", "ČUDNO", [k.line(630 + n, 3)]); r = add(30 + n); check(f"{w}: added, or refused with a reason", r[0] == 200 or r[0] == 400 and str(r[1]["code"]).startswith("kos"), r)
    k.orders[40] = {"id": 40, "number": "N26-0040", "name": "BREZ ŠTEVILK", "sklopi": None, "lines": [{"name": "SAMO IME", "qty": 1}, {"artikel_no": "555123", "name": "IMA ARTIKEL"}, {}, {"name": "SAMO IME", "qty": 2}]}; r = add(40); same("lines without a drawing number", r[0], 200); same("they go by article number or name, the same ones together", sorted((x[1], v["qty"]) for x, v in have(r[1]["id"]).items()), [("555123", 1), ("?", 1), ("SAMO IME", 3)])
    k.art(650, "ENAKA", lines=[plate(1)]); k.art(651, "ENAKA", lines=[plate(1, "PL 8")]); k.order(41, "N26-0041", lines=[k.line(650), k.line(651)]); r = add(41); same("two articles with one drawing number stay two", int(one(f"SELECT count(*) FROM item WHERE ord_id = {r[1]['id']}")), 2)
with section("KOS does not answer as it should"):
    machine(k, id=7, number="N26-0007", each=4, seed=7); n0 = int(one("SELECT count(*) FROM ord"))
    for mode, code in (("500", "kosError"), ("html", "kosNotKos"), ("cut", None), ("rpcerror", "kosError"), ([], "kosNotKos"), ("besedilo", "kosNotKos"), (42, "kosNotKos")):
        k.mode = mode; r = add(7); check(f"KOS sends {json.dumps(mode)}: refused with a reason", r[0] == 400 and str(r[1].get("code", "")).startswith("kos") and (code is None or r[1]["code"] == code), r)
        r = a("GET", "/api/kos/orders?q=x"); check(f"KOS sends {json.dumps(mode)}: the list of orders is refused with a reason too", r[0] == 400 and str(r[1].get("code", "")).startswith("kos"), r)
    calls = {"n": 0}
    def later(t, x): calls["n"] += t == "get_artikel"; return "500" if calls["n"] == 9 else None
    k.mode = later; same("KOS breaks in the middle: refused", add(7)[1].get("code"), "kosError"); same("and nothing half is left", int(one("SELECT count(*) FROM ord")), n0)
    before = snap(M); calls["n"] = 0; same("the same when refreshing", refresh(M)[1].get("code"), "kosError"); check("and the order is as it was", snap(M) == before); k.mode = None
    k.orders[8] = {"id": 8, "number": "N26-0008", "lines": []}; check("an empty order is refused", is_code(add(8), 400, "orderEmpty")); check("an order that is not in KOS", is_code(add(9999), 400, "kosError"))
    srv = k.srv; dead = Kos(); a("PUT", "/api/settings/kos", url=dead.url, key=dead.key); dead.srv.shutdown(); dead.srv.server_close(); check("KOS is switched off", is_code(add(7), 400, "kosUnreachable")); r = a("PUT", "/api/settings/kos", url=k.url, key=""); check("the key does not go along to another address", is_code(r, 400, "kosKey"), r); same("connected again", a("PUT", "/api/settings/kos", url=k.url, key=k.key)[0], 200)
    for u in ("ftp://x", "http://", "://", "javascript:alert(1)", "a b"): r = a("PUT", "/api/settings/kos", url=u, key="x"); check(f"address {u!r} is refused", r[0] == 400 and r[1]["code"] in ("badAddress", "kosUnreachable"), r)
    check("the key is never shown", k.key not in json.dumps(a("GET", "/api/settings/kos")[1]) + json.dumps(a.st))
with section("the same order again"):
    with cf.ThreadPoolExecutor(8) as x: r = list(x.map(lambda _: add(7), range(8)))
    same("eight people add it at once: once", sorted(y[0] for y in r), [200] + [400] * 7); check("the others are told", all(y[1]["code"] == "orderHere" for y in r if y[0] == 400), r); o = next(y[1]["id"] for y in r if y[0] == 200); compare("it", 7, o)
    a.must("order.archive", id=o); same("archived, it can be added again", add(7)[0], 200); r = a("POST", "/api/undo"); check("undoing the archiving then is refused with a reason, not with an error", r[0] == 400 and r[1]["code"] == "changedSince", r)
with section("KOS changed the order"):
    def fresh(n): machine(k, id=n, number=f"N26-01{n}", each=6, seed=n, sklopi=("Ohišje", "Filter")); return add(n)[1]["id"]
    def work(o):
        """some of it is on the floor and done"""
        its = [i for i in a.st["items"] if i["ordId"] == o]; m = [i for i in its if i["drawings"][0]["n"]][:5]
        for i in m[:3]: a.must("item.move", ids=[i["id"]], zoneId=zone("cut")); a.must("item.confirm", ids=[i["id"]], all=True)
        a.must("item.move", ids=[m[0]["id"]], zoneId=zone("weld")); a.must("item.start", ids=[m[0]["id"]]); return m
    o = fresh(11); m = work(o); L = k.orders[11]["lines"]; no = m[3]["drawings"][0]["no"]; L[:] = [l for l in L if l["drawing_no"] != no]; k.art(990, "NOVA-1", "NOVA", [plate(1)]); L.insert(0, k.line(990, 2, "Filter")); L[-1]["qty"] += 1
    r = refresh(o); same("one new, one gone, one with more pieces", [r[1]["added"], r[1]["removed"]], [1, 1 if not any(l.get("artikel_id") == next(i for i, x in k.articles.items() if x["drawing_no"] == no) for x in k.articles.values() for l in x["lines"] if isinstance(l, dict)) else r[1]["removed"]]); compare("after the change", 11, o, routes=False)
    now = {i["drawings"][0]["no"]: i for i in a.st["items"] if i["ordId"] == o}; same("what was on the floor is still where it was", [now[i["drawings"][0]["no"]]["zoneId"] for i in m[:3]], [zone("weld"), zone("cut"), zone("cut")])
    o = fresh(12); m = work(o); x = m[1]; d0 = x["drawings"][0]; art = next(v for v in k.articles.values() if v["drawing_no"] == d0["no"]); p = next(l for l in art["lines"] if l["type"] == "material" and l["kind"] != "C"); p["qty"] += 1; r = refresh(o); same("more pieces of one part: one drawing changed", r[1]["changed"], 1); i = item(o, d0["no"])
    same("only that part is open again", [i["drawings"][0]["n"] - i["drawings"][0]["d"], i["drawings"][0]["ok"], "cut" in i["done"]], [1, False, False]); p["qty"] -= 1; a.must("item.confirm", ids=[i["id"]], all=True); refresh(o); same("fewer pieces: it stays done", item(o, d0["no"])["drawings"][0]["ok"], True)
    for v in k.articles.values(): v["name"] = v["name"] + " 2" if v["drawing_no"] == d0["no"] else v["name"]
    k.orders[12]["name"] = "NOVO IME"; [l.update(name=l["name"] + " 2") for l in k.orders[12]["lines"] if l["drawing_no"] == d0["no"]]; refresh(o); same("new names come through", [item(o, d0["no"])["drawings"][0]["name"][-2:], next(y["name"] for y in a.st["orders"] if y["id"] == o)], [" 2", "NOVO IME"])
    o = fresh(13); m = work(o); keep = {i["drawings"][0]["no"]: (i["zoneId"], sorted(i["done"]), i["state"], i["drawings"][0]["d"]) for i in a.st["items"] if i["ordId"] == o}
    k.orders[13]["sklopi"] = ["Ohišje peskalnika", "Filter"]; [l.update(sklop="Ohišje peskalnika") for l in k.orders[13]["lines"] if l["sklop"] == "Ohišje"]; r = refresh(o); now = {i["drawings"][0]["no"]: (i["zoneId"], sorted(i["done"]), i["state"], i["drawings"][0]["d"]) for i in a.st["items"] if i["ordId"] == o}
    check("a sklop was renamed in KOS: its drawings keep their place and what is done", now == keep, f"{r[1]}; lost: {[x for x in keep if now.get(x) != keep[x]][:6]}"); compare("renamed sklop", 13, o, routes=False)
    l = next(l for l in k.orders[13]["lines"] if l["drawing_no"] == m[0]["drawings"][0]["no"]); l["sklop"] = "Filter"; refresh(o); check("a drawing was put into another sklop in KOS: the same", item(o, l["drawing_no"])["zoneId"] == zone("weld"), item(o, l["drawing_no"]))
    before = snap(o); refresh(o); check("and again nothing changes after that", snap(o) == before); k.orders[13]["lines"] = []; same("KOS suddenly sends an empty order: refused", refresh(o)[1].get("code"), "orderEmpty"); check("nothing is deleted", snap(o) == before)
    check("an archived or unknown order is not refreshed", is_code(refresh(99999), 404) and is_code(a("POST", "/api/orders/-1/refresh"), 404))
    e = int(one(f"SELECT count(*) FROM event WHERE act = 'order.refresh' AND ord_id = {o}")); check("each refresh is in the history", e >= 3, e)
    leftovers = one("SELECT (SELECT count(*) FROM part p WHERE NOT EXISTS (SELECT 1 FROM drawing d WHERE d.id = p.drawing_id)) + (SELECT count(*) FROM advice v WHERE NOT EXISTS (SELECT 1 FROM drawing d WHERE d.id = v.drawing_id)) + (SELECT count(*) FROM item i WHERE NOT EXISTS (SELECT 1 FROM drawing d WHERE d.item_id = i.id))"); same("nothing is left lying around in the database", leftovers, "0")
with section("many together"):
    for n in range(20, 26): machine(k, id=n, number=f"N26-02{n}", each=10, seed=n)
    with cf.ThreadPoolExecutor(6) as x: r = list(x.map(add, range(20, 26)))
    same("six orders at once", [y[0] for y in r], [200] * 6); [compare(f"order {n}", n, y[1]["id"]) for n, y in zip((20, 25), (r[0], r[5]))]
    for n in range(1100): k.art(200000 + n, f"V-{n:04d}", "VELIKO", [plate(1)])
    k.order(50, "N26-0050", "1100 RISB", [k.line(200000 + n, 1, "Vse") for n in range(1100)], ["Vse"]); t = time.time(); r = add(50); t = time.time() - t; same("1,100 drawings in one sklop", r[0], 200); check("added in less than 60 s", t < 60, f"{t:.0f} s"); compare("the big one", 50, r[1]["id"])
with section("the orders folder"):
    root = os.path.join(os.environ["SOVA_DATA"], "narocila"); O = next(x["id"] for x in a.st["orders"] if x["number"] == "N26-0002"); L = {"N26-2 TRI RAVNI/RISBE": ["S-3.dxf", "S-3 stara.dxf", "S_2 PODSKLOP.pdf", "s-1.PDF", "S-10.dxf", "S-33.dxf", "scan001.pdf", "~$S-3.dxf", ".S-3.dxf", "S-3.txt", "sub/S-1 izmera.png"], "N26-0022 DRUGO/RISBE": ["S-3.dxf"], "N26-0020/RISBE": ["S-3.dxf"], "2025/N25-0002/RISBE": ["S-3.dxf"]}
    for d, fs in L.items():
        for f in fs: p = os.path.join(root, d, f); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, "w").write("x")
    same("the folder is set", a("PUT", "/api/settings/drawings", path=root)[0], 200); r = a("GET", f"/api/orders/{O}/files")[1]; same("each drawing gets its files, the exact name first, S-3 never S-33 or S-10", r["of"], {"S-1": ["s-1.PDF"] + (["sub/S-1 izmera.png"] if "sub/S-1 izmera.png" in r["of"]["S-1"] else []), "S-2": ["S_2 PODSKLOP.pdf"], "S-3": ["S-3.dxf", "S-3 stara.dxf"]}); same("what belongs to none is shown apart", r["other"], ["S-10.dxf", "S-33.dxf", "scan001.pdf"] if "sub/S-1 izmera.png" in r["of"]["S-1"] else ["S-10.dxf", "S-33.dxf", "scan001.pdf", "sub/S-1 izmera.png"])
    check("a picture in a folder below is found by its name", "sub/S-1 izmera.png" in r["of"]["S-1"], r["of"]["S-1"])
    for n in ("../../../etc/passwd", "/etc/passwd", "..\\..\\x", "S-3.txt", "~$S-3.dxf", "", "\x00"): r = a("GET", f"/api/orders/{O}/file?name={urllib.parse.quote(n)}"); check(f"{n!r} cannot be opened", is_code(r, 404, "fileGone"), r)
    r = a("GET", f"/api/orders/{O}/sheets?name=S-3.dxf"); check("a file that is no drawing says so", "unreadable" in json.dumps(r[1]) or r[0] == 400 and r[1]["code"] in ("unreadable", "noEzdxf"), r); same("an order without a folder", a("GET", f"/api/orders/{M}/files")[1]["folder"], False)
    for p in ("relative/x", "\\\\server\\x", "/does/not/exist", "/etc/passwd"): check(f"folder {p} is refused", a("PUT", "/api/settings/drawings", path=p)[0] == 400)
finish()
