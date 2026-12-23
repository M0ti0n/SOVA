"""Fills an empty KOS (its real server, with its real material base) with the sample orders and prints an access key for SOVA."""
import json, sys, urllib.request, http.cookiejar
from sample import DRAWINGS, ORDERS
base = sys.argv[1]
op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(m, p, d=None):
    r = urllib.request.Request(base + p, method=m, data=None if d is None else json.dumps(d).encode(), headers={"Content-Type": "application/json"})
    try: return json.loads(op.open(r).read() or "null")
    except urllib.error.HTTPError as e: sys.exit(f"{m} {p}: {e.code} {e.read().decode()[:400]}")
call("POST", "/api/auth/signin", {"name": "Admin", "password": ""})
mats, ids = {}, {}
def material(name, kind):
    if name not in mats:
        rows = call("GET", "/api/materials?q=" + urllib.request.quote(name))
        rows = rows if isinstance(rows, list) else rows.get("rows") or rows.get("items") or []
        mats[name] = next((m["id"] for m in rows if m.get("calc") == kind), None) or sys.exit(f"no material {name} {kind}: {rows[:2]}")
    return mats[name]
def drawing(no):
    if no in ids: return ids[no]
    name, lines = DRAWINGS[no]
    out = [{"kind": "sub", "pos": l[0], "child_id": drawing(l[2]), "qty": l[3]} if l[1] == "sub" else
           {"kind": "mat", "pos": l[0], "material_id": material(l[2], l[1]), "naziv": l[2], "qty": l[3], "length": l[4], "width": l[5]} for l in lines]
    ids[no] = call("POST", "/api/artikli", {"drawing_no": no, "drawing_name": name, "lines": out})["id"]
    return ids[no]
for no, (name, cust, sk, lines) in ORDERS.items():
    call("POST", "/api/narocila", {"number": no, "name": name, "customer": cust, "sklopi": [{"id": str(i + 1), "name": s} for i, s in enumerate(sk)],
         "lines": [{"pos": str(i + 1), "drawing_no": d, "artikel_id": drawing(d), "qty": q, "sklop": "" if s is None else str(s + 1)} for i, (d, q, s) in enumerate(lines)]})
call("PUT", "/api/mcp", {"enabled": True})
me = call("GET", "/api/auth/state")
print(call("POST", "/api/mcp/tokens", {"name": "SOVA", "user_id": me["user"]["id"]})["token"])
