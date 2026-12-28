"""Every call of the server: who may use it, and that nonsense never makes the server fail. A new call must be added to CALLS, or the first check fails."""
import glob, re
from lib import *
NOBODY, VIEWER, SOVA, ADMIN = 0, 1, 2, 3
CALLS = [   # method, path, the least right, a harmless body
    ("GET", "/api/health", NOBODY, None), ("GET", "/api/auth/state", NOBODY, None), ("POST", "/api/auth/signin", NOBODY, {"name": "x"}), ("POST", "/api/auth/signout", VIEWER, {}), ("POST", "/api/auth/password", VIEWER, {}),
    ("GET", "/api/state", VIEWER, None), ("GET", "/api/live", VIEWER, None), ("GET", "/api/drawings/{id:long}", VIEWER, None), ("GET", "/api/events", VIEWER, None), ("POST", "/api/find", VIEWER, {}),
    ("GET", "/api/orders/{id:long}/files", VIEWER, None), ("GET", "/api/orders/{id:long}/file", VIEWER, None), ("GET", "/api/orders/{id:long}/sheets", VIEWER, None), ("GET", "/api/orders/{id:long}/marks", VIEWER, None),
    ("POST", "/api/sokol/search", VIEWER, {}), ("GET", "/api/sokol/file", VIEWER, None), ("GET", "/api/sokol/info", VIEWER, None), ("GET", "/api/sokol/sheets", VIEWER, None),
    ("POST", "/api/do", SOVA, {"act": "x"}), ("POST", "/api/undo", SOVA, {}), ("GET", "/api/kos/orders", SOVA, None), ("POST", "/api/orders", SOVA, {"kosId": 1}), ("POST", "/api/orders/{id:long}/refresh", SOVA, {}), ("POST", "/api/orders/{id:long}/marks", SOVA, {"file": "x", "page": 0, "marks": [{}]}), ("DELETE", "/api/marks/{id:long}", SOVA, None),
    ("GET", "/api/users", ADMIN, None), ("POST", "/api/users", ADMIN, {}), ("PUT", "/api/users/{id:int}", ADMIN, {}), ("DELETE", "/api/users/{id:int}", ADMIN, None), ("GET", "/api/settings/sokol", ADMIN, None), ("PUT", "/api/settings/sokol", ADMIN, {"url": "ftp://x"}), ("GET", "/api/settings/gnezdo", ADMIN, None), ("GET", "/api/settings/detel", ADMIN, None), ("PUT", "/api/settings/gnezdo", ADMIN, {"url": "ftp://x"}), ("PUT", "/api/settings/detel", ADMIN, {"url": "ftp://x"}), ("GET", "/api/settings/kos", ADMIN, None), ("PUT", "/api/settings/kos", ADMIN, {"url": "ftp://x"}),
    ("GET", "/api/settings/drawings", ADMIN, None), ("PUT", "/api/settings/drawings", ADMIN, {"path": "x"}), ("GET", "/api/settings/ai", ADMIN, None), ("PUT", "/api/settings/ai", ADMIN, {"url": "ftp://x"}), ("POST", "/api/settings/ai/again", ADMIN, {}),
    ("GET", "/api/settings/mcp", ADMIN, None), ("PUT", "/api/settings/mcp", ADMIN, {}), ("POST", "/api/settings/mcp/keys", ADMIN, {"userId": -1}), ("DELETE", "/api/settings/mcp/keys/{id:long}", ADMIN, None),
    ("GET", "/api/admin/backups", ADMIN, None), ("POST", "/api/admin/backups", ADMIN, {}), ("GET", "/api/admin/backups/{name}", ADMIN, None), ("GET", "/api/logs/settings", VIEWER, None), ("PUT", "/api/logs/settings", ADMIN, {"enabled": True}), ("POST", "/api/logs/client", VIEWER, {"events": []}), ("POST", "/api/logs/report", VIEWER, {"text": "x"}), ("GET", "/api/logs/download", VIEWER, None),
    ("POST", "/mcp", NOBODY, {}),
]
real = lambda p, id=-1: re.sub(r"\{\w+(:\w+)?\}", str(id), p)
k = Kos(); a = start(k); machine(k, each=3); a("POST", "/api/orders", kosId=1)
for n, r in (("Dispečer", "sova"), ("Ogled", "viewer")): a("POST", "/api/users", name=n, role=r, password="p")
who = {NOBODY: User(), VIEWER: User("Ogled", "p"), SOVA: User("Dispečer", "p"), ADMIN: a}; NAME = {NOBODY: "nobody", VIEWER: "a viewer", SOVA: "a dispatcher", ADMIN: "an admin"}
def send(u, m, p, body):
    if p == "/api/live":
        try:
            with u.op.open(URL + p, timeout=5) as r: r.readline(); return r.status, b""
        except urllib.error.HTTPError as e: return e.code, e.read()
    return u.raw(m, p, None if body is None else json.dumps(body).encode())
with section("the list is complete"):
    found = set()
    for f in glob.glob(os.path.join(ROOT, "backend/src/Sova.Api/*.cs")):
        s = open(f, encoding="utf-8").read(); g = dict(re.findall(r'(\w+) = app\.MapGroup\("(.*?)"\)', s))
        for v, m, p in re.findall(r'\b(\w+)\.Map(Get|Post|Put|Delete)\("(.*?)"', s):
            if v in g or v == "app": found.add((m.upper(), g.get(v, "") + p))
    same("no call of the server is missing in this test", sorted(found - {(m, p) for m, p, _, _ in CALLS}), []); same("and none is listed that is gone", sorted({(m, p) for m, p, _, _ in CALLS} - found), [])
with section("who may"):
    before = one("SELECT count(*) FROM event")
    for m, p, need, body in CALLS:
        if p == "/mcp": continue
        for lvl, u in who.items():
            if lvl >= need or p == "/api/auth/signout": continue
            c, t = send(u, m, real(p), body); check(f"{m} {p}: {NAME[lvl]} may not", c == (401 if lvl == NOBODY else 403), (c, t[:200]))
        if need > NOBODY and p != "/api/auth/signout" and not (m == "POST" and p.endswith("password")): c, t = send(who[need], m, real(p), body); check(f"{m} {p}: {NAME[need]} gets past the door", c not in (401, 403), (c, t[:200]))
    acts = re.findall(r'"([a-z]+\.[a-z]+)" =>', open(os.path.join(ROOT, "backend/src/Sova.Api/Floor.cs"), encoding="utf-8").read().split("act switch")[1].split("};")[0]); same("a viewer can do none of the actions", [x for x in acts if not is_code(who[VIEWER].do(x), 403, "viewOnly")], []); same("nothing happened on the floor", one("SELECT count(*) FROM event"), before)
with section("nonsense"):
    bad = [b"", b"null", b"[]", b"{", b"5", b'"x"', b"\xff\xfe", b'{"a":' * 80 + b"1" + b"}" * 80, json.dumps({x: {"y": [1]} for x in ("name", "url", "path", "kosId", "ids", "marks", "file", "number", "sizes", "role", "on", "userId", "act")}).encode(), json.dumps({x: "a\0b" for x in ("name", "url", "path", "file", "number", "role", "zone", "order", "act", "password")}).encode(), json.dumps({x: -9e300 for x in ("kosId", "page", "userId", "thickness", "limit")}).encode(), json.dumps({"name": "x" * 100000, "number": "1" * 100000, "path": "/" + "x" * 100000}).encode()]
    for m, p, need, _ in CALLS:
        if m in ("GET", "DELETE") or p in ("/api/auth/signout", "/api/admin/backups"): continue
        fails = []
        for b in bad:
            # TEST FIX QA 2026-12-25: a nonsense body to /api/auth/password can set Admin's password (Admin has none), so the
            # next User("Admin") could not sign in and the rest of the suite fell over; take the password off again first
            if p == "/api/auth/password": sql("UPDATE app_user SET password_hash = NULL WHERE lower(name) = 'admin'")
            c, t = User("Admin").raw(m, real(p), b)
            if c >= 500: fails.append((b[:60], c, t[:160]))
        check(f"{m} {p}: nonsense is refused, the server does not fail", not fails, fails[:3])
        if p == "/api/auth/password": sql("UPDATE app_user SET password_hash = NULL WHERE lower(name) = 'admin'"); who[ADMIN] = a = User("Admin")
    for m, p, need, _ in CALLS:
        if m != "GET" or p == "/api/live": continue
        fails = [(x, c) for x in ("0", "99999999999999999999", "abc", "%00", "..%2f..%2fetc%2fpasswd", "1%27%20OR%201=1") for c, _ in [a.raw("GET", real(p, x) + ("" if "{" in p else f"?q={x}&ord={x}&items={x}&before={x}&name={x}"))] if c >= 500]; check(f"GET {p}: odd addresses do not make the server fail", not fails, fails)
    s = a.st; i, z, o = s["items"][0], s["zones"][0], s["orders"][0]; good = {"id": z["id"], "ids": [i["id"]], "zoneId": z["id"], "hallId": s["halls"][0]["id"], "kind": "cut", "name": "Ime", "x": 1, "y": 1, "w": 20, "h": 20, "route": ["cut"], "done": True, "on": True, "by": 1, "location": "A", "delivery": "asm", "due": "2027-01-01", "priority": 1, "from": "2027-01-01", "to": "2027-01-02", "stop": "fault", "capacity": 3, "drop": ["mach"]}; odd = [None, "", "x" * 5000, "a\0b", -1, 0, 1e300, 9223372036854775807, 9223372036854775808, 1.5, True, [], [None], ["x"], [[1]], {}, {"a": 1}]
    for x in acts:
        fails = [(f, str(v)[:30], r) for f in good for v in odd for r in [a.do(x, **{**good, f: v})] if r[0] >= 500]; check(f"{x}: any value in any field is taken or refused, the server does not fail", not fails, fails[:3])
    
    try: c, _ = a.raw("POST", "/api/do", b"x" * (2 * 1024 * 1024))
    except (urllib.error.URLError, ConnectionError): c = 413   # it hung up before all of it was sent: refused as well
    check("a request of 2 MB is refused", c in (400, 413), c)
with section("signing in"):
    x = User(); t = time.time(); r1 = x("POST", "/api/auth/signin", name="Ni Ga", password="p"); t1 = time.time() - t; r2 = x("POST", "/api/auth/signin", name="Ogled", password="napak"); check("a wrong name and a wrong password look the same", r1 == r2 and r1[0] == 401, (r1, r2)); check("guessing is slow", t1 > .6, t1)
    a("POST", "/api/users", name="Čas", role="sova", password="1"); u1, u2 = User("Čas", "1"), User("čas", "1"); check("big and small letters, č too, are the same name", u2("GET", "/api/state")[0] == 200); same("a new password", u1("POST", "/api/auth/password", current="1", password="2")[0], 200); check("this browser stays signed in, the other does not", u1("GET", "/api/state")[0] == 200 and u2("GET", "/api/state")[0] == 401); check("the old password is gone", x("POST", "/api/auth/signin", name="Čas", password="1")[0] == 401)
    id = next(u["id"] for u in a("GET", "/api/users")[1] if u["name"] == "Čas"); u1 = User("Čas", "2"); a("PUT", f"/api/users/{id}", role="viewer"); check("rights that were taken end the old sign-in at once", u1.do("person.add", name="X")[0] in (401, 403)); u1 = User("Čas", "2"); a("DELETE", f"/api/users/{id}"); check("a removed user is out at once", u1("GET", "/api/state")[0] == 401)
    r = x.op.open(urllib.request.Request(URL + "/api/auth/signin", data=json.dumps({"name": "Ogled", "password": "p"}).encode(), headers={"Content-Type": "application/json"})); ck = r.headers.get("Set-Cookie", ""); check("the cookie is not readable by scripts and not sent by other sites", "httponly" in ck.lower() and "samesite=lax" in ck.lower(), ck)
    c, t = a.raw("POST", "/api/do", b'{"act":"person.add","name":"Drug"}', {"Content-Type": "text/plain"}); check("a form of another site cannot act (only JSON is taken)", c in (400, 415), (c, t)); check("no password or hash is ever sent", not re.search("pbkdf2|stamp|hash", json.dumps(a("GET", "/api/users")[1])))
    h = {q.lower(): v for q, v in urllib.request.urlopen(URL + "/").headers.items()}; check("the page's safety headers", "default-src 'self'" in h.get("content-security-policy", "") and h.get("x-frame-options") == "DENY" and h.get("x-content-type-options") == "nosniff", h)
    for p in ("/../../etc/passwd", "/%2e%2e/%2e%2e/etc/passwd", "/config.json", "/appsettings.json", "/Sova.Api.dll", "/keys"): c, t = User().raw("GET", p); check(f"{p} gives nothing away", b"root:" not in t and b"ConnectionStrings" not in t and not t.startswith(b"MZ"), t[:80])
with section("keys of AI programs"):
    key = ai_key(a); check("a key works", "orders" in mcp(key, "list_orders")); c = lambda h: User().raw("POST", "/mcp", b'{"jsonrpc":"2.0","id":1,"method":"tools/list"}', h)[0]
    check("without a key, with a wrong one, with a cookie: no", [c({}), c({"Authorization": "Bearer sova_x"}), a.raw("POST", "/mcp", b'{"jsonrpc":"2.0","id":1,"method":"tools/list"}')[0]] == [401] * 3); check("a page of another site cannot use it", c({"Authorization": f"Bearer {key}", "Origin": "https://evil.example"}) in (401, 403)); check("the key does not open the web app", User().raw("GET", "/api/state", headers={"Authorization": f"Bearer {key}"})[0] == 401); same("the database has only its hash", one(f"SELECT count(*) FROM ai_key WHERE hash = '{key}' OR prefix = '{key}'"), "0")
    for t in ("list_orders", "get_order", "get_drawing", "search", "find_part", "get_floor", "get_zone", "list_warnings", "get_history", "ni_ga"):
        fails = []
        for args in ({}, {"number": "a\0b", "query": "\0", "zone": "\0", "drawing_no": "\0"}, {"number": 5, "query": [1], "limit": "x", "sizes_mm": "x", "hours": "x"}, {"number": "x" * 50000, "query": "x" * 50000}, {"limit": -5, "query": "a", "number": "1"}, {"thickness_mm": 1e300, "sizes_mm": [1e300, -1, None, "a"]}):
            q, b = User().raw("POST", "/mcp", json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": t, "arguments": args}}).encode(), {"Authorization": f"Bearer {key}"})
            if q >= 500: fails.append((str(args)[:80], q, b[:120]))
        check(f"{t}: nonsense does not make the server fail", not fails, fails[:3])
    a("PUT", "/api/settings/mcp", on=False); check("switched off: no key works", c({"Authorization": f"Bearer {key}"}) in (401, 403, 404))
finish()
