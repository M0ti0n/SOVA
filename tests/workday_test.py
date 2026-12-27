"""Intended use, as one story: an order goes from KOS to dispatch. Four people have SOVA open at once: the admin in the office (PC), the dispatcher (PC), the foreman
(tablet, fingers) and the screen in the hall (only looks). After each part of the day the same facts are read in four places: the screens, the server, the database
and the AI access. What is asked of SOVA here is what NAVODILA.md promises."""
from screen import *
k = Kos(); hopper(k); folder(); dt = Detel(); ORD = "N26-0668"
with sync_playwright() as pw:
    b = browser(pw)
    with section("06:30 the admin prepares SOVA"):
        A = Person(b, "Admin"); g = A.g; A.settings("administration")
        for n, r in (("Dispečer", "sova"), ("Delovodja", "sova"), ("Zaslon", "viewer")): g.get_by_label(T["newUserName"]).fill(n); g.get_by_label(T["newUserRights"]).select_option(r); A.btn("add").click(); g.get_by_role("cell", name=n).or_(g.get_by_text(n, exact=True)).first.wait_for()
        same("three users are added", [r[0] for r in sql("SELECT role FROM app_user ORDER BY id")], ["admin", "sova", "sova", "viewer"])
        A.settings("kosConnection"); g.get_by_label("Naslov KOS").fill(k.url); g.get_by_label("Ključ").fill(k.key); g.get_by_role("button", name="Preveri in shrani").click(); expect(g.get_by_text("Povezano.", exact=False)).to_be_visible(); check("KOS is connected", True)
        A.settings("detelConnection"); g.get_by_label(T["detelAddress"]).fill(dt.url); g.get_by_label("Ključ").fill(dt.key); g.get_by_role("button", name="Preveri in shrani").click(); expect(g.get_by_text(X("detelOk", n=0))).to_be_visible(); check("DETEL is connected", True)
        A.settings("drawingsFolder"); g.get_by_label(T["drawingsPathL"]).fill(DIR); A.btn("save").or_(g.get_by_role("button", name="Preveri in shrani")).first.click(); expect(g.get_by_text(T["drawingsOk"].split("{")[0], exact=False)).to_be_visible(); check("the orders folder is set", True)
        key = ai_key(User("Admin"))
    D, F, V = Person(b, "Dispečer"), Person(b, "Delovodja", 1180, 820, touch=True), Person(b, "Zaslon", 1920, 1080); u = User("Dispečer")
    STAGES = {x["key"]: x["name"] for x in u.st["stages"]}; item = lambda no: next(i for i in u.st["items"] if any(d["no"] == no for d in i["drawings"])); zname = lambda i: next((z["name"] for z in u.st["zones"] if z["id"] == i["zoneId"]), None)
    def agree(when, no):
        """one drawing, seen in four places"""
        i = item(no); z = zname(i); d = i["drawings"][0]; db = sql(f"SELECT coalesce(z.name, ''), i.state FROM item i LEFT JOIN zone z ON z.id = i.zone_id WHERE i.id = {i['id']}")[0]; m = mcp(key, "get_drawing", drawing_no=no); mt = json.dumps(m, ensure_ascii=False)
        check(f"{when}: {no} is in the same place for the server, the database and the AI", db[0] == (z or "") and (z is None or z in mt), (z, db, mt[:300]))
        for w in (D, V):
            w.tab("floor"); w.rail("orders"); f = w.left.get_by_label(T["searchOrders"]); f.fill(no); e = w.left.locator(".dwg", has_text=no).first; ok_ = False
            for _ in range(20):
                ok_ = (z or T["notStarted"]) in e.inner_text()
                if ok_: break
                w.g.wait_for_timeout(100)
            check(f"{when}: {no}, the same for {w.name} on the screen, without a reload", ok_, (z, e.inner_text())); f.fill("")
    with section("07:00 people and the order"):
        D.rail("people")
        for n in ("Laserist", "Krivilec", "Varilec 1", "Varilec 2", "Monter"): D.g.get_by_label(T["newPerson"]).fill(n); D.btn("add").click(); expect(D.left.get_by_role("button", name=n)).to_be_visible()
        for n, z in (("Laserist", "Laser"), ("Varilec 1", "Varjenje 1")): D.drag(D.left.get_by_role("button", name=n, exact=True), D.zone(z)); expect(D.zone(z).get_by_role("button", name=n)).to_be_visible()
        expect(V.zone("Laser").get_by_role("button", name="Laserist")).to_be_visible(); check("people dragged to their zones are there on the hall screen too", True)
        D.left.get_by_role("button", name="Varilec 2", exact=True).click(); D.dlg.get_by_label(T["absence"]).select_option("vacation"); D.btn("save", D.dlg).click(); expect(D.dlg).to_have_count(0); check("who is on vacation is marked", "Varilec 2" in D.left.inner_text() and D.left.locator(".who.away").count() == 1)
        D.rail("orders"); D.left.get_by_role("button", name=T["addOrder"], exact=False).click(); D.dlg.get_by_label(T["kosFind"]).fill("hopper 0668"); D.btn("add", D.dlg).click(); expect(D.dlg.get_by_text(T["kosHere"])).to_be_visible(); D.closeall(); expect(V.left.get_by_text(ORD)).to_be_visible(); check("the order from KOS is on every screen", True)
        want = {no: ("cut" in r, "saw" in r) for no, r in {"1606-10-01": ["cut", "saw"], "1606-10-02": ["cut"], "1606-10-03": ["saw"], "1606-10-04": ["cut"], "1606-20-01": ["cut"]}.items()}; got = {no: ("cut" in item(no)["route"], "saw" in item(no)["route"]) for no in want}
        same("plates are sent to the cutting and bars to the saw, by the BOM", got, want); one_ = item("1606-20-01")["route"]; check("a drawing of a single piece that belongs to no other skips tacking and welding", "pre" not in one_ and "weld" not in one_, one_)
        D.left.get_by_role("button", name=X("orderSettings", o=ORD)).click(); D.dlg.get_by_label(T["priority"]).select_option("5"); expect(D.left.locator(".pr").first).to_contain_text("5"); D.closeall(); same("the priority is kept", one("SELECT priority FROM ord"), "5")
    ALL = [d for d in sample.DRAWINGS if d.startswith("1606")]
    with section("07:30 nesting and cutting"):
        D.left.locator(".oh .on").first.click(); D.card(D.left.locator(".card", has_text="Hopper body")); D.det.get_by_role("button", name="→", exact=False).first.click(); D.answer(); agree("after nesting began", "1606-10-01"); agree("after nesting began", "1606-10-03")
        ids = [i["id"] for i in u.st["items"] if "cut" in i["route"]]; D.tab("floor"); F.out(); expect(F.zone("Gnezdenje").locator(".card").first).to_be_visible()
        F.zone("Gnezdenje").locator(".card").first.tap(); F.det.locator(".send select").select_option(label="Laser"); F.answer(); expect(F.zone("Laser").locator(".card").first).to_be_visible(); agree("after the foreman sent it to the laser", "1606-10-01"); same("what is cut was nested: that stage is finished by itself", "nest" in item("1606-10-01")["done"], True)
        F.into("Laser"); z = F.g.locator("#zone"); z.get_by_role("button", name=re.compile("^Začni")).first.tap(); F.g.wait_for_timeout(400); same("started: its state is work", item("1606-10-01")["state"], "work")
        # an operator at the laser reports a part he cannot use
        dt.bad(7, "1606-10-01", n=2); t0 = time.time(); D.rail("watch"); e = D.left.locator(".find", has_text="1606-10-01").filter(has_text="Zvito od toplote"); e.first.wait_for(timeout=45000); check("a part reported as unusable in DETEL is among the warnings within 40 seconds", time.time() - t0 < 40, time.time() - t0); check("it says how many, which plate, where, who", all(x in e.first.inner_text() for x in ("2", "S235", "21_1", "Laser", "Operater 1")), e.first.inner_text())
        check("the AI sees it as well", "Zvito od toplote" in json.dumps(mcp(key, "list_warnings"), ensure_ascii=False))
        dt.parts.clear(); D.g.wait_for_timeout(100); e.first.wait_for(state="hidden", timeout=45000); check("once it is cut again, the warning is gone by itself", True); D.rail("orders")
        z.get_by_role("button", name=re.compile("^Potrdi")).first.tap(); F.answer(T["confirmAll"]); F.g.wait_for_timeout(400); i = item("1606-10-01"); check("confirmed cutting: its plates are cut, its bars are not", "cut" in i["done"] and not i["drawings"][0]["ok"] and 0 < i["drawings"][0]["d"] < i["drawings"][0]["n"], i)
    with section("09:00 the saw, storage and galvanizing"):
        F.out(); F.into("Žaga"); up = F.g.get_by_role("region", name=T["upcoming"]); check("the saw sees the bars of drawings that are at the laser", "1606-10-01" in up.inner_text() and "1606-10-03" in up.inner_text(), up.inner_text()); F.g.get_by_role("button", name=re.compile("^Potrdi nažagano")).first.tap(); F.answer(T["confirmAll"]); F.g.wait_for_timeout(400); same("sawn while it lies at the laser: the drawing is complete", item("1606-10-01")["drawings"][0]["ok"], True); F.out()
        D.tab("floor"); D.card(D.zone("Laser").locator(".card", has_text="Hopper body")); D.det.get_by_label(X("tick", d="1606-10-02")).check(); D.det.locator(".send select").select_option(label="Skladišče"); D.g.wait_for_timeout(200)
        if D.dlg.get_by_label(T["location"]).count(): D.dlg.get_by_label(T["location"]).fill("Regal A3"); D.btn("save", D.dlg).click()
        else: D.answer()
        D.g.wait_for_timeout(300); i = item("1606-10-02"); check("only the ticked drawing goes to storage, with its place", zname(i) == "Skladišče" and i["location"] == "Regal A3" and zname(item("1606-10-01")) == "Laser", (zname(i), i["location"])); agree("in storage", "1606-10-02")
        D.card(D.zone("Skladišče").locator(".card")); D.det.locator(".send select").select_option(label="Laser"); D.answer(); D.g.wait_for_timeout(300); same("back from storage it goes on where it was", (zname(item("1606-10-02")), item("1606-10-02")["location"]), ("Laser", ""))
    with section("10:00 a machine stops, KOS changes the order"):
        D.into("Laser"); D.g.get_by_role("button", name=f"{T['zoneState']}: {T['zoneWorks']}").click(); D.dlg.get_by_label(T["zoneState"]).select_option("fault"); D.dlg.get_by_label(T["note"]).fill("črpalka"); D.btn("save", D.dlg).click(); expect(V.zone("Laser").locator(".stop")).to_contain_text("črpalka"); V.rail("watch"); expect(V.left.get_by_text(X("w.stop", z="Laser"))).to_be_visible(); check("a fault is on the hall screen, with its reason", True)
        D.g.locator("#zone").get_by_role("button", name=f"{T['zoneState']}: {T['st.fault']}").click(); D.dlg.get_by_label(T["zoneState"]).select_option(""); D.btn("save", D.dlg).click(); expect(V.zone("Laser").locator(".stop")).to_have_count(0); check("and it is gone when the machine works again", True); D.out(); V.rail("orders")
        before = {d["no"]: d["d"] for i in u.st["items"] for d in i["drawings"]}; k.orders[1]["lines"].append(k.line(k.art(8100, "1606-30-01", "COVER", [plate(1, "PL 3", 2)]), 1, "Slide gate")); expect(D.left.get_by_role("button", name=T["kosChanged"])).to_be_visible(timeout=20000); check("a change in KOS is only announced; nothing changed by itself", "1606-30-01" not in [d["no"] for i in u.st["items"] for d in i["drawings"]])
        D.left.get_by_role("button", name=T["kosChanged"]).click(); check("the note says how much is new", X("kosWhat", added=1, removed=0, changed=0)[:16] in D.dlg.inner_text(), D.dlg.inner_text()[:300]); D.btn("refreshKos", D.dlg).click(); D.dlg.wait_for(state="hidden"); after = {d["no"]: d["d"] for i in u.st["items"] for d in i["drawings"]}; same("after reading it again: the new drawing is there and all that was confirmed stays", ({x: after.get(x) for x in before}, "1606-30-01" in after), (before, True)); ALL.append("1606-30-01")
        D.left.get_by_role("button", name=X("orderSettings", o=ORD)).click(); D.dlg.get_by_label(T["whenWelded"]).select_option("asm"); D.dlg.get_by_label(T["hwRemind"]).check(); D.closeall(); u.must("item.move", ids=[item("1606-10-03")["id"]], zoneId=next(z["id"] for z in u.st["zones"] if z["kind"] == "post")); D.rail("watch"); e = D.left.locator(".find", has_text=T["w.hw"].split("}")[1].strip(": ")); expect(e).to_have_count(1); check("assembled here: SOVA reminds of bolts that have not come", "1606-10-03" in e.inner_text(), e.inner_text()); D.btn("dismiss", e).click(); expect(e).to_have_count(0); check("and stops when it is told to", True); [u("POST", "/api/undo") for _ in range(2)]; D.rail("orders")
    with section("11:00 a drawing is opened, measured and saved for the others"):
        D.file("Hopper body", "1606-10-01", "Plosca.dxf"); v = Sheet(D); v.tool("t.dim"); v.click(45, 160, 4, 3); v.click(215, 160, -3, 4); same("the length of the plate", v.labels(), ["850"]); v.d.get_by_role("button", name=re.compile("^" + T["save"])).click(); D.g.wait_for_timeout(300); F.file("Hopper body", "1606-10-01", "Plosca.dxf"); w = Sheet(F); same("the foreman sees it on his tablet", w.labels(), ["850"]); F.g.locator(".tab.on .tx").click(); D.g.locator(".tab.on .tx").click()
    with section("12:00 to dispatch, every drawing by SOVA's own suggestions"):
        n = 0; seen_ = set()
        while n < 260:
            st = u.st; z = {x["id"]: x for x in st["zones"]}; left = [i for i in st["items"] if "ship" not in i["done"]]
            if not left: break
            # the sklop that is the furthest behind; its people do what the buttons offer
            nr = {x["key"]: n_ for n_, x in enumerate(st["stages"])}; i = min(left, key=lambda i: (min(nr[x] for x in i["route"] if x not in i["done"]), i["id"])); no = i["drawings"][0]["no"]; here = z.get(i["zoneId"]); kind = here and here["kind"]; n += 1; seen_.add(kind)
            D.item(ORD, i["id"])
            if D.det.get_by_label(X("tick", d=no)).count() and not here: D.det.get_by_label(X("tick", d=no)).check()
            if kind and kind not in i["done"] and kind not in ("store", "out"):
                c = D.det.locator(".acts .btn").filter(has_text=re.compile("^(Potrdi|" + re.escape(T["confirmShip"]) + ")")).first; c.click(); D.answer(T["confirmAll"])
            else:
                c = D.det.locator(".next .btn").first
                if not c.count():
                    if not i["drawings"][0]["ok"]: D.det.get_by_role("button", name=no, exact=False).first.click(); D.dlg.locator(".row .btn").first.wait_for(); (D.btn("markAll", D.dlg) if D.btn("markAll", D.dlg).count() else D.btn("markComplete", D.dlg)).click(); D.g.wait_for_timeout(200); D.closeall(); continue
                    check(f"SOVA suggests where {no} goes next", False, (kind, i)); break
                c.click(); D.answer(T["decideT"], T["asmHere"], X("moveWhole", n="").split("(")[0], T["confirmMove"], T["moveAll"], T["confirmAll"])
            D.g.wait_for_timeout(130)
        st = u.st; left = [d["no"] for i in st["items"] if "ship" not in i["done"] for d in i["drawings"]]; same(f"all drawings reach the dispatch with the buttons SOVA offers ({n} steps)", left, [])
        check("on the way they went through welding, assembly and the final check", {"weld", "post", "exit"} <= {x for i in st["items"] for x in i["done"]}, {x for i in st["items"] for x in i["done"]})
        agree("at the end", "1606-10-01"); o = next(x for x in mcp(key, "list_orders")["orders"] if x["number"] == ORD) if "orders" in mcp(key, "list_orders") else mcp(key, "get_order", number=ORD); check("the AI says the order is done: 100 %", "100" in json.dumps(o), json.dumps(o, ensure_ascii=False)[:400])
        V.tab("tree"); expect(V.g.locator("#tree")).to_contain_text("100", timeout=5000); check("the tree on the hall screen says 100 %", True); V.tab("flow"); expect(V.g.locator("#flow")).to_contain_text("100"); check("and so does the table", True)
    with section("14:00 the list for the customer, the end of the order"):
        D.tab("tree"); D.btn("print", D.g.locator("#tree")).click(); D.btn("printPlain", D.dlg).click(); D.g.wait_for_timeout(500); x = D.g.evaluate("window.printed") or ""; check("the customer's list has the order and its sklopi, and no priority and nothing about what stands", ORD in x and "Hopper body" in x and T["holdsUp"] not in x and "★" not in x, x[:300])
        D.tab("floor"); D.left.get_by_role("button", name=X("orderSettings", o=ORD)).click(); D.btn("archive", D.dlg).click(); D.btn("archive", D.dlg).click(); expect(V.left.get_by_text(ORD)).to_have_count(0); check("taken off the floor, on every screen", True); D.btn("undo").click(); expect(V.left.get_by_text(ORD).first).to_be_visible(); check("and back with one press", True)
        h = [r[0] for r in sql("SELECT act FROM event ORDER BY id")]; check("the history has the whole day", {"item.move", "item.start", "item.confirm", "item.sawn", "person.zone", "person.absence", "zone.stop", "order.archive", "undo"} <= set(h), sorted(set(h)))
        same("nothing was written into KOS or DETEL", ({t for t, _ in k.calls} - {"get_order", "get_artikel", "list_orders", "search_orders", "find_orders"}, {m for m, _ in dt.calls}), (set(), {"GET"}))
        A.settings("diagLog"); check("the diagnostic log can be downloaded", User("Admin").raw("GET", "/api/logs/download?days=1")[0] == 200); A.settings("administration"); A.btn("backupNow").click(); expect(A.g.get_by_text(T["backupDone"])).to_be_visible(); check("a copy of the database at the end of the day", True)
    for x in (A, D, F, V): check(f"no error in the browser of {x.name}", not x.errors, x.errors[:3]); x.g.screenshot(path=f"{SHOTS}/end-{x.name}.png")
    b.close()
finish()
