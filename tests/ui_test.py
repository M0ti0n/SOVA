"""Clicks through the web app on an EMPTY database, as a person would. SOVA_URL, KOS_URL, KOS_KEY as in api_test.py; CHROME: the browser to use."""
import re, os
from playwright.sync_api import sync_playwright, expect
B = os.environ.get("SOVA_URL", "http://127.0.0.1:8095"); KOS = os.environ.get("KOS_URL", "http://127.0.0.1:8099"); KEY = os.environ.get("KOS_KEY", "kos_test")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots"); os.makedirs(OUT, exist_ok=True)
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    def page(w=1440, h=860):
        g = b.new_context(viewport={"width": w, "height": h}, locale="sl-SI").new_page(); g.set_default_timeout(8000)
        g.on("pageerror", lambda e: errors.append(str(e))); g.on("console", lambda m: errors.append(m.text) if m.type == "error" and "401" not in m.text and "400" not in m.text else None)
        g.goto(B); return g
    g = page(); shot = lambda n, q=None: (q or g).screenshot(path=f"{OUT}/{n}.png")
    ok = lambda what: print("ok ", what)
    btn = lambda n, q=None, exact=True: (q or g).get_by_role("button", name=n, exact=exact)
    dlg = g.locator("dialog")
    zone = lambda n, q=None: (q or g).get_by_role("region", name=n, exact=True)
    def drag(src, dst):
        a, z = src.bounding_box(), dst.bounding_box()
        g.mouse.move(a["x"] + 30, a["y"] + 12); g.mouse.down(); g.mouse.move(a["x"] + 60, a["y"] + 40, steps=3); g.mouse.move(z["x"] + z["width"] / 2, z["y"] + z["height"] - 14, steps=6); g.mouse.up()

    expect(g.get_by_text("Prvi zagon")).to_be_visible(); shot("01-sign-in"); btn("Prijava").click(); expect(zone("Laser")).to_be_visible(); ok("first sign-in as Admin")
    q = page(); expect(btn("Prijava", q)).to_be_visible(); expect(q.get_by_text("Prvi zagon")).to_have_count(0); q.context.close(); ok("only the first start tells how to sign in")
    item = lambda n, q=None: (q or g).get_by_role("menuitem", name=n, exact=False)
    settings = lambda n, q=None: (btn("SOVA", q, False).first.click(), item("Nastavitve", q).click(), btn(n, q, False).click())
    btn("SOVA", exact=False).first.click(); item("Administracija").click(); row = lambda n: g.get_by_role("row").filter(has=g.locator("b", has_text=re.compile(f"^{n}$")))
    for n, r, pw in (("Dispečer", "sova", ""), ("Zaslon", "viewer", ""), ("Začasni", "viewer", "abc")):
        g.get_by_label("Ime novega uporabnika").fill(n); g.get_by_label("Geslo novega uporabnika").fill(pw); g.get_by_label("Pravice novega uporabnika").select_option(r); btn("Dodaj").click(); expect(row(n)).to_be_visible(); expect(g.get_by_label("Ime novega uporabnika")).to_have_value("")
    expect(g.get_by_label("Pravice: Dispečer")).to_have_value("sova"); expect(row("Začasni")).to_contain_text("Da"); expect(row("Zaslon")).to_contain_text("nikoli"); expect(btn("Odstrani Admin")).to_be_disabled(); shot("02-users"); ok("admin adds users in a row under the table")
    btn("Preimenuj Začasni").click(); g.get_by_label("Novo ime za Začasni").fill("Pisarna"); btn("Shrani").click(); expect(row("Pisarna")).to_be_visible(); g.get_by_label("Pravice: Pisarna").select_option("sova"); btn("Odstrani geslo: Pisarna").click(); btn("Odstrani geslo", dlg).click(); expect(row("Pisarna")).to_contain_text("Ne")
    btn("Geslo: Pisarna").click(); g.get_by_label("Novo geslo za Pisarna").fill("novo"); btn("Shrani").click(); expect(g.get_by_text("Geslo za Pisarna je nastavljeno.")).to_be_visible(); expect(row("Pisarna")).to_contain_text("Da")
    g.reload(); btn("Admin", exact=False).click(); item("Administracija").click(); expect(g.get_by_label("Pravice: Pisarna")).to_have_value("sova"); btn("Odstrani Pisarna").click(); btn("Odstrani", dlg).click(); expect(row("Pisarna")).to_have_count(0); ok("renames, changes rights and passwords, and removes, right in the table")
    btn("Naredi kopijo zdaj").click(); expect(g.get_by_text("Kopija je narejena.")).to_be_visible()
    with g.expect_download() as f: g.get_by_role("link", name="Prenesi").first.click()
    assert open(f.value.path(), "rb").read(5) == b"PGDMP" and f.value.suggested_filename.startswith("sova-"); shot("02-backup"); ok("a copy of the database, made and downloaded")
    settings("Povezava s KOS"); g.get_by_label("Naslov KOS").fill(KOS); g.get_by_label("Ključ").fill("kos_wrong"); btn("Preveri in shrani").click(); expect(g.get_by_text("KOS ključa ne sprejme.")).to_be_visible()
    g.get_by_label("Ključ").fill(KEY); btn("Preveri in shrani").click(); expect(g.get_by_text("Povezano.", exact=False)).to_be_visible(); shot("03-kos"); ok("connects to KOS, says when the key is wrong")

    v = page(1280, 800); v.get_by_label("Ime").fill("zaslon"); btn("Prijava", v).click(); expect(zone("Laser", v)).to_be_visible(); expect(v.get_by_text("Samo ogled")).to_be_visible()
    expect(btn("Razveljavi", v)).to_have_count(0); ok("the viewer signs in and can only look")

    btn("Hala").first.click(); btn("Ljudje").click()
    for n in ("Varilec 1", "Varilec 2", "Laserist"): g.get_by_placeholder("Ime nove osebe").fill(n); btn("Dodaj").click(); expect(btn(n)).to_be_visible()
    drag(btn("Laserist"), zone("Laser")); expect(zone("Laser").get_by_role("button", name="Laserist")).to_be_visible(); ok("adds people and drags one to the laser")
    btn("Varilec 1").click(); dlg.get_by_label("Odsotnost").select_option("vacation"); btn("Shrani", dlg).click(); expect(g.get_by_text("Varilec 1odsoten")).to_be_visible(); ok("vacation")
    btn("Naročila").click(); btn("+ Dodaj naročilo iz KOS").click(); dlg.get_by_placeholder("Številka, naziv ali kupec").fill("0668"); expect(dlg.get_by_text("N26-0661")).to_have_count(0); expect(dlg.get_by_text("N26-0668")).to_be_visible(); btn("Dodaj", dlg).click()
    expect(dlg.get_by_text("že v hali")).to_be_visible(); shot("04-add-order"); btn("Zapri", dlg).click(); ok("adds an order from KOS")
    left = g.locator("#left")
    expect(left.locator(".card")).to_have_count(2); drag(left.get_by_role("button", name="Hopper body", exact=False), zone("Laser")); expect(zone("Laser").locator(".card")).to_have_count(1)
    expect(zone("Laser", v).locator(".card")).to_have_count(1); ok("drags a sklop to the laser; the other browser sees it at once")
    zone("Laser").locator(".card").click(); det = g.locator("#det"); det.get_by_role("button", name="1606-10-01", exact=False).click(); expect(dlg.get_by_text("PL 5", exact=False)).to_be_visible(); shot("05-drawing")
    btn("Potrdi vse dele", dlg).click(); expect(dlg.get_by_text("Kompletna", exact=False)).to_be_visible(); btn("Zapri", dlg).click(); expect(det.get_by_text("1/4", exact=False).first).to_be_visible(); ok("opens a drawing and confirms its parts")
    drag(zone("Laser").locator(".card"), zone("Predmontaža")); expect(dlg.get_by_text("Risbe niso kompletne")).to_be_visible(); shot("06-not-complete"); btn("Premakni kompletne (1)", dlg).click()
    expect(zone("Predmontaža").locator(".card")).to_have_count(1); expect(zone("Laser").locator(".card")).to_have_count(1); ok("moves only the complete drawing")
    drag(zone("Predmontaža").locator(".card"), zone("Skladišče")); dlg.get_by_label("Lokacija").fill("Regal A3"); btn("Shrani", dlg).click(); expect(zone("Skladišče").get_by_text("Regal A3")).to_be_visible(); ok("into storage, with a place")
    zone("Plazma").get_by_role("button", name="Plazma").click(); dlg.get_by_label("Stanje").select_option("fault"); dlg.get_by_label("Opomba").fill("črpalka"); btn("Shrani", dlg).click(); expect(zone("Plazma").get_by_text("Okvara stroja: črpalka")).to_be_visible()
    btn("Opozorila", exact=False).click(); expect(left.get_by_text("Plazma stoji")).to_be_visible(); expect(left.get_by_text("1606-20-02", exact=False)).to_be_visible(); ok("stops a zone; the warnings know")
    btn("Naročila").click(); left.get_by_role("button", name="Nastavitve naročila N26-0668").click(); dlg.get_by_label("Prioriteta").select_option("5"); expect(left.locator(".pr").first).to_have_text("★5"); dlg.get_by_label("Ko bo zvarjeno").select_option("weld"); btn("Zapri", dlg).last.click()
    expect(det.locator(".steps").get_by_text("Končna montaža")).to_have_count(0) if det.count() else None; ok("priority and shipping as welded parts")
    left.get_by_role("button", name="N26-0668 HOPPER", exact=False).click(); expect(left.locator(".card")).to_have_count(3); shot("07-floor")
    g.get_by_label("Naročilo, sklop ali št. risbe").fill("1606 20"); expect(left.get_by_text("1606-20-01")).to_be_visible(); g.get_by_label("Naročilo, sklop ali št. risbe").fill(""); ok("finds a drawing by a part of its number")
    btn("Potek").click(); expect(g.locator("#flow")).to_contain_text("Regal A3"); shot("08-flow"); btn("Hala").first.click()
    btn("Uredi halo").click(); btn("Barvanje").click(); expect(zone("Barvanje")).to_be_visible(); a = zone("Barvanje").bounding_box()
    g.mouse.move(a["x"] + 90, a["y"] + 80); g.mouse.down(); g.mouse.move(a["x"] + 190, a["y"] + 60, steps=4); g.mouse.up(); g.wait_for_timeout(500); assert zone("Barvanje").bounding_box()["x"] > a["x"] + 60; shot("09-layout"); ok("adds a zone and moves it")
    btn("Končaj urejanje").click(); n = 0
    while btn("Razveljavi").is_enabled() and n < 40: btn("Razveljavi").click(); n += 1; g.wait_for_timeout(120)
    expect(zone("Barvanje")).to_have_count(0); expect(zone("Laser").locator(".card")).to_have_count(0); expect(left.locator(".card")).to_have_count(2); ok(f"undo, {n} steps back to the start")
    expect(zone("Barvanje", v)).to_have_count(0)

    settings("Ta naprava"); btn("Temen").click(); btn("Zgodovina", exact=False).click(); expect(g.get_by_text("Razveljavljeno:", exact=False).first).to_be_visible(); shot("10-history-dark"); btn("Hala").click(); shot("11-floor-dark"); ok("history, and the dark look")
    m = page(390, 844); m.get_by_label("Ime").fill("Dispečer"); btn("Prijava", m).click(); expect(zone("Laser", m)).to_be_visible(); assert m.evaluate("document.documentElement.scrollWidth") <= 390; shot("12-phone", m); ok("fits a phone")
    btn("Admin", g, False).click(); item("Odjava").click(); expect(btn("Prijava")).to_be_visible(); ok("signs out")
    b.close()
assert not errors, errors
print("\nall screens work")
