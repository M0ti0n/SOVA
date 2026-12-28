"""Is there a test for every function of SOVA? The functions are read from the source: what a person can do (acts), the calls, the AI tools, the reasons for a refusal,
the tools of a drawing and of a model, the pages of the settings. A new one without a test fails here. Then the refusals that no other suite brings about."""
import glob
from screen import *
src = lambda p: "".join(open(f, encoding="utf-8").read() for f in sorted(glob.glob(os.path.join(ROOT, p)))); CS, TS = src("backend/src/Sova.Api/*.cs"), src("frontend/src/*.ts*")
TESTS = {os.path.basename(f): open(f, encoding="utf-8").read() for f in glob.glob(os.path.join(HERE, "*_test.py"))}
def covered(what, names, how):
    """each name is in a suite, as one of the texts how(name) gives; prints where"""
    none = []
    for n in names:
        w = [f for f, s in TESTS.items() if any(x in s for x in how(n))]
        if not w: none.append(n)
    return check(f"{what}: {len(names)}, each has a test", names and not none, f"without a test: {', '.join(none)}")
with section("every function has a test"):
    covered("what can be done on the floor", sorted(set(re.findall(r'"([a-z]+\.[a-z]+)" =>', CS))), lambda n: (f'"{n}"',))
    covered("the calls of the server", sorted(set(re.findall(r'\.Map(?:Get|Post|Put|Delete)\("(/api/[^"]*)"', CS))), lambda n: (f'"{n}"',))
    covered("the tools of the AI access", sorted(set(re.findall(r'\bTool\("([a-z_]+)"', CS))), lambda n: (f'"{n}"',))
    covered("the reasons for a refusal", sorted(set(re.findall(r'Refused\("([a-zA-Z]+)"', CS)) - {"backupFailed"}), lambda n: (f'"{n}"',))
    covered("the tools of a drawing", sorted(k_ for k_ in T if re.fullmatch(r"t\.[a-z]+", k_)), lambda n: (f'"{n}"', f'"{n[2:]}"', f'"{T[n]}"'))
    covered("the tools of a 3D model", ["3.spin", "3.meas", "3.look", "3.view", "3.apart", "3.fit", "3.only", "3.back"], lambda n: (f'"{n}"', f'"{T[n]}"'))
    covered("the kinds of snapping", sorted(k_[5:] for k_ in T if k_.startswith("snap.") and k_[5:] not in ("open", "some", "title", "close")), lambda n: (f'"{n}"', f'"{T["snap." + n]}"', f'snap.{n}'))
    covered("the pages of the settings", re.findall(r'"(\w+)"', re.search(r"type SetTab = (.*?);", TS)[1]), lambda n: (f'"{n}"', f'"{T.get(n, n)}"'))
    covered("the warnings", sorted(k_ for k_ in T if re.fullmatch(r"w\.[a-z]+", k_) and k_ + "T" in T), lambda n: (f'"{n}"', T[n].split("{")[-1].split("}")[-1].strip(" :") or n, T[n].split("}")[1].strip(" :") if "}" in T[n] else n))
    routes = set(re.findall(r'<(\w+Dialog)\b', TS)); covered("the windows", sorted(routes), lambda n: {"AddOrderDialog": ('"addOrder"',), "DrawingDialog": ('"drawing"',), "OrderDialog": ('"orderSettings"',), "PersonDialog": ('"person"',), "ZoneDialog": ('"zone-state"',), "PlaceDialog": ('"send"',), "RouteDialog": ('"route"',), "ProposalsDialog": ('"proposals"',), "StageDialog": ('"stage-new"',)}.get(n, (n,)))
k = Kos(); a = start(k); hopper(k); folder(); oid = a("POST", "/api/orders", kosId=1)[1]["id"]; a("PUT", "/api/settings/drawings", path=DIR); st = a.st; i0 = st["items"][0]["id"]; Z = {z["kind"]: z["id"] for z in reversed(st["zones"])}
def refused(what, r, code, status=400): return check(f"{what}: refused with the reason »{T['e.' + code][:60]}«", is_code(r, status, code), r)
with section("the refusals nobody else brings about"):
    p0 = (a.must("person.add", name="Ana"), a.st["people"][0]["id"])[1]
    refused("an absence on 31 February", a.do("person.absence", id=p0, kind="vacation", **{"from": "2026-02-31"}), "badDate"); refused("starting what is in no zone", a.do("item.start", ids=[i0]), "cannotStart"); refused("confirming what is in no zone", a.do("item.confirm", ids=[i0]), "cannotConfirm")
    a.must("item.move", ids=[i0], zoneId=Z["weld"]); refused("a place for what is not in storage", a.do("item.place", ids=[i0], location="A"), "notStored"); refused("a person who is not there", a.do("person.rename", id=999999, name="X"), "notFound", 404)
    sql("UPDATE item SET zone_id = NULL"); [a.must("zone.delete", id=z["id"]) for z in st["zones"]]; [a.must("hall.delete", id=h["id"]) for h in a.st["halls"][1:]]; refused("deleting the last building", a.do("hall.delete", id=st["halls"][0]["id"]), "lastHall")
    refused("a role that does not exist", a("POST", "/api/users", name="B", role="boss"), "badRole"); a("POST", "/api/users", name="Geslo", role="sova", password="staro"); u = User("Geslo", "staro"); refused("a new password without the right old one", u("POST", "/api/auth/password", current="napačno", password="novo"), "wrongCurrent"); refused("a password with a line break in it", u("POST", "/api/auth/password", current="staro", password="a\nb"), "badPassword")
    refused("a name far too long", a.do("person.add", name="x" * 5000), "tooLong")
    many = [{"t": "aid", "a": {"x": 1, "y": 1}, "b": {"x": n_, "y": 2}} for n_ in range(200)]; r = [a("POST", f"/api/orders/{oid}/marks", file="1606-10-01.pdf", page=0, marks=many) for _ in range(6)]; same("1,000 marks on one drawing", [x[0] for x in r[:5]], [204] * 5); refused("and then one more", r[5], "tooManyMarks")
with section("KOS answers wrong things"):
    for mode, code, what in (("html", "kosNotKos", "a web page"), ("rpcerror", "kosError", "an error"), ("500", "kosError", "a failure"), ("404", "kosOff", "nothing: its AI access is off"), ([1, 2], "kosNotKos", "a list where an order should be")):
        k.mode = mode; r = a("POST", f"/api/orders/{oid}/refresh"); refused(f"KOS answers with {what}", r, code)
    k.mode = None; k.orders[5] = {**k.orders[1], "id": 5, "number": "N26-0005", "lines": [k.line(8000, 1e19)]}; refused("a million billion pieces", a("POST", "/api/orders", kosId=5), "kosNumber"); k.orders[5]["lines"] = ["a", 5]; refused("lines that are no lines", a("POST", "/api/orders", kosId=5), "kosAnswer")
    for n in range(24): k.art(9000 + n, f"X-{n}", "V", [sub(1, 9001 + n, f"X-{n + 1}"), sub(2, 9001 + n, f"X-{n + 1}")] if n < 23 else [plate(1)])
    k.order(6, "N26-0006", "BREZ KONCA", [k.line(9000)]); refused("a drawing that has the next one twice, 23 times over", a("POST", "/api/orders", kosId=6), "kosEndless"); k.art(9023, "X-23", "V", [sub(1, 9022, "X-22")]); k.order(7, "N26-0007", "V KROGU", [k.line(9022)]); r = a("POST", "/api/orders", kosId=7); check("a drawing that contains itself: SOVA does not turn in circles", r[0] == 200 or is_code(r, 400, "kosEndless"), r)
    k.srv.shutdown(); k.srv.server_close(); r = a("GET", "/api/kos/orders?q="); check("KOS is off: said so", r[0] in (400, 502, 503) and T.get("e." + str(r[1].get("code"))), r)
with section("DETEL answers wrong things"):
    d = Detel(); refused("a wrong key", a("PUT", "/api/settings/detel", url=d.url, key="x"), "detelKey"); d.mode = "html"; refused("a web page instead of DETEL", a("PUT", "/api/settings/detel", url=d.url, key=d.key), "detelNot"); d.mode = 404; refused("some other program", a("PUT", "/api/settings/detel", url=d.url, key=d.key), "detelNot"); d.mode = 500; refused("a failing DETEL", a("PUT", "/api/settings/detel", url=d.url, key=d.key), "detelAway")
    d.mode = None; assert a("PUT", "/api/settings/detel", url=d.url, key=d.key)[0] == 200; d.bad(1, "<b>9999</b>", None, n=99999, why="š" * 900); r = a("PUT", "/api/settings/detel", url=d.url); check("a part of a drawing SOVA does not know, with a reason of 900 letters: taken without harm", r[0] == 200 and len(a.st["bad"]) == 1, r)
    # an address with a certificate nobody trusts
    import ssl; crt = os.path.join(os.environ.get("WORK", "/tmp"), "x.pem"); r = subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", crt, "-out", crt + ".crt", "-days", "2", "-subj", "/CN=127.0.0.1"], capture_output=True)
    if r.returncode == 0:
        c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain(crt + ".crt", crt); d2 = Detel(); d2.srv.socket = c.wrap_socket(d2.srv.socket, server_side=True); url = d2.url.replace("http:", "https:"); refused("DETEL with an unknown certificate", a("PUT", "/api/settings/detel", url=url, key="x"), "detelCertificate"); refused("GNEZDO with an unknown certificate", a("PUT", "/api/settings/gnezdo", url=url, key="x"), "gnezdoCertificate"); refused("KOS with an unknown certificate", a("PUT", "/api/settings/kos", url=url, key="x"), "kosCertificate")
    else: note("certificates were not tested", "openssl is not installed here")
note("the message that a copy of the database could not be made (backupFailed) is brought about by no suite", "on a throwaway server: rename pg_dump, press Naredi kopijo zdaj, and read what SOVA says")
finish()
