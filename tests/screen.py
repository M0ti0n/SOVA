"""Shared by the suites that use the screen (layout, workday, novice, tools): a person at SOVA (Person), an open drawing (Sheet), a full floor with everything
on it (World), and LAYOUT, which measures whether every text and every button is where it belongs."""
import re, shutil, unicodedata
from playwright.sync_api import sync_playwright, expect, Error, TimeoutError as Late
from lib import *
import sample, sample_drawings
from fake_ai import fake_ai
T = texts(); HERE = os.path.dirname(os.path.abspath(__file__)); DIR = os.environ.get("DRAWINGS", "/tmp/sova-orders")
X = lambda key_, **a: re.sub(r"\{(\w+)\}", lambda m: str(a.get(m[1], m[0])), T[key_])   # a text of the app with its values

# ---- the layout ------------------------------------------------------------------------------------------------------
WHAT = {
    "spill": "text stays inside its button", "box": "text stays inside its card, field or window", "ontext": "no text lies on another text", "covered": "no text is covered by something else",
    "under": "no button lies under something else", "overlap": "no two buttons lie on each other", "gone": "everything can be reached: nothing is outside of the window or cut away",
    "cut": "no text is cut off without a sign (…)", "field": "what is chosen or asked for in a field can be read", "icon": "icons stay inside their buttons"}
LAYOUT = r"""(() => {
  const W = innerWidth, H = innerHeight, out = {spill: [], box: [], ontext: [], covered: [], under: [], overlap: [], gone: [], cut: [], field: [], icon: []};
  const root = document.querySelector('.drop') ?? [...document.querySelectorAll('.view:not([hidden]) .ask')].find((e) => e.checkVisibility()) ?? document.querySelector('dialog[open]') ?? document.querySelector('#scan') ?? document.querySelector('#tree.full') ?? document.body;
  const CTL = 'button,a[href],[role=button],[role=menuitem],input:not([type=hidden]):not([type=file]),select,textarea';
  // the drawing itself, the paths on the floor and what is there only for screen readers
  const free = (e) => e.closest('.sheet,#way,option,script,style,noscript');
  const seen = (e) => e.checkVisibility({opacityProperty: true, visibilityProperty: true}) && e.getClientRects().length > 0;
  const css = new Map(), S = (e) => { let s = css.get(e); if (!s) css.set(e, s = getComputedStyle(e)); return s; };
  const name = (e) => { const c = e.closest(CTL) ?? e; const x = c.id ? '#' + c.id : typeof c.className === 'string' && c.className ? c.tagName.toLowerCase() + '.' + c.className.trim().split(/\s+/)[0] : c.tagName.toLowerCase(); return x + ' "' + (c.innerText || c.getAttribute('aria-label') || c.value || c.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 45) + '"'; };
  const px = (a) => Math.round(a * 10) / 10, cross = (a, b) => ({l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b)}), rect = (r) => ({l: r.left, t: r.top, r: r.right, b: r.bottom}), big = (a, w, h) => a.r - a.l > w && a.b - a.t > h;
  const sticky = (e) => { for (let x = e; x && x !== root; x = x.parentElement) if (['sticky', 'fixed'].includes(S(x).position)) return x; return null; };
  /** what can be seen of a box: cut by everything around it that hides or scrolls */
  const shown = (e, r) => { let c = cross(r, {l: 0, t: 0, r: W, b: H}); for (let x = e; x && x !== document.documentElement; x = x.parentElement) { const s = S(x); if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { const q = rect(x.getBoundingClientRect()); c = cross(c, {l: s.overflowX === 'visible' ? -1e9 : q.l, r: s.overflowX === 'visible' ? 1e9 : q.r, t: s.overflowY === 'visible' ? -1e9 : q.t, b: s.overflowY === 'visible' ? 1e9 : q.b}); } if (s.position === 'fixed') break; } return c; };
  const scrolls = (e, d) => { for (let x = e; x; x = x.parentElement) { const s = S(x), o = d === 'x' ? s.overflowX : s.overflowY, more = d === 'x' ? x.scrollWidth > x.clientWidth + 1 : x.scrollHeight > x.clientHeight + 1; if (more && (/auto|scroll/.test(o) || x === document.documentElement || x === document.body && o !== 'hidden')) return true; } return false; };
  const painted = (e) => { const s = S(e); return parseFloat(s.borderLeftWidth) > 0 && parseFloat(s.borderRightWidth) > 0 && s.borderLeftStyle !== 'none' && !/^rgba\(.*, 0\)$|transparent/.test(s.borderLeftColor) || !/^rgba\(0, 0, 0, 0\)$|transparent/.test(s.backgroundColor) && s.display !== 'inline'; };

  // ---- every line of text ----
  const lines = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e || free(e) || e.closest('.toast') || !seen(e)) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const q of g.getClientRects()) if (q.width > 1 && q.height > 1) { const h = q.height, f = Math.min(h, parseFloat(S(e).fontSize)); lines.push({e, n, r: {l: q.left, r: q.right, t: q.top + (h - f) / 2 + f * .12, b: q.bottom - (h - f) / 2 - f * .08}}); }
  }
  const say = (x) => name(x.e) + (x.e.closest(CTL) ? '' : ' in ' + (x.e.parentElement ? name(x.e.parentElement).split(' "')[0] : ''));
  for (const x of lines) {
    // is it shortened on purpose, with dots?
    let dots = false, hid = null;
    for (let y = x.e; y && y !== root; y = y.parentElement) { const s = S(y); if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible' || s.webkitLineClamp !== 'none') { dots = true; break; } }
    const ctl = x.e.closest('button,a.btn,[role=button],[role=menuitem]');
    if (ctl && !dots) { const c = rect(ctl.getBoundingClientRect()), o = Math.max(c.l - x.r.l, x.r.r - c.r, c.t - x.r.t, x.r.b - c.b); if (o > 1.5) { x.bad = 1; out.spill.push(say(x) + ' by ' + px(o) + ' px'); } }
    if (!x.bad && !dots) for (let y = x.e; y && y !== root.parentElement && y !== document.body; y = y.parentElement) {
      const s = S(y), c = rect(y.getBoundingClientRect());
      if (s.overflowX !== 'visible' && s.overflowX !== 'hidden' && s.overflowX !== 'clip' || s.overflowY === 'auto' || s.overflowY === 'scroll') break;
      const side = Math.max(c.l - x.r.l, x.r.r - c.r), up = Math.max(c.t - x.r.t, x.r.b - c.b);
      if ((s.overflowX === 'hidden' || s.overflowX === 'clip') && (side > 2 || up > 3)) { out.cut.push(say(x) + ' in ' + name(y).split(' "')[0] + ' by ' + px(Math.max(side, up)) + ' px'); x.bad = 1; break; }
      if (painted(y)) { if (Math.max(side, up) > 2) { out.box.push(say(x) + ' out of ' + name(y).split(' "')[0] + ' by ' + px(Math.max(side, up)) + ' px'); x.bad = 1; } break; }
    }
    x.v = shown(x.e, x.r); x.s = sticky(x.e);
    if ((x.r.r > W + 1.5 || x.r.l < -1.5) && !dots && !scrolls(x.e, 'x')) out.gone.push(say(x) + ' at the side');
    if ((x.r.b > H + 2 || x.r.t < -2) && !scrolls(x.e, 'y')) out.gone.push(say(x) + (x.r.b > H ? ' below' : ' above'));
    // what lies on it
    if (big(x.v, 5, 4) && S(x.e).pointerEvents !== 'none') for (const a of [.06, .5, .94]) {
      const at = document.elementFromPoint(x.v.l + (x.v.r - x.v.l) * a, (x.v.t + x.v.b) / 2); if (!at || at.contains(x.e) || x.e.contains(at) || at.closest('.toast')) continue;
      const lab = x.e.closest('label'); if (lab && lab.contains(at)) continue;
      const st = sticky(at); if (st && st !== x.s && scrolls(x.e, 'y')) break;   // scrolled under a bar that stays
      if (x.e.closest('button') && at.closest('button') === x.e.closest('button')) continue;
      out.covered.push(say(x) + ' by ' + name(at)); break;
    }
  }
  // text on text: neighbors by height
  const l = lines.filter((x) => big(x.v, 2, 2)).sort((a, b) => a.v.t - b.v.t);
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && l[j].v.t < l[i].v.b; j++) { const a = l[i], b = l[j]; if (a.n === b.n || a.s !== b.s) continue; if (big(cross(a.v, b.v), 2, 2)) out.ontext.push(say(a) + ' and ' + say(b)); }

  // ---- buttons and fields ----
  const ctl = [...root.querySelectorAll(CTL)].filter((e) => !free(e) && !e.closest('.toast') && seen(e)).map((e) => { const r = rect(e.getBoundingClientRect()); return {e, r, v: shown(e, r), s: sticky(e)}; });
  for (const x of ctl) {
    const {e, r, v} = x;
    if ((r.r > W + 1.5 || r.l < -1.5) && !scrolls(e, 'x')) out.gone.push(name(e) + ' at the side');
    if ((r.b > H + 2 || r.t < -2) && !scrolls(e, 'y')) out.gone.push(name(e) + (r.b > H ? ' below' : ' above'));
    for (const g of e.querySelectorAll('svg')) { const q = rect(g.getBoundingClientRect()); if (q.r - q.l > 1 && Math.max(r.l - q.l, q.r - r.r, r.t - q.t, q.b - r.b) > 1.5) out.icon.push(name(e)); }
    if (e.matches('select,input') && !['checkbox', 'radio', 'range', 'date'].includes(e.type)) {
      const s = S(e), t = e.matches('select') ? e.selectedOptions[0]?.text ?? '' : e.value ? '' : e.placeholder, c = document.createElement('canvas').getContext('2d'); c.font = s.font; const need = c.measureText(t).width, has = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      if (t && need > has + 3 && s.textOverflow !== 'ellipsis') out.field.push(name(e).split(' "')[0] + ' "' + t.slice(0, 45) + '" needs ' + Math.round(need) + ', has ' + Math.round(has));
    }
    if (big(v, 8, 8) && S(e).pointerEvents !== 'none') for (const [a, b] of [[.5, .5], [.15, .5], [.85, .5], [.5, .2], [.5, .8]]) {
      const at = document.elementFromPoint(v.l + (v.r - v.l) * a, v.t + (v.b - v.t) * b); if (!at || e.contains(at) || at.contains(e) && !at.matches(CTL) || e.closest('label')?.contains(at)) continue;
      const st = sticky(at); if (st && st !== x.s && scrolls(e, 'y')) break;
      out.under.push(name(e) + ' under ' + name(at)); break;
    }
  }
  for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) { const a = ctl[i], b = ctl[j]; if (a.s !== b.s || a.e.contains(b.e) || b.e.contains(a.e)) continue; if (big(cross(a.v, b.v), 2, 2)) out.overlap.push(name(a.e) + ' and ' + name(b.e)); }
  for (const k in out) out[k] = [...new Set(out[k])]; return out;
})()"""
SCROLLERS = r"""(to) => { const root = document.querySelector('dialog[open]') ?? document.querySelector('#scan') ?? document.body; let n = 0; for (const e of [document.scrollingElement, ...root.querySelectorAll('*')]) if (e && e.scrollHeight > e.clientHeight + 4 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY))) { if (to) { e.dataset.was = e.scrollTop; e.scrollTop = 1e6; n++; } else if (e.dataset.was !== undefined) { e.scrollTop = +e.dataset.was; delete e.dataset.was; } } return n; }"""
PLACES = r"""(q) => Object.fromEntries([...document.querySelectorAll(q)].filter((e) => e.checkVisibility()).map((e, i) => { const r = e.getBoundingClientRect(); let x = r.left; for (let p = e.parentElement; p; p = p.parentElement) x += p.scrollLeft;  /* a strip of buttons that was scrolled did not move */ return [i + ' ' + (e.getAttribute('aria-label') || e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 30), [x, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10)]; }))"""
def look(g):
    """the faults of the layout now, and again with everything scrolled to its end"""
    r = g.evaluate(LAYOUT)
    if g.evaluate(SCROLLERS, True):
        q = g.evaluate(LAYOUT); g.evaluate(SCROLLERS, False)
        for x in r: r[x] += [y for y in q[x] if y not in r[x]]
    return r
def moved(a, b, by=1.01):
    """buttons that are not where they were: [(name, before, now)]; those that are new or gone do not count"""
    return [(n, a[n], b[n]) for n in a if n in b and max(abs(x - y) for x, y in zip(a[n], b[n])) > by]

# ---- a person ----------------------------------------------------------------------------------------------------------
class Person:
    """One browser with one user. Everything is done as a person would: by the texts on the buttons."""
    def __init__(s, b, name="Admin", w=1440, h=860, touch=False, theme="light", pw="", signin=True, size=None, input=None, slow=8000):
        s.name = name; s.errors = []; s.c = b.new_context(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch and w < 1000, locale="sl-SI", color_scheme=theme, accept_downloads=True); s.g = g = s.c.new_page(); g.set_default_timeout(slow)
        g.on("pageerror", lambda e: s.errors.append("page: " + str(e)[:300])); g.on("console", lambda m: s.errors.append(f"console: {m.text[:300]}") if m.type == "error" and not re.search(r"status of 4\d\d|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION|ERR_NETWORK|ERR_INCOMPLETE", m.text) else None)
        g.on("response", lambda r: s.errors.append(f"{r.status} {r.request.method} {r.url}") if r.status >= 500 else None)
        s.asked = []; g.on("dialog", lambda d: (s.asked.append(d.type), d.accept()))
        g.add_init_script("window.print = () => { window.printed = document.getElementById('tree')?.innerText; dispatchEvent(new Event('afterprint')); }")
        if size or input: g.add_init_script(f"for (const [k, v] of [['size', {json.dumps(size)}], ['input', {json.dumps(input)}]]) if (v) document.addEventListener('DOMContentLoaded', () => {{ document.documentElement.dataset[k] = v; }})")
        s.dlg = g.locator("dialog[open]"); s.left = g.locator("#left"); s.det = g.locator("#det"); g.goto(URL)
        if signin: s.signin(name, pw)
    def signin(s, name, pw=""):
        s.g.get_by_label(T["name"], exact=True).fill(name); s.g.get_by_label(T["password"], exact=True).fill(pw); s.btn("signIn").click(); s.g.locator("#top").wait_for()
    def btn(s, key, box=None, exact=True, **a): return (box or s.g).get_by_role("button", name=X(key, **a) if key in T else key, exact=exact)
    def tab(s, key): s.g.locator("#top nav.tabs").get_by_role("button", name=T[key], exact=True).click()
    def rail(s, key): s.g.locator("#rail").get_by_role("button", name=re.compile("^" + re.escape(T[key]))).click()
    def menu(s, key): s.g.locator("#top .brand").click(); s.g.get_by_role("menuitem", name=re.compile("^" + re.escape(T[key]))).click()
    def settings(s, key): s.menu("settings"); s.g.locator(f'nav[aria-label="{T["settings"]}"]').get_by_role("button", name=re.compile("^" + re.escape(T[key]))).click()
    def link(s, app): s.settings("links"); f = s.g.get_by_role("form", name=app, exact=True); f.wait_for(); return f
    def zone(s, name): return s.g.locator("#hall").get_by_role("region", name=name, exact=True)
    def into(s, name): s.zone(name).get_by_role("button", name=name, exact=True).click(); expect(s.g.locator("#zone")).to_be_visible()
    def out(s): s.tab("floor"); [s.g.locator("#zone").count() and s.btn("levelUp").click()]; expect(s.g.locator("#hall")).to_be_visible()
    def closeall(s):
        for _ in range(4):
            if s.dlg.count(): s.g.keyboard.press("Escape"); s.g.wait_for_timeout(80)
    def toast(s): l = [x for x in s.g.locator(".toast").all_inner_texts() if x.strip()]; return l[0] if l else ""
    def drag(s, a, b, drop=True):
        """a and b: things on the screen, or a point (x, y)"""
        p = lambda q, low: (q if isinstance(q, tuple) else (lambda r: (r["x"] + min(30, r["width"] / 2), r["y"] + min(12, r["height"] / 2)) if not low else (r["x"] + r["width"] / 2, r["y"] + r["height"] - 14))(q.bounding_box()))
        (x, y), (u, v) = p(a, False), p(b, True); m = s.g.mouse; m.move(x, y); m.down(); m.move(x + 25, y + 20, steps=3); m.move(u, v, steps=6)
        if drop: m.up()
    def card(s, c):
        """opens a card; pressed again it would close"""
        if s.det.count(): s.btn("close", s.det).click()
        c.first.click(); s.det.wait_for()
    def item(s, order, id):
        """opens the card this drawing is on, from the list of its order"""
        s.tab("floor"); s.rail("orders"); s.left.get_by_label(T["searchOrders"]).fill(""); o = s.left.locator(".ord", has_text=order).first
        if o.locator(".on").get_attribute("aria-expanded") != "true": o.locator(".on").click()
        if s.det.count(): s.btn("close", s.det).click()
        s.g.evaluate("(id) => { const c = [...document.querySelectorAll('#left .card')].find((e) => (e.dataset.c ?? '').split(',').includes(String(id))); (c.querySelector('button') ?? c).click(); }", id); s.det.wait_for()
    def file(s, sklop, no, name):
        """opens a drawing or a model, from the order's list"""
        s.tab("floor"); s.rail("orders"); o = s.left.locator(".ord").filter(has_text="N26-0668"); b = o.locator(".on")
        if b.get_attribute("aria-expanded") != "true": b.click()
        s.left.get_by_label(T["searchOrders"]).fill(no); s.left.locator(".dwg").first.click(); s.dlg.get_by_role("button", name=name, exact=False).first.click(); expect(s.g.locator(".view:not([hidden])")).to_be_visible(); s.g.locator(".view:not([hidden]) .over, .view.d3:not([hidden]) nav button:enabled").first.wait_for(timeout=30000)
    def answer(s, *texts_, cancel=False, most=8):
        """answers SOVA's questions, one after the other: with the first of these texts it finds, else with the main button. Returns the questions."""
        l = []
        for _ in range(most):
            for _ in range(4):   # a question can need a moment: SOVA reads the missing parts first
                s.g.wait_for_timeout(110)
                if s.dlg.count(): break
            if not s.dlg.count(): break
            q = s.dlg.locator("h2").first.inner_text(); l.append(q)
            if cancel: s.btn("cancel", s.dlg).click(); continue
            b = next((x for t in texts_ for x in [s.dlg.get_by_role("button", name=t, exact=False)] if x.count()), None); (b.first if b else s.dlg.locator(".btn.main").first).click()
        return l

class Sheet:
    """An open drawing: positions in mm on the paper."""
    def __init__(s, p, w=420, h=297): s.p, s.g, s.w, s.h = p, p.g, w, h; s.d = p.g.locator(".view:not([hidden])"); s.sheet = s.d.locator(".sheet"); s.fit()
    def fit(s): s.d.get_by_role("button", name=T["fit"], exact=True).click(); s.g.wait_for_timeout(300); s.here()
    def here(s): r = s.sheet.bounding_box(); s.r = r; s.s = min((r["width"] - 16) / s.w, (r["height"] - 16) / s.h); s.ox = r["x"] + (r["width"] - s.w * s.s) / 2; s.oy = r["y"] + (r["height"] + s.h * s.s) / 2
    def zoom(s, x, y, k):
        """closer to a place of the paper with the wheel; at() goes on being right"""
        while k > 3.01: s.zoom(x, y, 3); s.aim(x, y); k /= 3
        a = s.at(x, y); s.g.mouse.move(*a); s.g.mouse.wheel(0, -math.log(k) / .0015); s.g.wait_for_timeout(200); s.ox, s.oy, s.s = a[0] - x * s.s * k, a[1] + y * s.s * k, s.s * k
    def aim(s, x, y):
        """a point SOVA snaps to is where its mark shows it: takes away the part of a pixel that grows with the zoom"""
        s.g.mouse.move(*s.at(x, y, 2, -2)); s.g.wait_for_timeout(60); m = s.d.locator(".now g[transform]")
        if m.count(): u, w = map(float, re.findall(r"[-\d.]+", m.first.get_attribute("transform"))[:2]); r = s.sheet.bounding_box(); s.ox += r["x"] + u - s.at(x, y)[0]; s.oy += r["y"] + w - s.at(x, y)[1]
    def at(s, x, y, dx=0, dy=0): return s.ox + x * s.s + dx, s.oy - y * s.s + dy
    def tool(s, key): s.d.locator("nav").get_by_role("button", name=T[key], exact=True).click()
    def click(s, x, y, dx=0, dy=0): s.g.mouse.move(*s.at(x, y, dx, dy)); s.g.mouse.down(); s.g.mouse.up()
    def labels(s): s.g.wait_for_timeout(60); return s.d.locator(".mk span").all_inner_texts()
    def says(s): s.g.wait_for_timeout(60); return s.d.get_by_role("status").inner_text()
    def pick(s, name): s.d.get_by_label(T["file"], exact=True).select_option(name); s.d.locator(".over").wait_for(timeout=30000); s.g.wait_for_timeout(300); s.fit()

# ---- a floor with everything on it -----------------------------------------------------------------------------------------
class Sokol:
    """SOKOL's search (docs/SEARCH.md there) as far as SOVA uses it, over real folders. roots: name -> (folder, share); mode: how it misbehaves (an HTTP status, "html", "odd")"""
    ENDS = {"cad": (".dwg", ".dxf"), "pdf": (".pdf",), "step": (".step", ".stp")}
    def __init__(s, roots):
        s.roots, s.asked, s.listing, s.mode, s.key, me = roots, [], False, None, "", s
        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): pass
            def do_POST(self):
                b = json.loads(self.rfile.read(int(self.headers["Content-Length"]))); me.asked.append((self.path, b)); c, r = (me.mode, {}) if isinstance(me.mode, int) else (401, {}) if me.key and self.headers.get("Authorization") != f"Bearer {me.key}" else (404, {}) if self.path != "/api/search" else (403, {}) if self.headers.get("Origin") else (200, me.answer(b))
                t = b"<html>hello</html>" if me.mode == "html" else b'{"found": 1, "folders": [], "items": [{"f": 7, "p": 3}]}' if me.mode == "odd" else json.dumps(r).encode()
                try: self.send_response(c); self.send_header("Content-Length", str(len(t))); self.end_headers(); self.wfile.write(t)
                except OSError: pass
            def do_GET(self): me.asked.append((self.path, None)); self.send_response(405); self.send_header("Content-Length", "0"); self.end_headers()
        s.srv = ThreadingHTTPServer(("127.0.0.1", 0), H); s.url = f"http://127.0.0.1:{s.srv.server_port}"; threading.Thread(target=s.srv.serve_forever, daemon=True).start()
    def answer(s, b):
        bare = lambda x: "".join(ch for ch in unicodedata.normalize("NFD", x.lower()) if ch.isalnum()); plain = lambda x: "".join(ch for ch in unicodedata.normalize("NFD", x.lower()) if not unicodedata.combining(ch))
        words = [a or c for a, c in re.findall(r'"([^"]*)"|(\S+)', b.get("q", ""))]; kind, hide, l = b.get("kind", ""), {"." + x.lstrip(".") for x in b.get("hide", [])}, []
        for i, (root, _) in enumerate(s.roots.values()):
            for d, ds, fs in os.walk(root):
                for n in ds + fs:
                    full = os.path.join(d, n); p = os.path.relpath(full, root).replace(os.sep, "/"); isdir = n in ds; end = os.path.splitext(n)[1].lower()
                    if (kind == "folder") != isdir and kind or kind in s.ENDS and end not in s.ENDS[kind] or end in hide and not isdir: continue
                    if not all(plain(w) in plain(p) or any(ch.isdigit() for ch in w) and bare(w) and bare(w) in bare(p) for w in words): continue
                    st = os.stat(full); rank = 0 if words and bare("".join(words)) in (bare(n), bare(os.path.splitext(n)[0])) else 1 if all(plain(w) in plain(n) or bare(w) in bare(n) for w in words) else 2
                    l.append(((rank, not isdir, -st.st_mtime), {"f": i, "p": p, **({"d": True} if isdir else {"s": st.st_size, "t": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(st.st_mtime))})}))
        l.sort(key=lambda x: x[0]); return {"found": len(l), "hidden": 0, "files": 1, "dirs": 1, "change": 1, "listing": s.listing, "ms": 1.0, "folders": [{"name": n, "share": sh} for n, (_, sh) in s.roots.items()], "items": [x for _, x in l[:b.get("limit", 200)]]}
class Detel:
    """DETEL as far as SOVA knows it: the parts reported as unusable. mode: how it misbehaves (an HTTP status, "html", "slow")."""
    def __init__(s, key="detel_test"):
        s.parts, s.mode, s.key, s.calls, me = [], None, key, [], s
        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): pass
            def do_GET(self):
                me.calls.append((self.command, self.path)); c = me.mode if isinstance(me.mode, int) else 401 if self.headers.get("Authorization") != f"Bearer {me.key}" else 200 if self.path.startswith("/api/v1/bad-parts") else 404
                b = b"<html>hello</html>" if me.mode == "html" else json.dumps({"parts": me.parts} if c == 200 else {"code": "x"}).encode()
                try: self.send_response(c); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
                except OSError: pass
            def do_POST(self): me.calls.append((self.command, self.path)); self.send_response(405); self.end_headers()
            do_PUT = do_DELETE = do_POST
        s.srv = ThreadingHTTPServer(("127.0.0.1", 0), H); s.url = f"http://127.0.0.1:{s.srv.server_port}"; threading.Thread(target=s.srv.serve_forever, daemon=True).start()
    def bad(s, id, drawing, order="N26-0668", pos="P1", n=1, why="Zvito od toplote", orders=None, **k):
        s.parts.append({"id": id, "status": "open", "order": order, "one_of_orders": orders, "order_name": "HOPPER", "sklop": None, "drawing": drawing, "drawing_name": "", "position": pos, "pieces": n, "reason": why, "machine": "Laser", "job": "21", "sheet": "21_1", "material": "S235", "thickness_mm": 5, "reported_by": "Operater 1", "reported_at": "2026-12-20T09:30:00Z", "recut_by": None, "recut_at": None, **k})
class Gnezdo:
    """GNEZDO's status API as far as SOVA asks it. projects: code -> its parts; lists: whether it can say which projects it has (older ones cannot); mode: how it misbehaves."""
    def __init__(s, key="gz_test", lists=True):
        s.projects, s.mode, s.key, s.calls, s.lists, me = {}, None, key, [], lists, s
        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): pass
            def do_GET(self):
                p = urllib.parse.unquote(self.path); me.calls.append((self.command, p)); c, r = 404, {"message": "There is no such project"}
                if isinstance(me.mode, int): c = me.mode
                elif self.headers.get("Authorization") != f"Bearer {me.key}": c = 401
                elif p == "/api/v1": c, r = 200, {"name": "GNEZDO status API", "version": 1, "readOnly": True}
                elif p == "/api/v1/projects" and me.lists: c, r = 200, {"projects": [{"code": x, "name": ""} for x in me.projects]}
                elif p.startswith("/api/v1/projects/") and p[17:] in me.projects: c, r = 200, {"project": {"code": p[17:], "name": ""}, "parts": me.projects[p[17:]]}
                b = b"<html>hello</html>" if me.mode == "html" else b'{"parts": 5}' if me.mode == "odd" and "/projects/" in p else json.dumps(r).encode()
                try: self.send_response(c); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
                except OSError: pass
            def do_POST(self): me.calls.append((self.command, self.path)); self.send_response(405); self.end_headers()
            do_PUT = do_DELETE = do_POST
        s.srv = ThreadingHTTPServer(("127.0.0.1", 0), H); s.url = f"http://127.0.0.1:{s.srv.server_port}"; threading.Thread(target=s.srv.serve_forever, daemon=True).start()
    def part(s, project, name, qty=1, nested=0, sent=0, cut=0, jobs=None, file="21_1.CNC", cutting=False):
        """a part and how many of it are where; again: replaced"""
        m = re.fullmatch(r"(.+?)[_-](P\d+[A-Z]*)(?:[_-]\d+\s*(?:kos)?)?", name, re.I); n = jobs if jobs is not None else max(nested, sent, cut)
        r = {"id": name, "name": name, "drawing": m[1] if m else name, "position": m[2].upper() if m else "", "qty": qty, "material": "S235", "thicknessMm": 5, "inJobs": n, "nested": max(nested, sent, cut), "sent": max(sent, cut), "cut": cut, "status": "x",
             "jobs": [{"id": "88", "name": file.split("_")[0], "qty": n, "sheets": [{"sheet": 1, "file": file, "pieces": max(sent, cut), "isCut": cut > 0, "isCutting": cutting}] if max(sent, cut) or cutting else []}] if n else []}
        l = s.projects.setdefault(project, []); l[:] = [x for x in l if x["name"] != name] + [r]; return r
RISBE = os.path.join(DIR, "N26-0668 HOPPER", "RISBE")
def hopper(k, id=1):
    """the order of the drawings folder, as it is in KOS"""
    ids = {no: 8000 + n for n, no in enumerate(sample.DRAWINGS)}
    for no, (name, ls) in sample.DRAWINGS.items(): k.art(ids[no], no, name, [sub(p, ids[x[0]], x[0], x[1], sample.DRAWINGS[x[0]][0]) if kind == "sub" else plate(p, x[0], x[1], x[2], x[3]) if kind == "B" else bar(p, x[0], x[1], x[2]) if kind == "A" else bolt(p, x[0], x[1]) for p, kind, *x in ls])
    name, cust, sk, ls = sample.ORDERS["N26-0668"]; return k.order(id, "N26-0668", name, [k.line(ids[d], q, sk[s_]) for d, q, s_ in ls], sk, cust)
def folder():
    """the orders folder with drawings, a scan and models"""
    sample_drawings.main(DIR); sample_drawings.assembly(os.path.join(RISBE, "Pozicije.dxf"))
    for a, b in (("sestav", "Sestav.step"), ("plate", "1606-10-01 Plošča.stp")): shutil.copy(os.path.join(HERE, "models", a + ".step"), os.path.join(RISBE, b))
class World:
    """KOS, GNEZDO, DETEL, SOKOL, the AI helper and the orders folder, all connected; two orders, one of them with very long names; people, storage, warnings, proposals, a part to be cut again"""
    def __init__(s, long=True, moves=70):
        s.kos = Kos(); s.a = a = start(s.kos); s.detel = Detel(); s.gnezdo = Gnezdo(); s.sokol = Sokol({"skupno": (DIR, "\\\\streznik\\Skupno")}); folder(); hopper(s.kos)
        machine(s.kos, id=2, number="N26-0001", each=7, name="PESKALNI STROJ Z ZELO DOLGIM NAZIVOM ZA PREIZKUS IN ŠE MALO" if long else "PESKALNI STROJ", sklopi=("Ohišje turbin z varovalnim pokrovom in nosilci", "Transporter", "") if long else ("Ohišje", "Transporter"), seed=4)
        if long: s.kos.orders[2]["customer"] = "INDUSTRIJSKO PODJETJE ZA PROIZVODNJO STROJEV IN NAPRAV D.O.O."
        assert a("PUT", "/api/settings/drawings", path=DIR)[0] == 200; s.detel.bad(1, "1606-10-01"); s.detel.bad(2, "1606-20-01", None, orders=["N26-0668", "N26-0661"], n=3); assert a("PUT", "/api/settings/detel", url=s.detel.url, key=s.detel.key)[0] == 200
        ai, _ = fake_ai({"1606-10-04": '{"add":["mach"],"remove":["bend"],"reason":"Uho ima izvrtino H7, ki jo je treba povrtati po varjenju."}', "1606-20-01": '{"add":[],"remove":["bend"],"reason":"Raven lim brez upogibov."}'}); assert a("PUT", "/api/settings/ai", url=ai, model="big")[0] in (200, 204)
        s.oid = a("POST", "/api/orders", kosId=1)[1]["id"]; s.big = a("POST", "/api/orders", kosId=2)[1]["id"]
        for n, r in (("Dispečer", "sova"), ("Ogled", "viewer")): a("POST", "/api/users", name=n, role=r)
        for n in ("Ana Novak", "Božo", "Žiga Dolgopriimek-Novakovič Zelodolgi" if long else "Žiga"): a.must("person.add", name=n)
        st = a.st; z = {x["name"]: x["id"] for x in st["zones"]}; s.z = z; a.must("person.zone", id=st["people"][0]["id"], zoneId=z["Laser"]); a.must("person.absence", id=st["people"][1]["id"], kind="vacation", **{"from": st["today"], "to": st["today"]})
        a.must("order.set", id=s.oid, priority=5); mine = [i["id"] for i in a.st["items"] if i["ordId"] == s.oid]
        a.must("item.move", ids=mine[:2], zoneId=z["Laser"]); a.must("item.start", ids=mine[:1]); a.must("item.move", ids=mine[2:3], zoneId=next(x["id"] for x in st["zones"] if x["kind"] == "store"), location="Regal A3, tretja polica pri oknu")
        r = random.Random(5); rest = [i["id"] for i in a.st["items"] if i["ordId"] == s.big]
        for n in range(moves): a.do("item.move", ids=[r.choice(rest)], zoneId=r.choice([x["id"] for x in st["zones"]]), confirm=True, location="Regal B1")
        a.must("zone.stop", id=z["Laser"], stop="fault", note="menjava ležaja in čiščenje leče"); a.must("zone.set", id=z["Laser"], capacity=1)
        sql(f"UPDATE item SET since = now() - interval '9 days' WHERE ord_id = {s.big} AND id % 3 = 0")
        # GNEZDO: one drawing half cut, one with too few pieces, the others of the order not there
        g = s.gnezdo; g.part("N26-668 HOPPER", "1606-10-01_P1_2kos", 2, sent=2, file="0021_1.CNC", cutting=True); g.part("N26-668 HOPPER", "1606-20-01_P1", 1, nested=1); g.part("N26-0001", "1002-10-02_P1", 1, sent=1, file="S235_10_2811_POPRAVEK_3.CNC"); assert a("PUT", "/api/settings/gnezdo", url=g.url, key=g.key)[0] == 200; assert a("PUT", "/api/settings/sokol", url=s.sokol.url)[0] == 204
        for _ in range(60):
            if any(d["ai"] for i in a.st["items"] for d in i["drawings"]): break
            time.sleep(.25)
