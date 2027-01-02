"""Drawings: found in the orders folder, opened, measured with a mouse, fingers and a pen, saved. On an EMPTY database; same variables as ui_test.py,
and DRAWINGS: an empty folder SOVA can read, for the sample drawings. DXF needs ezdxf (pip install ezdxf) here and on the server."""
import json, os, re, urllib.request, http.cookiejar
from playwright.sync_api import sync_playwright, expect
import sample_drawings
B = os.environ.get("SOVA_URL", "http://127.0.0.1:8095"); KOS = os.environ.get("KOS_URL", "http://127.0.0.1:8099"); KEY = os.environ.get("KOS_KEY", "kos_test"); DIR = os.environ.get("DRAWINGS", "/tmp/sova-narocila")
OUT = os.environ.get("SHOTS") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots"); os.makedirs(OUT, exist_ok=True)
sample_drawings.main(DIR); ok = lambda s: print("ok ", s)

op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(m, p, d=None, want=200, who=op):
    r = urllib.request.Request(B + "/api" + p, method=m, data=None if d is None else json.dumps(d).encode(), headers={"Content-Type": "application/json"})
    try: x = who.open(r); code, body = x.status, x.read()
    except urllib.error.HTTPError as e: code, body = e.code, e.read()
    assert code == want, (m, p, code, body[:300]); return json.loads(body) if body[:1] in b"{[" and body else body
q = urllib.parse.quote
call("POST", "/auth/signin", {"name": "Admin", "password": ""}); call("POST", "/users", {"name": "Zaslon", "role": "viewer"}); call("PUT", "/settings/kos", {"url": KOS, "key": KEY})
kid = next(o["kosId"] for o in call("GET", "/kos/orders?q=0668")["orders"] if o["number"] == "N26-0668"); oid = call("POST", "/orders", {"kosId": kid})["id"]
assert call("GET", f"/orders/{oid}/files", want=400)["code"] == "drawingsNotSet"
for bad, code in ((r"\\server\narocila", "drawingsPath"), ("narocila", "drawingsPath"), ("/ni/te/mape", "drawingsFolder")): assert call("PUT", "/settings/drawings", {"path": bad}, 400)["code"] == code
assert call("PUT", "/settings/drawings", {"path": DIR})["folders"] == 2; tools = call("GET", "/settings/drawings")["tools"]; assert tools["dxf"], tools
f = call("GET", f"/orders/{oid}/files")
assert f["of"]["1606-10-01"] == ["1606-10-01.pdf", "1606-10-01 Plosca.dxf"] and f["of"]["1606-20-01"] == ["1606-20-01_star nacrt.pdf"], f["of"]
assert set(f["missing"]) == {"1606-10-03", "1606-10-04", "1606-20-02"} and f["other"] == ["scan001.pdf"] and len(f["files"]) == 5, f; ok("finds the order's folder and its drawings, lists what is missing and what is left over")
for bad in ("../../../../etc/passwd", "/etc/passwd", "zapiski.txt", "~$zacasna.dxf", "", "../RISBE/scan001.pdf"): assert call("GET", f"/orders/{oid}/file?name={q(bad)}", want=404)["code"] == "fileGone"
before = {n: (os.path.getmtime(p), open(p, "rb").read()) for r, _, fs in os.walk(DIR) for n in fs for p in [os.path.join(r, n)]}
view = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())); call("POST", "/auth/signin", {"name": "Zaslon", "password": ""}, who=view)
assert call("POST", f"/orders/{oid}/marks", {"file": "scan001.pdf", "page": 0, "marks": [{"t": "aid"}]}, 403, view)["code"] == "viewOnly"; call("GET", "/settings/drawings", want=403, who=view); call("GET", f"/orders/{oid}/sheets?name={q('1606-10-02.dxf')}", who=view)
assert call("GET", f"/orders/{oid}/files", want=401, who=urllib.request.build_opener())["code"] == "signInFirst"; ok("no other file can be opened, viewers cannot save, strangers see nothing")

sample_drawings.more(DIR)
for name in ("Inventor.dxf", "Inventor AutoCAD.dxf"):   # all views lie in one place of the model, each belongs to its own window
    r = call("GET", f"/orders/{oid}/sheets?name={q(name)}")["sheets"][0]; assert sorted(e[3] for e in r["ents"] if e[0] == "c") == [2, 3, 4, 8] and sorted((round(v[4], 3), *v[5:]) for v in r["views"]) == [(.1, 3), (.1, 3), (.2,), (.4,)] and "Ø" in {t[0] for t in r["texts"]}, r["views"]
    os.remove(next(os.path.join(x, name) for x, _, l in os.walk(DIR) if name in l))
ok("an Inventor drawing: its views are separate, its symbols are symbols, a view with a piece left out is known, by a dimension and by its break marks")

sample_drawings.assembly(os.path.join(DIR, "N26-0668 HOPPER", "RISBE", "Pozicije.dxf")); sample_drawings.inventor(os.path.join(DIR, "N26-0668 HOPPER", "RISBE", "Inventor.dxf"))   # for snapping, below
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    def page(user, **k):
        c = b.new_context(viewport={"width": 1280, "height": 800}, locale="sl-SI", **k); g = c.new_page(); g.set_default_timeout(10000)
        g.on("pageerror", lambda e: errors.append(str(e))); g.on("console", lambda m: errors.append(m.text) if m.type == "error" and "401" not in m.text else None)
        g.goto(B); g.get_by_label("Ime").fill(user); g.get_by_role("button", name="Prijava").click(); expect(g.locator("#hall")).to_be_visible(); return c, g
    class V:
        """the drawing on the screen: positions in mm on the sheet"""
        def __init__(s, g, w, h): s.g, s.w, s.h = g, w, h; s.d = g.locator(".view:not([hidden])"); s.sheet = s.d.locator(".sheet"); s.fit()
        def fit(s): s.d.get_by_role("button", name="Cel list").click(); r = s.sheet.bounding_box(); s.r = r; s.s = min((r["width"] - 16) / s.w, (r["height"] - 16) / s.h); s.ox = r["x"] + (r["width"] - s.w * s.s) / 2; s.oy = r["y"] + (r["height"] + s.h * s.s) / 2; s.g.wait_for_timeout(300)
        def at(s, x, y, dx=0, dy=0): return s.ox + x * s.s + dx, s.oy - y * s.s + dy
        def tool(s, n): s.d.locator("nav").get_by_role("button", name=n, exact=True).click()
        def click(s, *a): s.g.mouse.move(*s.at(*a)); s.g.mouse.down(); s.g.mouse.up()
        def labels(s): return s.d.locator(".mk span").all_inner_texts()
        def want(s, *l): expect(s.d.locator(".mk span")).to_have_text(list(l))
        def btn(s, n): return s.d.get_by_role("button", name=n)
    def openfile(g, sklop, no, file):
        g.locator("#left").get_by_role("button", name=sklop, exact=False).click(); g.locator("#det").get_by_role("button", name=no, exact=False).click(); g.locator("dialog").get_by_role("button", name=file, exact=False).first.click(); expect(g.locator(".view:not([hidden]) .over")).to_be_visible(timeout=30000)
    def pick(v, name): v.d.get_by_label("Datoteka").select_option(name); expect(v.d.locator(".over")).to_be_visible(timeout=30000); v.g.wait_for_timeout(300)

    c, g = page("Admin")
    openfile(g, "Hopper body", "1606-10-01", "1606-10-01.pdf"); pick(V(g, 420, 297), "1606-10-01 Plosca.dxf"); v = V(g, 420, 297); expect(v.d.locator(".sc")).to_have_text("Merilo: 1:5, 1:2")
    snaps = lambda x, y, n: (g.mouse.move(*v.at(x, y)), expect(v.d.locator(".now text")).to_have_text(n) if n else expect(v.d.locator(".now text")).to_have_count(0))
    pick(v, "Inventor.dxf"); v.fit(); v.tool("Mera"); snaps(60, 130.5, None); snaps(60, 140.5, "na črti"); v.btn("Lovljenje").click(); g.screenshot(path=f"{OUT}/20-snap.png"); v.btn("Kotirne črte").click(); v.btn("Zapri").click(); snaps(60, 130.5, "na črti"); v.btn("Lovljenje").click(); v.btn("Kotirne črte").click(); v.btn("Zapri").click(); snaps(60, 130.5, None); pick(v, "1606-10-01 Plosca.dxf"); v.fit(); os.remove(os.path.join(DIR, "N26-0668 HOPPER", "RISBE", "Inventor.dxf")); ok("snaps to dimension lines only when that is switched on")
    # the plate is 850 x 400 at 1:5: its corners lie at 45,160 and 215,240 on the sheet; the pointer is a few pixels off
    v.tool("Mera"); v.click(45, 160, 5, 4); v.click(215, 160, -4, 5); v.want("850"); v.click(45, 200, 0, 0) ; v.d.locator("footer").get_by_role("button", name="Prekliči").click()
    v.click(100, 160, 0, 3); v.click(120, 240, 0, 4); v.want("850", "400"); ok("snaps to corners and lines, reads the 1:5 of the view")
    v.tool("Ø in R"); v.click(57, 172, 2.2 * v.s + 2, 0); v.want("850", "400", "Ø 22"); v.click(295 + 25 + 8, 0, 0, 0); v.want("850", "400", "Ø 22")
    v.tool("Lok"); v.click(57, 172, 2.2 * v.s, 0); expect(v.d.get_by_role("status")).to_have_text("Cel krog nima koncev. Njegov obseg je 69,12 mm."); v.click(161, 200); expect(v.d.get_by_role("status")).to_have_text("Dolžina loka je 94,25 mm (R 30, 180°)."); v.want("850", "400", "Ø 22", "94,25"); g.screenshot(path=f"{OUT}/20-arc.png")
    v.d.locator("footer").get_by_role("button", name="Razveljavi").click(); v.want("850", "400", "Ø 22"); ok("the length along an arc; a full circle says its circumference")
    v.tool("Mera X/Y"); v.click(45, 160); v.click(215, 240); g.mouse.move(*v.at(130, 268)); expect(v.d.locator(".now .mk span")).to_have_text("850"); v.click(235, 200); v.want("850", "400", "Ø 22", "400"); v.click(45, 160); v.click(215, 240); v.click(130, 268); v.want("850", "400", "Ø 22", "400", "850")
    v.tool("Briši"); v.click(235, 170); v.click(80, 268); v.want("850", "400", "Ø 22"); v.btn("Razveljavi").click(); v.want("850", "400", "Ø 22", "850"); v.click(80, 268); v.want("850", "400", "Ø 22"); ok("a dimension along X or Y, by its place; deleted with a tap, and brought back")
    v.tool("Mera"); v.click(45, 160); v.click(320, 200); expect(v.d.get_by_role("status")).to_have_text("Točki sta v različnih pogledih risbe."); v.want("850", "400", "Ø 22"); ok("circles; refuses to measure from one view to another")
    v.tool("Kot"); v.click(130, 160, 0, 2); v.click(215, 200, 2, 0); assert "90°" in v.labels()
    v.tool("Pomožna črta"); v.click(57, 172, 3, 3); v.click(57, 228, 3, 3); expect(v.d.locator(".mk.aid line")).to_have_count(1)
    v.tool("Mera"); v.click(57, 262, 4, 0); v.click(215, 160, 0, 0); assert "790" in v.labels(), v.labels(); ok("angle, an aid line, and a dimension from the aid line")
    v.tool("Opomba"); v.click(203, 228); v.d.get_by_label("Opomba", exact=True).last.fill("Preveri to luknjo"); v.btn("V redu").click(); assert "Preveri to luknjo" in v.labels(); g.screenshot(path=f"{OUT}/20-drawing.png")
    v.tool("Izberi"); n = len(v.labels()); first = v.d.locator(".mk.dim span").first.bounding_box(); g.mouse.click(first["x"] + 10, first["y"] + 8); expect(v.d.get_by_role("status")).to_contain_text("Še ni shranjeno")
    a = v.at(215, 160); g.mouse.move(*a); g.mouse.down(); g.mouse.move(*v.at(203, 172, 3, 3), steps=5); g.mouse.up(); expect(v.d.locator(".mk.dim span").first).not_to_have_text("850"); ok("corrects a point by dragging it")
    g.keyboard.press("Delete"); assert len(v.labels()) == n - 1; v.d.locator("nav button").first.press("Control+z"); assert len(v.labels()) == n - 2; ok("delete and undo with keys")
    n = v.labels(); g.locator("#top").get_by_role("button", name="Operacije").click(); expect(g.locator("#hall")).to_be_visible(); expect(v.d).to_have_count(0); expect(g.locator(".tab.file")).to_contain_text("●")
    openfile(g, "Slide gate", "1606-20-01", "star nacrt"); expect(g.locator(".tab.file")).to_have_count(2); expect(g.locator(".tab.on")).to_contain_text("1606-20-01_star nacrt"); g.screenshot(path=f"{OUT}/20-tabs.png"); g.locator(".tab.on .tx").click(); expect(g.locator(".tab.file")).to_have_count(1)
    g.locator(".tab.file > button").first.click(); g.wait_for_timeout(200); assert v.labels() == n; ok("drawings in tabs: another one opens beside it, and what was drawn is still there")
    g.locator(".tab.on .tx").click(); expect(v.d.get_by_text("Neshranjenih oznak", exact=False)).to_be_visible(); v.d.locator(".ask").get_by_role("button", name="Shrani", exact=True).click(); expect(v.d).to_have_count(0); expect(g.locator("#hall")).to_be_visible(); expect(g.locator(".tab.file")).to_have_count(0)
    c2, g2 = page("Zaslon", has_touch=True); openfile(g2, "Hopper body", "1606-10-01", "1606-10-01.pdf"); w = V(g2, 420, 297); pick(w, "1606-10-01 Plosca.dxf"); w.fit(); w.want("400", "Ø 22", "90°", "790"); expect(w.btn("Shrani")).to_have_count(0); ok("saved for everyone; who can only look, measures but cannot save")

    # fingers and a pen, on the viewer's tablet
    cdp = c2.new_cdp_session(g2); touch = lambda k, *pts: cdp.send("Input.dispatchTouchEvent", {"type": k, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(pts)]})
    def rest(a, z, shot=None):
        touch("touchStart", a); g2.wait_for_timeout(300)
        for i in range(1, 6): touch("touchMove", (a[0] + (z[0] - a[0]) * i / 5, a[1] + (z[1] - a[1]) * i / 5)); g2.wait_for_timeout(16)
        expect(w.d.locator(".lens")).to_be_visible()
        if shot: g2.wait_for_timeout(200); g2.screenshot(path=f"{OUT}/{shot}.png")
        touch("touchEnd"); g2.wait_for_timeout(50)
    w.tool("Mera"); rest(w.at(60, 190), w.at(45, 160, 10, 8), "21-finger"); expect(w.d.locator(".lens")).to_have_count(0); rest(w.at(200, 190), w.at(215, 160, -12, 6)); w.want("400", "Ø 22", "90°", "790", "850"); ok("a resting finger brings up the magnifier; lifting places the point")
    x0 = w.d.locator(".mk.dim span").first.bounding_box()["x"]; a = w.at(300, 60); touch("touchStart", a)
    for i in range(1, 9): touch("touchMove", (a[0] - 12 * i, a[1])); g2.wait_for_timeout(16)
    touch("touchEnd"); g2.wait_for_timeout(100); assert abs(x0 - 96 - w.d.locator(".mk.dim span").first.bounding_box()["x"]) < 14; w.want("400", "Ø 22", "90°", "790", "850"); ok("a moving finger moves the sheet, also with a tool on")
    touch("touchStart", (600, 400)); g2.wait_for_timeout(300); touch("touchStart", (600, 400), (700, 400)); touch("touchMove", (550, 400), (750, 400)); touch("touchEnd"); g2.wait_for_timeout(100); expect(w.btn("Prekliči")).to_have_count(0); w.want("400", "Ø 22", "90°", "790", "850"); ok("a second finger cancels the point; two fingers zoom")
    w.fit(); pen = lambda k, a, n=1: cdp.send("Input.dispatchMouseEvent", {"type": k, "x": a[0], "y": a[1], "button": "left" if k != "mouseMoved" or n else "none", "buttons": n, "clickCount": 1, "pointerType": "pen"})
    w.btn("Razveljavi").click(); w.tool("Mera"); pen("mouseMoved", w.at(45, 240, 5, 5), 0); expect(w.d.locator(".now text")).to_have_text("konec")
    for a in (w.at(45, 240, 4, 3), w.at(215, 240, -3, 4)): pen("mousePressed", a); pen("mouseReleased", a, 0)
    w.want("400", "Ø 22", "90°", "790", "850"); t = w.at(100, 100); touch("touchStart", t); g2.wait_for_timeout(350); expect(w.d.locator(".lens")).to_have_count(0); touch("touchEnd"); expect(w.btn("Prekliči")).to_have_count(0); ok("the pen shows the snap before it touches and draws at once; after it, fingers draw nothing")

    # a PDF with lines, and a scan
    pick(w, "1606-10-01.pdf"); w.fit(); expect(w.d.locator(".sc")).to_contain_text("ni nastavljeno"); w.tool("Mera"); expect(w.d.get_by_role("status")).to_contain_text("nima podatka o merilu")
    w.click(60, 100, 4, 3); w.click(230, 100, -3, 4); w.d.get_by_label("Prava mera [mm]").fill("850"); w.btn("V redu").click(); expect(w.d.locator(".sc")).to_have_text("Merilo: 1:5"); w.click(60, 180, 3, 3); w.click(60, 100, 3, 3); w.want("400"); w.tool("Ø in R"); w.click(190, 140, 10 * w.s, 0); w.want("400", "Ø 100"); g2.screenshot(path=f"{OUT}/22-pdf.png"); ok("a PDF: scale from one known dimension, then exact snapping")
    pick(w, "scan001.pdf"); w.h = 297; w.fit(); expect(w.d.get_by_role("status")).to_contain_text("približne"); w.tool("Merilo"); w.click(70.6, 190); w.click(317.3, 190); w.d.get_by_label("Prava mera [mm]").fill("700"); w.btn("V redu").click(); w.click(70.6, 190); w.click(70.6, 85); assert w.labels()[0].startswith("≈ 29") or w.labels()[0].startswith("≈ 30"), w.labels(); g2.screenshot(path=f"{OUT}/23-scan.png"); ok("a scan: measured values are marked as approximate")
    pick(w, "1606-10-02.dxf"); w.w, w.h = 884.2, 574.93; w.fit(); w.tool("Mera"); w.click(17.1, 77.4, 3, 3); w.click(867.1, 77.4, -3, 3); w.want("850"); ok("an old drawing without sheets, 1:1")

    # a position on the drawing, and one view alone
    pick(w, "Pozicije.dxf"); w.w, w.h = 420, 297; w.fit(); w.d.get_by_role("button", name="Poišči na risbi").click(); F = w.d.locator(".fnd"); fb = lambda n: F.get_by_role("button", name=n, exact=True); expect(F.get_by_role("button")).to_have_text(["P1", "P2", "P4"]); fb("P2").click(); expect(w.d.locator(".hit.on")).to_have_count(1); expect(w.d.locator(".hit")).to_have_count(1); g2.wait_for_timeout(400); g2.screenshot(path=f"{OUT}/28-position.png")
    c1 = w.d.locator(".hit.on .pt").bounding_box(); s1 = w.sheet.bounding_box(); assert s1["x"] < c1["x"] < s1["x"] + s1["width"] and s1["y"] + 60 < c1["y"] < s1["y"] + s1["height"], (c1, s1); ok("a position is found by its balloon, with the place its line points to")
    fb("P4").click(); expect(w.d.locator(".hit")).to_have_count(2); fb("1 od 2, naslednje").click(); expect(fb("2 od 2, naslednje")).to_be_visible(); box = F.get_by_role("searchbox"); box.fill("top fr"); box.press("Enter"); expect(w.d.locator(".hit")).to_have_count(1); box.fill("P9"); box.press("Enter"); expect(w.d.get_by_role("status")).to_have_text("Na risbi ni: P9"); expect(w.d.locator(".hit")).to_have_count(0); w.d.get_by_role("button", name="Poišči na risbi").click(); expect(F).to_have_count(0); ok("a position in two places, a text, and one that is not there")
    w.tool("Izberi"); w.fit(); w.d.get_by_role("button", name="En pogled").click(); expect(w.d.locator(".vw")).to_contain_text(re.compile("Pogled . od 2")); expect(w.d.locator(".veil")).to_have_count(1); g2.wait_for_timeout(300); g2.screenshot(path=f"{OUT}/29-one-view.png"); r = w.sheet.bounding_box(); g2.mouse.dblclick(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2); expect(w.d.locator(".veil")).to_have_count(0)
    w.fit(); g2.mouse.dblclick(*w.at(350, 178)); expect(w.d.locator(".vw")).to_contain_text("Pogled 2 od 2"); w.d.get_by_role("button", name="Naslednji pogled").click(); expect(w.d.locator(".vw")).to_contain_text("Pogled 1 od 2"); w.tool("Mera"); w.fit(); expect(w.d.locator(".veil")).to_have_count(0); w.tool("Izberi"); ok("one view alone, by the button or a double click, and the next one")
    g2.set_viewport_size({"width": 390, "height": 844}); g2.wait_for_timeout(400); w.d.get_by_role("button", name="Poišči na risbi").click(); fb("P2").click(); g2.wait_for_timeout(400); g2.screenshot(path=f"{OUT}/30-position-phone.png"); a_, b_ = F.bounding_box(), w.sheet.bounding_box(); assert b_["y"] <= a_["y"] and a_["y"] + a_["height"] < b_["y"] + b_["height"] / 2 and a_["x"] + a_["width"] <= 390, (a_, b_); assert g2.evaluate("document.documentElement.scrollWidth") <= 390; w.d.get_by_role("button", name="Poišči na risbi").click(); g2.set_viewport_size({"width": 1280, "height": 800}); ok("the search fits a phone too")
    g2.reload(); expect(g2.locator(".tab.file")).to_have_count(1); g2.locator(".tab.file > button").first.click(); expect(w.d.locator(".over")).to_be_visible(timeout=30000); ok("open tabs are there again after a reload"); g2.locator(".tab.on .tx").click(); expect(w.d).to_have_count(0)

    # settings of the device
    g2.get_by_role("button", name="SOVA", exact=False).first.click(); g2.get_by_role("menuitem", name="Nastavitve", exact=False).click(); expect(g2.get_by_role("button", name="Povezave", exact=False)).to_have_count(0); g2.get_by_role("button", name="Ta naprava").click(); g2.get_by_role("button", name="Velika", exact=False).click(); g2.get_by_role("button", name="Prsti", exact=True).click(); g2.screenshot(path=f"{OUT}/24-device.png")
    h = g2.get_by_role("button", name="Operacije").bounding_box()["height"]; assert h >= 50, h; g2.reload(); assert g2.evaluate("[document.documentElement.dataset.size, document.documentElement.dataset.input].join()") == "large,touch"; g2.screenshot(path=f"{OUT}/25-large.png")
    assert g.evaluate("document.documentElement.dataset.size") == "normal"; openfile(g2, "Hopper body", "1606-10-01", "Plosca.dxf"); w = V(g2, 420, 297); w.tool("Mera"); pen("mousePressed", w.at(45, 160, 12, 9)); g2.wait_for_timeout(300); expect(w.d.locator(".lens")).to_be_visible(); g2.screenshot(path=f"{OUT}/26-large-drawing.png"); pen("mouseReleased", w.at(45, 160, 12, 9), 0); ok("settings stay on the device; with Prsti a pen gets the magnifier too")
    g2.set_viewport_size({"width": 390, "height": 844}); g2.wait_for_timeout(500); w.fit(); g2.screenshot(path=f"{OUT}/27-phone.png"); assert g2.evaluate("document.documentElement.scrollWidth") <= 390
    b.close()
assert not errors, errors
os.remove(os.path.join(DIR, "N26-0668 HOPPER", "RISBE", "Pozicije.dxf"))   # made by this test after it looked at the folder
assert before == {n: (os.path.getmtime(p), open(p, "rb").read()) for r, _, fs in os.walk(DIR) for n in fs for p in [os.path.join(r, n)]}; ok("nothing in the orders folder was changed")
print("\ndrawings work")
