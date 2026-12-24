"""A full floor: 12 machines, about 1,900 drawings. The limits are wide; a check that fails means that people would wait."""
import concurrent.futures as cf, statistics
from playwright.sync_api import sync_playwright
from lib import *
k = Kos(); a = start(k); T = texts(); D = 0
def took(what, limit, f, times=5):
    t = []
    for _ in range(times): x = time.time(); r = f(); t.append(time.time() - x)
    m = statistics.median(t); check(f"{what}: {m * 1000:.0f} ms (limit {limit * 1000:.0f})", m <= limit, [round(x, 2) for x in t]); return r
with section("reading the orders"):
    t = []
    for n in range(1, 13): machine(k, id=n, number=f"N26-02{n:02d}", name=f"STROJ {n}", each=20, seed=n, sklopi=[f"Sklop {c}" for c in "ABCDEFGH"]); x = time.time(); r = a("POST", "/api/orders", kosId=n); t.append(time.time() - x); assert r[0] == 200, r
    check(f"an order of 160 drawings: {max(t):.1f} s at most (limit 20)", max(t) < 20, t); s = a.st; D = len(s["items"]); check(f"{D} drawings on the floor", D >= 1900, D)
with section("the server"):
    zs = {z["kind"]: z["id"] for z in s["zones"]}; R = random.Random(1)
    for o in s["orders"]:
        l = [i["id"] for i in s["items"] if i["ordId"] == o["id"]]
        for kind, n in (("cut", 60), ("bend", 40), ("weld", 25), ("store", 10)): a.do("item.move", ids=l[:n], zoneId=zs[kind], confirm=True)
    took("the whole state", 1.5, lambda: a.st); check(f"its size: {len(a.raw('GET', '/api/state')[1]) / 1e6:.1f} MB (limit 4)", len(a.raw("GET", "/api/state")[1]) < 4e6); one_ = a.st["items"][500]["id"]; w = [zs["store"], zs["out"]]; took("moving a drawing", .5, lambda: (w.reverse(), a.must("item.move", ids=[one_], zoneId=w[0]))); l = [i["id"] for i in a.st["items"] if i["ordId"] == s["orders"][0]["id"]]; took("moving 160 at once", 3, lambda: (w.reverse(), a.must("item.move", ids=l, zoneId=w[0])), 3); took("undo of that", 3, lambda: a("POST", "/api/undo"), 3); took("which part is this", 1, lambda: a("POST", "/api/find", shape="plate", sizes=[500, 300])); took("the history", .5, lambda: a("GET", "/api/events")); took("reading an order again", 20, lambda: a("POST", f"/api/orders/{s['orders'][1]['id']}/refresh"), 2)
    key = ai_key(a); took("AI access: warnings", 3, lambda: mcp(key, "list_warnings"), 3); took("AI access: the floor", 3, lambda: mcp(key, "get_floor"), 3); took("AI access: search", 2, lambda: mcp(key, "search", query="1005-10"), 3)
    def screen(_): u = User("Admin"); x = time.time(); u.st; return time.time() - x
    with cf.ThreadPoolExecutor(25) as x: t = list(x.map(screen, range(25)))
    check(f"25 screens at the same moment: {max(t):.1f} s for the last one (limit 12)", max(t) < 12, max(t))
with section("the pages"), sync_playwright() as p:
    b = browser(p); g = b.new_page(viewport={"width": 1440, "height": 900}); g.set_default_timeout(60000); g.goto(URL); g.get_by_label(T["name"], exact=True).fill("Admin"); x = time.time(); g.get_by_role("button", name=T["signIn"]).click(); g.locator("main .card").first.wait_for(); check(f"from signing in to the floor: {time.time() - x:.1f} s (limit 6)", time.time() - x < 6); top = g.locator("#top nav.tabs")
    for n, sel, lim in (("flow", "#flow tr.o", 4), ("tree", "#tree .sq i", 2), ("floor", "main .card", 3)): x = time.time(); top.get_by_role("button", name=T[n], exact=True).click(); g.locator(sel).first.wait_for(); check(f"{T[n]}: {time.time() - x:.1f} s (limit {lim})", time.time() - x < lim); g.screenshot(path=f"{SHOTS}/{n}.png")
    box = g.get_by_label(T["searchOrders"]); x = time.time(); box.press_sequentially("1005-10-0"); g.locator("#left .dwg").first.wait_for(); check(f"typing a drawing number: {time.time() - x:.1f} s for 9 characters (limit 3)", time.time() - x < 3); box.fill(""); m = g.evaluate("""async () => { let worst = 0, last = performance.now(), on = true; const f = (n) => { worst = Math.max(worst, n - last); last = n; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); const m = document.querySelector('main'); for (let i = 0; i < 40; i++) { m.scrollTop = i * 40; await new Promise((r) => setTimeout(r, 30)); } on = false; return worst; }"""); check(f"scrolling: the longest stop is {m:.0f} ms (limit 400)", m < 400); b.close()
finish()
