"""A robot that opens every screen, looks for faults a person would see, and then presses things at random. Phone, tablet, PC; light and dark; admin and viewer.
Odd and long names are on the floor on purpose. The seed is printed: SEED=... repeats the same presses.
Small buttons are right when the robot has chosen the mouse in the settings."""
import re
from playwright.sync_api import sync_playwright, Error
from lib import *
SEED = int(os.environ.get("SEED") or 7); STEPS = 700 if os.environ.get("LONG") else 160; print(f"(SEED={SEED}, {STEPS} presses on each device)"); T = texts()
k = Kos(); a = start(k); machine(k, id=1, each=8, name="PESKALNI STROJ Z ZELO DOLGIM NAZIVOM ZA PREIZKUS", sklopi=("Ohišje turbin z varovalnim pokrovom", "Transporter", "")); machine(k, id=2, number="N26-0002", each=4, seed=3)
k.art(900, "X-<b>1</b>", "<img src=x onerror=window.HACKED=1>", [plate(1, "<script>window.HACKED=1</script>"), plate(2, "x" * 200)]); k.art(901, "D" * 60, "ŽELEZNA ŠČITNA PLOŠČA " * 8, []); k.order(3, "N26-0003", "<img src=x onerror=window.HACKED=1>", [k.line(900, 1, "<i>Sklop</i>"), k.line(901, 1000000)], customer="{0}")
for n in (1, 2, 3): assert a("POST", "/api/orders", kosId=n)[0] == 200
a("POST", "/api/users", name="Ogled", role="viewer")
for n in ("Ana", "Žiga Dolgopriimek-Novakovič Zelodolgi", "<b>Črt</b>"): a.must("person.add", name=n)
a.must("person.zone", id=a.st["people"][0]["id"], zoneId=a.st["zones"][1]["id"]); a.must("hall.add", name="Hala 2"); work(a, 3, 80); a.must("zone.stop", id=a.st["zones"][2]["id"], stop="fault", note="menjava ležaja"); sql("UPDATE item SET since = now() - interval '6 days' WHERE id % 4 = 0")
LOOK = r"""(() => {
  const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > .05; }, dlg = document.querySelector('dialog[open]') ?? document.querySelector('#scan') ?? document.body, out = {text: [], names: [], small: [], wide: [], cut: [], pale: [], ids: []}, say = (e) => (e.id ? '#' + e.id : e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase()) + ' "' + (e.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, 40) + '"';
  const txt = dlg.innerText; for (const m of txt.matchAll(/\bundefined\b|\bNaN\b|\[object Object\]|\bInvalid Date\b|\bnull\b|(?<!\w)\{(?!0\})\w+\}/g)) out.text.push(m[0] + ' in: ' + txt.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' '));
  if (document.documentElement.scrollWidth > innerWidth + 1) out.wide.push('page ' + document.documentElement.scrollWidth + ' > ' + innerWidth);
  for (const e of dlg.querySelectorAll('button,a[href],input,select,textarea,[role=button]')) { if (!seen(e) || e.type === 'hidden' || e.type === 'file') continue; const lab = e.getAttribute('aria-label') || e.getAttribute('title') || (e.labels?.length ? e.labels[0].innerText : '') || e.innerText || e.placeholder || (e.getAttribute('aria-labelledby') ?? ''); if (!lab.trim()) out.names.push(say(e) + ' ' + e.outerHTML.slice(0, 90)); const r = e.getBoundingClientRect(); if (matchMedia('(pointer: coarse)').matches && document.documentElement.dataset.input !== 'mouse' && !e.disabled && !['checkbox', 'radio', 'range'].includes(e.type) && !e.closest('p') && r.height < 30) out.small.push(say(e) + ' ' + Math.round(r.width) + '×' + Math.round(r.height)); if (r.right > innerWidth + 2 && r.left < innerWidth && !e.closest('nav,.tabs,table,#scroll,#flow,main')) out.wide.push(say(e)); }
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, rgb = (s) => { const c = document.createElement('canvas').getContext('2d', {willReadFrequently: true}); c.fillStyle = s; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [...d]; }, pale = new Set();
  for (const e of dlg.querySelectorAll('*')) { const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()); if (!own || !seen(e) || e.closest('svg,[disabled],.away')) continue; const s = getComputedStyle(e); if (e.scrollWidth > e.clientWidth + 2 && s.overflowX === 'hidden' && s.textOverflow !== 'ellipsis' && e.clientWidth > 0) out.cut.push(say(e)); let b = e, bg = null; while (b) { const c = getComputedStyle(b); if (c.backgroundImage !== 'none') { bg = null; break; } const q = rgb(c.backgroundColor); if (q[3] > 250) { bg = q; break; } if (q[3] > 5) { bg = null; break; } b = b.parentElement; } if (bg) { const f = rgb(s.color); if (f[3] > 250) { const x = lum(f), y = lum(bg), k = (Math.max(x, y) + .05) / (Math.min(x, y) + .05), big = parseFloat(s.fontSize) >= 24 || parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700; if (k < (big ? 3 : 4.5)) pale.add(say(e).slice(0, 60) + ' ' + k.toFixed(1)); } } }
  out.pale = [...pale]; const c = {}; for (const e of document.querySelectorAll('[id]')) c[e.id] = (c[e.id] ?? 0) + 1; out.ids = Object.keys(c).filter((x) => c[x] > 1); return out; })()"""
WHAT = {"text": "no broken text (undefined, NaN, {n} …)", "names": "every button and field has a name", "small": "everything can be hit with a finger (30 px or more)", "wide": "nothing sticks out at the side", "cut": "no text is cut off without a sign", "pale": "all text has enough contrast", "ids": "no id is there twice"}
DEVICES = [("phone", 390, 844, True, "light", "Admin"), ("tablet", 1180, 820, True, "dark", "Admin"), ("pc", 1600, 950, False, "light", "Admin"), ("viewer-phone", 390, 844, True, "dark", "Ogled"), ("pc-dark", 1366, 768, False, "dark", "Admin")]
def users():
    """the two people of this test, without a password: a press at random may have changed or removed them"""
    for n, r in (("Admin", "admin"), ("Ogled", "viewer")): sql(f"INSERT INTO app_user (name, role, stamp) VALUES ('{n}', '{r}', md5(random()::text)) ON CONFLICT (lower(name)) DO UPDATE SET role = '{r}', password_hash = NULL")
with sync_playwright() as p:
    b = browser(p)
    # all screens on all devices first: the presses at random change the floor, the zones and the users
    for phase, (dev, w, h, touch, theme, who) in [(ph, d) for ph in (1, 2) for d in DEVICES]:
        errs, found = [], {x: {} for x in WHAT}; c = b.new_context(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch, locale="sl-SI", color_scheme=theme, accept_downloads=True); g = c.new_page(); g.set_default_timeout(4000)
        g.on("pageerror", lambda e: errs.append("page: " + str(e)[:300])); g.on("console", lambda m: errs.append(f"console: {m.text[:300]} {(m.location or {}).get('url', '')}") if m.type == "error" and not re.search(r"status of 4\d\d", m.text) else None); g.on("response", lambda r: errs.append(f"{r.status} {r.request.method} {r.url}") if r.status >= 500 else None); g.on("dialog", lambda d: d.accept()); g.add_init_script("window.print = () => dispatchEvent(new Event('afterprint')); delete Navigator.prototype.mediaDevices")
        P = "" if phase == 1 else " (pressing at random)"
        def signin():
            users()
            g.goto(URL); g.get_by_label(T["name"], exact=True).fill(who); g.get_by_role("button", name=T["signIn"]).click(); g.locator("#top").wait_for()
        def look(name, shot=True):
            g.wait_for_timeout(250); r = g.evaluate(LOOK)
            for x in WHAT:
                for y in r[x]: found[x].setdefault(y, name)
            if shot: g.screenshot(path=f"{SHOTS}/{dev}-{name}.png")
        def step(name, f):
            try: f(); look(name)
            except Error as e: check(f"{dev}: {name} opens", False, str(e)[:300]); g.keyboard.press("Escape")
        def closeall():
            for _ in range(3):
                if g.locator("dialog[open]").count(): g.keyboard.press("Escape"); g.wait_for_timeout(80)
        if phase == 1:
            with section(f"{dev}: every screen"):
                signin(); top = g.locator("#top nav.tabs"); tab = lambda n: top.get_by_role("button", name=T[n], exact=True).click(); rail = lambda n: g.locator("#rail").get_by_role("button", name=re.compile("^" + re.escape(T[n]))).click(); step("floor", lambda: None)
                for n in ("orders", "people", "watch"): step(n, lambda: rail(n))
                for n in ("flow", "tree"): step(n, lambda: tab(n))
                step("tree-open", lambda: g.locator("#tree .sk").first.click()); step("tree-drawing", lambda: g.locator("#tree .ds button").first.click()); closeall(); step("tree-full", lambda: g.get_by_role("button", name=T["fullScreen"]).click()); g.locator("#tree").get_by_role("button", name=T["close"]).click(); tab("floor"); rail("orders")
                step("zone", lambda: (g.locator("main .zn").first.click(), g.locator("main .zone button.zn").first.click())); step("card", lambda: g.locator("main .card").first.click()) if g.locator("main .card").count() else None; step("order-open", lambda: g.locator("#left .oh .on").first.click()); step("order-settings", lambda: g.locator("#left .oh .more").last.click()); closeall()
                step("search-drawing", lambda: g.get_by_label(T["searchOrders"]).fill("1001-10")); step("drawing", lambda: g.locator("#left .dwg").first.click()); closeall(); g.get_by_label(T["searchOrders"]).fill("")
                if who == "Admin": step("add-order", lambda: g.get_by_role("button", name=re.compile(re.escape(T["addOrder"]))).click()); closeall(); rail("people"); step("person", lambda: g.locator("#left .who").first.click()); closeall()
                step("scan", lambda: g.get_by_role("button", name=T["scan"], exact=True).click()); step("scan-find", lambda: g.get_by_role("button", name=T["noNumber"]).click()); g.locator("#scan header").get_by_role("button", name=T["close"]).click()
                menu = lambda n: (g.locator("#top .brand").click(), g.get_by_role("menuitem", name=re.compile("^" + re.escape(T[n]))).click()); step("settings", lambda: menu("settings"))
                for n in range(g.locator(f'nav[aria-label="{T["settings"]}"] button').count()): step(f"settings-{n + 1}", lambda: g.locator(f'nav[aria-label="{T["settings"]}"] button').nth(n).click())
                tab("floor"); check(f"{dev}: names with HTML in them are only text", not g.evaluate("window.HACKED"))
        else:
            with section(f"{dev}: pressing at random"):
                R = random.Random(SEED); path = []; signin(); STOP = re.compile("|".join(map(re.escape, (T["signOut"], T["takePhoto"], T["print"]))))
                for n in range(STEPS):
                    if not g.locator("#top").count(): signin(); path.append("(signed in again)")
                    box = "dialog[open]" if g.locator("dialog[open]").count() else "#scan" if g.locator("#scan").count() else ".drop" if g.locator(".drop").count() else "body"; l = [e for e in g.locator(f"{box} button:visible, {box} select:visible, {box} input:visible, {box} a[href]:visible").element_handles()]
                    if not l: g.keyboard.press("Escape"); continue
                    e = R.choice(l)
                    try:
                        name = (e.get_attribute("aria-label") or e.inner_text() or e.get_attribute("placeholder") or "").strip()[:50].replace("\n", " "); tag = e.evaluate("x => x.tagName + ':' + (x.type || '') + (x.disabled ? ':off' : '')")
                        if tag.endswith(":off") or STOP.search(name) or e.get_attribute("href") and "download" not in (e.evaluate("x => x.outerHTML")): continue
                        path.append(f"{tag.split(':')[0].lower()} {name}")
                        if tag.startswith("SELECT"): o = e.evaluate("x => [...x.options].map(o => o.value)"); e.select_option(R.choice(o))
                        elif tag.startswith("INPUT") and not re.search("checkbox|radio|range|file|date", tag): e.fill(R.choice(["", "šč 12", "9" * 30, "<b>x</b>", "-5", "1606"]) if "number" not in tag else R.choice(["", "3", "-1", "99999"]))
                        elif "file" not in tag: e.click(timeout=1500)
                        if R.random() < .12: g.keyboard.press(R.choice(["Escape", "Tab", "Enter", "ArrowDown", "Control+z"]))
                        if R.random() < .03: g.reload(); g.locator("#top, .signin").first.wait_for()
                    except Error: g.keyboard.press("Escape")
                    if n % 8 == 0:
                        g.wait_for_timeout(120)
                        if not g.locator("#top, .signin").count(): check(f"{dev}: the page is alive after {n} presses", False, "last: " + " > ".join(path[-8:])); g.screenshot(path=f"{SHOTS}/{dev}-dead.png"); signin()
                        elif g.locator("#top").count(): look("random: " + " > ".join(path[-3:]), False)
                    if errs and len(errs) == 1 and not errs[0].endswith("]"): errs[0] += f" [after: {' > '.join(path[-6:])}]"
                check(f"{dev}: alive after {STEPS} presses", g.locator("#top, .signin").count() > 0, " > ".join(path[-8:]))
        check(f"{dev}: no error in the browser and none of the server{P}", not errs, errs[:4])
        for x, y in WHAT.items(): check(f"{dev}: {y}{P}", not found[x], "; ".join(f"{q} (on {s})" for q, s in list(found[x].items())[:12]) + (f" … {len(found[x])} in all" if len(found[x]) > 12 else ""))
        c.close()
    b.close()
finish()
