"""Random work on the floor, as many people do it over weeks. After every action the whole database must still make sense, an undo must bring back exactly what
was there, and people who work at the same time must not lose each other's work. The seed is printed: SEED=... repeats the same work."""
import concurrent.futures as cf, datetime
from lib import *
SEED = int(os.environ.get("SEED") or 20261225); STEPS = 4000 if os.environ.get("LONG") else 900; R = random.Random(SEED); print(f"(SEED={SEED}, {STEPS} steps)")
k = Kos(); a = start(k)
for n in range(1, 4): machine(k, id=n, number=f"N26-000{n}", each=5, seed=n, sklopi=("Ohišje", "Transporter", "")[: 2 + n % 2]); a("POST", "/api/orders", kosId=n)
for u in ("Dispečer 1", "Dispečer 2"): a("POST", "/api/users", name=u, role="sova")
U = [a, User("Dispečer 1"), User("Dispečer 2")]
TABLES = ("hall", "zone", "person", "ord", "item", "drawing", "part", "stage", "advice")
def snap(): return {t: {r[0]: r[1] for r in sql(f"SELECT id, to_jsonb(t)::text FROM {t} t ORDER BY id")} for t in TABLES}
RULES = {   # each finds rows that must not be there   (TEST FIX QA 2026-12-25: "x" of unnest clashed with zone.x -> st(k))
    "every drawing has exactly one place of its own": "SELECT i.id FROM item i LEFT JOIN drawing d ON d.item_id = i.id GROUP BY i.id HAVING count(d.id) <> 1",
    "every zone a drawing or a person is in exists": "SELECT id FROM item WHERE zone_id IS NOT NULL AND zone_id NOT IN (SELECT id FROM zone) UNION ALL SELECT id FROM person WHERE zone_id IS NOT NULL AND zone_id NOT IN (SELECT id FROM zone)",
    "every route has only stages that exist, each once": "SELECT i.id FROM item i WHERE cardinality(route) <> (SELECT count(DISTINCT s.key) FROM unnest(route) x JOIN stage s ON s.key = x)",
    "nothing is done that is not on the route": "SELECT i.id FROM item i JOIN ord o ON o.id = i.ord_id AND NOT o.archived, jsonb_object_keys(i.done) x WHERE NOT x = ANY(i.route)",
    "the stage a drawing is in is on its route": "SELECT i.id FROM item i JOIN zone z ON z.id = i.zone_id JOIN ord o ON o.id = i.ord_id AND NOT o.archived WHERE z.kind NOT IN ('store', 'out') AND NOT z.kind = ANY(i.route)",
    "only what is in a stage is in work": "SELECT i.id FROM item i LEFT JOIN zone z ON z.id = i.zone_id WHERE i.state = 'work' AND (z.id IS NULL OR z.kind IN ('store', 'out'))",
    "a location is only in storage or outside": "SELECT i.id FROM item i LEFT JOIN zone z ON z.id = i.zone_id WHERE i.location <> '' AND (z.id IS NULL OR z.kind NOT IN ('store', 'out'))",
    "a done part says who and when, an open one does not": "SELECT id FROM part WHERE done <> (done_by IS NOT NULL) OR done <> (done_at IS NOT NULL)",
    "cutting or sawing is done only when its parts are": "SELECT i.id FROM item i JOIN drawing d ON d.item_id = i.id LEFT JOIN zone z ON z.id = i.zone_id LEFT JOIN stage s ON s.key = z.kind, unnest(ARRAY['cut', 'saw']) st(k) WHERE i.done ? k AND NOT d.confirmed AND (z.id IS NULL OR NOT coalesce(s.ready, false)) AND parts_open(d.id, i.route, k)",
    "stages have the places 1, 2, 3 …": "SELECT id FROM (SELECT id, sort, row_number() OVER (ORDER BY sort, id) n FROM stage) x WHERE sort <> n",
    "zones and buildings are inside their frame": "SELECT id FROM zone WHERE x < 0 OR y < 0 OR w < 8 OR h < 10 OR x + w > 100.01 OR y + h > 100.01 UNION ALL SELECT id FROM hall WHERE x < 0 OR y < 0 OR x + w > 100.01 OR y + h > 100.01",
    "an order is on the floor only once": "SELECT kos_id FROM ord WHERE NOT archived GROUP BY kos_id HAVING count(*) > 1",
    "who is away has a kind and a date": "SELECT id FROM person WHERE (abs_kind IS NULL) <> (abs_from IS NULL) OR abs_to < abs_from",
}
ALL = " UNION ALL ".join(f"SELECT {n}, x::text FROM ({q}) y(x)" for n, q in enumerate(RULES.values()))
broken = {}   # rule -> the first action after which it was broken
def rules(after):
    for n, x in sql(ALL):
        if (w := list(RULES)[int(n)]) not in broken: broken[w] = f"after {after}; row {x}"
def pick(l): return R.choice(l) if l else None
def action(s):
    """a random action, mostly sensible, sometimes not"""
    its = s["items"]; o = pick(s["orders"]); mine = [i for i in its if o and i["ordId"] == o["id"]]; i = pick(mine); zs = s["zones"]; z = pick(zs); c = R.random()
    ids = [x["id"] for x in (mine if c < .1 else [y for y in mine if i and y["sklop"] == i["sklop"] and y["zoneId"] == i["zoneId"]] if c < .5 else [i] if i else [])]
    def parts(n=99): d = pick(i["drawings"]); f = a("GET", f"/api/drawings/{d['id']}")[1]["parts"]; return R.sample(f, min(len(f), n)) if f else []
    acts = {
        "item.move": (30, lambda: dict(ids=ids, zoneId=z["id"] if R.random() < .93 else None, **({"confirm": True} if R.random() < .3 else {}), **({"location": R.choice(["Regal A3", "", "Hala 2 čšž"])} if R.random() < .5 else {}), **({"drop": R.sample([x["key"] for x in s["stages"]], 2)} if R.random() < .1 else {}), **({"delivery": R.choice(["asm", "weld"])} if R.random() < .08 else {}))),
        "item.start": (10, lambda: dict(ids=ids)), "item.confirm": (16, lambda: dict(ids=ids, all=R.random() < .7)), "item.sawn": (5, lambda: dict(ids=ids, all=R.random() < .7)), "item.place": (6, lambda: dict(ids=ids, location="Polica 7")),
        "item.route": (5, lambda: dict(ids=ids[: R.choice([1, 9])], route=R.sample([x["key"] for x in s["stages"]], R.randint(1, len(s["stages"]))))),
        "parts.done": (14, lambda: dict(ids=[p["id"] for p in parts(R.randint(1, 4))], done=R.random() < .7)), "part.kind": (4, lambda: dict(id=(parts(1) or [{"id": 0}])[0]["id"], kind=R.choice("LSHXN"))), "drawing.confirm": (4, lambda: dict(id=i["drawings"][0]["id"], on=R.random() < .6)),
        "order.set": (5, lambda: {"id": o["id"], **R.choice([{"priority": R.randint(0, 5)}, {"delivery": R.choice(["open", "asm", "weld"])}, {"due": R.choice(["2027-02-28", None])}, {"hwReminder": R.random() < .5}])}), "order.archive": (.4, lambda: dict(id=o["id"])),
        "zone.add": (1.5, lambda: dict(kind=R.choice([x["key"] for x in s["stages"]] + ["store", "out"]), name=f"Cona {R.randint(1, 99)}", hallId=pick(s["halls"])["id"])), "zone.set": (3, lambda: {"id": z["id"], **R.choice([dict(x=R.uniform(-20, 120), y=R.uniform(-20, 120), w=R.uniform(0, 150), h=R.uniform(0, 150)), {"capacity": R.choice([None, 0, 3, 99999])}, {"name": "Laser čšž"}, {"hallId": pick(s["halls"])["id"]}])}),
        "zone.stop": (2, lambda: dict(id=z["id"], stop=R.choice([None, "fault", "material", "people", "service", "other"]), note="menjava")), "zone.delete": (1.5, lambda: dict(id=z["id"])),
        "hall.add": (.5, lambda: dict(name=f"Hala {R.randint(2, 9)}")), "hall.set": (.7, lambda: dict(id=pick(s["halls"])["id"], x=R.uniform(-9, 99), y=5, w=R.uniform(1, 200), h=30)), "hall.delete": (.5, lambda: dict(id=pick(s["halls"])["id"])),
        "stage.add": (.7, lambda: dict(name=f"Korak {R.randint(1, 999)}", whole=R.random() < .3, ready=R.random() < .3, must=R.random() < .3, rule=R.choice(["all", "sheet", "sawn", "never"]))), "stage.set": (1.5, lambda: {"id": pick(s["stages"])["id"], R.choice(["whole", "ready", "must"]): R.random() < .5}), "stage.move": (1, lambda: dict(id=pick(s["stages"])["id"], by=R.choice([-1, 1, -50, 50]))), "stage.delete": (2, lambda: dict(id=(R.random() < .7 and [x for x in s["stages"] if x["name"].startswith("Korak")] or s["stages"])[-1]["id"] if R.random() < .7 else pick(s["stages"])["id"])), "stage.apply": (.7, lambda: {}),
        "person.add": (1, lambda: dict(name=R.choice(["Ana", "Žiga", "Črt"]))), "person.zone": (2, lambda: dict(id=pick(s["people"])["id"], zoneId=R.choice([z["id"], None]))), "person.absence": (1, lambda: dict(id=pick(s["people"])["id"], **R.choice([dict(kind="vacation", **{"from": "2026-12-20", "to": "2027-01-04"}), dict(kind="absent", **{"from": "2026-12-20"}), {}]))), "person.rename": (.5, lambda: dict(id=pick(s["people"])["id"], name="Špela")), "person.delete": (.4, lambda: dict(id=pick(s["people"])["id"])),
    }
    for _ in range(9):
        act = R.choices(list(acts), [w for w, _ in acts.values()])[0]
        try: return act, acts[act][1]()
        except (TypeError, IndexError): continue
    return "person.add", {"name": "Ana"}
with section("random work"):
    done, refused, odd, bad_undo, not_same, codes = {}, {}, [], [], [], {}; rules("the import"); t0 = time.time()
    for n in range(STEPS):
        u = R.choice(U); s = u.st
        if len(s["orders"]) < 2: machine(k, id=100 + n, number=f"N27-{n:04d}", each=5, seed=n); u("POST", "/api/orders", kosId=100 + n); s = u.st
        if R.random() < .04 and s["orders"]: r = u("POST", f"/api/orders/{pick(s['orders'])['id']}/refresh"); r[0] == 200 or odd.append(("refresh", r)); rules("a refresh"); continue
        act, d = action(s); undo = R.random() < .22; before = snap() if undo else None; e0 = one("SELECT coalesce(max(id), 0) FROM event"); r = u.do(act, **d)
        if r[0] == 204: done[act] = done.get(act, 0) + 1
        elif r[0] in (400, 404) and isinstance(r[1], dict): refused[act] = refused.get(act, 0) + 1; codes[r[1]["code"]] = codes.get(r[1]["code"], 0) + 1
        else: odd.append((act, d, r))
        rules(f"{act} {json.dumps(d, ensure_ascii=False)[:160]} (step {n})")
        if undo and one("SELECT max(id) FROM event") != e0:   # it did something: take it back
            x = u("POST", "/api/undo")
            if x[0] != 204: bad_undo.append((act, d, x))
            elif (after := snap()) != before: not_same.append((act, d, [(t, i, before[t].get(i), after[t].get(i)) for t in TABLES for i in {**before[t], **after[t]} if before[t].get(i) != after[t].get(i)][:1]))
            rules(f"undo of {act}")
    print(f"({sum(done.values())} done, {sum(refused.values())} refused, {(time.time() - t0) / STEPS * 1000:.0f} ms each; refused because: {codes})")
    KINDS = ["item.move", "item.start", "item.confirm", "item.sawn", "item.place", "item.route", "parts.done", "part.kind", "drawing.confirm", "order.set", "order.archive", "zone.add", "zone.set", "zone.stop", "zone.delete", "hall.add", "hall.set", "hall.delete", "stage.add", "stage.set", "stage.move", "stage.delete", "stage.apply", "person.add", "person.zone", "person.absence", "person.rename", "person.delete"]
    check("every kind of action was tried, and nearly all went through (which ones depends on the seed)", set(KINDS) <= {*done, *refused} and len(done) >= len(KINDS) - 3, sorted(set(KINDS) - set(done)))
    check("the server never answers with an error of its own", not odd, odd[:3]); check("what was just done can always be taken back", not bad_undo, bad_undo[:3]); check("an undo brings back exactly what was there", not not_same, not_same[:2])
    for w in RULES: check(f"always: {w}", w not in broken, broken.get(w))
with section("undo, far back"):
    b = User("Dispečer 2"); snaps = []; s = b.st; its = [i for i in s["items"]][:12]
    for n in range(12):
        snaps.append(snap()); b.must("item.move", ids=[its[n]["id"]], zoneId=next(z["id"] for z in s["zones"] if z["id"] != its[n]["zoneId"] and z["kind"] in ("store", "out", "weld")))
    good = True
    for x in reversed(snaps): good &= b("POST", "/api/undo")[0] == 204 and snap() == x
    check("twelve steps back, each exactly", good)
    i = its[0]["id"]; w = [z["id"] for z in s["zones"] if z["kind"] in ("store", "out", "weld", "bend") and z["id"] != its[0]["zoneId"]][:2]; U[1].must("item.move", ids=[i], zoneId=w[0]); a.must("item.move", ids=[i], zoneId=w[1]); r = U[1]("POST", "/api/undo"); check("what somebody else changed since is not undone", is_code(r, 400, "changedSince"), r); check("and stays as it is", next(x for x in a.st["items"] if x["id"] == i)["zoneId"] == w[1]); a("POST", "/api/undo"); check("after the other one undoes, it works", U[1]("POST", "/api/undo")[0] == 204)
    n = a("POST", "/api/users", name="Nov", role="sova") and User("Nov"); check("nothing to undo for somebody new", is_code(n("POST", "/api/undo"), 400, "nothingToUndo"))
with section("many people at once"):
    s = a.st; its = [i for i in s["items"] if i["zoneId"] is None or True][:24]; zs = [z["id"] for z in s["zones"] if z["kind"] in ("store", "out")]; before = int(one("SELECT count(*) FROM event"))
    def one_user(n):
        u = User(["Admin", "Dispečer 1", "Dispečer 2", "Nov"][n % 4]); q = random.Random(n); out = []
        for _ in range(25): out.append(u.do("item.move", ids=[q.choice(its)["id"]], zoneId=q.choice(zs), location=f"R{n}")[0]); q.random() < .3 and out.append(u("POST", "/api/undo")[0])
        return out
    with cf.ThreadPoolExecutor(12) as x: r = [y for l in x.map(one_user, range(12)) for y in l]
    check("300 moves and undos by 12 people: no error", set(r) <= {204, 400}, {y: r.count(y) for y in set(r)}); broken.clear(); rules("many at once"); check("and the data still makes sense", not broken, broken)
    p = next(x for i in a.st["items"] for d in i["drawings"] if d["n"] >= 2 for x in [d]); ids = [x["id"] for x in a("GET", f"/api/drawings/{p['id']}")[1]["parts"] if x["kind"] in "LSX"]; a.do("parts.done", ids=ids, done=False)
    with cf.ThreadPoolExecutor(8) as x: list(x.map(lambda q: U[q % 3].do("parts.done", ids=[ids[q % len(ids)]], done=True), range(len(ids) * 3)))
    same("parts confirmed by several people at once: none is lost", int(one(f"SELECT count(*) FROM part WHERE id IN ({','.join(map(str, ids))}) AND done")), len(ids))
    got = []; stop = threading.Event()
    def listen():
        r = a.op.open(URL + "/api/live", timeout=30)
        for l in r:
            if l.startswith(b"data:"): got.append(int(l[5:]))
            if stop.is_set(): return
    th = threading.Thread(target=listen, daemon=True); th.start(); time.sleep(.7); n0 = len(got); a.must("person.add", name="Živa"); time.sleep(.7); check("the others see a change at once", len(got) > n0 >= 1, got); n1 = len(got); a.do("person.add", name=""); time.sleep(.5); check("and nothing when it was refused", len(got) == n1); stop.set()
with section("days and dates"):
    today = a.st["today"]; same("today is the day in the workshop", today, datetime.datetime.now(__import__("zoneinfo").ZoneInfo("Europe/Ljubljana")).date().isoformat()); a.must("person.add", name="Datum"); p = next(x for x in a.st["people"] if x["name"] == "Datum")["id"]
    for f, t, good in (("2026-02-29", None, False), ("2028-02-29", "2028-03-01", True), ("2026-12-31", "2026-12-30", False), ("2026-12-31", "2026-12-31", True), ("31.12.2026", None, False), ("0001-01-01", "9999-12-31", True)): r = a.do("person.absence", id=p, kind="vacation", **{"from": f, "to": t}); check(f"away from {f} to {t}: {'taken' if good else 'refused'}", (r[0] == 204) == good, r)
with section("a backup"):
    r = a("POST", "/api/admin/backups"); check("a backup is made", r[0] == 200 and r[1]["size"] > 1000, r)
    if r[0] == 200: c, b = a.raw("GET", f"/api/admin/backups/{r[1]['name']}"); check("and can be downloaded whole", c == 200 and len(b) == r[1]["size"] and b[:5] == b"PGDMP"); f = os.path.join(os.environ["SOVA_DATA"], "t.dump"); open(f, "wb").write(b); l = subprocess.run(["pg_restore", "-l", f], capture_output=True, text=True).stdout; check("and has every table", all(f"TABLE DATA public {t} " in l for t in (*TABLES, "event", "change", "app_user", "setting", "mark")), l[-300:])
finish()
