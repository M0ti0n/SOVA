"""The floor with fingers, on a tablet. Real touch input through Chrome. On an EMPTY database; same variables as ui_test.py."""
import os
from playwright.sync_api import sync_playwright, expect
B = os.environ.get("SOVA_URL", "http://127.0.0.1:8095"); KOS = os.environ.get("KOS_URL", "http://127.0.0.1:8099"); KEY = os.environ.get("KOS_KEY", "kos_test")
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    c = b.new_context(viewport={"width": 1180, "height": 820}, locale="sl-SI", has_touch=True); g = c.new_page(); g.set_default_timeout(8000)
    errors = []; g.on("pageerror", lambda e: errors.append(str(e)))
    cdp = c.new_cdp_session(g)
    def touch(kind, *pts): cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(pts)]})
    def finger(a, z, hold=0, steps=12, up=True):
        touch("touchStart", a)
        if hold: g.wait_for_timeout(hold)
        for i in range(1, steps + 1): touch("touchMove", (a[0] + (z[0] - a[0]) * i / steps, a[1] + (z[1] - a[1]) * i / steps)); g.wait_for_timeout(16)
        if up: touch("touchEnd"); g.wait_for_timeout(300)
    mid = lambda q: (lambda r: (r["x"] + r["width"] / 2, r["y"] + r["height"] / 2))(q.bounding_box())
    btn = lambda n, q=None, exact=True: (q or g).get_by_role("button", name=n, exact=exact)
    zone = lambda n: g.get_by_role("region", name=n, exact=True); dlg = g.locator("dialog"); left = g.locator("#left"); ok = lambda s: print("ok ", s)

    g.goto(B); btn("Prijava").tap(); btn("SOVA", exact=False).first.tap(); g.get_by_role("menuitem", name="Nastavitve", exact=False).tap(); btn("Povezave", exact=False).tap(); kf = g.get_by_role("form", name="KOS")
    kf.get_by_label("Naslov KOS").fill(KOS); kf.get_by_label("Ključ").fill(KEY); kf.get_by_role("button", name="Preveri in shrani").tap(); expect(g.get_by_text("Povezano.", exact=False)).to_be_visible()
    btn("Operacije").first.tap(); btn("Ljudje").tap(); g.get_by_placeholder("Ime nove osebe").fill("Laserist"); btn("Dodaj").tap(); expect(btn("Laserist")).to_be_visible()
    finger(mid(btn("Laserist")), mid(zone("Laser")), hold=350); expect(zone("Laser").get_by_role("button", name="Laserist")).to_be_visible(); ok("a person, held and dragged with a finger")
    g.locator("#rail").get_by_role("button", name="Naročila", exact=True).tap(); btn("+ Dodaj naročilo iz KOS").tap(); dlg.get_by_placeholder("Številka, naziv ali kupec").fill("0668"); expect(dlg.locator(".parts li")).to_have_count(1); btn("Dodaj", dlg).tap(); expect(dlg.get_by_text("že v hali")).to_be_visible(); btn("Zapri", dlg).tap()
    expect(left.locator(".card")).to_have_count(2)

    btn("Pokaži N26-0668 kot drevo").tap(); T = g.locator("#tree"); T.get_by_role("button", name="Slide gate, ", exact=False).tap(); expect(T.locator(".ds button")).to_have_count(2); btn("Cel zaslon").tap(); T.locator(".ds button").first.tap(); expect(dlg.get_by_text("1606-20-0", exact=False).first).to_be_visible(); btn("Zapri", dlg).tap()
    btn("Zapri", T).tap(); expect(btn("Cel zaslon")).to_be_visible(); g.set_viewport_size({"width": 390, "height": 844}); assert g.evaluate("document.documentElement.scrollWidth") <= 390; g.set_viewport_size({"width": 1180, "height": 820}); btn("Operacije").first.tap(); ok("the tree of an order, with a finger, and on a phone")

    g.set_viewport_size({"width": 1180, "height": 330})   # a short screen: the list is longer than it
    top = lambda: left.evaluate("e => e.scrollTop"); card = left.locator(".card").first; card.scroll_into_view_if_needed(); y = mid(card)[1]; left.evaluate("(e, d) => e.scrollTop += d", y - 190); g.wait_for_timeout(100); at, t0 = mid(card), top(); assert t0 > 60 and at[1] < 230, (at, t0)
    finger(at, (at[0], at[1] + 90)); assert top() < t0 - 40, f"a quick swipe over a card must scroll the list: {t0} -> {top()}"
    expect(g.locator(".ghost")).to_have_count(0); ok("a quick swipe that starts on a card scrolls the list")
    g.set_viewport_size({"width": 1180, "height": 820}); left.evaluate("e => e.scrollTop = 0")

    card = left.get_by_role("button", name="Hopper body", exact=False)
    finger(mid(card), mid(zone("Laser")), hold=350, up=False); expect(g.locator(".ghost")).to_have_count(1); touch("touchEnd"); expect(zone("Laser").locator(".card")).to_have_count(1); expect(g.locator("#det")).to_have_count(0); ok("a sklop, held and dragged with a finger")
    a = mid(zone("Laser").locator(".card")); z = mid(zone("Predmontaža"))
    touch("touchStart", a); g.wait_for_timeout(350); touch("touchMove", (a[0] + 40, a[1] + 20)); touch("touchStart", (a[0] + 40, a[1] + 20), z); g.wait_for_timeout(100); touch("touchEnd"); g.wait_for_timeout(300)
    expect(g.locator(".ghost")).to_have_count(0); expect(dlg).to_be_hidden(); expect(zone("Laser").locator(".card")).to_have_count(1); ok("a second finger drops the drag; nothing moves")
    touch("touchStart", mid(zone("Laser").locator(".card"))); touch("touchEnd"); expect(g.locator("#det")).to_be_visible(); ok("a tap opens the sklop")
    g.locator("#det").get_by_role("button", name="Zapri").first.tap(); expect(g.locator("#det")).to_have_count(0); main = lambda: g.evaluate("document.getElementById('scroll').scrollLeft"); assert main() == 0
    a = mid(zone("Laser").locator(".card")); touch("touchStart", a); g.wait_for_timeout(350)
    for x in range(int(a[0]), 1165, 40): touch("touchMove", (x, a[1])); g.wait_for_timeout(16)
    touch("touchMove", (1165, a[1])); g.wait_for_timeout(1500); assert main() > 100 and g.evaluate("(m => m.scrollLeft + m.clientWidth >= m.scrollWidth - 2)(document.getElementById('scroll'))"), main(); touch("touchCancel"); g.wait_for_timeout(200)
    expect(g.locator(".ghost")).to_have_count(0); expect(zone("Laser").locator(".card")).to_have_count(1); ok("holding a card at the edge scrolls the floor to the zones off the screen")
    g.evaluate("document.getElementById('scroll').scrollLeft = 0")
    pen = lambda kind, q, n=1: cdp.send("Input.dispatchMouseEvent", {"type": kind, "x": q[0], "y": q[1], "button": "left", "buttons": n, "clickCount": 1, "pointerType": "pen"})
    a, z = mid(zone("Laser").locator(".card")), mid(zone("Plazma")); pen("mousePressed", a); g.wait_for_timeout(350)
    for i in range(1, 9): pen("mouseMoved", (a[0] + (z[0] - a[0]) * i / 8, a[1] + (z[1] - a[1]) * i / 8)); g.wait_for_timeout(16)
    pen("mouseReleased", z, 0); expect(zone("Plazma").locator(".card")).to_have_count(1); ok("a sklop, held and dragged with a pen")
    # two fingers on the floor: out to all buildings and back in; one held card from level to level
    def pinch(q, a, z):
        touch("touchStart", (q[0] - a, q[1]), (q[0] + a, q[1]))
        for i in range(1, 9): r = a + (z - a) * i / 8; touch("touchMove", (q[0] - r, q[1]), (q[0] + r, q[1])); g.wait_for_timeout(16)
        touch("touchEnd"); g.wait_for_timeout(500)
    g.locator("#det").get_by_role("button", name="Zapri").first.tap() if g.locator("#det").count() else None
    q = mid(zone("Strojna obdelava")); q = (min(q[0], 1000), q[1]); pinch(q, 150, 60); expect(g.locator("#site")).to_be_visible(); assert g.evaluate("visualViewport.scale") == 1
    pinch(mid(zone("Hala 1")), 50, 160); expect(g.locator("#hall")).to_be_visible(); pinch(mid(zone("Laser")), 40, 120); expect(g.locator("#zone")).to_have_attribute("aria-label", "Laser"); btn("Oddalji").tap(); expect(g.locator("#hall")).to_be_visible(); ok("two fingers go from the zone to all buildings and back")
    g.wait_for_timeout(400); a = mid(zone("Plazma").locator(".card")); z = mid(btn("Vse stavbe")); touch("touchStart", a); g.wait_for_timeout(350)
    def go(a, z):
        for i in range(1, 11): touch("touchMove", (a[0] + (z[0] - a[0]) * i / 10, a[1] + (z[1] - a[1]) * i / 10)); g.wait_for_timeout(16)
    go(a, z); expect(g.locator("#site")).to_be_visible(); g.wait_for_timeout(300); a, z = z, mid(zone("Hala 1").locator("header")); go(a, z); expect(g.locator("#hall")).to_be_visible(); g.wait_for_timeout(300); a, z = z, mid(zone("Laser")); go(a, z); expect(g.locator(".ghost")).to_have_count(1); touch("touchEnd")
    expect(zone("Laser").locator(".card")).to_have_count(1); expect(zone("Plazma").locator(".card")).to_have_count(0); ok("one held card opens the levels it rests on, and drops where it is let go")
    b.close()
assert not errors, errors
print("\nfingers work")
