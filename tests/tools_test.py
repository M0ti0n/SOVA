"""Every tool of an open drawing and of a 3D model, against values that are known because this file makes the drawing: with the mouse, a finger and a pen, on views of
different scale, at five zooms, saved, read again, seen by somebody else. The sheet: the same model at 1:5 and 1:10, and a detail at 2:1."""
import ezdxf
from screen import *
NAME = "Preizkus orodij.dxf"; r3 = math.sqrt(3)
def drawing(path):
    doc = ezdxf.new("R2018", setup=True); doc.units = 4; m = doc.modelspace(); m.add_lwpolyline([(0, 0), (800, 0), (800, 400), (0, 400)], close=True); m.add_circle((200, 200), 50); m.add_circle((500, 200), 25)
    m.add_arc((700, 300), 60, 0, 90); m.add_arc((700, 100), 40, 0, 270); m.add_line((50, 50), (50 + 60 * r3, 110)); m.add_line((300, 50), (370, 120)); m.add_line((450, 40), (415, 40 + 35 * r3)); m.add_line((560, 100), (640, 180)); m.add_line((570, 180), (630, 60))   # the last two cross at 593.33, 133.33
    lay = doc.layout("Layout1"); lay.page_setup(size=(420, 297), margins=(0, 0, 0, 0), units="mm"); [lay.delete_entity(v) for v in list(lay.query("VIEWPORT"))]
    lay.add_viewport(center=(110, 200), size=(190, 110), view_center_point=(400, 200), view_height=550); lay.add_viewport(center=(320, 220), size=(100, 60), view_center_point=(400, 200), view_height=600); lay.add_viewport(center=(320, 90), size=(140, 110), view_center_point=(500, 200), view_height=55); doc.saveas(path)
W = World(long=False, moves=5); drawing(os.path.join(RISBE, NAME)); shutil.copy(os.path.join(RISBE, NAME), os.path.join(RISBE, "Drugi.dxf")); before = {f: open(os.path.join(RISBE, f), "rb").read() for f in os.listdir(RISBE)}
A = lambda x, y: (110 + (x - 400) / 5, 200 + (y - 200) / 5); B_ = lambda x, y: (320 + (x - 400) / 10, 220 + (y - 200) / 10); C_ = lambda x, y: (320 + (x - 500) * 2, 90 + (y - 200) * 2)
on = lambda c, r, deg: (c[0] + r * math.cos(math.radians(deg)), c[1] + r * math.sin(math.radians(deg)))   # a place on a circle
c1, c2, q, k3 = ((200, 200), 50), ((500, 200), 25), ((700, 300), 60), ((700, 100), 40)
num = lambda v: f"{round(v, 2):.2f}".rstrip("0").rstrip(".").replace(".", ",")
#   what, tool, where to press (in the model), what must be written
KNOWN = [("corner to corner", "dim", [(0, 0), (800, 0)], num(800)), ("the diagonal", "dim", [(0, 0), (800, 400)], num(math.hypot(800, 400))), ("center to center", "dim", [c1[0], c2[0]], "300"), ("line to line", "dim", [(560, 0), (560, 400)], "400"), ("corner to line", "dim", [(0, 0), (600, 400)], "400"),
         ("circle to circle: their centers", "dim", [on(*c1, 40), on(*c2, 140)], "300"), ("circle to line: from its center", "dim", [on(*c1, 40), (420, 0)], "200"), ("an end of a slanted line", "dim", [(50, 50), (50 + 60 * r3, 110)], "120"),
         ("diameter 100", "round", [on(*c1, 40)], "Ø 100"), ("diameter 50", "round", [on(*c2, 140)], "Ø 50"), ("radius 60", "round", [on(*q, 40)], "R 60"), ("radius 40", "round", [on(*k3, 160)], "R 40"),
         ("a quarter arc", "arc", [on(*q, 40)], num(60 * math.pi / 2)), ("three quarters", "arc", [on(*k3, 160)], num(40 * math.pi * 1.5)),
         ("30°", "ang", [(650, 0), (50 + 30 * r3, 80)], "30°"), ("45°", "ang", [(650, 0), (330, 80)], "45°"), ("90°", "ang", [(650, 0), (800, 210)], "90°"), ("120°, or its other side", "ang", [(650, 0), (435, 40 + 15 * r3)], ("120°", "60°"))]
def clear(v):
    """takes back everything that is not saved"""
    for _ in range(30):
        b = v.d.locator("footer").get_by_role("button", name=T["undo"], exact=True)
        if not b.count() or not b.is_enabled(): break
        b.click()
    v.g.keyboard.press("Escape")
def right(what, got, want): return check(what, bool(got) and (got[-1] in want if isinstance(want, tuple) else got[-1] == want), f"got {got}, expected {want}")
with sync_playwright() as pw:
    b = browser(pw); P = Person(b, "Dispečer", 1440, 900); g = P.g; P.file("Hopper body", "1606-10-01", "1606-10-01.pdf"); v = Sheet(P); v.pick(NAME)
    with section("the scales"): same("each view has its scale", sorted(v.d.locator(".sc").inner_text().split(": ", 1)[1].split(", ")), sorted(["1:5", "1:10", "2:1"]))
    with section("every tool with the mouse, on the view 1:5"):
        for what, tool, at, want in KNOWN: v.tool(f"t.{tool}"); near = "circle" in what; v.fit(); v.zoom(*A(350, 200), 3) if near else None; [v.click(*A(*x), 2, -2) if tool != "ang" and not near else v.click(*A(*x), 0, 1) for x in at]; right(f"{T['t.' + tool]}: {what}", v.labels(), want)
        note("two circles are measured from center to center, while the hint says »" + T["t.dimHint"] + "«", "for a person at a machine: is it clear that this is not the gap between them?"); check("nothing was written that was not asked for", len(v.labels()) == len(KNOWN), v.labels()); g.screenshot(path=f"{SHOTS}/all-measures.png"); clear(v); same("Razveljavi takes them back, one by one", v.labels(), [])
    with section("on the view 1:10, and from one view to another"):
        for what, tool, at, want in KNOWN[:4] + KNOWN[8:9] + KNOWN[12:15]: v.tool(f"t.{tool}"); v.fit(); v.zoom(320, 220, 2.5); [v.click(*B_(*x), 2, -2) if tool != "ang" else v.click(*B_(*x), 0, 1) for x in at]; right(f"1:10, {what}", v.labels(), want)
        v.fit(); clear(v); v.tool("t.round"); v.click(*C_(*on(*c2, 140))); right("2:1, diameter 50", v.labels(), "Ø 50"); clear(v); v.tool("t.dim"); v.click(*A(0, 0), 2, 2); v.click(*B_(0, 0), 2, 2); check("from one view to another it does not measure, and says so", not v.labels() and v.says() == T["m.views"], (v.labels(), v.says())); clear(v)
    with section("the same at five zooms"):
        for z in (.6, 1, 3, 9, 25):
            v.fit(); v.tool("t.round"); a = A(*on(*c1, 40)); v.zoom(*a, z) if z != 1 else None; v.click(*a, 1, -1); right(f"zoom {z}: Ø 100", v.labels(), "Ø 100"); clear(v)
            v.fit(); v.tool("t.dim"); v.zoom(*A(0, 0), z) if z != 1 else None; v.click(*A(0, 0), 2, -2); v.fit(); v.click(*A(800, 0), -2, -2); right(f"zoom {z}: the first point near, the second far", v.labels(), "800"); clear(v)
        v.fit(); v.tool("t.dim"); v.click(*A(0, 0), 2, -2); g.set_viewport_size({"width": 1100, "height": 700}); g.wait_for_timeout(300); v.fit(); v.click(*A(800, 0), -2, -2); right("the window made smaller between the two points", v.labels(), "800"); clear(v); g.set_viewport_size({"width": 1440, "height": 900}); g.wait_for_timeout(300); v.fit()
    with section("Mera X/Y: the place of the dimension decides the direction"):
        for what, at, to, want in (("below: along X", ((0, 0), (800, 400)), (110, 150), "800"), ("beside: along Y", ((0, 0), (800, 400)), (20, 200), "400"), ("above: along X", (c1[0], (50, 50)), (70, 250), "150"), ("beside: along Y, center to an end", (c1[0], (50, 50)), (22, 190), "150")):
            v.tool("t.lin"); [v.click(*A(*x), 2, -2) for x in at]; check(f"{what}: it asks where the dimension goes", v.says() == T["m.where"], v.says()); v.click(*to); right(what, v.labels(), want)
        clear(v)
    with section("Pomožna črta, Opomba, Izberi, Briši"):
        v.tool("t.aid"); v.click(*A(*c1[0]), 1, 1); v.click(*A(*c2[0]), 1, 1); same("an aid line", v.d.locator(".mk.aid line").count(), 1); v.tool("t.dim"); v.click(*A(350, 200), 0, 1); v.click(*A(350, 400), 0, 1); right("a dimension from the aid line to the edge", v.labels(), "200")
        v.tool("t.note"); v.click(*A(600, 300)); v.d.locator(".ask input").fill("Opomba šč Ž 'x' <b>"); v.d.locator(".ask").get_by_role("button", name=T["ok"], exact=True).click(); right("a note, exactly as typed", v.labels(), "Opomba šč Ž 'x' <b>")
        v.tool("t.hand"); e = v.d.locator(".mk.dim span").first; r0 = e.bounding_box(); g.mouse.click(r0["x"] + r0["width"] / 2, r0["y"] + r0["height"] / 2); g.mouse.move(r0["x"] + r0["width"] / 2, r0["y"] + r0["height"] / 2); g.mouse.down(); g.mouse.move(r0["x"] + 90, r0["y"] + 5, steps=5); g.mouse.up(); g.wait_for_timeout(100); r1 = e.bounding_box(); check("Izberi: the writing of a dimension is moved, its value stays", abs(r1["x"] - r0["x"]) + abs(r1["y"] - r0["y"]) > 15 and "200" in v.labels(), (r0, r1, v.labels()))
        v.tool("t.del"); n = len(v.labels()); r1 = e.bounding_box(); g.mouse.click(r1["x"] + r1["width"] / 2, r1["y"] + r1["height"] / 2); g.wait_for_timeout(100); check("Briši: only that one is gone", len(v.labels()) == n - 1 and v.says() == T["del.done"], (v.labels(), v.says())); v.d.locator("footer").get_by_role("button", name=T["undo"], exact=True).click(); same("and Razveljavi brings it back", len(v.labels()), n); clear(v)
    with section("Lovljenje: each kind on and off"):
        v.tool("t.dim"); v.fit(); v.zoom(*A(200, 200), 3); PLACE = {"end": (50, 50), "mid": (400, 0), "center": (200, 200), "quadrant": (250, 200), "nearest": on(*c1, 40), "intersection": (1780 / 3, 1780 / 3 - 460)}
        menu = lambda: v.d.get_by_role("button", name=re.compile("^" + T["snap.open"])).click(); kind = lambda k_: v.d.get_by_role("button", name=T[f"snap.{k_}"], exact=True)
        def shown(x): v.fit(); a = A(*x); v.zoom(*a, 3); g.mouse.move(*v.at(*a, 3, 2)); g.wait_for_timeout(80); l = v.d.locator(".now text"); return l.text_content() if l.count() else ""
        for k_, at in PLACE.items():
            got = shown(at); same(f"{T['snap.' + k_]}: on", got, T[f"sn.{k_}"]); menu(); kind(k_).click(); kind("close").click(); got = shown(at); check(f"{T['snap.' + k_]}: off, it does not catch it", got != T[f"sn.{k_}"], got); menu(); kind(k_).click(); kind("close").click(); same(f"{T['snap.' + k_]}: on again", shown(at), T[f"sn.{k_}"])
        v.fit(); v.click(*A(200, 200), 1, 1); foot = lambda: (g.mouse.move(*v.at(*A(200, 0), 3, 2)), g.wait_for_timeout(80), v.d.locator(".now text").text_content() if v.d.locator(".now text").count() else "")[2]; same(f"{T['snap.across']}: on", foot(), T["sn.perpendicular"]); menu(); kind("across").click(); kind("close").click(); v.click(*A(200, 200), 1, 1) if not v.d.locator("footer").get_by_role("button", name=T["cancel"], exact=True).count() else None; check(f"{T['snap.across']}: off", foot() != T["sn.perpendicular"], foot()); menu(); kind("across").click(); kind("close").click(); g.keyboard.press("Escape"); g.keyboard.press("Escape")
        v.tool("t.aid"); v.click(*A(*c1[0]), 1, 1); v.click(*A(*c2[0]), 1, 1); v.tool("t.dim"); line = lambda: (g.mouse.move(*v.at(*A(330, 200), 0, 3)), g.wait_for_timeout(80), v.d.locator(".now text").count())[2]; same(f"{T['snap.aids']}: on", line(), 1); menu(); kind("aids").click(); kind("close").click(); same(f"{T['snap.aids']}: off", line(), 0); menu(); kind("aids").click(); kind("close").click(); g.keyboard.press("Escape"); clear(v); v.fit()
    with section("a finger and a pen measure the same"):
        t = Person(b, "Dispečer", 1180, 820, touch=True); t.file("Hopper body", "1606-10-01", "1606-10-01.pdf"); w = Sheet(t); w.pick(NAME); cdp = t.c.new_cdp_session(t.g); touch = lambda k_, *p: cdp.send("Input.dispatchTouchEvent", {"type": k_, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(p)]})
        def finger(x, y): a = w.at(x, y); s = (a[0] + 24, a[1] + 18); touch("touchStart", s); t.g.wait_for_timeout(320); [touch("touchMove", (s[0] + (a[0] + 3 - s[0]) * n / 5, s[1] + (a[1] + 2 - s[1]) * n / 5)) or t.g.wait_for_timeout(16) for n in range(1, 6)]; touch("touchEnd"); t.g.wait_for_timeout(60)
        def pen(x, y):
            a = w.at(x, y, 2, 1)
            for k_, n in (("mouseMoved", 0), ("mousePressed", 1), ("mouseReleased", 0)): cdp.send("Input.dispatchMouseEvent", {"type": k_, "x": a[0], "y": a[1], "button": "left" if k_ != "mouseMoved" else "none", "buttons": n, "clickCount": 1, "pointerType": "pen"})
            t.g.wait_for_timeout(50)
        for how, press in (("a finger", finger), ("a pen", pen)):
            for what, tool, at, want in [KNOWN[i] for i in (0, 1, 2, 8, 10, 12, 14)]: w.tool(f"t.{tool}"); [press(*A(*x)) for x in at]; right(f"{how}: {what}", w.labels(), want)
            clear(w)
        t.c.close()
    with section("Merilo: a drawing without a scale"):
        v.pick("1606-10-01.pdf"); v.tool("t.dim"); check("before the scale is known it does not measure, and says what to do", T["scaleFirst"][:20] in v.says(), v.says()); v.click(60, 100, 3, 3); v.click(230, 100, -3, 3); v.d.get_by_label(T["realSize"]).fill("850"); v.d.locator(".ask").get_by_role("button", name=T["ok"], exact=True).click(); check("850 mm drawn as 170: 1:5", "1:5" in v.d.locator(".sc").inner_text(), v.d.locator(".sc").inner_text()); v.click(60, 180, 3, -3); v.click(60, 100, 3, 3); right("the other side", v.labels(), "400"); v.tool("t.scale"); v.click(60, 100, 3, 3); v.click(230, 100, -3, 3); v.d.get_by_label(T["realSize"]).fill("1700"); v.d.locator(".ask").get_by_role("button", name=T["ok"], exact=True).click(); right("a corrected scale corrects what was measured before", v.labels(), "800"); clear(v)
        if v.d.locator(".mk span").count(): clear(v)
    with section("saved, read again, seen by the others, deleted for everyone"):
        v.pick(NAME); v.fit(); v.tool("t.dim"); v.click(*A(0, 0), 2, -2); v.click(*A(800, 0), -2, -2); v.tool("t.ang"); v.click(*A(650, 0), 0, 1); v.click(*A(330, 80), 0, 1); v.d.get_by_role("button", name=re.compile("^" + T["save"])).click(); g.wait_for_timeout(400); check("it says that all see it", T["marksSaved"] in v.says(), v.says()); g.reload(); g.locator(".tab.file > button").first.click(); v.d.locator(".over").wait_for(timeout=30000); same("after a reload the marks are there", v.labels(), ["800", "45°"])
        o = Person(b, "Ogled"); o.file("Hopper body", "1606-10-01", "1606-10-01.pdf"); x = Sheet(o); x.pick(NAME); same("somebody else sees them", x.labels(), ["800", "45°"]); check("who may only look has no Shrani", x.d.get_by_role("button", name=re.compile("^" + T["save"])).count() == 0); x.tool("t.del"); e = x.d.locator(".mk.dim span").first.bounding_box(); [o.g.mouse.click(e["x"] + e["width"] / 2, e["y"] + e["height"] / 2) or o.g.wait_for_timeout(100) for _ in range(2)]; same("and cannot delete what others saved", x.labels(), ["800", "45°"]); x.pick("Drugi.dxf"); same("marks belong to their file only", x.labels(), []); o.c.close()
        v.fit(); v.tool("t.del"); e = v.d.locator(".mk.dim span").first.bounding_box(); a = (e["x"] + e["width"] / 2, e["y"] + e["height"] / 2); g.mouse.click(*a); g.wait_for_timeout(200); check("deleting a saved one asks for a second press", len(v.labels()) == 2 and T["del.sure"] in v.d.inner_text(), v.says()); g.mouse.click(*a); g.wait_for_timeout(400); same("the second press deletes it for everyone", one("SELECT count(*) FROM mark"), "1")
        with g.expect_download() as f: v.d.get_by_role("link", name=T["download"]).or_(v.d.get_by_role("button", name=T["download"])).first.click()
        same("Prenesi gives the file as it is in the folder", open(f.value.path(), "rb").read() == before[NAME], True)
    with section("the 3D tools"):
        v.d.get_by_label(T["file"], exact=True).select_option("1606-10-01 Plošča.stp"); d = g.locator(".view.d3:not([hidden])"); d.locator(".sc").wait_for(timeout=30000); same("the size of the model", d.locator(".sc").inner_text(), "400 × 200 × 8 mm"); tool = lambda n: d.locator("nav").get_by_role("button", name=T[n], exact=True).click(); says = lambda: (g.wait_for_timeout(100), d.get_by_role("status").inner_text())[1]
        def view(n, k_=1): tool("3.view"); P.dlg.get_by_role("button", name=T[n], exact=True).click(); g.wait_for_timeout(450); r = d.locator(".sheet").bounding_box(); s = min((r["width"] - 40) / 400, (r["height"] - 40) / 200) * k_; return lambda x, y: g.mouse.click(r["x"] + r["width"] / 2 + (x - 200) * s, r["y"] + r["height"] / 2 - (y - 100) * s)
        for zoom in (0, 1, -2):
            c = view("v.top", 1.4 ** zoom); [d.get_by_role("button", name=T["zoomIn" if zoom > 0 else "zoomOut"]).click() for _ in range(abs(zoom))]; g.wait_for_timeout(400); tool("3.meas"); at = lambda x, y: c(x, y)
            if zoom <= 0: at(30, 30); at(370, 30); check(f"zoom {zoom}: hole to hole 340 mm", "340 mm" in says() and "Ø 18" in says(), says()); d.get_by_role("button", name=T["cancel"], exact=True).click(); at(30, 30); at(30, 170); check(f"zoom {zoom}: the other way 140 mm", "140 mm" in says(), says())
            d.get_by_role("button", name=T["cancel"], exact=True).click() if d.get_by_role("button", name=T["cancel"], exact=True).count() else None; at(200, 100); check(f"zoom {zoom}: something is chosen in the middle", T["3.second"] in says(), says()); tool("3.spin")
        for n in ("v.front", "v.rear", "v.left", "v.right", "v.bottom", "v.iso", "v.top"): view(n); ink = d.locator("canvas").evaluate("(c) => { const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < x.length; i += 40) if (x[i]) n++; return n; }"); check(f"Pogled {T[n]}: the model is there", ink > 20, ink)
        c = view("v.top"); r = d.locator(".sheet").bounding_box(); m = g.mouse; m.move(r["x"] + 200, r["y"] + 200); m.down(); m.move(r["x"] + 420, r["y"] + 330, steps=8); m.up(); g.wait_for_timeout(400); tool("3.look"); g.mouse.click(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2 + 25); g.wait_for_timeout(600); check("Naravnost: no error, the model is there", d.locator(".sc").count() == 1); d.get_by_role("button", name=T["3.fit"], exact=True).click(); g.screenshot(path=f"{SHOTS}/3d.png")
        d.get_by_label(T["file"], exact=True).select_option("Sestav.step"); d.locator(".list3").wait_for(timeout=30000); same("the assembly: 11 pieces of 5 kinds", d.locator(".sc").inner_text(), X("3.pieces", n=11, k=5)); tool("3.apart"); g.wait_for_timeout(500); tool("3.apart"); d.locator(".list3 button").first.click(); d.get_by_role("button", name=T["3.only"]).click(); g.wait_for_timeout(300); check("Samo ta del: its own size", "mm" in d.locator(".sc").inner_text()); d.get_by_role("button", name=T["3.back"]).click(); same("Nazaj na sestav", d.locator(".sc").inner_text(), X("3.pieces", n=11, k=5))
    check("no error in the browser", not P.errors, P.errors[:3]); same("the files in the orders folder were not touched", {f: open(os.path.join(RISBE, f), "rb").read() for f in os.listdir(RISBE)} == before, True); b.close()
finish()
