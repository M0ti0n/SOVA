"""The note "Spremenjeno v KOS": there when a refresh would change something, and only then. SOVA looks very often here (Sova:KosCheck 0.3 s)."""
from playwright.sync_api import sync_playwright
from lib import *
k = Kos(); a = start(k); T = texts(); add = lambda i: a("POST", "/api/orders", kosId=i)[1]["id"]; refresh = lambda o: a("POST", f"/api/orders/{o}/refresh")
def note(o): return next(x for x in a.st["orders"] if x["id"] == o)["kosChange"]
def wait(o, want, sec=12):
    end = time.time() + sec
    while time.time() < end and note(o) != want: time.sleep(.15)
    return note(o)
def looks(n=3):   # until every order was looked at n more times
    n0 = len([1 for c in k.calls if c == ("get_order", {"id": 1})]); end = time.time() + 20
    while time.time() < end and len([1 for c in k.calls if c == ("get_order", {"id": 1})]) < n0 + n: time.sleep(.1)
ch = lambda a=0, r=0, c=0: {"added": a, "removed": r, "changed": c}
machine(k, id=1, each=4); k.art(700, "700-10", "DEL", [plate(1), plate(2, qty=2), bolt(3)]); k.art(701, "701-10", "PODSKLOP", [plate(1), sub(2, 700, "700-10", 3)]); k.art(702, "702-10", "NOV", [plate(1)])
k.order(2, "N26-0002", "ZALOGOVNIK", [k.line(701, 2, "Ohišje"), k.line(700, 1, "Ohišje"), k.line(700, 1, "Vrata")], ["Ohišje", "Vrata"]); M, O = add(1), add(2); L = k.orders[2]["lines"]; time.sleep(.1)
with section("no change, no note"):
    looks(); same("nothing after a few looks", [note(M), note(O)], [None, None]); a.must("order.set", id=O, priority=2); looks(); same("work in SOVA is no change in KOS", note(O), None); L[1], L[2] = L[2], L[1]; k.articles[700]["lines"].reverse(); looks(); time.sleep(5); looks(); same("another order of the lines is no change", note(O), None); L[1], L[2] = L[2], L[1]; k.articles[700]["lines"].reverse()
    n = len(k.calls); looks(4); boms = [c for c in k.calls[n:] if c[0] == "get_artikel"]; check("the BOMs are not read at every look", len(boms) <= 20, len(boms))
with section("each kind of change"):
    def kind(what, f, want):
        f(); same(f"{what}: the note", wait(O, want), want); same("the other order has none", note(M), None); r = refresh(O)[1]; same(f"{what}: a refresh does what the note says", r, want); same("and the note is gone", note(O), None); looks(2); same("and stays away", note(O), None)
    def rename():
        k.orders[2]["sklopi"] = ["Ohišje 2", "Vrata"]
        for l in L: l["sklop"] = l["sklop"].replace("Ohišje", "Ohišje 2")
    kind("a sklop has another name", rename, ch(c=2)); kind("a drawing goes to another sklop", lambda: L[0].update(sklop="Vrata"), ch(c=3)); kind("a new drawing", lambda: L.append(k.line(702, 1, "Vrata")), ch(a=1)); kind("a drawing is gone", lambda: L.pop(), ch(r=1)); kind("more pieces", lambda: L[0].update(qty=5.0), ch(c=2))
    kind("another thickness in a BOM", lambda: k.articles[700]["lines"][0].update(name="PL 8"), ch(c=2)); kind("a part less in a BOM", lambda: k.articles[701]["lines"].pop(0), ch(c=1)); kind("a drawing with another name", lambda: (k.articles[701].update(name="NOVO IME"), [l.update(name="NOVO IME") for l in L if l["artikel_id"] == 701]), ch(c=1)); kind("the order with another name", lambda: k.orders[2].update(name="ZALOGOVNIK 2"), ch())
with section("the note itself"):
    was = L[0]["qty"]; L[0]["qty"] = 9.0; check("a change", wait(O, ch(c=2)) == ch(c=2), note(O)); L[0]["qty"] = was; same("taken back in KOS: no note", wait(O, None), None)
    e0 = one("SELECT count(*) FROM event"); L[0]["qty"] = 9.0; wait(O, ch(c=2)); same("the note is no event in the history", one("SELECT count(*) FROM event"), e0); a.must("order.set", id=O, priority=5); L.append(k.line(702, 1, "Vrata")); wait(O, ch(a=1, c=2)); same("two changes: both are counted", note(O), ch(a=1, c=2)); same("the note does not stop undo", a("POST", "/api/undo")[0], 204)
    x = next(o for o in mcp(ai_key(a), "list_orders")["orders"] if o["number"] == "N26-0002"); same("the AI access knows it", x.get("changed_in_kos"), True); k.mode = "500"; time.sleep(2.5); same("KOS is away: the note stays", note(O), ch(a=1, c=2)); lg = open(os.environ["SOVA_LOG"]).read() if os.environ.get("SOVA_LOG") else ""; k.mode = None; check("and the log is not full of it", lg.count("cannot be compared") + lg.count("could not be compared") <= 1, lg[-600:]); L.pop(); L[0]["qty"] = was; same("KOS is back: it goes on", wait(O, None, 25), None)
    gone = k.orders.pop(1); L[0]["qty"] = 9.0; same("an order that is gone from KOS does not stop the others", wait(O, ch(c=2)), ch(c=2)); same("and has no note", note(M), None); k.orders[1] = gone
with section("on the screen"), sync_playwright() as p:
    a("POST", "/api/users", name="Ogled", role="viewer"); L.pop(1); wait(O, ch(r=1, c=2)) ; b = browser(p); n = note(O)
    for dev, w, h, who in (("pc", 1440, 900, "Admin"), ("phone", 390, 844, "Ogled")):
        c = b.new_context(viewport={"width": w, "height": h}, has_touch=dev == "phone", is_mobile=dev == "phone", color_scheme="light" if dev == "pc" else "dark"); g = c.new_page(); g.set_default_timeout(8000); g.goto(URL); g.get_by_label(T["name"], exact=True).fill(who); g.get_by_role("button", name=T["signIn"]).click(); q = g.locator("#left .kch"); q.first.wait_for(); same(f"{dev}: the note is at one order", q.count(), 1); q.scroll_into_view_if_needed(); g.screenshot(path=f"{SHOTS}/{dev}-list.png")
        q.click(); d = g.locator("dialog[open]"); check(f"{dev}: a click says what changed", T["kosWhat"].format(**n) in d.inner_text(), d.inner_text()); same(f"{dev}: a warning when drawings will go", T["kosGone"] in d.inner_text(), n["removed"] > 0); g.wait_for_timeout(400); g.screenshot(path=f"{SHOTS}/{dev}-order.png")
        if who == "Ogled": same("a viewer cannot refresh", d.get_by_role("button", name=T["refreshKos"]).count(), 0); continue
        g.keyboard.press("Escape")
    g2 = b.new_page(viewport={"width": 1440, "height": 900}); g2.set_default_timeout(8000); g2.goto(URL); g2.get_by_label(T["name"], exact=True).fill("Admin"); g2.get_by_role("button", name=T["signIn"]).click(); g2.locator("#left .kch").click(); g2.get_by_role("button", name=T["refreshKos"]).click(); g2.locator("#left .kch").wait_for(state="detached"); same("refreshed on the PC: the note is gone there", g2.locator("#left .kch").count(), 0); g.wait_for_timeout(800); same("and on the phone, by itself", g.locator("#left .kch").count(), 0); b.close()
finish()
