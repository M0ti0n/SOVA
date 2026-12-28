"""GNEZDO beside SOVA (a stand-in with its status API): whose part is it, what SOVA confirms by itself, what a person says otherwise, undo, lost drawings, trouble.
SOVA asks very often here (Sova:GnezdoCheck 0.4 s)."""
from playwright.sync_api import sync_playwright
from screen import *
k = Kos(); a = start(k); g = Gnezdo(); O = "N26-0879"; ids = {}
def drawing(no, lines, name="DEL"): ids[no] = 700 + len(ids); return k.art(ids[no], no, name, lines)
def wait(f, want, sec=12):
    end = time.time() + sec
    while time.time() < end and f() != want: time.sleep(.1)
    return f()
def looks(n=2):   # until SOVA has asked n more times
    f = lambda: sum(c[1] == "/api/v1" for c in g.calls); n0 = f(); end = time.time() + 20
    while time.time() < end and f() <= n0 + n: time.sleep(.05)
def card(no, order=O): s = a.st; o = next(x["id"] for x in s["orders"] if x["number"] == order); return next(i for i in s["items"] if i["ordId"] == o and i["drawings"][0]["no"] == no)
full = lambda no, order=O: a("GET", f"/api/drawings/{card(no, order)['drawings'][0]['id']}")[1]
def part(no, pos, order=O): return next(p for p in full(no, order)["parts"] if p["pos"] == str(pos))
st_ = lambda no, pos, order=O: (part(no, pos, order)["gz"] or {}).get("status")
on = lambda no, pos, order=O: part(no, pos, order)["done"]
zone = lambda kind: next(z["id"] for z in a.st["zones"] if z["kind"] == kind)
def put(**kw): return a("PUT", "/api/settings/gnezdo", **kw)
ev = lambda act: sql(f"SELECT user_name, undoable, args->>'list' FROM event WHERE act = '{act}' ORDER BY id")

drawing("10-01", [plate(1, qty=2), plate(2), plate(3, qty=4), bolt(4)]); drawing("10-02", [plate(1), bar(2)]); drawing("10-03", [plate(1, qty=3)]); drawing("10-03ZR", [plate(1, qty=3)]); drawing("10-04", [plate(1, qty=2)]); drawing("10-05", [plate(1), plate(2)]); drawing("10-06", [bar(1)])
k.order(1, O, "STROJ 1", [k.line(ids[n], 1, "Ohišje") for n in ids], ["Ohišje"]); assert a("POST", "/api/orders", kosId=1)[0] == 200
with section("connecting"):
    check("before it is connected: nothing about GNEZDO, and nothing is asked", card("10-01")["drawings"][0]["gz"] is None and not g.calls)
    check("a wrong key: refused, with the reason", is_code(put(url=g.url, key="gz_x"), 400, "gnezdoKey")); check("an address where nothing answers", is_code(put(url="http://127.0.0.1:9", key="gz_x"), 400, "gnezdoAway")); g.mode = "html"; check("a web page", is_code(put(url=g.url, key=g.key), 400, "gnezdoNot")); g.mode = None
    x = Detel(); x.key = g.key; check("another program at that address", is_code(put(url=x.url, key=g.key), 400, "gnezdoNot")); same("nothing was saved", a("GET", "/api/settings/gnezdo")[1], {"url": "", "hasKey": False, "problem": None, "lists": True})
    r = put(url=g.url, key=g.key); same("the right key: connected; how many of the orders have a project there", r, (200, {"orders": 0, "of": 1})); same("the key never comes back", (g.key in json.dumps(a("GET", "/api/settings/gnezdo")[1]), a("GET", "/api/settings/gnezdo")[1]["hasKey"]), (False, True))
    a("POST", "/api/users", name="Vodja", role="sova"); check("only an admin sees or changes it", is_code(User("Vodja")("GET", "/api/settings/gnezdo"), 403, "adminOnly") and is_code(User("Vodja")("PUT", "/api/settings/gnezdo", url="", key=""), 403, "adminOnly"))
with section("which project belongs to the order"):
    def found(*codes, order=O):
        g.projects.clear(); [g.part(c, "10-01_P2_1kos", nested=1) for c in codes]; looks(); return (part("10-01", 2, order)["gz"] or {"nested": None})["nested"]
    for c in (O, "N26-879", f"{O} MACHINE 1", "N26-879 MACHINE 1", "n26-0879 stroj", "N26 - 0879", "N26-00879", "N26-0879_STROJ", "N26-0879, STROJ 2", "N26/879"): same(f"»{c}« is the order {O}", found(c), 1)
    for c in ("N26-0878", "N26-08790", "N26-8790", "N25-0879", "N26-0879-2", "N26-0879-10 STROJ", "XN26-0879", "0879", "26-0879", "STROJ N26-0879", "N26-"): same(f"»{c}« is another one", found(c), 0)
    same("two machines of one order, each its own project: counted together", found("N26-0879 MACHINE 1", "N26-879 MACHINE 2"), 2)
    same("the same rule in the database", [r_[0] for r_ in sql("SELECT order_key(x) FROM unnest(ARRAY['N26-0879','N26-879 MACHINE 1','n26-0879','N26-0879-2','26-0412','Servis 12','']) x")], ["N26-879"] * 3 + ["N2608792", "26-412", "SERVIS12", ""])
    g.lists = False; same("an older GNEZDO that cannot list its projects: with and without zeros", (found("N26-0879"), found("N26-879")), (1, 1)); same("with the name the order has in KOS", found("N26-879 STROJ 1"), 1); same("with another name it cannot be found: SOVA does not know, and does not say that parts are missing", found("N26-879 MACHINE 7"), None)
    same("the settings say so", a("GET", "/api/settings/gnezdo")[1]["lists"], False); g.lists = True; g.projects.clear(); looks()
P = "N26-879 STROJ 1"
with section("whose part is it"):
    g.part(P, "10-01_P1_2kos", 2); g.part(P, "10-01-P02-1kos", 1, nested=1); g.part(P, "10-01_P3A_2kos", 2, sent=2); g.part(P, "10-01_P3B_2kos", 2, nested=2); g.part(P, "10-02_1kos", 1, jobs=1); g.part(P, "10-03_P1_6kos", 6, sent=6); g.part(P, "10-05", 1); g.part(P, "99-99_P1", 1); looks()
    same("imported", st_("10-01", 1), "imported"); same("P02 is position 2", st_("10-01", 2), "nested"); same("P3A and P3B together are position 3", (st_("10-01", 3), part("10-01", 3)["gz"]["sent"], part("10-01", 3)["gz"]["nested"]), ("partlySent", 2, 4)); same("the only sheet metal of a drawing, named without a position", st_("10-02", 1), "inJob")
    z = part("10-03ZR", 1)["gz"]; same("a mirrored drawing cut under its base drawing: six are needed for both", (z["status"], z["need"], z["sent"], z["shared"]), ("sent", 6, 6, "10-03")); same("not there", st_("10-04", 1), "missing"); same("the drawing is there, but not which position", (st_("10-05", 1), st_("10-05", 2)), ("unclear", "unclear"))
    same("hardware and sawn parts are not asked about", (part("10-01", 4)["gz"], part("10-02", 2)["gz"], card("10-06")["drawings"][0]["gz"]), (None, None, None))
    g.part(P, "10-03_P1_6kos", 3, cut=3); looks(); same("only three for two times three: one of them has its pieces, the other none", sorted((on("10-03", 1), on("10-03ZR", 1))), [False, True]); g.part(P, "10-03_P1_6kos", 6, nested=6, cut=3); looks(); same("three of six cut, and it is not known which: none is taken as cut", (on("10-03", 1), on("10-03ZR", 1)), (False, False))
    g.part(P, "10-03_P1_6kos", 6, cut=6); looks(); same("all six: both", (on("10-03", 1), on("10-03ZR", 1)), (True, True))
with section("cut in GNEZDO: confirmed here"):
    i = card("10-01")["id"]; a.must("item.move", ids=[i], zoneId=zone("cut")); n0 = len(ev("gnezdo.cut")); g.part(P, "10-01_P1_2kos", 2, cut=1); looks(); same("one piece of two: not yet", (on("10-01", 1), st_("10-01", 1)), (False, "partlyCut")); g.part(P, "10-01_P1_2kos", 2, sent=2, cutting=True); looks(); same("it is being cut", st_("10-01", 1), "cutting")
    g.part(P, "10-01_P1_2kos", 2, cut=2); check("both cut: confirmed by itself", wait(lambda: on("10-01", 1), True)); same("by GNEZDO", part("10-01", 1)["by"], "GNEZDO"); check("cutting is not finished yet", "cut" not in card("10-01")["done"])
    g.part(P, "10-01-P02-1kos", 1, cut=1); g.part(P, "10-01_P3A_2kos", 2, cut=2); g.part(P, "10-01_P3B_2kos", 2, cut=2); check("the last part cut: cutting is done", wait(lambda: "cut" in card("10-01")["done"], True)); same("SOVA moves nothing", card("10-01")["zoneId"], zone("cut"))
    e = ev("gnezdo.cut"); check("the history says what and by whom; nobody can undo it", len(e) > n0 and e[-1][:2] == ["GNEZDO", "f"] and "10-01 (" in e[-1][2], e[-2:]); check("the AI access too", any(h.get("by") == "GNEZDO" or h.get("who") == "GNEZDO" for h in mcp(ai_key(a), "get_history", order=O)["events"]))
    n1 = one("SELECT count(*) FROM event"); looks(3); same("nothing new in GNEZDO: nothing new in the history", one("SELECT count(*) FROM event"), n1); d = card("10-02"); g.part(P, "10-02_1kos", 1, cut=1); looks(); check("sheet metal cut, the pipe still to be sawn: cutting is done, sawing not", "cut" in card("10-02")["done"] and "saw" not in card("10-02")["done"], card("10-02")["done"])
    check("SOVA only reads from GNEZDO", {c[0] for c in g.calls} == {"GET"}, {c[0] for c in g.calls})
with section("nesting"):
    g.part(P, "10-04_P1_2kos", 2, nested=1); looks(); check("one of two nested: not done", "nest" not in card("10-04")["done"]); g.part(P, "10-04_P1_2kos", 2, nested=2); check("all nested: nesting is done", wait(lambda: "nest" in card("10-04")["done"], True)); same("the history says so", ev("gnezdo.nest")[-1][2], "10-04")
    a.must("item.move", ids=[card("10-04")["id"]], zoneId=zone("nest")); looks(3); check("taken back to nesting by a person: it is not closed again", "nest" not in card("10-04")["done"])
with section("GNEZDO takes it back"):
    g.part(P, "10-01-P02-1kos", 1, sent=1); check("marked as not cut there: open again", wait(lambda: on("10-01", 2), False) is False); check("and so is cutting", "cut" not in card("10-01")["done"]); check("the history says so", "10-01 (2)" in ev("gnezdo.back")[-1][2], ev("gnezdo.back"))
    g.part(P, "10-01-P02-1kos", 1, cut=1); wait(lambda: on("10-01", 2), True); l = g.projects.pop(P); looks(3); same("the project is deleted there, or its old jobs: what was confirmed stays", (on("10-01", 1), on("10-01", 2), st_("10-01", 1)), (True, True, "missing")); g.projects[P] = l; looks()
with section("a person says otherwise"):
    p1 = part("10-01", 1)["id"]; a.must("parts.done", ids=[p1], done=False); looks(3); same("taken back by hand: it stays so, although GNEZDO says cut", (on("10-01", 1), st_("10-01", 1)), (False, "cut")); check("cutting is open again", "cut" not in card("10-01")["done"])
    a("POST", "/api/undo"); looks(); same("undone: confirmed again", on("10-01", 1), True); a.must("parts.done", ids=[p1], done=False); looks(2); g.part(P, "10-01_P1_2kos", 3, cut=3); check("one more cut in GNEZDO: confirmed", wait(lambda: on("10-01", 1), True))
    a.must("parts.done", ids=[p1], done=False); a.must("parts.done", ids=[p1], done=True); same("and confirmed by hand it is the person's", part("10-01", 1)["by"], "Admin"); g.part(P, "10-01_P1_2kos", 3, sent=3); looks(3); same("what a person confirmed, GNEZDO does not take back", on("10-01", 1), True); g.part(P, "10-01_P1_2kos", 3, cut=3)
with section("undo works on, while GNEZDO confirms"):
    c = lambda: card("10-05"); i = c()["id"]; g.part(P, "10-05", 1); [g.projects[P].remove(x) for x in list(g.projects[P]) if x["name"] == "10-05"]; a.must("item.move", ids=[i], zoneId=zone("cut")); was = c()
    g.part(P, "10-05_P1_1kos", 1, cut=1); g.part(P, "10-05_P2_1kos", 1, cut=1); wait(lambda: "cut" in c()["done"], True); r = a("POST", "/api/undo"); same("the move is undone, although the parts were cut meanwhile", (r[0], c()["zoneId"]), (204, None)); check("what GNEZDO confirmed stays", "cut" in c()["done"] and "nest" in c()["done"] and on("10-05", 1), c()["done"])
    p2 = part("10-05", 2)["id"]; a.must("parts.done", ids=[p2], done=False); a.must("part.kind", id=p2, kind="X"); wait(lambda: st_("10-05", 2), "cut"); g.part(P, "10-05_P2_1kos", 2, cut=2); wait(lambda: on("10-05", 2), True); r = a("POST", "/api/undo"); x = part("10-05", 2); same("the kind of a part, changed before GNEZDO confirmed it: undone, still confirmed", (r[0], x["kind"], x["done"]), (204, "L", True))
    u = User("Vodja"); a.must("item.move", ids=[i], zoneId=zone("cut")); u.must("item.move", ids=[i], zoneId=zone("bend")); check("what another person changed still cannot be undone over", is_code(a("POST", "/api/undo"), 400, "changedSince") or a("POST", "/api/undo")[0] >= 400)
with section("a part reported as unusable in DETEL"):
    d = Detel(); d.bad(1, "10-05", "N26-879 STROJ 1", pos="P1"); assert a("PUT", "/api/settings/detel", url=d.url, key=d.key)[0] == 200; check("the only piece is unusable: open again", wait(lambda: on("10-05", 1), False) is False); same("the warning knows its card", a.st["bad"][0]["item"], card("10-05")["id"])
    d.parts.clear(); a("PUT", "/api/settings/detel", url=d.url, key=d.key); check("cut again: confirmed", wait(lambda: on("10-05", 1), True))
with section("lost drawings"), sync_playwright() as pw:
    warn = lambda: {w["what"]: w for w in mcp(KEY, "list_warnings", limit=200)["warnings"]}; KEY = ai_key(a); drawing("20-01", [plate(1), plate(2)]); drawing("20-02", [plate(1, qty=4)]); drawing("20-03", [bar(1)]); drawing("20-04", [plate(1)]); k.order(2, "N26-0002", "DVIGALO", [k.line(ids[n], 1, "") for n in ("20-01", "20-02", "20-03", "20-04")]); a("POST", "/api/orders", kosId=2); looks()
    w = lambda what: [x for x in mcp(KEY, "list_warnings", limit=200)["warnings"] if x["what"] == what and x.get("order") == "N26-0002"]
    same("a new order nobody has imported yet: no warning", w("parts not in GNEZDO"), []); g.part("N26-2", "20-02_P1", 2, nested=2); g.part("N26-2", "20-04_P1", 1); looks(); same("some imported, nothing at the machine yet: no warning", (w("parts not in GNEZDO"), w("too few pieces in GNEZDO")), ([], []))
    g.part("N26-2", "20-02_P1", 2, sent=2); looks(); x = w("parts not in GNEZDO"); check("the first sheets are at the machine, and one drawing never got there: a warning with its number and positions", len(x) == 1 and x[0]["drawings"] == ["20-01"] and "pos. 1, pos. 2" in x[0]["detail"], x); x = w("too few pieces in GNEZDO"); check("two pieces instead of four", len(x) == 1 and "2 of 4" in x[0]["detail"], x)
    b = browser(pw); p = Person(b, "Admin"); p.rail("watch"); e = p.left.locator(".find", has_text=T["w.lost"].format(o="N26-0002")); e.first.wait_for(); check("the same on the screen", "20-01 (poz. 1, poz. 2)" in e.first.inner_text(), e.first.inner_text()); f = p.left.locator(".find", has_text=T["w.few"].format(o="N26-0002")); check("and too few", "2 od 4" in f.first.inner_text(), f.first.inner_text()); p.g.screenshot(path=f"{SHOTS}/lost.png")
    a.must("parts.done", ids=[y["id"] for y in full("20-01", "N26-0002")["parts"]], done=True); same("cut elsewhere and confirmed by hand: no warning", w("parts not in GNEZDO"), []); a("POST", "/api/undo"); l = g.projects.pop("N26-2"); looks(); same("nothing at the machine: no warning", w("parts not in GNEZDO"), []); a.must("item.move", ids=[card("20-01", "N26-0002")["id"]], zoneId=zone("cut")); x = w("parts not in GNEZDO"); check("a drawing at the laser, and GNEZDO has nothing of the order: asks for the name of the project", len(x) == 1 and "start with N26-0002" in x[0]["detail"], x)
    e = p.left.locator(".find", has_text=T["w.lost"].format(o="N26-0002")); e.filter(has_text="N26-0002?").first.wait_for(); check("on the screen too", True); g.projects["N26-2"] = l
    # the drawing and its parts
    p.g.goto(URL); p.g.locator("#top").wait_for()
    for dev, w_, h_, t_, z_ in (("pc", 1440, 900, 0, None), ("phone", 360, 740, 1, "large")):
        q = Person(b, "Admin", w_, h_, bool(t_), size=z_); q.item(O, card("10-05")["id"]) if dev == "pc" else None
        if dev == "phone": q.rail("orders"); q.left.get_by_label(T["searchOrders"]).fill("10-03ZR"); q.left.locator(".dwg").first.click()
        else: q.det.locator(".dwg").first.click()
        q.dlg.locator(".gz").first.wait_for(); y = q.dlg.inner_text(); check(f"{dev}: the window of a drawing says what GNEZDO knows", "Tabla: 21_1" in y and "GNEZDO, " in y, y[:600]); r = look(q.g); check(f"{dev}: nothing cut off or on top of each other", not any(r.values()), {m: v for m, v in r.items() if v}); q.g.screenshot(path=f"{SHOTS}/parts-{dev}.png"); check(f"{dev}: no error in the browser", not q.errors, q.errors[:3]); q.c.close()
    q = Person(b, "Admin"); q.settings("gnezdoConnection"); m = q.g.locator("main"); same("the settings: the address, and no key", (m.get_by_label(T["gnezdoAddress"]).input_value(), m.get_by_label(T["kosKeyL"], exact=True).input_value()), (g.url, "")); q.btn("kosTest").click(); check("test and save: says how many orders have a project", wait(lambda: q.toast() == T["gnezdoOk"].format(n=2, m=2), True), q.toast()); q.g.screenshot(path=f"{SHOTS}/settings.png")
    check("no error in the browser", not p.errors and not q.errors, (p.errors + q.errors)[:3]); b.close()
with section("KOS changes the order"):
    k.articles[ids["10-05"]]["lines"][0]["qty"] = 3.0; oid = next(o["id"] for o in a.st["orders"] if o["number"] == O); a("POST", f"/api/orders/{oid}/refresh"); looks(); same("three pieces now, one cut: open", (on("10-05", 1), st_("10-05", 1)), (False, "partlyCut")); g.part(P, "10-05_P1_1kos", 3, cut=3); check("all three cut: confirmed", wait(lambda: on("10-05", 1), True))
with section("GNEZDO is away, or answers wrong things"):
    n = one("SELECT count(*) FROM nested")
    for mode, code in ((500, "gnezdoAway"), ("html", "gnezdoNot"), ("odd", "gnezdoNot"), (401, "gnezdoKey")):
        g.mode = mode; same(f"{mode}: the reason", wait(lambda: a("GET", "/api/settings/gnezdo")[1]["problem"], code), code); same(f"{mode}: said among the warnings, what was known stays", (a.st["away"].get("gnezdo"), one("SELECT count(*) FROM nested"), on("10-05", 1)), (code, n, True))
    check("the AI access says it", any("GNEZDO" in x["detail"] for x in mcp(KEY, "list_warnings")["warnings"] if x["what"] == "another app cannot be read")); g.mode = None; same("it is back", wait(lambda: a.st["away"].get("gnezdo"), None), None)
    g.projects[P] += [{"name": "x"}, {"drawing": None, "position": 5, "qty": -3, "cut": 1e300, "jobs": "x"}, {"drawing": "10-04", "position": "P1", "qty": "a", "jobs": [{"sheets": 5}, 7]}]; looks(); check("half-empty rows do no harm", a.st["away"].get("gnezdo") is None and on("10-05", 1), a.st["away"])
with section("random work while GNEZDO confirms and takes back, then all of it undone"):
    r = random.Random(int(os.environ.get("SEED", "7"))); nos = [f"30-{n:02d}" for n in range(1, 7)]
    for n in nos: drawing(n, [plate(p_, qty=r.randint(1, 3)) for p_ in range(1, r.randint(2, 4))] + ([bar(9)] if r.random() < .4 else []))
    k.order(3, "N26-0003", "MEŠALNIK", [k.line(ids[n], 1, r.choice(["A", "B"])) for n in nos], ["A", "B"]); a("POST", "/api/orders", kosId=3); u = User("Vodja"); G3 = "N26-3 X"; Z = [z["id"] for z in a.st["zones"]]; own = lambda: [i for i in a.st["items"] if i["drawings"][0]["no"] in nos]; done = 0; codes = set()
    snap = lambda: sorted((i["id"], i["zoneId"], i["state"], tuple(i["route"]), i["location"], tuple((p_["id"], p_["kind"], p_["qty"]) for p_ in full(i["drawings"][0]["no"], "N26-0003")["parts"])) for i in own()); s0 = snap()
    for step in range(150 if os.environ.get("LONG") else 70):
        i = r.choice(own()); no = i["drawings"][0]["no"]; ps = full(no, "N26-0003")["parts"]; q = r.choice(ps); c_ = r.random()
        if c_ < .35: n = r.choice([0, 1, int(q["qty"]), int(q["qty"]) + 1]); g.part(G3, f"{no}_P{q['pos']}", int(q["qty"]), nested=int(q["qty"]), cut=n); r.random() < .7 and looks(1); continue
        x = (u.do("item.move", ids=[i["id"]], zoneId=r.choice(Z), confirm=r.random() < .5, all=True, location="R1") if c_ < .6 else u.do("parts.done", ids=[q["id"]], done=not q["done"]) if c_ < .8 else u.do("item.confirm", ids=[i["id"]], all=True) if c_ < .88 else u.do("part.kind", id=q["id"], kind=r.choice("LSX")) if c_ < .94 else u.do("item.start", ids=[i["id"]]))
        codes.add(x[0])
    check("nothing the server cannot do", codes <= {204, 400}, codes); looks(); n = 0; bad = []
    while n < 200:
        x = u("POST", "/api/undo"); n += 1
        if x[0] != 204: bad.append(x); break
        if n % 5 == 0: g.part(G3, f"{r.choice(nos)}_P1", 3, nested=3, cut=r.choice([0, 3]))   # it goes on meanwhile
    same(f"{n - 1} steps back, to the first one: none is refused", bad[0][1].get("code") if isinstance(bad[0][1], dict) else bad, "nothingToUndo"); same("every drawing and part is as it was", snap(), s0); looks(3); wrong = []
    for i in own():
        no = i["drawings"][0]["no"]; ps = full(no, "N26-0003")["parts"]
        for q in ps:
            z = q["gz"]
            if q["done"] != bool(z and z["cut"] >= z["need"] and z["status"] == "cut"): wrong.append((no, q["pos"], q["done"], z))
        want = all(q["done"] for q in ps if q["kind"] == "L")
        if ("cut" in i["done"]) != want: wrong.append((no, "cutting", i["done"], want))
    check("and exactly what GNEZDO says is cut is confirmed", not wrong, wrong[:4])
with section("disconnected"):
    same("disconnected", put(url="", key="")[0], 200); s = a.st; same("what was confirmed stays, what GNEZDO said is gone", (on("10-05", 1), card("10-05")["drawings"][0]["gz"], one("SELECT count(*) FROM nested")), (True, None, "0")); n = len(g.calls); time.sleep(1.2); same("and nothing is asked any more", len(g.calls), n); check("nor does SOVA warn", not s["away"])
lg = open(os.environ["SOVA_LOG"]).read(); check("the server had no trouble of its own", "could not be kept" not in lg and "Unhandled" not in lg and g.key not in lg, [l for l in lg.splitlines() if "could not" in l or "Unhandled" in l][:4])
finish()
