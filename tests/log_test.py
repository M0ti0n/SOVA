"""The diagnostic log (Nastavitve → Diagnostični dnevnik), as in GNEZDO and KOS: what is written, what never is, reporting, downloading, the switch."""
import io, re, zipfile
from playwright.sync_api import sync_playwright
from lib import *
LOGS = os.path.join(os.environ["SOVA_DATA"], "logs"); T = texts()
def files(): return sorted(f for f in os.listdir(LOGS) if f.endswith(".log"))
def lines(): return [json.loads(l) for f in files() for l in open(os.path.join(LOGS, f), encoding="utf-8")]
def find(kind, part, sec=0):
    end = time.time() + sec
    while True:
        r = [l for l in lines() if l["kind"] == kind and part in l["msg"]]
        if r or time.time() > end: return r
        time.sleep(.2)
k = Kos(); a = start(k); machine(k, id=1, each=3); O = a("POST", "/api/orders", kosId=1)[1]["id"]
with section("what is written"):
    v = one("SELECT 1") and a("GET", "/api/health")[1]["version"]; check("the start, with the version", any(f"SOVA {v} started" in l["msg"] for l in lines()), lines()[:3])
    l = find("api", "POST /api/orders"); check("a call that changes something: who, from where, how long", l and l[-1]["user"] == "Admin" and l[-1]["client"] == "127.0.0.1" and re.search(r" 200 \d+ ms$", l[-1]["msg"]), l)
    a.must("order.set", id=O, priority=3); l = find("api", "[order.set] 204"); check("the act and what was sent", l and '"priority": 3' in l[-1]["data"]["sent"], l)
    a.do("order.set", id=O, priority="x"); check("a refusal, with its reason", find("api", "[order.set] 400 "), lines()[-2:]); n = len(lines()); a("GET", "/api/state"); a("GET", "/api/users"); same("reading is not written", len(lines()), n)
    a("GET", "/api/orders/999999/files"); check("reading that fails is", find("api", "GET /api/orders/999999/files 404 notFound"), lines()[-1])
    k.mode = "500"; a("POST", f"/api/orders/{O}/refresh"); k.mode = None; check("KOS that does not answer", find("api", f"/api/orders/{O}/refresh 502") or find("api", f"/api/orders/{O}/refresh "), lines()[-2:])
    same("times go by the clock of the workshop, one file a day", files(), [f"sova-{lines()[-1]['t'][:10]}.log"])
with section("what is never written"):
    a("POST", "/api/users", name="Skrivni", role="viewer", password="zelo-tajno-1"); User("Skrivni", "zelo-tajno-1"); User("Skrivni", "napacno-geslo-2", signin=False)("POST", "/api/auth/signin", name="Skrivni", password="napacno-geslo-2")
    a("PUT", "/api/settings/kos", url=k.url, key="kos_test"); a("PUT", "/api/settings/mcp", on=True); key = a("POST", "/api/settings/mcp/keys", name="AI", userId=1)[1]["key"]
    a.do("person.add", name="Delavec Ena"); pid = a.st["people"][-1]["id"]; a.do("person.absent", id=pid, kind="sick", **{"from": "2026-01-01", "to": "2099-01-01"}); a("POST", "/mcp", jsonrpc="2.0", id=1)
    t = "".join(open(os.path.join(LOGS, f), encoding="utf-8").read() for f in files()); same("no passwords, no keys, not why somebody is absent", [x for x in ("zelo-tajno-1", "napacno-geslo-2", "kos_test", key, "sick", "Delavec") if x in t], [])
    check("but that a sign-in was refused, for which name", find("server", 'for "Skrivni"'), lines()[-3:]); check("and who signed in", find("api", "/api/auth/signin [Skrivni] 200"))
with section("the browsers' events"):
    a.raw("POST", "/api/logs/client", json.dumps({"events": [{"t": "2026-12-27T10:00:00Z", "kind": "3d", "msg": "Model č š ž", "data": {"ms": 12}}, None, {"kind": None}, {"kind": "x" * 99, "msg": "y" * 9999, "data": "z" * 20000}]}).encode(), {"X-Sova-Browser": "b-test1"})
    l = find("ui:3d", "Model č š ž"); check("written with the browser and its own time", l and l[0]["browser"] == "b-test1" and l[0]["data"] == {"ms": 12} and l[0]["clientT"].startswith("2026-12-27"), l)
    check("long ones are cut", all(len(json.dumps(x)) < 13000 for x in lines()), max(len(json.dumps(x)) for x in lines())); raw = open(os.path.join(LOGS, files()[0]), encoding="utf-8").read(); check("letters stay readable", "Model č š ž" in raw)
with section("report, download, switch"):
    v = User("Skrivni", "zelo-tajno-1"); check("an empty report is refused", is_code(v("POST", "/api/logs/report", text="  "), 400, "reportEmpty")); same("everybody can report", v("POST", "/api/logs/report", text="Risba se ne odpre\nin nič", context={"screen": "1x1"})[0], 204)
    l = find("REPORT", "Risba se ne odpre"); check("as a marked entry", l and l[0]["user"] == "Skrivni" and l[0]["data"]["screen"] == "1x1", l)
    old = {f"sova-{y}.log": b'{"t":"x"}\n' for y in ("2020-01-01", "2026-01-01")}; [open(os.path.join(LOGS, f), "wb").write(b) for f, b in old.items()]
    for d, n in (("1", 1), ("999", 1), ("abc", 1), ("", 1)): c, z = v.raw("GET", f"/api/logs/download?days={d}"); z = zipfile.ZipFile(io.BytesIO(z)); check(f"download, days={d or 'none'}: a zip of the days that belong", c == 200 and len(z.namelist()) == n and b"Risba se ne odpre" in z.read(z.namelist()[-1]), z.namelist())
    [os.remove(os.path.join(LOGS, f)) for f in old]
    check("a viewer cannot switch it off", is_code(v("PUT", "/api/logs/settings", enabled=False), 403, "adminOnly") and a("GET", "/api/logs/settings")[1]["enabled"])
    same("an admin can", a("PUT", "/api/logs/settings", enabled=False)[1]["enabled"], False); n = len(lines()); a.must("order.set", id=O, priority=1); a("POST", "/api/logs/client", events=[{"kind": "x", "msg": "x"}]); same("then nothing is written", len(lines()), n)
    check("a report says that it is off", is_code(a("POST", "/api/logs/report", text="x"), 400, "logOff")); check("the switch is kept for the next start", json.load(open(os.path.join(LOGS, "diagnostics.json")))["enabled"] is False)
    a("PUT", "/api/logs/settings", enabled=True); check("on again, by whom", "switched on by Admin" in lines()[-2]["msg"] or "switched on by Admin" in lines()[-1]["msg"], lines()[-2:])
    ts = [threading.Thread(target=lambda i=i: [User("Admin")("POST", "/api/logs/client", events=[{"kind": "t", "msg": f"{i}-{j}"}]) for j in range(10)]) for i in range(8)]; [t.start() for t in ts]; [t.join() for t in ts]; same("many at once: every line whole", len({l["msg"] for l in lines() if l["kind"] == "ui:t"}), 80)
with section("on the screen"), sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    for name, pw, w, h in (("Admin", "", 1280, 850), ("Skrivni", "zelo-tajno-1", 390, 844)):
        c = b.new_context(viewport={"width": w, "height": h}, locale="sl-SI", accept_downloads=True); g = c.new_page(); g.set_default_timeout(12000); g.goto(URL); g.get_by_label(T["name"]).fill(name); g.get_by_label(T["password"]).fill(pw); g.get_by_role("button", name=T["signIn"]).click(); g.locator("#hall").wait_for()
        g.evaluate("setTimeout(() => { throw new Error('poskusna napaka strani') }, 0)"); check(f"{name}: an error of the page is in the log at once", find("ui:error", "poskusna napaka strani", 5), lines()[-2:])
        g.locator("#top button").first.click(); g.get_by_text(T["settings"], exact=True).first.click(); g.locator(".set nav").get_by_role("button", name=T["diagLog"]).click(); box = g.locator(".dlog"); box.wait_for(); sw = box.get_by_role("checkbox"); same(f"{name}: only an admin gets the switch", sw.is_enabled(), name == "Admin")
        g.screenshot(path=f"{SHOTS}/log-{w}.png", full_page=True); box.get_by_label(T["logReportL"]).fill(f"Prijava {name}"); box.get_by_role("button", name=T["logSend"], exact=True).click(); check(f"{name}: a report", find("REPORT", f"Prijava {name}", 5)); seq = [l for l in lines() if l.get("user") == name]; at = next(i for i, l in enumerate(seq) if l["kind"] == "REPORT" and "Prijava" in l["msg"]); check(f"{name}: what was done before comes before it", any(l["kind"] == "ui:view" and l["msg"] == "settings" for l in seq[:at]), [l["msg"] for l in seq[:at]][-6:])
        box.get_by_label(T["logDays"]).select_option("7")
        with g.expect_download() as d: box.get_by_role("button", name=T["logZip"]).click()
        check(f"{name}: the download has a good name and opens", re.fullmatch(r"sova-dnevnik-\d{8}-\d{4}-7d\.zip", d.value.suggested_filename) and zipfile.ZipFile(d.value.path()).namelist(), d.value.suggested_filename)
        if name == "Admin":
            sw.click(); g.get_by_text(T["logOffOk"]).first.wait_for(); check("switched off from the screen, reporting too", not a("GET", "/api/logs/settings")[1]["enabled"] and box.get_by_label(T["logReportL"]).is_disabled()); sw.click(); g.get_by_text(T["logOnOk"]).first.wait_for(); check("and on again", a("GET", "/api/logs/settings")[1]["enabled"])
        check(f"{name}: nothing sticks out", g.evaluate("document.documentElement.scrollWidth") <= w); c.close()
    b.close()
finish()
