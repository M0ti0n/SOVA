"""Every text and every button where it belongs: each screen, window, question and open drawing in ten sizes, with ordinary and with very long names, small and large
buttons. What is measured is in LAYOUT (screen.py). Then: buttons that must not move when something is pressed. SIZES=phone,pc runs only those."""
from screen import *
SIZES = [   # name, width, height, touch, size of the buttons, user
    ("phone", 360, 740, True, None, "Admin"), ("phone-lying", 740, 360, True, None, "Admin"), ("phone-gloves", 390, 844, True, "large", "Admin"), ("tablet", 1180, 820, True, None, "Admin"), ("tablet-upright", 820, 1180, True, None, "Admin"),
    ("tablet-gloves", 1180, 820, True, "large", "Admin"), ("laptop-125", 1093, 614, False, None, "Admin"), ("pc", 1600, 950, False, None, "Admin"), ("tv", 2560, 1440, False, None, "Ogled"), ("pc-half", 800, 950, False, None, "Admin")]
only = os.environ.get("SIZES", "").split(",") if os.environ.get("SIZES") else None
W = World(); a = W.a; a.must("hall.add", name="Hala 2 z zelo dolgim imenom stavbe"); W.kos.orders[2]["lines"].pop()
for z, n in (("Varjenje 1", "Varjenje velikih konstrukcij pri vratih"),): a.must("zone.set", id=W.z[z], name=n)
sql(f"INSERT INTO kos_change VALUES ({W.oid}, 12, 3, 140) ON CONFLICT DO NOTHING")
def screens(p):
    """every screen of SOVA, one after the other: (its name, how to get there). After each, all windows are closed."""
    g, can = p.g, p.name != "Ogled"; set_ = g.locator(f'nav[aria-label="{T["settings"]}"] button'); first = lambda q: q.first.click(); store = next(x["name"] for x in a.st["zones"] if x["kind"] == "store")
    def level(n): p.tab("floor"); [b.click() for b in [p.btn("levelUp")] for _ in range(3) if b.count() and b.is_enabled() and n == "site"]
    def hall(): level("site"); g.locator("main .bld button.zn").first.click(); g.locator("#hall").wait_for()
    def card(): p.closeall(); hall(); p.btn("close", p.det).click() if p.det.count() else None; first(g.locator("#hall").get_by_role("region", name="Laser", exact=True).locator(".card")); p.det.wait_for()
    def dwg(no, key="orders"): p.tab("floor"); p.rail("orders"); p.left.get_by_label(T["searchOrders"]).fill(no); first(p.left.locator(".dwg")); p.dlg.locator(".parts").wait_for()
    def order(): p.tab("floor"); p.rail("orders"); p.left.get_by_label(T["searchOrders"]).fill(""); p.left.locator(".oh .more").nth(1).click(); g.wait_for_timeout(300)
    yield "floor", hall
    yield "buildings", lambda: level("site")
    for n in ("people", "watch", "orders"): yield n, lambda: p.rail(n)
    yield "orders-search", lambda: p.left.get_by_label(T["searchOrders"]).fill("10")
    yield "orders-none", lambda: p.left.get_by_label(T["searchOrders"]).fill("ččč 999")
    yield "card", card
    yield "zone", lambda: (hall(), first(g.locator("#hall .zone button.zn")), g.locator("#zone").wait_for())
    yield "zone-store", lambda: (hall(), p.into(store))
    if can: yield "zone-state", lambda: (hall(), first(g.locator("#hall button.stop")), p.dlg.locator("select").select_option("fault"))
    yield "drawing", lambda: dwg("1606-10-01")
    yield "drawing-long", lambda: dwg("1002-10")
    yield "order", order
    if can:
        yield "order-archive", lambda: (order(), p.btn("archive", p.dlg).click())
        yield "add-order", lambda: (p.tab("floor"), p.left.get_by_role("button", name=T["addOrder"], exact=False).click(), p.dlg.locator(".parts li").first.wait_for())
        yield "person", lambda: (p.rail("people"), p.left.locator(".who").first.click(), p.dlg.locator("select").select_option("vacation"))
        yield "person-remove", lambda: (p.rail("people"), p.left.locator(".who").first.click(), p.btn("removePerson", p.dlg).click())
        yield "proposals", lambda: (p.rail("orders"), p.left.get_by_label(T["searchOrders"]).fill(""), first(p.left.locator(".aib")))
        yield "route", lambda: (card(), first(p.btn("editRoute", p.det)))
        yield "send", lambda: (card(), p.det.locator(".send select").select_option(value=str(next(x["id"] for x in a.st["zones"] if x["kind"] == "store"))))
        yield "question", lambda: (card(), p.det.locator(".send select").select_option(value=str(next(x["id"] for x in a.st["zones"] if x["kind"] == "ship"))))
        yield "edit-floor", lambda: (hall(), p.btn("editHall").click())
        yield "edit-buildings", lambda: (p.btn("doneEditing").click(), level("site"), p.btn("editSite").click())
        yield "edited", lambda: (p.btn("doneEditing").click(), hall())
    def sokol(): p.closeall(); g.locator("#rail").get_by_role("button", name="SOKOL").click(); p.left.get_by_label(T["sokolFind"]).fill("1606-10-01"); p.left.locator(".fil", has_text="Plosca").first.wait_for(); g.wait_for_timeout(300)
    yield "sokol", sokol
    yield "sokol-file", lambda: p.left.locator(".fil", has_text="Plosca").first.click()
    yield "flow", lambda: (p.closeall(), p.rail("orders"), p.tab("flow"))
    yield "flow-open", lambda: first(g.locator("#flow button[aria-expanded]"))
    yield "tree", lambda: p.tab("tree")
    yield "tree-open", lambda: first(g.locator("#tree .sk"))
    yield "tree-drawing", lambda: first(g.locator("#tree .ds button"))
    yield "tree-full", lambda: (p.closeall(), p.btn("fullScreen").click())
    yield "tree-print", lambda: (p.btn("close", g.locator("#tree")).click(), p.btn("print", g.locator("#tree")).click())
    yield "menu", lambda: (p.closeall(), g.locator("#top .brand").click())
    yield "menu-user", lambda: (g.keyboard.press("Escape"), g.locator("#top .user").click())
    yield "settings", lambda: (g.keyboard.press("Escape"), p.menu("settings"))
    for n in range(12):
        yield f"settings-{n + 1}", lambda: set_.nth(n).click() if n < set_.count() else None
    if can:
        yield "stage", lambda: (p.settings("stages"), g.locator(".stg").get_by_role("button", name=re.compile(re.escape(T["edit"]))).first.click())
        yield "stage-new", lambda: (p.closeall(), p.btn("+ " + T["addStage"]).click())
        yield "user-new", lambda: (p.closeall(), p.settings("administration"), p.btn("renameX", n="Dispečer").click())
        yield "mcp-key", lambda: (g.get_by_label(T["mcpOn"]).click() if not g.get_by_label(T["mcpOn"]).is_checked() else None, g.wait_for_timeout(300), g.get_by_label(T["mcpName"]).fill("Pisarna"), p.btn("mcpMake").click(), g.locator("#mcpkey").wait_for())
    yield "scan", lambda: (p.tab("floor"), p.btn("scan").click(), g.locator("#scan").wait_for(), g.wait_for_timeout(500))
    yield "scan-typed", lambda: (g.locator("#scan").get_by_label(T["typeNo"]).fill("1606-10-0"), g.wait_for_timeout(500))
    yield "scan-drawing", lambda: (g.locator("#scan").get_by_label(T["typeNo"]).fill("1606-10-01"), g.keyboard.press("Enter"), g.wait_for_timeout(500))
    yield "scan-find", lambda: (p.btn("close", g.locator("#scan header")).click(), p.btn("scan").click(), p.btn("noNumber").click(), g.wait_for_timeout(500))
    yield "viewer", lambda: (p.btn("close", g.locator("#scan header")).click(), p.file("Hopper body", "1606-10-01", "Plosca.dxf"))
    v = g.locator(".view:not([hidden])"); nav = lambda k: v.locator("nav").get_by_role("button", name=T[k], exact=True).click()
    for k in ("dim", "lin", "round", "arc", "ang", "aid", "note", "scale", "del"): yield f"viewer-{k}", lambda: nav(f"t.{k}")
    yield "viewer-snaps", lambda: (nav("t.dim"), v.get_by_role("button", name=T["snap.open"], exact=False).click())
    def note_(): v.get_by_role("button", name=T["snap.close"], exact=True).click(); nav("t.note"); r = v.locator(".sheet").bounding_box(); g.mouse.click(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2); v.locator(".ask").wait_for()
    yield "viewer-note", note_
    yield "viewer-mark", lambda: (v.locator(".ask input").fill("Preveri to luknjo pred varjenjem"), v.locator(".ask").get_by_role("button", name=T["ok"], exact=True).click())
    yield "viewer-chosen", lambda: (nav("t.hand"), v.locator(".mk span").first.click(force=True))
    if can: yield "viewer-leave", lambda: g.locator(".tab.on .tx").click()
    yield "viewer-many", lambda: ([v.locator(".ask").get_by_role("button", name=T["dontSave"], exact=True).click()] if can else None, p.file("Hopper body", "1606-10-01", "1606-10-01.pdf"), p.file("Hopper body", "1606-10-01", "Plosca.dxf"))
    yield "viewer-find", lambda: (v.get_by_label(T["file"], exact=True).select_option("Pozicije.dxf"), v.locator(".over").wait_for(timeout=30000), v.get_by_role("button", name=T["find.open"]).click(), g.wait_for_timeout(300))
    yield "viewer-one", lambda: (v.get_by_role("button", name=T["find.open"]).click(), v.get_by_role("button", name=T["oneView"]).click())
    yield "model", lambda: p.file("Hopper body", "1606-10-01", "3D: ")
    for k in ("meas", "look"): yield f"model-{k}", lambda: nav(f"3.{k}")
    yield "model-view", lambda: nav("3.view")
    yield "assembly", lambda: (p.closeall(), nav("3.spin"), v.get_by_label(T["file"], exact=True).select_option("Sestav.step"), v.locator(".list3").wait_for(timeout=30000))
    yield "assembly-part", lambda: v.locator(".list3 button").first.click()
    yield "assembly-only", lambda: v.get_by_role("button", name=T["3.only"]).click()
    yield "tabs", lambda: p.tab("floor")
with sync_playwright() as pw:
    b = browser(pw)
    with section("the measuring itself"):   # a page with each fault once, and the same without: a check that sees nothing would be worse than none
        g = b.new_context(viewport={"width": 600, "height": 400}).new_page(); BOX = "position:absolute;font:16px sans-serif;"
        good = '<body style="margin:0"><button style="position:absolute;left:10px;top:10px">Shrani</button><div style="position:absolute;left:10px;top:60px;width:200px;border:1px solid;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">A long name that ends with dots, as it should</div><p style="position:absolute;left:10px;top:100px;width:150px;height:50px;overflow:auto">Text that scrolls because there is a lot of it, more than fits here</p><select style="position:absolute;left:10px;top:200px"><option>Izberi cono</option></select>'
        g.set_content(good); r = g.evaluate(LAYOUT); check("a page without faults has none", not any(r.values()), {k: v for k, v in r.items() if v})
        for kind, x in {"spill": f'<button style="{BOX}left:300px;top:10px;width:40px;height:30px;white-space:nowrap;padding:0">Potrdi vse dele</button>', "box": f'<div style="{BOX}left:300px;top:60px;width:60px;border:1px solid;white-space:nowrap">Premakni kompletne</div>', "ontext": f'<p style="{BOX}left:300px;top:100px;margin:0">Laser</p><p style="{BOX}left:310px;top:104px;margin:0;pointer-events:none">Plazma</p>',
                "covered": f'<p style="{BOX}left:300px;top:150px;margin:0">Skladišče</p><div style="{BOX}left:290px;top:145px;width:120px;height:40px;background:#888"></div>', "under": f'<button style="{BOX}left:300px;top:200px">Začni</button><div style="{BOX}left:290px;top:195px;width:120px;height:40px"></div>', "overlap": f'<button style="{BOX}left:300px;top:250px">Začni</button><button style="{BOX}left:330px;top:255px">Potrdi</button>',
                "gone": f'<div style="position:fixed;left:560px;top:300px;white-space:nowrap"><button>Končaj urejanje</button></div><style>html,body{{overflow:hidden}}</style>', "cut": f'<div style="{BOX}left:300px;top:330px;width:60px;overflow:hidden;white-space:nowrap">Krivljenje pločevine</div>', "field": f'<select style="{BOX}left:300px;top:360px;width:60px"><option>Varjenje velikih konstrukcij</option></select>', "icon": f'<button style="{BOX}left:420px;top:10px;width:20px;height:20px;padding:0"><svg width="40" height="40"></svg></button>'}.items():
            g.set_content(good + x); r = g.evaluate(LAYOUT); check(f"it sees: {WHAT[kind]}", bool(r[kind]), r)
        g.close()
    with section("the sign-in"):
        for dev, w, h, touch, size, who in SIZES:
            if only and dev not in only: continue
            p = Person(b, w=w, h=h, touch=touch, size=size, signin=False); p.btn("signIn").wait_for(); r = look(p.g); check(f"{dev}: the sign-in", not any(r.values()), {k: v for k, v in r.items() if v}); p.c.close()
    for dev, w, h, touch, size, who in SIZES:
        if only and dev not in only: continue
        with section(f"{dev} {w} × {h}{', large buttons' if size else ''}"):
            p = Person(b, who, w, h, touch, size=size, theme="dark" if dev in ("tablet", "tv") else "light", slow=5000); g = p.g; found, n = {x: {} for x in WHAT}, 0
            for name, go in screens(p):
                try: go(); g.wait_for_timeout(260); r = look(g); n += 1
                except (Error, AssertionError) as e: check(f"{dev}: {name} opens", False, str(e)[:350]); g.screenshot(path=f"{SHOTS}/{dev}-{name}-FAILED.png"); p.closeall(); continue
                bad = [x for x in r if r[x]]
                for x in bad:
                    for y in r[x]: found[x].setdefault(y, name)
                if bad: g.screenshot(path=f"{SHOTS}/{dev}-{name}-{'-'.join(bad)}.png")
                if not re.match("(viewer|model|assembly|scan|tree-full|edit|menu|settings|mcp|user)", name): p.closeall()
            check(f"{dev}: all screens were seen", n >= (60 if who == "Admin" else 48), n)
            for x, y in WHAT.items(): check(f"{dev}: {y}", not found[x], "; ".join(f"{q} (on {s})" for q, s in list(found[x].items())[:14]) + (f" … {len(found[x])} in all" if len(found[x]) > 14 else ""))
            check(f"{dev}: no error in the browser", not p.errors, p.errors[:3]); p.c.close()

    # ---- buttons stay under the finger ----
    if not only or "still" in only:
        for dev, w, h, touch, size, who in (SIZES[0], SIZES[3], SIZES[7]):
            with section(f"{dev}: nothing moves away under the finger"):
                p = Person(b, who, w, h, touch, size=size); g = p.g; at = lambda q: g.evaluate(PLACES, q); TOP = "#top .brand, #top .scn, #top .user, #top nav.tabs button"
                p.out() if g.locator("#zone").count() else None; one_ = at(TOP)
                i, m, y, x = (g.locator(q).first.bounding_box() for q in ("#top .brand img", "#top .brand", "#top", "#top .tab")); check(f"{dev}: the owl in the top bar is 36 px", (round(i["width"]), round(i["height"])) == (36, 36), i)
                if w > 1000: check(f"{dev}: the top bar is 54 px high (62 with large buttons) and the tabs stand on its edge", (round(y["height"]), round(x["height"])) == ((62, 54) if size == "large" else (54, 45)) and abs(x["y"] + x["height"] - y["height"]) < 1, (y, x))
                else: check(f"{dev}: the owl does not make the bar taller", round(m["height"]) == (58 if size == "large" else 48), m)
                for k in ("flow", "tree", "floor"): p.tab(k); g.wait_for_timeout(150); m = moved(one_, at(TOP)); check(f"{dev}: the tabs and the bar stay when {T[k]} is chosen", not m, m[:4])
                rail = at("#rail button")
                for k in ("people", "watch", "orders"): p.rail(k); g.wait_for_timeout(120); m = moved(rail, at("#rail button")); check(f"{dev}: the side buttons stay when {T[k]} is chosen", not m, m[:4])
                p.settings("personal"); s0 = at(f'nav[aria-label="{T["settings"]}"] button'); l = g.locator(f'nav[aria-label="{T["settings"]}"] button')
                for n in range(l.count()): l.nth(n).click(); g.wait_for_timeout(100); m = moved(s0, at(f'nav[aria-label="{T["settings"]}"] button')); check(f"{dev}: the list of the settings stays on page {n + 1}", not m, m[:3]) if w > 700 else None
                p.file("Hopper body", "1606-10-01", "Plosca.dxf"); g.wait_for_timeout(300); Q = ".view:not([hidden]) nav button, .view:not([hidden]) header button"; v0 = at(Q); size0 = g.locator(".view:not([hidden]) .sheet").bounding_box()
                for k in ("t.dim", "t.lin", "t.round", "t.arc", "t.ang", "t.aid", "t.note", "t.scale", "t.del", "t.hand"):
                    g.locator(".view:not([hidden]) nav").get_by_role("button", name=T[k], exact=True).click(); g.wait_for_timeout(120); m = moved(v0, at(Q)); check(f"{dev}: the drawing tools stay when {T[k]} is chosen", not m, m[:4]); s1 = g.locator(".view:not([hidden]) .sheet").bounding_box(); check(f"{dev}: the drawing does not jump when {T[k]} is chosen", max(abs(size0[x] - s1[x]) for x in size0) < 1.5, (size0, s1))
                p.file("Hopper body", "1606-10-01", "3D: "); g.wait_for_timeout(400); v0 = at(Q)
                for k in ("3.meas", "3.look", "3.spin"): g.locator(".view:not([hidden]) nav").get_by_role("button", name=T[k], exact=True).click(); g.wait_for_timeout(120); m = moved(v0, at(Q)); check(f"{dev}: the 3D tools stay when {T[k]} is chosen", not m, m[:4])
                # the parts of a drawing: pressing "Potrdi" leaves the next row where it was
                p.tab("floor"); p.rail("orders"); p.left.get_by_label(T["searchOrders"]).fill("1606-10-01"); p.left.locator(".dwg").first.click(); row = p.dlg.locator(".parts li"); row.first.wait_for(); g.wait_for_timeout(400); R = "dialog[open] .parts select, dialog[open] .x"; r0 = at(R); row.nth(0).locator(".btn").click(); g.wait_for_timeout(500); m = [x for x in moved(r0, at(R), 2) if abs(x[1][1] - x[2][1]) > 2]; check(f"{dev}: confirming a part does not move the rows of the others", not m, m[:4]); row.nth(0).locator(".btn").click(); p.closeall()
                if not touch:
                    p.rail("orders"); p.left.get_by_label(T["searchOrders"]).fill(""); g.mouse.move(5, 5); l = g.locator("#top button:visible, #rail button:visible, #left button:visible"); out = []
                    for n in range(min(l.count(), 40)):
                        e = l.nth(n); r0 = e.bounding_box(); e.hover(); r1 = e.bounding_box()
                        if r0 and r1 and max(abs(r0[x] - r1[x]) for x in ("width", "height")) > 1: out.append((e.inner_text()[:30], r0, r1))
                    check(f"{dev}: buttons do not change their size under the mouse", not out, out[:3])
                p.c.close()
        with section("a message lies on no button"):
            p = Person(b, "Admin", 360, 740, True); g = p.g; p.left.locator(".oh .more").nth(1).click(); p.dlg.locator(".btn").first.wait_for(); p.btn("refreshKos", p.dlg).click(); g.locator(".toast", has_text=T["refreshed"][:9]).wait_for(); r = g.evaluate("() => { const t = [...document.querySelectorAll('.toast')].find((e) => e.innerText.trim()).getBoundingClientRect(); return [...document.querySelectorAll('button')].filter((e) => { const r = e.getBoundingClientRect(); return e.checkVisibility() && r.width && Math.min(r.right, t.right) - Math.max(r.left, t.left) > 4 && Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top) > 4; }).map((e) => e.innerText.slice(0, 30)); }"); g.screenshot(path=f"{SHOTS}/message.png")
            if r: note("the message after an action lies on buttons of the phone for 4.5 seconds, or until it is pressed: is that a nuisance?", r[:6])
            p.c.close()
    b.close()
finish()
