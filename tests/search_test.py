"""Every search of SOVA against an independent calculation: the list beside the floor, orders in KOS, "which part is this?", the AI access, the history."""
import itertools, re, unicodedata
from playwright.sync_api import sync_playwright
from lib import *
k = Kos(); a = start(k); T = texts(); R = random.Random(11)
machine(k, id=1, number="N26-0668", name="PESKALNI STROJ", each=8, seed=2, sklopi=("Ohišje turbin", "Čistilna komora", "Transporter")); machine(k, id=2, number="N26-0069", name="Žičniška postaja", each=6, seed=3, sklopi=("Ščit", "Nosilna konstrukcija"))
# material as KOS writes it -> what a person sees
NAMES = {"PL 5": ("plate", 5, "plain"), "PL 0,5": ("plate", .5, "plain"), "PL 8 MN": ("plate", 8, "manganese"), "PL 10 H": ("plate", 10, "wear"), "PL 3 IN": ("plate", 3, "inox"), "PL 4 AL": ("plate", 4, "alu"), "PL REB 4/5": ("tread", 4, "plain"), "CEV K 50x50x3": ("squareTube", 3, "plain"), "CEV P 100x50x4": ("rectTube", 4, "plain"), "CEV D 48,3x3,2": ("pipe", 3.2, "plain"), "L 50x50x5": ("angle", 5, "plain"), "UNP 100": ("channel", None, "plain"), "HEA 120": ("beam", None, "plain"), "IPE 100": ("beam", None, "plain"), "_90x30": ("flat", 30, "plain"), "D 20": ("round", None, "plain")}
ls = [(plate if n.startswith("PL") else bar)(i + 1, n, 1, 300 + 37 * i, **({"b": 100 + 11 * i} if n.startswith("PL") else {})) for i, n in enumerate(NAMES)]; k.art(777, "7777-10-01", "VZORCI", ls); k.art(778, "7777-10-02", "VZORCI S KAKOVOSTJO", [{**l, "mat": "ST37"} for l in ls]); k.art(779, "7777-10-01ZR", "ZRCALNA", [plate(1)]); k.art(780, "12.345-A", "DRUGAČNA ŠTEVILKA", [plate(1), bolt(2)]); k.order(3, "N27-0001", "VZORCI", [k.line(i) for i in (777, 778, 779, 780)])
for n in (1, 2, 3): assert a("POST", "/api/orders", kosId=n)[0] == 200
work(a, 4, 50); S = a.st; O = {o["id"]: o for o in S["orders"]}; Z = {z["id"]: z["name"] for z in S["zones"]}
PARTS = []
for i in S["items"]:
    d = i["drawings"][0]
    for p in a("GET", f"/api/drawings/{d['id']}")[1]["parts"]:
        if p["kind"] in "LSX" and "ship" not in i["done"]: PARTS.append({**p, "no": d["no"], "order": O[i["ordId"]]["number"], "zone": Z.get(i["zoneId"], "")})
find = lambda **d: a("POST", "/api/find", limit=100, **d)[1]; ids = lambda r: {x["partId"] for x in r["parts"]}
with section("which part is this?"):
    r = find(); same("all parts on the floor, no hardware", r["total"], len(PARTS)); same("the number of drawings", r["drawings"], len({(p["no"], p["order"]) for p in PARTS}))
    for no in ("7777-10-01", "7777-10-02"):
        got = {x["pos"]: x for x in find(number=no)["parts"] if x["no"] == no}
        for i, (n, (sh, th, mat)) in enumerate(NAMES.items()): x = got[str(i + 1)]; same(f"{n}{' with a steel grade' if no[-1] == '2' else ''}: shape, thickness, material", [x["shape"], x["thickness"], x["material"]], [sh, th, mat])
    base = find()["parts"] if len(PARTS) <= 100 else None; seen = {}
    for sh in {v[0] for v in NAMES.values()}:
        for x in find(shape=sh)["parts"]: seen[x["partId"]] = x
    for q in S["orders"]:
        for x in find(order=q["number"])["parts"]: seen.setdefault(x["partId"], x)
    for f in ("zone", "order"):
        for v in sorted({p[f] for p in PARTS} - {""}): r = find(**{f: v}); same(f"{f} {v}: exactly the parts there", r["total"], sum(p[f] == v for p in PARTS))
    same_ = {"O": "0", "Q": "0", "D": "0", "I": "1", "L": "1", "Z": "2", "S": "5", "B": "8", "G": "6"}; cl = lambda s: "".join(same_.get(c, c) for c in s.upper() if c.isascii() and c.isalnum() or c == "?")
    def off(q, no):   # the fewest differences between q and any piece of no
        n = cl(no); best = 99
        for i in range(len(n) + 1):
            row = list(range(len(q) + 1)); best = min(best, row[-1])
            for c in n[i:]:
                new = [row[0] + 1]
                for j, x in enumerate(q): new.append(min(row[j] + (x not in ("?", c)), row[j + 1] + 1, new[j] + 1))
                row = new; best = min(best, row[-1])
        return best
    for q0 in ["7777", "10-01", "77?7-10-02", "7777-1O-O1", "7777-10-09", "12345A", "1001-10-0", "zzz", "?", "1001-10-01", "10O1 10 O1"] + ["".join(R.choice([c, c, c, "?", ""]) for c in R.choice(PARTS)["no"]) for _ in range(25)]:
        q = cl(q0); kn = sum(c != "?" for c in q); allow = 2 if kn >= 7 else 1 if kn >= 5 else 0
        if not q.strip("?"): want = PARTS
        else: d = [(off(q, p["no"]), p) for p in PARTS]; lo = min(x for x, _ in d); want = [p for x, p in d if x <= allow and (lo > 0 or x == 0)]
        r = find(number=q0); same(f"by number {q0!r}", r["total"], len(want))
    nums = lambda s: [float(x.replace(",", ".")) for x in re.findall(r"\d+(?:[.,]\d+)?", s)]
    # TEST FIX QA 2026-12-25: 759.2 - 730 is exactly 4 % of 730; in floats it came out a hair above, the app (decimal) counts it in
    def fits(sz, p):
        dims = nums(p["size"]) + ([] if p["name"].startswith("PL") else nums(p["name"].split(", ")[0])); return any(all(abs(d - s) <= max(8, d * .04) + 1e-9 for d, s in zip(c, sz)) for c in itertools.permutations(dims, len(sz))) if len(sz) <= len(dims) else False
    for _ in range(40):
        p = R.choice(PARTS); d = [x for x in nums(p["size"]) if x > 0][:2]
        if not d: continue
        sz = [round(x * R.uniform(.97, 1.03), 1) for x in R.sample(d, R.randint(1, len(d)))]; r = find(sizes=sz); want = {x["id"] for x in PARTS if fits(sz, x)}; same(f"by sizes {sz}: how many", r["total"], len(want)); r["total"] <= 100 and check(f"by sizes {sz}: which, and {p['no']} P{p['pos']} among them", ids(r) == want and p["id"] in want, ids(r) ^ want)
    bad = []
    for _ in range(30):   # following the questions must end at the part, and the numbers on the buttons must be true
        p = R.choice(PARTS); me = seen.get(p["id"]); ask, skip = {}, []
        if not me: continue
        r = find()
        while r["next"]:
            key = r["next"]["key"]; v = {"thickness": None if me["thickness"] is None else format(me["thickness"], "g"), "zone": p["zone"], "order": p["order"]}.get(key, me.get(key)); opt = {x["value"]: x["n"] for x in r["next"]["options"]}
            if not v or v not in opt: skip.append(key); r = find(**ask, skip=skip); continue
            ask[key] = float(v) if key == "thickness" else v; n = opt[v]; r = find(**ask, skip=skip)
            if r["total"] < n or key != "thickness" and r["total"] != n: bad.append((key, v, n, r["total"]))
        if r["total"] <= 100 and p["id"] not in ids(r): bad.append(("lost", p["no"], p["pos"], ask))
    check("following the questions never loses the part, and every button tells the true number", not bad, bad[:4])
    same("nothing is found where nothing fits", find(shape="tee", thickness=99)["total"], 0)
with section("orders in KOS"):
    for q, want in (("", 3), ("0668", 1), ("n26", 2), ("PESKALNI", 1), ("peskalni", 1), ("zz", 0)): r = a("GET", f"/api/kos/orders?q={urllib.parse.quote(q)}")[1]; same(f"KOS: {q!r}", len(r["orders"]), want)
    check("those already here are marked", all(o["here"] for o in a("GET", "/api/kos/orders")[1]["orders"]))
fold = lambda s: "".join(c for c in unicodedata.normalize("NFD", s.lower()) if not unicodedata.combining(c)); bare = lambda s: re.sub(r"[\s_.\-/]", "", s.lower())
with section("the AI access"):
    key = ai_key(a)
    for q in ("0668", "peskalni stroj", "OHISJE", "ohišje turbin", "ščit 0069", "7777-10-01", "nosilec 0668", "ni ga nikjer"):
        w = [re.sub(r"[^a-z0-9]", "", fold(x)) for x in q.split()]; hay = lambda *t: [re.sub(r"[^a-z0-9]", "", fold(x)) for x in t]; hit = lambda h: all(any(x in y for y in h) for x in w); want = sum(hit(hay(i["drawings"][0]["no"], i["drawings"][0]["name"], i["sklop"], *(O[i["ordId"]][f] for f in ("number", "name", "customer")))) for i in S["items"]); same(f"search {q!r}", mcp(key, "search", query=q)["drawings_found"], want)
    r = mcp(key, "find_part", shape="plate", thickness_mm=5); same("find_part gives the same as the page", r["parts_found"], find(shape="plate", thickness=5)["total"])
with section("the history"):
    all_ = [int(x[0]) for x in sql("SELECT id FROM event ORDER BY id DESC")]; got, before = [], None
    while True:
        r = a("GET", "/api/events" + (f"?before={before}" if before else ""))[1]
        if not r: break
        got += [e["id"] for e in r]; before = r[-1]["id"]
    same("page by page: all of it, each once, the newest first", got, all_); o = S["orders"][0]["id"]; same("of one order", {e["id"] for e in a("GET", f"/api/events?ord={o}")[1]}, set([int(x[0]) for x in sql(f"SELECT id FROM event WHERE ord_id = {o} ORDER BY id DESC LIMIT 60")]))
    i = next(int(x[0]) for x in sql("SELECT unnest(items) FROM event ORDER BY id DESC LIMIT 1")); same("of one drawing", {e["id"] for e in a("GET", f"/api/events?items={i}")[1]}, set(int(x[0]) for x in sql(f"SELECT id FROM event WHERE {i} = ANY(items) ORDER BY id DESC LIMIT 60")))
with section("the list beside the floor"), sync_playwright() as p:
    b = browser(p); g = b.new_page(viewport={"width": 1440, "height": 900}); g.set_default_timeout(8000); g.goto(URL); g.get_by_label(T["name"], exact=True).fill("Admin"); g.get_by_role("button", name=T["signIn"]).click(); box = g.get_by_label(T["searchOrders"])
    def see(q): box.fill(q); g.wait_for_timeout(150); return g.locator("#left .ord").count(), g.locator("#left .grp small").all_inner_texts()
    dn = lambda q: sum(bare(q) in bare(d["no"]) for i in S["items"] for d in i["drawings"]) if len(bare(q)) >= 3 else 0
    for q, orders in (("", 3), ("0668", 1), ("n26-0668", 1), ("PESKALNI", 1), ("žičniška", 1), ("ŽIČNIŠKA", 1), ("ščit", 1), ("  0668  ", 1), ("zzz", 0)):
        n, grp = see(q); same(f"{q!r}: orders", n, orders); same(f"{q!r}: drawings", int(grp[0]) if grp else 0, dn(q))
    for q in ("7777-10-01", "7777 10 01", "77771001", "7777_10_01", "12.345", "12345a"): n, grp = see(q); same(f"a drawing as {q!r}", int(grp[0]) if grp else 0, dn(q))
    same("without č, š, ž, as people type on a tablet: 'zicniska'", see("zicniska")[0], 1); same("two words in another order: 'stroj 0668'", see("stroj 0668")[0], 1); box.fill("7777-10-01"); g.wait_for_timeout(150); g.locator("#left .dwg").first.click(); check("a drawing that was found opens", g.locator("dialog").get_by_role("heading").first.inner_text().startswith("7777-10-01"), g.locator("dialog").inner_text()[:100]); g.screenshot(path=f"{SHOTS}/search.png"); b.close()
finish()
