"""3D models (STEP) in the order folder: found, opened, turned, measured, taken apart. On an EMPTY database; same variables as drawing_test.py.
The models in tests/models come from a CAD kernel, so their sizes are known: a plate of 400 x 200 x 8 with four holes of 18 at 340 x 140 and a countersunk one
of 12 in the middle, an assembly of 11 pieces, one file in inches, one in feet, one that is an assembly of the other kind (MAPPED_ITEM)."""
import json, os, re, shutil, urllib.request, http.cookiejar
from playwright.sync_api import sync_playwright, expect
B = os.environ.get("SOVA_URL", "http://127.0.0.1:8095"); KOS = os.environ.get("KOS_URL", "http://127.0.0.1:8099"); KEY = os.environ.get("KOS_KEY", "kos_test"); DIR = os.environ.get("DRAWINGS", "/tmp/sova-modeli")
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.environ.get("SHOTS") or os.path.join(HERE, "shots"); os.makedirs(OUT, exist_ok=True)
ok = lambda s: print("ok ", s)
R = os.path.join(DIR, "N26-0668 HOPPER", "RISBE"); os.makedirs(R, exist_ok=True)
for a, b in (("sestav", "Sestav.step"), ("plate", "1606-10-01 Plošča.stp"), ("inch", "Palci.step"), ("feet", "Čevlji.STEP"), ("mapped", "Preslikan.step"), ("curved", "Okrogli.step"), ("plate", "1606-10-03.step")): shutil.copy(os.path.join(HERE, "models", a + ".step"), os.path.join(R, b))
open(os.path.join(R, "Pokvarjen.step"), "w").write("ni STEP"); open(os.path.join(R, "Prazen.step"), "w").write("ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n")
LINES = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 420 297]>>endobj\ntrailer<</Root 1 0 R>>\n"
for n in ("1606-10-01.pdf", "1606-10-02.pdf"): open(os.path.join(R, n), "wb").write(LINES)

op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(m, p, d=None, want=200):
    r = urllib.request.Request(B + "/api" + p, method=m, data=None if d is None else json.dumps(d).encode(), headers={"Content-Type": "application/json"})
    try: x = op.open(r); code, body = x.status, x.read()
    except urllib.error.HTTPError as e: code, body = e.code, e.read()
    assert code == want, (m, p, code, body[:300]); return json.loads(body) if body[:1] in b"{[" else body
call("POST", "/auth/signin", {"name": "Admin", "password": ""}); call("PUT", "/settings/kos", {"url": KOS, "key": KEY})
kid = next(o["kosId"] for o in call("GET", "/kos/orders?q=0668")["orders"] if o["number"] == "N26-0668"); oid = call("POST", "/orders", {"kosId": kid})["id"]; call("PUT", "/settings/drawings", {"path": DIR})
f = call("GET", f"/orders/{oid}/files")
assert f["models"] == {"1606-10-01": ["1606-10-01 Plošča.stp"], "1606-10-03": ["1606-10-03.step"]}, f["models"]
assert f["of"]["1606-10-01"] == ["1606-10-01.pdf"] and "1606-10-03" in f["missing"] and "Sestav.step" in f["other"] and "1606-10-03.step" not in f["other"], f; ok("a model belongs to its drawing, and does not count as the drawing")

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    def page(w=1280, h=800, **k):
        c = b.new_context(viewport={"width": w, "height": h}, locale="sl-SI", **k); g = c.new_page(); g.set_default_timeout(15000)
        g.on("pageerror", lambda e: errors.append(str(e))); g.on("console", lambda m: errors.append(m.text) if m.type == "error" and "401" not in m.text else None)
        g.goto(B); g.get_by_label("Ime").fill("Admin"); g.get_by_role("button", name="Prijava").click(); expect(g.locator("#hall")).to_be_visible(); return c, g
    class M:
        """the open model; at(): a point of the plate seen from above, in mm"""
        def __init__(s, g): s.g = g; s.d = g.locator(".view.d3:not([hidden])"); s.sheet = s.d.locator(".sheet")
        def pick(s, name): s.g.locator(".view:not([hidden])").get_by_label("Datoteka").select_option(name); expect(s.d.locator(".sc")).to_be_visible(timeout=30000); s.rest()
        def size(s): return s.d.locator(".sc").inner_text()
        def rest(s): s.g.wait_for_timeout(450)
        def tool(s, n): s.d.locator("nav").get_by_role("button", name=n, exact=True).click()
        def view(s, n): s.tool("Pogled"); s.g.locator("dialog").get_by_role("button", name=n, exact=True).click(); s.rest(); r = s.sheet.bounding_box(); s.r = r; s.s = min((r["width"] - 40) / 400, (r["height"] - 40) / 200)
        def at(s, x, y): return s.r["x"] + s.r["width"] / 2 + (x - 200) * s.s, s.r["y"] + s.r["height"] / 2 - (y - 100) * s.s
        def click(s, x, y): s.g.mouse.click(*s.at(x, y))
        def says(s, *l):
            for x in l: expect(s.d.get_by_role("status")).to_contain_text(x)
        def ink(s): return s.g.evaluate("() => { const c = document.querySelector('.view.d3:not([hidden]) canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n / (c.width * c.height); }")
    c, g = page(); g.locator("#left").get_by_role("button", name="Hopper body", exact=False).click(); g.locator("#det").get_by_role("button", name="1606-10-01", exact=False).click(); g.locator("dialog").get_by_role("button", name="3D: 1606-10-01 Plošča.stp").click()
    m = M(g); expect(m.d.locator(".sc")).to_have_text("400 × 200 × 8 mm"); m.rest(); g.screenshot(path=f"{OUT}/40-plate.png"); assert .1 < m.ink() < .9, m.ink(); ok("opens a model from its drawing")

    m.view("Od zgoraj"); m.tool("Mera"); m.click(30, 30); m.says("Krog: Ø 18 mm"); m.click(370, 30); m.says("Med osema: 340 mm", "Ø 18 mm"); g.screenshot(path=f"{OUT}/41-measure.png"); ok("a tap into a hole takes the hole; two holes: the distance of their axes")
    m.click(30, 170); m.click(0, 100); m.says("30 mm"); ok("a hole and an edge")
    m.click(0, 100); m.says("Krog: Ø 18 mm"); m.d.get_by_role("button", name="Prekliči").click(); m.says("Izberi oglišče")   # tapped again: out
    m.click(0, 100); m.click(400, 100); m.says("Razdalja med robovoma: 400 mm"); m.click(0, 0); m.says("Oglišče"); m.click(400, 200); m.says("Razdalja: 447,21 mm", "ΔX 400", "ΔY 200"); ok("edges and corners")
    m.click(300, 60); m.says("Ravna ploskev"); m.view("Od spodaj"); m.click(120, 60); m.says("Razdalja med ploskvama: 8 mm"); ok("the thickness, from one side to the other")
    m.tool("Vrti"); m.view("Prostorsko"); m.tool("Naravnost"); r = m.sheet.bounding_box(); g.mouse.click(r["x"] + r["width"] / 2 - 60, r["y"] + r["height"] / 2); m.rest(); g.screenshot(path=f"{OUT}/42-look.png")

    for name, want in (("Palci.step", "254 × 127 × 25,4 mm"), ("Čevlji.STEP", "254 × 127 × 25,4 mm"), ("Preslikan.step", "Kosov: 2, različnih: 1")): m.pick(name); assert m.size() == want, (name, m.size())
    ok("inches, feet, and an assembly of mapped shapes")
    m.pick("Okrogli.step"); g.screenshot(path=f"{OUT}/43-round.png"); ok("balls, rings and cones")
    for name, want in (("Pokvarjen.step", "Te datoteke STEP ni mogoče prebrati."), ("Prazen.step", "Te datoteke STEP ni mogoče prebrati.")): m.d.get_by_label("Datoteka").select_option(name); expect(m.d.locator(".wait")).to_contain_text(want)
    ok("a file that is no model says so")

    m.pick("Sestav.step"); assert m.size() == "Kosov: 11, različnih: 5", m.size(); g.screenshot(path=f"{OUT}/44-assembly.png"); part = lambda n: m.d.locator(".list3").get_by_role("button", name=n, exact=False)
    expect(part("1606-10-01_P3 Plošča")).to_be_visible(); expect(part("Vijak M16")).to_contain_text("3×"); part("Vijak").click(); m.says("Vijak M16"); expect(m.d.get_by_role("button", name="Odpri risbo")).to_have_count(0); g.screenshot(path=f"{OUT}/45-chosen.png")
    m.tool("Razstavi"); m.rest(); g.screenshot(path=f"{OUT}/46-apart.png"); m.tool("Razstavi"); m.d.get_by_role("button", name="Samo ta del").click(); m.rest(); expect(m.d.locator(".sc")).to_contain_text("60 mm"); g.screenshot(path=f"{OUT}/47-only.png"); m.d.get_by_role("button", name="Nazaj na sestav").click(); expect(m.d.locator(".sc")).to_have_text("Kosov: 11, različnih: 5")
    part("Plošča").click(); m.d.get_by_role("button", name="Odpri risbo").click(); expect(g.locator(".tab.on")).to_contain_text("R1606-10-01"); expect(g.locator(".tab.file")).to_have_count(2); ok("an assembly: every piece in its place, taken apart, one part alone, its drawing")

    g.locator(".tab.file > button").first.click(); shutil.copy(os.path.join(HERE, "models", "plate.step"), os.path.join(R, "Sestav.step")); g.locator("#top").get_by_role("button", name="Operacije").click(); g.locator(".tab.file > button").first.click(); expect(m.d.locator(".sc")).to_have_text("400 × 200 × 8 mm"); ok("a model changed on the server is read again")
    m.d.get_by_label("Datoteka").select_option("1606-10-01.pdf"); expect(g.locator(".view.d3:not([hidden])")).to_have_count(0); expect(g.locator(".view:not([hidden]) nav")).to_contain_text("Pomožna črta"); M(g).pick("1606-10-01 Plošča.stp"); assert M(g).size() == "400 × 200 × 8 mm"; ok("from a drawing to a model and back, in one tab"); c.close()

    shutil.copy(os.path.join(HERE, "models", "sestav.step"), os.path.join(R, "Sestav.step")); c, g = page(390, 844, has_touch=True, is_mobile=True, device_scale_factor=2)
    g.evaluate("(o) => localStorage.setItem([...Object.keys(localStorage)].find((k) => k.includes('tabs')) ?? 'x', JSON.stringify([{ ord: o, name: 'Sestav.step' }]))", oid); g.reload(); g.locator(".tab.file > button").first.tap(); m = M(g); expect(m.d.locator(".list3")).to_be_visible(timeout=30000); m.rest(); g.screenshot(path=f"{OUT}/48-phone.png")
    assert g.evaluate("document.documentElement.scrollWidth") <= 390; r = m.sheet.bounding_box(); cdp = c.new_cdp_session(g); X, Y = r["x"] + r["width"] / 2, r["y"] + r["height"] / 2; before = m.ink()
    def touch(kind, *pts): cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(pts)]})
    touch("touchStart", (X - 40, Y), (X + 40, Y)); [touch("touchMove", (X - 40 - d, Y), (X + 40 + d, Y)) for d in range(0, 90, 15)]; touch("touchEnd"); m.rest(); assert m.ink() > before * 1.15, (before, m.ink()); g.screenshot(path=f"{OUT}/49-pinch.png")
    touch("touchStart", (X, Y)); [touch("touchMove", (X + d, Y + d)) for d in range(0, 90, 15)]; touch("touchEnd"); m.rest(); g.screenshot(path=f"{OUT}/49-turned.png"); ok("two fingers zoom, one turns, on a phone")
    b.close()
assert not errors, errors
print("\nmodels work")
