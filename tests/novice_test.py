"""Unintended use: somebody who has never seen SOVA, or is in a hurry, or presses the wrong thing. The rule for each check is the same: nothing is lost or half done,
SOVA says in plain Slovenian what is wrong, and there is a way on. NOTE: behavior that is no fault but that a person should judge."""
import struct, zlib
from screen import *
k = Kos()
RAW = re.compile(r"\be\.[a-z]\w+|undefined|\bnull\b|\bNaN\b|Exception|[a-z]+Error|\bbadRequest\b|\{\w+\}")   # what must never be read on the screen
def sane(p, what): x = p.g.locator("body").inner_text(); m = RAW.search(x); check(f"{what}: nothing technical is shown", not m, x[max(0, m.start() - 60):m.end() + 60] if m else ""); return x
def facts():
    """the floor without the times: two of them are the same when nothing changed"""
    s = User("Dispečer").st; return json.dumps({"items": [{x: i[x] for x in ("id", "zoneId", "route", "state", "location")} | {"done": sorted(i["done"]), "d": [(d["d"], d["n"], d["ok"]) for d in i["drawings"]]} for i in s["items"]], "people": s["people"], "zones": s["zones"], "orders": [{x: o.get(x) for x in ("id", "priority", "delivery", "due")} for o in s["orders"]]}, sort_keys=True, ensure_ascii=False)
def unchanged(what, was): now = facts(); return check(f"{what}: nothing changed", now == was, next((f"{x} | {y}" for x, y in zip(was.split("}, {"), now.split("}, {")) if x != y), ""))
with sync_playwright() as pw:
    b = browser(pw)
    with section("signing in for the first time"):
        p = Person(b, signin=False); g = p.g; n, w = g.get_by_label(T["name"], exact=True), g.get_by_label(T["password"], exact=True)
        for name, pas, what in (("", "", "an empty name"), ("admin@podjetje.si", "x", "an e-mail address"), ("Admni", "", "a mistyped name"), ("'; DROP TABLE app_user;--", "", "code instead of a name"), ("A" * 300, "x" * 3000, "far too long"), ("😀", "", "a smiley")):
            n.fill(name); w.fill(pas); p.btn("signIn").click(); g.wait_for_timeout(900); check(f"{what}: still at the sign-in, and it can be tried again", p.btn("signIn").is_visible() and p.btn("signIn").is_enabled()); sane(p, what)
            if name: check(f"{what}: it says so", g.get_by_role("alert").count() == 1 and len(g.get_by_role("alert").inner_text()) > 10)
        n.fill("  admin "); w.fill(""); w.press("Enter"); g.locator("#top").wait_for(); check("a name in small letters with spaces, and the Enter key, are fine", True)
    with section("SOVA is still empty"):
        for t_ in ("flow", "tree", "floor"): p.tab(t_); g.wait_for_timeout(200); x = g.locator("#main").inner_text().strip(); check(f"empty {T[t_]}: it says something", len(x) > 8, x); sane(p, f"empty {T[t_]}")
        check("with no orders it says what to do first", T["connectKos"] in p.left.inner_text(), p.left.inner_text()[:300]); p.btn("scan").click(); g.wait_for_timeout(500); g.locator("#scan").get_by_label(T["typeNo"]).fill("1606-10-01"); g.wait_for_timeout(400); sane(p, "scanning with an empty floor"); p.btn("close", g.locator("#scan header")).click()
        check("nothing to undo: the button is off", p.btn("undo").is_disabled())
        p.menu("settings"); l = g.locator(f'nav[aria-label="{T["settings"]}"] button')
        for i in range(l.count()): l.nth(i).click(); g.wait_for_timeout(250); sane(p, f"settings, page {i + 1}, nothing set")
        p.settings("kosConnection")
        for url, what in (("kos", "a word"), ("http://127.0.0.1:9", "an address where nothing answers"), (URL, "the address of SOVA itself"), ("\\\\streznik\\kos", "a Windows path"), ("ftp://x", "a wrong protocol")): g.get_by_label(T["kosAddress"]).fill(url); g.get_by_label(T["kosKeyL"]).fill("geslo"); g.get_by_role("button", name="Preveri in shrani").click(); g.wait_for_timeout(1500); x = sane(p, f"KOS address: {what}"); check(f"KOS address: {what}: refused with a reason", "Povezano." not in x and one("SELECT count(*) FROM setting WHERE key LIKE 'kos.%'") == "0", x[-300:])
        check("no error in the browser", not p.errors, p.errors[:3]); p.c.close()
    W = World(long=False); a = W.a; st = a.st
    with section("pressing twice, and pressing much too fast"):
        p = Person(b, "Dispečer"); g = p.g; machine(W.kos, id=3, number="N26-0003", each=3, seed=9, name="STROJ TRI"); W.kos.delay = .4
        p.left.get_by_role("button", name=T["addOrder"], exact=False).click(); p.dlg.get_by_label(T["kosFind"]).fill("N26-0003"); g.wait_for_timeout(1000); p.btn("add", p.dlg).dblclick(); expect(p.dlg.get_by_text(T["kosHere"])).to_be_visible(timeout=20000); same("Dodaj pressed twice: the order is there once", one("SELECT count(*) FROM ord WHERE number = 'N26-0003' AND NOT archived"), "1"); W.kos.delay = 0; p.closeall()
        p.rail("people"); g.get_by_label(T["newPerson"]).fill("Dvojni"); p.btn("add").dblclick(); g.wait_for_timeout(700); same("a person added with a double click is there once", one("SELECT count(*) FROM person WHERE name = 'Dvojni'"), "1")
        g.get_by_label(T["newPerson"]).fill("Hitri"); g.evaluate("() => { const f = document.querySelector('#left form'); for (let i = 0; i < 5; i++) f.requestSubmit(); }"); g.wait_for_timeout(700); same("and one sent five times in one moment", one("SELECT count(*) FROM person WHERE name = 'Hitri'"), "1")
        p.rail("orders"); ids = [i["id"] for i in a.st["items"] if i["ordId"] == W.oid][3:4]; a.must("item.move", ids=ids, zoneId=W.z["Varjenje 1"]); p.out(); p.into("Varjenje 1"); z = g.locator("#zone"); c = z.locator(".rw .btn").first; c.dblclick(); g.wait_for_timeout(700); i = next(x for x in a.st["items"] if x["id"] == ids[0]); sane(p, "Začni pressed twice")
        if "weld" in i["done"]: note("a double click on Začni also presses Potrdi, which takes its place: the drawing is started and confirmed at once", "zone Varjenje 1; can be undone")
        [User("Dispečer").must("person.add", name=f"Odveč {n}") for n in range(4)]; g.wait_for_timeout(500); g.evaluate("() => { const b = document.querySelector('#top .und'); for (let i = 0; i < 4; i++) b.click(); }"); g.wait_for_timeout(900); sane(p, "undo pressed four times"); same("undo pressed four times takes back four acts, not more", (one("SELECT count(*) FROM person WHERE name LIKE 'Odveč%'"), one("SELECT count(*) FROM person WHERE name = 'Dvojni'")), ("0", "1")); p.out()
    with section("every button that would do harm asks first, or can be undone"):
        for what, go in (("an order", lambda: (p.rail("orders"), p.left.locator(".oh .more").nth(1).click(), p.btn("archive", p.dlg).click())), ("a person", lambda: (p.rail("people"), p.left.get_by_role("button", name="Dvojni").first.click(), p.btn("removePerson", p.dlg).click()))): was = facts(); go(); expect(p.btn("cancel", p.dlg)).to_be_visible(); p.btn("cancel", p.dlg).click(); g.wait_for_timeout(200); unchanged(f"removing {what} and then Prekliči", was); p.closeall()
        a.must("zone.add", kind="weld", name="Odvečna", hallId=st["halls"][0]["id"]); p.btn("editHall").click(); was = facts(); g.locator("#hall").get_by_role("button", name=X("deleteZone", z="Odvečna")).click(); g.wait_for_timeout(500); gone = not any(z["name"] == "Odvečna" for z in a.st["zones"]); p.btn("undo").click(); g.wait_for_timeout(500); check("a zone deleted by mistake comes back with Razveljavi", facts() == was if gone else True)
        g.locator("#hall").get_by_role("button", name=X("deleteZone", z="Laser")).click(); g.wait_for_timeout(500); check("a zone with drawings in it cannot be deleted, and it says why", any(z["name"] == "Laser" for z in a.st["zones"]) and "Laser" in p.toast(), p.toast()); p.btn("doneEditing").click()
    with section("the wrong order of steps: every zone, every answer"):
        # one drawing that nobody started, one half done, one in storage; sent to each zone. First every question is cancelled, then each way through is taken
        S = {x["id"]: x for x in a.st["zones"]}; mine = [i for i in a.st["items"] if i["ordId"] == W.oid]; kinds = {}
        for z in S.values(): kinds.setdefault(z["kind"], z)
        D = User("Dispečer")
        for who, i in (("not started", next(i for i in mine if not i["zoneId"])), ("in work at the laser", next(i for i in mine if i["zoneId"] == W.z["Laser"])), ("in storage", next(i for i in mine if i["zoneId"] and S[i["zoneId"]]["kind"] == "store"))):
            no = i["drawings"][0]["no"]; asked = 0
            def card():
                p.closeall(); p.item("N26-0668", i["id"])
                t_ = p.det.get_by_label(X("tick", d=no)); t_.check() if t_.count() else None
            for kind, z in kinds.items():
                if z["id"] == i["zoneId"]: continue
                was = facts(); card(); p.det.locator(".send select").select_option(value=str(z["id"])); g.wait_for_timeout(150)
                if p.dlg.count(): asked += 1; p.answer(cancel=True); g.wait_for_timeout(150); unchanged(f"{who} → {z['name']}, Prekliči at the first question", was)
                else: g.wait_for_timeout(200); D("POST", "/api/undo"); unchanged(f"{who} → {z['name']} without a question, undone", was); g.wait_for_timeout(200)
                for way in ("first", "last"):
                    card(); p.det.locator(".send select").select_option(value=str(z["id"])); l = []
                    for _ in range(9):
                        g.wait_for_timeout(130)
                        if not p.dlg.count(): break
                        bs = p.dlg.locator(".row .btn"); l.append(p.dlg.locator("h2").inner_text()); c = bs.nth(0 if way == "first" else max(0, bs.count() - 2)); c.click()
                    g.wait_for_timeout(200); now = next(x for x in D.st["items"] if x["id"] == i["id"]); check(f"{who} → {z['name']}, always the {way} answer: it gets there or SOVA says why not", now["zoneId"] == z["id"] or T["decided"] in p.toast() or bool(p.toast()), (l, now["zoneId"], p.toast()))
                    r = one(f"SELECT count(*) FROM item WHERE NOT (SELECT coalesce(bool_and(route @> ARRAY[k]), true) FROM jsonb_object_keys(done) k)"); same(f"{who} → {z['name']} ({way}): nothing is done that is not on the way", r, "0")
                    for _ in range(3):
                        if facts() == was: break
                        D("POST", "/api/undo")
                    unchanged(f"{who} → {z['name']} ({way}), undone", was)
            check(f"{who}: SOVA asked at least once on the way", asked > 0, asked)
        sane(p, "after all of these")
    with section("dragging things where they do not belong"):
        p.closeall(); p.out(); p.det.count() and p.btn("close", p.det).click(); c = g.locator("#hall .card").first; home = g.locator("#hall .zone").filter(has=g.locator(".card")).first
        for what, to in (("on the top bar", (700, 12)), ("on the rail", (20, 400)), ("out of the window", (1439, 859)), ("back into its own zone", None)): was = facts(); p.drag(c, home if to is None else to); g.wait_for_timeout(250); p.answer(cancel=True); unchanged(f"a card dropped {what}", was); g.mouse.up(); check(f"a card dropped {what}: nothing hangs on the mouse", g.locator(".ghost").count() == 0)
        was = facts(); p.drag(c, p.zone("Varjenje 2") if p.zone("Varjenje 2").count() else p.zone("Predmontaža"), drop=False); g.keyboard.press("Escape"); g.wait_for_timeout(120); hang = g.locator(".ghost").count(); g.mouse.up(); g.wait_for_timeout(250); q = p.answer(cancel=True)
        check("Esc cancels a drag: nothing hangs on the mouse and nothing is moved", hang == 0 and facts() == was and not q, (hang, q))
        r = c.bounding_box(); was = facts(); g.mouse.move(r["x"] + 20, r["y"] + 10); g.mouse.down(button="right"); g.mouse.move(700, 400, steps=4); g.mouse.up(button="right"); g.keyboard.press("Escape"); g.wait_for_timeout(150); p.answer(cancel=True); unchanged("a card pulled with the right button", was)
        p.rail("people"); w = p.left.locator(".who").first; was = facts(); p.drag(w, g.locator("#hall .card").first); g.wait_for_timeout(300); p.answer(cancel=True); sane(p, "a person dropped on a card"); p.rail("orders"); p.closeall()
    with section("what people type into fields"):
        p.closeall(); BAD = [("", "nothing"), ("   ", "spaces"), ("Ž" * 500, "500 letters"), ("<b>x</b>", "HTML"), ("Žan 😀", "a smiley"), ("a\tb", "a tab"), ("-1", "a minus")]
        for v, what in BAD:
            p.rail("people"); f = g.get_by_label(T["newPerson"]); f.fill(v); p.btn("add").click(); g.wait_for_timeout(250); sane(p, f"a person's name: {what}"); n = one("SELECT coalesce(max(length(name)), 0) FROM person WHERE name = '' OR length(name) > 60"); same(f"a person's name: {what}: no empty and no endless name is kept", n, "0"); f.fill("")
        p.left.locator(".who").first.click(); d = p.dlg; d.locator("select").select_option("vacation"); d.locator('input[type="date"]').nth(0).fill("2026-12-30"); d.locator('input[type="date"]').nth(1).fill("2026-12-01"); p.btn("save", d).click(); g.wait_for_timeout(400); check("a vacation that ends before it begins is not saved", one("SELECT count(*) FROM person WHERE abs_to < abs_from") == "0" and p.dlg.count() == 1, p.toast()); sane(p, "a vacation that ends before it begins"); p.closeall()
        p.out(); p.into("Laser"); g.get_by_role("button", name=re.compile("^" + T["zoneState"])).click(); f = p.dlg.locator('input[type="number"]')
        for v in ("0", "-5", "1.5", "99999999", "1e3"):
            f.fill(v); p.btn("save", p.dlg).click(); g.wait_for_timeout(300); c = one(f"SELECT coalesce(capacity::text, '') FROM zone WHERE id = {W.z['Laser']}"); check(f"room for »{v}« drawings: refused, or a sensible number", c == "" or 1 <= int(c) <= 9999, c)
            if not p.dlg.count(): g.get_by_role("button", name=re.compile("^" + T["zoneState"])).click(); f = p.dlg.locator('input[type="number"]')
        p.closeall(); p.out()
        for v in (".*", "[", "\\", "%", "_", "'", "1606/10/01", "1606 10 01", "  1606-10-01  ", "160610", "ž" * 200, "😀"): p.rail("orders"); p.left.get_by_label(T["searchOrders"]).fill(v); g.wait_for_timeout(80); x = sane(p, f"searching »{v[:12]}«"); check(f"searching »{v[:12]}«", (p.left.locator(".dwg").count() > 0) if "16" in v else (T["noMatch"] in x or p.left.locator(".ord, .dwg").count() > 0))
        p.left.get_by_label(T["searchOrders"]).fill("")
    with section("windows: every one can be left in three ways, and nothing is kept that was not saved"):
        p.closeall(); p.out()
        for what, go in (("a person", lambda: (p.rail("people"), p.left.locator(".who").first.click())), ("an order", lambda: (p.rail("orders"), p.left.locator(".oh .more").nth(1).click())), ("a new order", lambda: (p.rail("orders"), p.left.get_by_role("button", name=T["addOrder"], exact=False).click())), ("a drawing", lambda: (p.rail("orders"), p.left.get_by_label(T["searchOrders"]).fill("1606-10-01"), p.left.locator(".dwg").first.click()))):
            for way, out in (("Esc", lambda: g.keyboard.press("Escape")), ("the ✕", lambda: p.dlg.locator(".x").click()), ("a press beside it", lambda: g.mouse.click(8, 450))):
                go(); p.dlg.wait_for(); g.wait_for_timeout(150); out(); g.wait_for_timeout(200); check(f"{what}: closed with {way}", p.dlg.count() == 0); p.closeall()
        was = facts(); p.rail("people"); p.left.locator(".who").first.click(); p.dlg.get_by_label(T["name"], exact=True).fill("Pomotoma"); g.keyboard.press("Escape"); g.wait_for_timeout(200); unchanged("a name changed and the window closed without Shrani", was); check("and the old name is there when it is opened again", (p.left.locator(".who").first.click(), p.dlg.get_by_label(T["name"], exact=True).input_value())[1] != "Pomotoma")
        for n in range(30): g.keyboard.press("Tab")
        check("the Tab key stays inside the open window", g.evaluate("!document.activeElement || document.activeElement === document.body || !!document.activeElement.closest('dialog')")); p.closeall()
    with section("the browser: Back, reload, two windows"):
        p.closeall(); p.rail("orders"); p.left.get_by_label(T["searchOrders"]).fill("1606-10-01"); p.left.locator(".dwg").first.click(); p.dlg.wait_for(); g.reload(); g.locator("#top").wait_for(); check("reloaded with a window open: SOVA is there, still signed in", g.locator("#hall, #site").count() == 1); sane(p, "after a reload")
        p.file("Hopper body", "1606-10-01", "Plosca.dxf"); g.go_back(); g.wait_for_timeout(800)
        check("Back from an open drawing stays in SOVA", g.locator("#top").count() == 1); g.goto(URL); g.locator("#top").wait_for()
        q = Person(b, "Dispečer"); q.rail("orders"); q.left.locator(".oh .more", has_text="…").last.click(); q.dlg.wait_for(); oid = one("SELECT id FROM ord WHERE number = 'N26-0003'"); title = q.dlg.locator("h2").inner_text(); a.must("order.archive", id=int(oid)); q.g.wait_for_timeout(700); sane(q, "an order taken off the floor while its window is open elsewhere"); q.closeall(); check("the other window goes on", q.g.locator("#top").count() == 1 and not q.errors, q.errors[:2]); a("POST", "/api/undo")
        # between a question and its answer somebody else moves the drawing
        i = next(x for x in a.st["items"] if x["zoneId"] == W.z["Laser"] and x["ordId"] == W.oid); q.closeall(); q.out(); q.zone("Laser").locator(".card").first.click(); q.det.locator(".send select").select_option(label="Končna montaža"); q.dlg.wait_for(); a.must("item.move", ids=[i["id"]], zoneId=W.z["Predmontaža"]); q.answer(T["asmHere"], T["moveAll"]); q.g.wait_for_timeout(400); sane(q, "somebody else moved it between the question and the answer"); same("the drawing is in one place", one(f"SELECT count(*) FROM item WHERE id = {i['id']} AND zone_id IS NOT NULL"), "1"); q.closeall()
        # signed out by the admin in the middle of the work
        uid = next(x["id"] for x in a("GET", "/api/users")[1] if x["name"] == "Dispečer"); a("PUT", f"/api/users/{uid}", role="viewer"); a("PUT", f"/api/users/{uid}", role="sova"); q.rail("people") if q.g.locator("#rail").count() else None; q.g.wait_for_timeout(400)
        if q.g.locator("#rail").count(): q.g.get_by_label(T["newPerson"]).fill("Izgubljeni"); q.btn("add").click()
        expect(q.btn("signIn")).to_be_visible(timeout=10000); check("signed out by the admin: SOVA goes to the sign-in instead of failing silently", True); q.signin("Dispečer"); check("and after signing in the work goes on", q.g.locator("#top").count() == 1); q.c.close(); p.c.close()
    with section("the network is gone"):
        p = Person(b, "Dispečer"); g = p.g; was = facts(); p.rail("people"); p.c.set_offline(True); g.get_by_label(T["newPerson"]).fill("Brez mreže"); p.btn("add").click(); g.wait_for_timeout(1500); x = sane(p, "without a network"); check("pressed without a network: it says so", T["offline"][:20] in x or bool(p.toast()), x[-300:]); same("what was typed is still in the field", g.get_by_label(T["newPerson"]).input_value(), "Brez mreže"); p.c.set_offline(False); g.wait_for_timeout(4500); unchanged("when the network is back, nothing is done late behind the back", was); check("the band is gone", not g.locator(".band").count()); p.btn("add").click(); g.wait_for_timeout(600); same("and pressing again works", one("SELECT count(*) FROM person WHERE name = 'Brez mreže'"), "1"); p.c.close()
    with section("the drawing: wrong presses with every tool"):
        p = Person(b, "Dispečer"); g = p.g; p.file("Hopper body", "1606-10-01", "Plosca.dxf"); v = Sheet(p); EMPTY = (300, 60)
        for t_ in ("dim", "lin", "round", "arc", "ang", "aid", "note", "scale", "del"):
            v.tool(f"t.{t_}"); x0 = v.labels(); v.click(*EMPTY); v.click(*EMPTY); g.wait_for_timeout(100); sane(p, f"{T['t.' + t_]}: two presses on empty paper"); check(f"{T['t.' + t_]}: two presses on empty paper make no mark", v.labels() == x0 and not v.d.locator(".mk.aid line").count(), v.labels())
            for _ in range(4): g.keyboard.press("Escape")
            check(f"{T['t.' + t_]}: Esc leads out of the tool", v.d.locator("nav").get_by_role("button", name=T["t.hand"], exact=True).get_attribute("aria-pressed") == "true")
        v.tool("t.round"); v.click(130, 160, 0, 2); check("Ø on a straight line: it says what to choose", v.says() == T["m.round"], v.says()); v.tool("t.ang"); v.click(130, 160, 0, 2); v.click(130, 240, 0, 2); check("the angle of two parallel lines: 0°, said in words", v.says() == T["m.parallel"], v.says())
        v.tool("t.dim"); v.click(45, 160, 2, 2); v.click(45, 160, 2, 2); check("the same point twice: 0 mm, said in words, no mark", v.says() == T["m.zero"] and not v.labels(), (v.says(), v.labels())); v.click(45, 160, 2, 2); v.tool("t.ang"); check("a tool changed after the first point: the point is forgotten", not v.labels())
        v.tool("t.scale"); v.click(45, 160, 2, 2); v.click(215, 160, -2, 2); f = v.d.get_by_label(T["realSize"])
        for x in ("", "0", "-5", "abc", "1e999"): f.fill(x) if x != "abc" else f.press_sequentially("abc"); c = v.d.locator(".ask").get_by_role("button", name=T["ok"], exact=True); c.click() if c.is_enabled() else None; g.wait_for_timeout(100); check(f"a real size of »{x}« is not taken", v.d.locator(".ask").count() == 1 or "1:5" in v.d.locator(".sc").inner_text(), v.d.locator(".sc").inner_text()); f = v.d.get_by_label(T["realSize"])
        for _ in range(4): g.keyboard.press("Escape")
        for _ in range(3): g.keyboard.press("Control+z"); g.keyboard.press("Delete")
        sane(p, "undo and delete with nothing there"); [g.mouse.wheel(0, 900) for _ in range(12)]; g.wait_for_timeout(200); [g.mouse.wheel(0, -900) for _ in range(40)]; g.wait_for_timeout(300); sane(p, "zoomed out and in as far as it goes"); v.fit(); v.tool("t.dim"); v.click(45, 160, 3, 3); v.click(215, 160, -3, 3); same("and after that it still measures right", v.labels(), ["850"])
        g.locator(".tab.on .tx").click(); g.wait_for_timeout(400); check("closing with a mark that is not saved: it asks", v.d.locator(".ask").count() == 1); g.keyboard.press("Escape"); g.wait_for_timeout(150); same("changed my mind: the mark is still there", v.labels(), ["850"]); p.asked.clear(); g.reload(); g.wait_for_timeout(500); check("reloading with an unsaved mark: the browser warns", "beforeunload" in p.asked, p.asked); g.locator("#top").wait_for()
        check("no error in the browser", not p.errors, p.errors[:3]); p.c.close()
    with section("the camera: wrong pictures"):
        p = Person(b, "Dispečer", 390, 844, touch=True); g = p.g; g.evaluate("() => { delete Navigator.prototype.mediaDevices; }"); p.btn("scan").tap(); g.wait_for_timeout(500); f = g.locator("#scan input[type=file]").first; png = lambda w, h, c=b"\xff": b"\x89PNG\r\n\x1a\n" + b"".join(struct.pack(">I", len(d)) + n + d + struct.pack(">I", zlib.crc32(n + d)) for n, d in ((b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)), (b"IDAT", zlib.compress((b"\0" + c * w) * h, 1)), (b"IEND", b"")))
        for name, mime, data, what in (("racun.pdf", "application/pdf", b"%PDF-1.4 x", "a PDF"), ("x.png", "image/png", b"ni slika", "a broken picture"), ("prazna.png", "image/png", b"", "an empty file"), ("bela.png", "image/png", png(640, 480), "white paper"), ("drobna.png", "image/png", png(1, 1), "a picture of one point"), ("velika.png", "image/png", png(9000, 7000, b"\x80"), "a picture of 63 megapixels")):
            if not f.count(): f = g.locator("input[type=file]").first
            f.set_input_files({"name": name, "mimeType": mime, "buffer": data}); g.wait_for_timeout(2500); x = sane(p, f"the camera gets {what}"); check(f"the camera gets {what}: SOVA is alive and a number can still be typed", g.locator("#scan").count() == 1 and g.locator("#scan").get_by_label(T["typeNo"]).count() + p.btn("otherPhoto").count() + p.btn("noNumber").count() > 0); f = g.locator("#scan input[type=file]").first
        g.screenshot(path=f"{SHOTS}/camera.png"); check("no error in the browser", not p.errors, p.errors[:3]); p.c.close()
    with section("a stranger's day: whatever has a name is pressed once, in order, without knowing why"):
        p = Person(b, "Ogled"); g = p.g; was = facts(); seen_ = 0
        for t_ in ("floor", "flow", "tree"):
            p.tab(t_); l = g.locator("#main button:visible"); n = l.count()
            for i in range(min(n, 45)):
                try: l.nth(i).click(timeout=700); seen_ += 1
                except Error: pass
                p.closeall(); g.locator("#zone").count() and p.btn("levelUp").count() and p.btn("levelUp").click()
                if not g.locator("#main").count(): p.tab(t_)
        unchanged(f"who may only look pressed {seen_} buttons", was); sane(p, "after that"); check("no error in the browser", not p.errors, p.errors[:3]); p.c.close()
    b.close()
finish()
