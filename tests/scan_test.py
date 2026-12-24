"""The camera that reads drawing numbers, with a made-up camera picture, on a phone. On an EMPTY database; same variables as ui_test.py."""
import os, re
from playwright.sync_api import sync_playwright, expect
B = os.environ.get("SOVA_URL", "http://127.0.0.1:8095"); KOS = os.environ.get("KOS_URL", "http://127.0.0.1:8099"); KEY = os.environ.get("KOS_KEY", "kos_test")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shots"); os.makedirs(OUT, exist_ok=True)
# a camera that sees what window.scene says: {text, kind: paper | dark | bright | marker}; on steel the digits are one thin line, as traced by a laser, or uneven strokes of a white marker
CAMERA = r"""(() => {
  const arc = (cx, cy, rx, ry, a, b) => Array.from({length: 15}, (_, i) => { const t = (a + (b - a) * i / 14) * Math.PI / 180; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
  const G = {0: [[...arc(.3,.3,.3,.3,180,360), ...arc(.3,.7,.3,.3,0,180), [0,.3]]], 1: [[[.08,.22],[.32,0],[.32,1]]], 2: [[...arc(.3,.29,.29,.29,190,385), [0,1],[.6,1]]], 3: [[[0,0],[.58,0],[.26,.4], ...arc(.28,.69,.31,.31,-80,150)]],
    4: [[[.42,1],[.42,0],[0,.7],[.6,.7]]], 5: [[[.55,0],[.07,0],[.03,.42], ...arc(.28,.68,.31,.32,-120,140)]], 6: [[[.5,0],[.05,.55], ...arc(.3,.7,.3,.3,200,-160)]], 7: [[[0,0],[.6,0],[.2,1]]], 8: [arc(.3,.25,.25,.25,90,450), arc(.3,.75,.3,.25,-90,270)], 9: [[[.1,1],[.55,.45], ...arc(.3,.3,.3,.3,20,380)]], '-': [[[.08,.52],[.52,.52]]], _: [[[0,1.06],[.6,1.06]]], P: [[[0,1],[0,0],[.35,0], ...arc(.35,.26,.25,.26,-90,90), [0,.52]]]};
  window.paint = (c, s, n) => { const g = c.getContext('2d'), W = c.width, H = c.height, paper = s.kind === 'paper'; const f = g.createLinearGradient(0, 0, W, H); f.addColorStop(0, paper ? '#f2f0ea' : s.kind !== 'bright' ? '#4a4d50' : '#c9cccf'); f.addColorStop(1, paper ? '#bdbbb5' : s.kind !== 'bright' ? '#707478' : '#9a9da0'); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = f; g.fillRect(0, 0, W, H);
    if (!paper) { let r = 7; for (let i = 0; i < 2600; i++) { r = (r * 16807) % 2147483647; const y = r % H; r = (r * 16807) % 2147483647; const x = r % W; g.fillStyle = i % 2 ? '#ffffff12' : '#00000016'; g.fillRect(x, y, 260, 1.5); } }
    g.translate(W * (s.x ?? .5) + Math.sin(n / 3) * 5, H * (s.y ?? .46) + Math.cos(n / 4) * 4); g.rotate(.03 + Math.sin(n / 9) * .012); const h = s.h ?? 64;
    if (paper) { g.fillStyle = '#26282b'; g.font = `${h * 1.3}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.text, 0, 0); g.font = `${h * .4}px sans-serif`; g.fillText('RISBA ŠT.', 0, -h * 1.1); g.strokeStyle = '#333'; g.lineWidth = 2; g.strokeRect(-W * .45, -h * 1.5, W * .9, h * 3); return; }
    const hand = s.kind === 'marker'; g.strokeStyle = hand ? '#eef0ee' : s.kind === 'dark' ? '#a3a7aa' : '#62666a'; g.lineWidth = h * (hand ? .13 : .065); g.lineJoin = g.lineCap = 'round'; let x = -s.text.length * h * .82 / 2, q = 0;
    for (const k of s.text) { q++; const e = hand ? [Math.sin(q * 5) * .09, 1 + Math.sin(q * 3) * .12, .12 + Math.sin(q * 7) * .08] : [0, 1, 0], M = hand ? {1: [[[0,.4],[.32,0],[.3,1]]], 7: [[[0,.04],[.58,0],[.18,1]], [[.12,.5],[.5,.46]]]} : {}; for (const l of M[k] ?? G[k] ?? []) { g.beginPath(); l.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](x + (a + e[2] * (1 - b)) * h * e[1], ((b - .5) * e[1] + e[0]) * h)); g.stroke(); } x += h * (hand ? .8 : .82); } };
  window.scene = {text: '', kind: 'paper'}; let n = 0;
  navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement('canvas'); c.width = 1080; c.height = 1440; const h = setInterval(() => paint(c, window.scene, n++), 66); paint(c, window.scene, 0); const m = c.captureStream(15); window.cam = m.getVideoTracks()[0]; const stop = cam.stop.bind(cam); cam.stop = () => { clearInterval(h); stop(); }; return m; };
})()"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"]); errors = []
    def page(cam=True):
        c = b.new_context(viewport={"width": 390, "height": 844}, locale="sl-SI", has_touch=True); g = c.new_page(); g.set_default_timeout(8000)
        g.on("pageerror", lambda e: errors.append(str(e))); g.on("console", lambda m: errors.append(m.text) if m.type == "error" and "40" not in m.text else None)
        g.add_init_script(CAMERA if cam else "delete Navigator.prototype.mediaDevices"); g.goto(B); return g
    ok = lambda x: print("ok ", x); btn = lambda n, q=None, exact=True: (q or g).get_by_role("button", name=n, exact=exact)
    g = page(); btn("Prijava").tap(); btn("SOVA", exact=False).first.tap(); g.get_by_role("menuitem", name="Nastavitve", exact=False).tap(); btn("Povezava s KOS", exact=False).tap()
    g.get_by_label("Naslov KOS").fill(KOS); g.get_by_label("Ključ").fill(KEY); btn("Preveri in shrani").tap(); expect(g.get_by_text("Povezano.", exact=False)).to_be_visible()
    g.evaluate("async () => { const o = (await (await fetch('/api/kos/orders?q=0668')).json()).orders[0]; await fetch('/api/orders', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({kosId: o.kosId})}); }")
    S = g.get_by_role("dialog", name="Skeniraj"); act = g.locator(".act"); dlg = g.locator("dialog"); shot = lambda n: g.screenshot(path=f"{OUT}/{n}.png")
    see = lambda text, kind="paper", **k: g.evaluate("s => { window.scene = s }", {"text": text, "kind": kind, **k})

    see(""); btn("Skeniraj").tap(); expect(S.locator(".aim")).to_be_visible(timeout=30000); expect(S).to_contain_text("Številke še ne vidim.", timeout=30000); see("1606-10-02"); g.wait_for_timeout(150); shot("13-scan"); expect(act.get_by_role("heading", name="1606-10-02")).to_be_visible(timeout=40000)
    expect(act).to_contain_text("SLOPED WALL"); expect(act).to_contain_text("N26-0668"); expect(act).to_contain_text("ni začeto"); assert g.evaluate("document.documentElement.scrollWidth") <= 390; g.wait_for_timeout(200); shot("13-scan-found"); ok("reads a number from paper")
    btn("→ Gnezdenje", act).tap(); expect(act).to_contain_text("Gnezdenje ·"); act.get_by_label("Pošlji v").select_option(label="Laser"); expect(act).to_contain_text("Laser ·"); btn("Začni: Razrez", act).tap(); expect(btn("Začni: Razrez", act)).to_have_count(0); btn("Potrdi: Razrez", act).tap(); btn("Potrdi vse", dlg).tap(); expect(btn("Razrez: potrjeno", act)).to_be_visible(); expect(act).to_contain_text("✓ končano"); ok("moves it to a stage, starts it and confirms it")
    btn("Razveljavi", S).tap(); expect(btn("Potrdi: Razrez", act)).to_be_visible(); ok("undo")

    see("1606-10-01_P3", "dark", h=58); btn("Skeniraj naslednjo", act).tap(); expect(act.get_by_role("heading", name="1606-10-01")).to_be_visible(timeout=60000); shot("13-scan-steel"); part = act.locator(".part"); expect(part).to_contain_text("Del P3"); btn("Potrdi", part).tap(); expect(part).to_contain_text("nažagano"); ok("reads a number traced on dark steel, with the position of the part, and confirms that part")
    btn("Vsi deli", act).tap(); expect(dlg.get_by_text("PL 5", exact=False)).to_be_visible(); btn("Zapri", dlg).tap(); see("1606-20-01", "bright"); btn("Skeniraj naslednjo", act).tap(); expect(act.get_by_role("heading", name="1606-20-01")).to_be_visible(timeout=60000); ok("and one on bright steel")
    for n in ("1606-10-04", "1606-20-01"): see(n, "marker", h=70); btn("Skeniraj naslednjo", act).tap(); expect(act.get_by_role("heading", name=n)).to_be_visible(timeout=60000)
    shot("13-scan-marker"); ok("numbers written by hand with a white marker")

    see("1606-20-09"); btn("Skeniraj naslednjo", act).tap(); m = S.locator(".scb"); expect(btn("1606-20-01", m)).to_be_visible(timeout=60000); g.wait_for_timeout(4000); expect(act).to_have_count(0); shot("13-scan-maybe"); btn("1606-20-02", m).tap(); expect(act).to_contain_text("GUIDE"); btn("Risba je kompletna", act).tap(); expect(btn("Risba je kompletna", act)).to_have_count(0); ok("a number it does not know: never picks one by itself, offers the near ones")
    btn("Skeniraj naslednjo", act).tap(); m.get_by_label("Ali vpiši številko risbe").fill("1610 94"); expect(m).to_contain_text("Ni zadetkov."); m.get_by_label("Ali vpiši številko risbe").fill("10 04"); btn("1606-10-04", m).tap(); expect(act).to_contain_text("LIFTING LUG"); btn("Pokaži v hali", act).tap(); expect(S).to_have_count(0); expect(g.locator("#det")).to_be_visible(); assert g.evaluate("cam.readyState") == "ended"; ok("typed by hand; shown on the floor; the camera is off again")

    png = g.evaluate("() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1800; paint(c, {text: '1606-10-03', kind: 'paper', x: .66, y: .8, h: 50}, 0); return c.toDataURL('image/png'); }"); import base64; f = os.path.join(OUT, "photo.png"); open(f, "wb").write(base64.b64decode(png.split(",")[1]))
    q = page(cam=False); q.get_by_label("Ime").fill("Admin"); btn("Prijava", q).tap(); btn("Skeniraj", q).tap(); expect(q.get_by_text("Ta naprava nima kamere", exact=False)).to_be_visible(); q.locator("#scan input[type=file]").set_input_files(f); expect(q.locator(".act").get_by_role("heading", name="1606-10-03")).to_be_visible(timeout=90000); q.screenshot(path=f"{OUT}/13-scan-photo.png"); os.remove(f); ok("without a live camera: from a photo, wherever the number is on it")
    b.close()
assert not errors, errors
print("\nthe camera reads")
