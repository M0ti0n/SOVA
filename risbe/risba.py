"""Prepares one drawing for SOVA's drawing view:  python3 risba.py <drawing.dwg|dxf> <result.json>

The result, sheet by sheet: the picture (SVG), the lines a point can snap to (mm on the sheet, y up) and the scale of
each view. The drawing itself is only read. DWG goes through the free ODA File Converter.
The Inventor part is the same as in KOS (kos/risbe.py), where it is used for printing.
"""
import glob
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path


class Problem(Exception):
    """A reason the user can read; the code is translated in the web app."""


# ---------------------------------------------------------------- DWG -> DXF
STARTER = "/opt/gnezdo-tools/ODAFileConverter"   # GNEZDO's dwg-converter.sh makes it: the converter with a screen of its own


def converter():
    exe = os.environ.get("SOVA_DWG_CONVERTER") or next((p for p in [STARTER] if os.path.exists(p)), None) or shutil.which("ODAFileConverter")
    return exe or next(iter(sorted(glob.glob("/usr/bin/ODAFileConverter*") + glob.glob("/opt/ODAFileConverter*/ODAFileConverter"), reverse=True)), None)


def to_dxf(path, tmp):
    if path.suffix.lower() == ".dxf":
        return path
    exe = converter()
    if not exe:
        raise Problem("noOda")
    tin, tout = Path(tmp, "in"), Path(tmp, "out")
    tin.mkdir(), tout.mkdir()
    shutil.copyfile(path, tin / "risba.dwg")
    # it is a windowed program: without a screen it gets a virtual one
    cmd = [exe, str(tin), str(tout), "ACAD2018", "DXF", "0", "1", "*.dwg"]
    if exe != STARTER and not os.environ.get("DISPLAY") and shutil.which("xvfb-run"):
        cmd = ["xvfb-run", "-a", *cmd]
    subprocess.run(cmd, timeout=150, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env={**os.environ, "HOME": tmp})
    out = list(tout.glob("*.dxf"))
    if not out:
        raise Problem("dwgFailed")
    return out[0]


# ---------------------------------------------------------------- Inventor proxies -> block references
class _Bits:
    def __init__(self, b):
        self.b, self.p = b, 0

    def bit(self):
        v = (self.b[self.p >> 3] >> (7 - (self.p & 7))) & 1
        self.p += 1
        return v

    def bits(self, n):
        v = 0
        for _ in range(n):
            v = (v << 1) | self.bit()
        return v

    def rd(self):
        return struct.unpack("<d", bytes(self.bits(8) for _ in range(8)))[0]

    def bd(self):
        c = self.bits(2)
        return self.rd() if c == 0 else 1.0 if c == 1 else 0.0

    def dd(self, d):
        c = self.bits(2)
        if c == 0:
            return d
        if c == 3:
            return self.rd()
        raw = bytearray(struct.pack("<d", d))
        if c == 1:
            raw[0:4] = bytes(self.bits(8) for _ in range(4))
        else:
            raw[4] = self.bits(8)
            raw[5] = self.bits(8)
            raw[0:4] = bytes(self.bits(8) for _ in range(4))
        return struct.unpack("<d", bytes(raw))[0]


def _insert_data(b):
    """AcIdBlockReference data = an INSERT's data in DWG bit coding: point, scale, rotation."""
    if not b:
        return 0.0, 0.0, 1.0, 1.0, 0.0
    r = _Bits(b)
    x, y = r.bd(), r.bd()
    r.bd()
    fl = r.bits(2)
    if fl == 3:
        sx = sy = 1.0
    elif fl == 1:
        sx, sy = 1.0, r.dd(1.0)
        r.dd(1.0)
    elif fl == 2:
        sx = sy = r.rd()
    else:
        sx = r.rd()
        sy = r.dd(sx)
        r.dd(sx)
    return x, y, sx, sy, r.bd()


def _raw_proxies(text):
    out = {}
    lines = text.split("\n")
    n = len(lines)
    i = 0
    while i < n - 1:
        if lines[i].strip() == "0" and lines[i + 1].strip() == "ACAD_PROXY_ENTITY":
            j, d = i + 2, []
            while j < n - 1 and lines[j].strip() != "0":
                d.append((lines[j].strip(), lines[j + 1].strip()))
                j += 2
            dd = dict(d)
            chunks = [v for c, v in d if c == "310"]
            try:
                data = bytes.fromhex("".join(chunks[1:])) if len(chunks) > 1 else b""
            except ValueError:
                data = b""
            if "5" in dd:
                out[dd["5"]] = {"block": dd.get("340"), "data": data}
            i = j
            continue
        i += 2
    return out


def _center_lines(data, n):
    """First n line segments (two 3D points each) of an Inventor centre mark / centre line."""
    r = _Bits(data)
    r.p = 10
    out = []
    try:
        for _ in range(n):
            a = (r.bd(), r.bd(), r.bd())
            b = (r.bd(), r.bd(), r.bd())
            if not all(math.isfinite(v) and abs(v) < 1e6 for v in a + b) or a == b:
                return []
            out.append(((a[0], a[1]), (b[0], b[1])))
    except (IndexError, struct.error):
        return []
    return out


def fix_inventor(doc, text, made=None):
    """Replace Inventor block-reference proxies (views, title block, parts list) with real INSERTs. made: gets each new one with the handle of the old."""
    px = _raw_proxies(text)
    names = {br.dxf.handle: br.dxf.name for br in doc.block_records}
    placed = 0
    for sp in list(doc.layouts) + list(doc.blocks):
        for e in list(sp.query("ACAD_PROXY_ENTITY")):
            info = px.get(e.dxf.handle)
            if info and info["block"] in names:
                try:
                    x, y, sx, sy, rot = _insert_data(info["data"])
                except (IndexError, struct.error):
                    x, y, sx, sy, rot = 0.0, 0.0, 1.0, 1.0, 0.0
                if all(map(math.isfinite, (x, y, sx, sy, rot))) and sx and sy:
                    new = sp.add_blockref(names[info["block"]], (x, y), dxfattribs={
                        "xscale": sx, "yscale": sy, "rotation": math.degrees(rot), "layer": e.dxf.layer})
                    if made is not None:
                        made[int(e.dxf.handle, 16)] = new
                    placed += 1
            elif info and len(info["data"]) > 40 and "center" in e.dxf.layer.lower():
                # Inventor centre mark (cross of two lines) / centre line (one line): the points lie in the data
                for a, b in _center_lines(info["data"], 2 if "mark" in e.dxf.layer.lower() else 1):
                    sp.add_line(a, b, dxfattribs={"layer": e.dxf.layer})
            sp.delete_entity(e)
    return placed


def own_views(doc, made):
    """Inventor puts all views of a sheet on top of each other in the model and shows each in its own window only: window -> its view.
    It makes the window and then its view, so the view is the next one by handle; it also has to lie where the window looks.
    When something was drawn in the model with AutoCAD, the views lie in a hidden block (*U…) instead; those come back into the model."""
    model = doc.modelspace()
    homes = {model.layout_key: None, **{r.dxf.handle: r.dxf.name for r in doc.block_records if r.dxf.name.upper().startswith("*U")}}
    views = {h: e for h, e in made.items() if e.dxf.owner in homes}
    windows = {int(v.dxf.handle, 16): v for lay in doc.layouts if not lay.is_modelspace for v in lay.query("VIEWPORT") if v.dxf.handle}
    out, last = {}, None
    for h in sorted([*views, *windows]):
        if h in windows:
            last = windows[h]
            continue
        if last is not None:
            c, p, high = last.dxf.view_center_point, views[h].dxf.insert, last.dxf.view_height
            wide = high * last.dxf.width / last.dxf.height if last.dxf.height else 0
            if abs(p.x - c.x) <= wide and abs(p.y - c.y) <= high:
                out[last] = views[h]
                if homes[views[h].dxf.owner]:
                    doc.blocks.get(homes[views[h].dxf.owner]).move_to_layout(views[h], model)
        last = None
    return out


SAYS = re.compile(r"^(?:.*=\s*)?[~Ø□]?\s*(\d+(?:[.,]\d+)?)$")


def said(doc, lay, made):
    """The dimensions of an Inventor sheet: from, to and the size they say. Inventor writes each as a block: a text, lines and two arrowheads."""
    out = []
    for e in made.values():
        if e.dxf.owner != lay.layout_key or e.dxf.name not in doc.blocks:
            continue
        texts, tips = [], []
        for x in doc.blocks.get(e.dxf.name):
            kind = x.dxftype()
            if kind == "MTEXT":
                texts.append(" ".join(x.plain_text().split()))
            elif kind == "HATCH" and len(x.paths) == 1:
                path = x.paths[0]
                p = [v[:2] for v in path.vertices] if hasattr(path, "vertices") else [tuple(d.start)[:2] for d in path.edges if hasattr(d, "start")]
                p = list(dict.fromkeys((round(a, 6), round(b, 6)) for a, b in p))
                if len(p) == 3:   # an arrowhead: its point is opposite its short side
                    far = lambda i: math.dist(p[(i + 1) % 3], p[(i + 2) % 3])
                    i = min(range(3), key=far)
                    base = [(p[(i + 1) % 3][n] + p[(i + 2) % 3][n]) / 2 for n in (0, 1)]
                    tips.append((p[i], base))
        size = [float(m[1].replace(",", ".")) for m in map(SAYS.match, texts) if m]
        if any(t.endswith("=") for t in texts):   # 3 x 230 = 690, in pieces
            size = size and [max(size)]
        elif any(re.search(r"\d", t) for t in texts if not SAYS.match(t)):
            continue
        if len(size) != 1 or not size[0] or len(tips) != 2:
            continue
        (a, a0), (b, b0) = tips
        d = math.dist(a, b)
        # both arrows along the line between them: not an angle and not two leaders
        if d < 1 or any(abs((b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0])) > 0.02 * d * (math.dist(p, q) or 1) for p, q in tips):
            continue
        m = e.matrix44()
        out.append((m.transform((*a, 0)), m.transform((*b, 0)), size[0]))
    return out


def break_marks(doc, name):
    """Is a piece left out in the view in this block? There Inventor draws the same line twice beside each other: straight, a zigzag in the middle, straight again.
    This is the same as in SRAKA (engine/convert.py)."""
    seen = []
    for e in doc.blocks.get(name) or ():
        if e.dxftype() == "INSERT":
            if e.dxf.name != name and break_marks(doc, e.dxf.name):
                return True
        elif e.dxftype() == "LWPOLYLINE" and len(e) == 6 and not e.closed:
            p = [(float(q[0]), float(q[1])) for q in e]
            size = math.dist(p[0], p[5])
            off = [abs((p[5][0] - p[0][0]) * (q[1] - p[0][1]) - (p[5][1] - p[0][1]) * (q[0] - p[0][0])) / (size or 1) for q in p]
            if size > 0 and max(off[1], off[4]) < size * 1e-4 and min(off[2], off[3]) > size * 1e-3:
                shape = [(q[0] - p[0][0], q[1] - p[0][1]) for q in p]
                if any(all(math.dist(a, b) < size * 1e-3 for a, b in zip(shape, s)) for s in seen):
                    return True
                seen.append(shape)
    return False


def broken(windows, dims):
    """The windows whose view is drawn with a piece left out: a dimension on it says more than its length on the sheet. Measured across, such a part would be too short."""
    out = []
    for a, b, size in dims:
        x, y, r = (a.x + b.x) / 2, (a.y + b.y) / 2, (b - a).magnitude / size
        gap = lambda v: math.hypot(max(0, abs(x - v.dxf.center.x) - v.dxf.width / 2), max(0, abs(y - v.dxf.center.y) - v.dxf.height / 2))
        near = sorted((v for v in windows if v.get_scale() > 0 and gap(v) < 60), key=gap)[:4]
        # rounded sizes and thin parts: a tenth of a millimeter on the sheet does not count
        fits = lambda v: abs(r / v.get_scale() - 1) < 0.012 or abs(r - v.get_scale()) * size < 0.1
        if near and r < near[0].get_scale() and not any(map(fits, near)) and near[0] not in out:
            out.append(near[0])
    return out


# ---------------------------------------------------------------- symbols
# The symbols of a drawing are letters of a font a server does not have: without it 'n 220' would stand there instead of 'Ø 220'.
SYMBOLS = {"a": "∠", "b": "⊥", "c": "▱", "d": "∩", "e": "○", "f": "∥", "h": "↗", "i": "=", "j": "⊕", "k": "∩", "l": "(L)", "m": "(M)", "n": "Ø", "o": "□", "p": "(P)", "q": "℄", "r": "◎", "s": "(S)", "t": "⇗", "u": "─",
           "v": "⊔", "w": "∨", "x": "↧", "y": "▷", "z": "◿"}
MTEXT_PART = re.compile(r"\\[fF][^;]*;|\\[HWQTACcSp][^;]*;|\\.|[{}]|.", re.S)


def _gdt(name):
    return "GDT" in (name or "").upper()


def _symbols_in(text):
    """An MTEXT with the letters of a symbol font as the symbols they stand for."""
    out, on, around = [], False, []
    for part in MTEXT_PART.findall(text):
        if part[:2] in ("\\f", "\\F"):
            on = _gdt(re.split(r"[|;]", part[2:])[0])
            part = "\\fDejaVu Sans|b0|i0;" if on else part
        elif part == "{":
            around.append(on)
        elif part == "}":
            on = around.pop() if around else False
        elif on:
            part = SYMBOLS.get(part, part)
        out.append(part)
    return "".join(out)


def symbols(doc):
    styles = {s.dxf.name.lower() for s in doc.styles if _gdt(s.dxf.font) or _gdt(s.get_extended_font_data()[0])}
    for block in doc.blocks:   # the sheets and the model are blocks too
        for e in block:
            kind = e.dxftype()
            if kind == "MTEXT":
                own = str(e.dxf.get("style", "")).lower() in styles
                if own or "GDT" in e.text.upper():
                    e.text = _symbols_in("\\fGDT;" + e.text if own else e.text)
            elif kind in ("TEXT", "ATTRIB") and str(e.dxf.get("style", "")).lower() in styles:
                e.dxf.text = "".join(SYMBOLS.get(c, c) for c in e.dxf.text)
                e.dxf.style = "Standard"


# ---------------------------------------------------------------- the lines of a sheet
def _circle(p, q, r):
    """The circle through three points -> (cx, cy, radius) or None when they lie on a line."""
    ax, ay, bx, by = q[0] - p[0], q[1] - p[1], r[0] - p[0], r[1] - p[1]
    d = 2 * (ax * by - ay * bx)
    if abs(d) < 1e-9 * (ax * ax + ay * ay + bx * bx + by * by) or d == 0:
        return None
    a, b = ax * ax + ay * ay, bx * bx + by * by
    x, y = (by * a - ay * b) / d, (ax * b - bx * a) / d
    return p[0] + x, p[1] + y, math.hypot(x, y)


def _bez(p, t):
    u = 1 - t
    a, b, c, d = u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t
    return a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]


class Lines:
    """Collects lines, arcs, circles and other curves. Drawing libraries turn circles into Bezier curves; here they become circles again."""

    def __init__(self):
        self.ents = []

    def line(self, a, b):
        if math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6:
            self.ents.append(["l", a[0], a[1], b[0], b[1]])

    def curves(self, run):
        """run: Bezier pieces that follow each other"""
        arc = None   # [cx, cy, r, start, sweep]
        free = []

        def end_arc():
            nonlocal arc
            if arc:
                cx, cy, r, s, w = arc
                if abs(w) >= 359.9:
                    self.ents.append(["c", cx, cy, r])
                else:
                    s, e = (s, s + w) if w > 0 else (s + w, s)
                    self.ents.append(["a", cx, cy, r, s % 360, e % 360])
            arc = None

        def end_free():
            if len(free) > 1:
                self.ents.append(["p", *[v for p in free for v in p]])
            free.clear()

        for b in run:
            p, m, q = _bez(b, 0), _bez(b, 0.5), _bez(b, 1)
            c = _circle(p, m, q)
            size = math.hypot(q[0] - p[0], q[1] - p[1])
            if c and c[2] < 1e5 and all(abs(math.hypot(x - c[0], y - c[1]) - c[2]) < 2e-3 * c[2] for x, y in (_bez(b, 0.2), _bez(b, 0.8))):
                end_free()
                a0, am, a1 = (math.degrees(math.atan2(y - c[1], x - c[0])) for x, y in (p, m, q))
                w = (a1 - a0) % 360
                if (am - a0) % 360 > w:
                    w -= 360
                tol = 5e-3 * c[2]
                if arc and abs(arc[0] - c[0]) < tol and abs(arc[1] - c[1]) < tol and abs(arc[2] - c[2]) < tol and arc[4] * w > 0:
                    arc[4] += w
                else:
                    end_arc()
                    arc = [*c, a0, w]
            elif not c and size > 1e-6:
                end_arc(), end_free()
                self.line(p, q)
            elif size > 1e-6 or c:
                end_arc()
                if not free:
                    free.append(p)
                free.extend(_bez(b, t / 8) for t in range(1, 9))
        end_arc(), end_free()


def _backend():
    from ezdxf.addons.drawing.backend import Backend
    from ezdxf.path import Command

    SKIP = {"DIMENSION", "ARC_DIMENSION", "LEADER", "MULTILEADER", "MLEADER", "TOLERANCE", "TEXT", "MTEXT", "ATTRIB", "HATCH", "MPOLYGON", "ACAD_TABLE"}

    class Collect(Backend):
        """Draws nothing: keeps the lines of the drawing, without its dimensions, texts and hatches."""

        def __init__(self):
            super().__init__()
            self.lines, self.stack, self.off = Lines(), [], 0
            self.blocks, self.open, self.dims, self.window = [], [], [], None
            self.windows, self.names = [], []   # names: of the blocks
            # blocks: [start, end, x scale, y scale, the block around it, window]

        def enter_entity(self, entity, properties):
            super().enter_entity(entity, properties)
            kind = entity.dxftype()
            self.stack.append(entity)
            if not self.off:
                if kind == "INSERT":   # a block in a block already comes with the scales of both
                    self.blocks.append([len(self.lines.ents), 0, abs(entity.dxf.get("xscale", 1)), abs(entity.dxf.get("yscale", 1)), self.open[-1] if self.open else None, self.window])
                    self.names.append(str(entity.dxf.get("name", "")))
                    self.open.append(len(self.blocks) - 1)
                elif kind == "DIMENSION":
                    self.dims.append((entity, self.open[-1] if self.open else None, self.window))
            self.off += kind in SKIP

        def exit_entity(self, entity):
            super().exit_entity(entity)
            kind = self.stack.pop().dxftype()
            self.off -= kind in SKIP
            if not self.off and kind == "INSERT":
                self.blocks[self.open.pop()][1] = len(self.lines.ents)

        def set_background(self, color): pass
        def draw_point(self, pos, properties): pass
        def draw_filled_polygon(self, points, properties): pass
        def draw_filled_paths(self, paths, properties): pass
        def draw_image(self, image_data, properties): pass
        def clear(self): pass

        def draw_line(self, start, end, properties):
            if not self.off:
                self.lines.line(start, end)

        def draw_solid_lines(self, lines, properties):
            if not self.off:
                for a, b in lines:
                    self.lines.line(a, b)

        def draw_path(self, path, properties):
            if self.off:
                return
            here, run = path.start, []
            for c in path.commands():
                if c.type == Command.CURVE4_TO:
                    run.append((here, c.ctrl1, c.ctrl2, c.end))
                elif c.type == Command.CURVE3_TO:
                    a, k, b = here, c.ctrl, c.end
                    run.append((a, a + (k - a) * (2 / 3), b + (k - b) * (2 / 3), b))
                else:
                    self.lines.curves(run)
                    run = []
                    if c.type == Command.LINE_TO:
                        self.lines.line(here, c.end)
                here = c.end
            self.lines.curves(run)

    return Collect()


def _box(ents):
    xs, ys = [], []
    for e in ents:
        if e[0] in "ca":
            xs += [e[1] - e[3], e[1] + e[3]]
            ys += [e[2] - e[3], e[2] + e[3]]
        else:
            xs += e[1::2]
            ys += e[2::2]
    return [min(xs), min(ys), max(xs), max(ys)]


# ---------------------------------------------------------------- the scale of each view
# Where a scale can hide: in a window of the sheet, in a block inserted smaller or bigger, in a block inside a block,
# or only in the dimensions (a view drawn smaller, with a factor or typed numbers). The drawing's own dimensions
# count most. What cannot be known is said (None), so that the user is asked and never gets a wrong size silently.
STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10, 12, 12.5, 15, 16, 20, 25, 30, 40, 50, 60, 75, 80, 100, 125, 150, 200, 250, 500, 1000]
UNITS = (25.4, 1 / 25.4, 304.8, 1 / 304.8)   # a block drawn in inches or feet: not a scale
NUMBER = re.compile(r"^[^\d]*(\d+(?:[.,]\d+)?)(?:\s*(?:±|\+|-|%%p).*|[^\d]*)$")


def _snap(k):
    """A usual scale when it is that near; numbers typed into a drawing are rounded."""
    return next((v for n in STEPS for v in (n, 1 / n) if abs(k / v - 1) < 0.006), k)


def _agreed(ratios):
    """The scale at least three quarters of the dimensions agree on; None when there are too few or they differ."""
    if len(ratios) < 2:
        return None
    r = sorted(ratios)[len(ratios) // 2]
    return _snap(r) if sum(abs(x / r - 1) < 0.01 for x in ratios) >= 0.75 * len(ratios) else None


def _dimension(d, k, paper):
    """What one linear dimension says: its two points and mm on the sheet for 1 mm of the part. k: the scale of the block it is in."""
    if d.dimtype not in (0, 1):
        return None
    a, b = d.dxf.defpoint2, d.dxf.defpoint3
    v = b - a
    t = math.radians(d.dxf.get("angle", 0))
    size = abs(v.x * math.cos(t) + v.y * math.sin(t)) if d.dimtype == 0 else math.hypot(v.x, v.y)
    text = re.sub(r"\\[A-Za-z][^;\\]*;|[{}]|%%[cCdD]", "", d.dxf.get("text", "") or "<>").strip()
    if text and "<>" not in text:
        m = NUMBER.match(text)   # a typed number is what the maker of the drawing wanted read
        shown = float(m[1].replace(",", ".")) if m else 0
    else:
        f = d.override().get("dimlfac", 1) or 1
        f, drawn, said = abs(f) if f > 0 or paper else 1, size / k, d.dxf.get("actual_measurement", 0) or size / k   # a negative factor counts on sheets only
        shown = said if abs(said / (drawn * f or 1) - 1) < 1e-3 else said * f   # some programs store the value with the factor already in it
    return (a, b, size / shown) if size > 1 and shown > 1 else None


def _groups(boxes, w):
    """Lines that lie together, as views on a sheet do: the group of each line."""
    import numpy as np
    n, size = 160, max(w, 1e-9)
    x0, y0 = boxes[:, 0].min(), boxes[:, 1].min()
    c = np.clip(((boxes - [x0, y0, x0, y0]) / size * n).astype(int), 0, n - 1)
    root = list(range(len(boxes)))

    def top(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i
    seen = {}
    for i, (a, b, d, e) in enumerate(c):
        # a long line or a big circle: only its border, so that a frame does not swallow what is inside it
        cells = {(x, y) for x in range(a, d + 1) for y in (b, e)} | {(x, y) for y in range(b, e + 1) for x in (a, d)}
        for x, y in cells:
            for q in ((x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1), (x + 1, y - 1)):
                if q in seen:
                    root[top(i)] = top(seen[q])
            seen[(x, y)] = i
            for q in ((x - 1, y), (x, y - 1), (x - 1, y - 1), (x - 1, y + 1)):
                if q in seen:
                    root[top(i)] = top(seen[q])
    return [top(i) for i in range(len(boxes))]


def _views(ents, idx, k0, blocks, dims, trust, known):
    """The views in one place (a sheet, a window of it, or the model): ([x0, y0, x1, y1, scale or None, 1: distorted or 2: taken from the other views], ...), the scale of the rest, is it sure."""
    import numpy as np
    if not idx:
        return [], k0, True
    box = np.array([_box([ents[i]]) for i in idx], float)
    pos = {i: n for n, i in enumerate(idx)}
    span = max(box[:, 2].max() - box[:, 0].min(), box[:, 3].max() - box[:, 1].min(), 1e-9)
    found, holders = {}, set()
    for g, (a, b, kx, ky, around, _) in blocks.items():
        own = [pos[i] for i in range(a, b) if i in pos]
        if len(own) < 3 and not trust or not own or not kx or not ky:
            continue
        up = around
        while up is not None and up not in found:
            up = blocks[up][4] if up in blocks else None
        host = found[up]["k"] if up is not None and found[up]["k"] else k0
        q = [box[own, 0].min(), box[own, 1].min(), box[own, 2].max(), box[own, 3].max()]
        rel, skew = kx / host, abs(kx / ky - 1) > 0.01
        real = max(q[2] - q[0], q[3] - q[1]) / min(kx, ky)
        if not skew and (abs(rel - 1) < 1e-3 or any(abs(rel / u - 1) < 1e-3 for u in UNITS)) or real < 15 and not trust:
            continue   # not another scale, or a small sign (a hole, a weld mark)
        if rel > 1 and not trust:
            other = np.ones(len(idx), bool)
            other[own] = False
            inside = other & (box[:, 0] >= q[0]) & (box[:, 1] >= q[1]) & (box[:, 2] <= q[2]) & (box[:, 3] <= q[3])
            if inside.sum() >= 3:   # an enlarged frame around the drawing
                holders.update(own)
                continue
        found[g] = {"box": q, "own": set(own), "k": kx, "skew": skew, "sure": rel < 1 or trust, "dims": []}
    # a block that only holds other views is not a view itself
    for g in [g for g, f in found.items() if len(f["own"] - set().union(*(h["own"] for n, h in found.items() if n != g and h["own"] <= f["own"] and n > g))) < 3 and any(n > g and h["own"] <= f["own"] for n, h in found.items())]:
        del found[g]

    size = lambda q: (q[2] - q[0]) * (q[3] - q[1])
    near = span * 0.004
    loose = []
    for a, b, ratio, g in dims:
        while g is not None and g not in found:
            g = blocks[g][4] if g in blocks else None
        if g is None:
            at = [n for n, f in found.items() if all(f["box"][0] - near <= p[0] <= f["box"][2] + near and f["box"][1] - near <= p[1] <= f["box"][3] + near for p in (a, b))]
            g = min(at, key=lambda n: size(found[n]["box"])) if at else None
        if g is None:
            loose.append((a, b, ratio))
        else:
            found[g]["dims"].append(ratio)
    out = []
    for f in found.values():
        d, k = f["dims"], f["k"]
        if len(d) == 1:
            k = k if abs(d[0] / k - 1) < 0.01 else None
        elif d:
            k = _agreed(d)
        elif not f["sure"]:
            k = None
        out.append([*f["box"], None if f["skew"] else k, int(f["skew"])])

    taken = holders.union(*(f["own"] for f in found.values()))
    rest = [n for n in range(len(idx)) if n not in taken]
    if not loose:
        return out, k0, known or len(rest) < 3
    ratios = [x for _, _, x in loose]
    base = _agreed(ratios)
    if len(ratios) == 1:
        return out, _snap(ratios[0]), known and abs(ratios[0] / k0 - 1) < 0.01
    if not rest or known and base and all(abs(x / base - 1) < 0.01 for x in ratios):
        return out, base, base is not None
    # views drawn in different scales, each with its own dimensions
    group = _groups(box[rest], span)
    parts = {}
    for n, g in zip(rest, group):
        parts.setdefault(g, []).append(n)
    said = {g: [] for g in parts}
    for a, b, ratio in loose:
        # the line of the view a dimension starts at
        d = [np.hypot(np.maximum(0, np.maximum(box[rest, 0] - p[0], p[0] - box[rest, 2])), np.maximum(0, np.maximum(box[rest, 1] - p[1], p[1] - box[rest, 3]))) + 1e-9 * (box[rest, 2] - box[rest, 0]) for p in (a, b)]
        g = group[int(np.argmin(d[0]))]
        if g == group[int(np.argmin(d[1]))]:
            said[g].append(ratio)
    around = [[box[o, 0].min(), box[o, 1].min(), box[o, 2].max(), box[o, 3].max()] for o in parts.values() if len(o) >= 3]
    for g, own in parts.items():
        k, q = _agreed(said[g]), [box[own, 0].min(), box[own, 1].min(), box[own, 2].max(), box[own, 3].max()]
        if k is None and (len(own) < 3 or any(size(h) > 0 and q[0] <= h[0] and q[1] <= h[1] and q[2] >= h[2] and q[3] >= h[3] for h in around if h is not q and h != q)):
            continue   # a few lines, or a frame around the views
        if base and (k and abs(k / base - 1) < 0.01 or said[g] and k is None):
            continue
        out.append([*q, k or base, 2 if base and not k else 0])   # 2: a view without dimensions, its scale is the other views'
    return out, base, base is not None


def scales(lay, get, model, trust):
    """The views of a sheet with their scales, the scale outside of them (None: not known), and whether the drawing says it or it is assumed."""
    ents = get.lines.ents
    dims, windows = {}, {}
    for d, g, w in get.dims:
        try:
            say = _dimension(d, get.blocks[g][2] if g is not None else 1, not model and w is None)
        except Exception:   # a damaged dimension must not stop the drawing
            continue
        if say:
            a, b, x = say
            if w is not None:
                m = w.get_transformation_matrix()
                a, b, x = m.transform(a), m.transform(b), x * w.get_scale()
            dims.setdefault(w, []).append((a, b, x, g))
    for w, a, b in get.windows:
        windows.setdefault(w, []).extend(range(a, b))
    inside = {i for r in windows.values() for i in r}
    of = lambda w, k: {n: [a, b, x * k, y * k, up, w] for n, (a, b, x, y, up, v) in enumerate(get.blocks) if v is w}
    out = []
    paper = dims.get(None, [])
    for w, idx in windows.items():
        k = w.get_scale()
        c, a, b = w.dxf.center, w.dxf.width / 2, w.dxf.height / 2
        q = [c.x - a, c.y - b, c.x + a, c.y + b]
        on = [d for d in paper if d[3] is None and all(q[0] <= p[0] <= q[2] and q[1] <= p[1] <= q[3] for p in d[:2])]   # dimensions drawn on the sheet, over the window
        paper = [d for d in paper if d not in on]
        views, base, _ = _views(ents, sorted(set(idx)), k, of(w, k), dims.get(w, []) + on, trust, True)
        out += [[*q, base, 0], *views]
    views, base, sure = _views(ents, [i for i in range(len(ents)) if i not in inside], 1.0, of(None, 1), paper, trust, bool(out))
    # a hair wider than its lines, so that a point on the outermost line is in it
    e = 0.002 * max((v[2] - v[0] for v in out + views), default=0)
    return [[v[0] - e, v[1] - e, v[2] + e, v[3] + e, *v[4:]] for v in out + views], base, sure or bool(out + views)


# ---------------------------------------------------------------- texts and views, to find a position and look at one view
NO_VIEW = re.compile(r"title|border|frame|okvir|glava|parts.?list|partslist|revision|table|kosovnica|balloon|pozicij|symbol|legend", re.I)


def _picture():
    """The picture of a sheet; on the way it notes each text with the place it takes on the sheet."""
    from ezdxf.addons.drawing import svg as dsvg

    class Picture(dsvg.SVGBackend):
        def __init__(self):
            super().__init__()
            self.stack, self.texts, self.at = [], [], None
            self.tips = []   # arrowheads: point and middle of the short side

        def enter_entity(self, entity, properties):
            super().enter_entity(entity, properties)
            self.stack.append(entity)
            if self.at is None and entity.dxftype() in ("TEXT", "MTEXT", "ATTRIB"):
                self.at = [math.inf, math.inf, -math.inf, -math.inf]
                self.own = entity

        def exit_entity(self, entity):
            super().exit_entity(entity)
            e = self.stack.pop()
            if self.at is not None and e is self.own:
                kinds = {x.dxftype() for x in self.stack}
                if self.at[0] <= self.at[2] and len(self.texts) < 6000:
                    t = e.plain_text(split=False) if e.dxftype() == "MTEXT" else e.plain_text()
                    if t.strip():
                        self.texts.append([" ".join(t.split())[:200], *self.at, "d" if kinds & {"DIMENSION", "ARC_DIMENSION"} else "b" if kinds & {"MULTILEADER", "MLEADER"} else "t"])
                self.at = None

        def _see(self, pts):
            if self.at is not None:
                a = self.at
                for p in pts:
                    a[0], a[1], a[2], a[3] = min(a[0], p.x), min(a[1], p.y), max(a[2], p.x), max(a[3], p.y)

        def _tip(self, pts):
            """A filled, slim triangle is an arrowhead. Those of real dimensions do not matter: their lines are left out anyway."""
            p = list(dict.fromkeys((round(q.x, 5), round(q.y, 5)) for q in pts))
            if len(p) != 3 or len(self.tips) >= 20000 or any(x.dxftype() in ("DIMENSION", "ARC_DIMENSION", "LEADER", "MULTILEADER", "MLEADER") for x in self.stack):
                return
            far = lambda i: math.dist(p[(i + 1) % 3], p[(i + 2) % 3])
            i = min(range(3), key=far)
            a, b = p[(i + 1) % 3], p[(i + 2) % 3]
            m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            long = math.dist(p[i], m)
            if far(i) < 0.9 * long and abs(math.dist(p[i], a) - math.dist(p[i], b)) < 0.1 * long:
                self.tips.append([*p[i], *m])

        def draw_line(self, start, end, properties):
            self._see((start, end))
            super().draw_line(start, end, properties)

        def draw_solid_lines(self, lines, properties):
            lines = list(lines)
            self._see(p for ab in lines for p in ab)
            super().draw_solid_lines(lines, properties)

        def draw_path(self, path, properties):
            if self.at is not None:
                self._see(path.control_vertices())
            super().draw_path(path, properties)

        def draw_filled_paths(self, paths, properties):
            paths = list(paths)
            if self.at is None:
                for q in paths:
                    self._tip(q.control_vertices())
            if self.at is not None:
                self._see(p for q in paths for p in q.control_vertices())
            super().draw_filled_paths(paths, properties)

        def draw_filled_polygon(self, points, properties):
            if self.at is None:
                self._tip(points.vertices())
            if self.at is not None:
                self._see(points.vertices())
            super().draw_filled_polygon(points, properties)

    return Picture()


def areas(get, w, h, own=False):
    """The views of a sheet as they lie on it, each as a box: the windows of the sheet, the blocks (each view of an Inventor drawing is one), and
    otherwise lines that lie together. own: every view has its own window, and the other blocks are dimensions and texts."""
    import numpy as np
    ents = get.lines.ents
    if not ents:
        return []
    box = np.array([_box([e]) for e in ents], float)
    of = lambda idx: [float(box[idx, 0].min()), float(box[idx, 1].min()), float(box[idx, 2].max()), float(box[idx, 3].max())]
    big = lambda q: q[2] - q[0] > 0.72 * w and q[3] - q[1] > 0.72 * h
    small = lambda q: max(q[2] - q[0], q[3] - q[1]) < 0.025 * max(w, h)
    out, used = [], np.zeros(len(ents), bool)
    for v, a, b in get.windows:
        c, x, y = v.dxf.center, v.dxf.width / 2, v.dxf.height / 2
        q = [c.x - x, c.y - y, c.x + x, c.y + y]
        used[a:b] = True
        # one window over the whole sheet: the views are what is in it
        if big(q):
            used[a:b] = False
        elif b - a >= 3 or own:
            out.append(q)
    if own and out:
        return sorted(out, key=lambda q: -(q[2] - q[0]) * (q[3] - q[1]))[:200]
    kids = {}
    for n, x in enumerate(get.blocks):
        kids.setdefault(x[4], []).append(n)

    def look(n, name):
        a, b = get.blocks[n][:2]
        if b <= a or used[a:b].all():
            return
        name = name or get.names[n]
        if NO_VIEW.search(get.names[n]):
            used[a:b] = True
            return
        q = of(range(a, b))
        if big(q):
            for k in kids.get(n, []):
                look(k, "")
        elif b - a >= 3 and not small(q):
            out.append(q)
            used[a:b] = True
    for n in kids.get(None, []):
        look(n, "")
    rest = [i for i in range(len(ents)) if not used[i] and not (box[i, 2] - box[i, 0] > 0.72 * w or box[i, 3] - box[i, 1] > 0.72 * h)]
    if len(out) < 2 and rest:
        # not made of blocks: what lies together
        found = {}
        for i, g in zip(rest, _groups(box[rest], max(w, h))):
            found.setdefault(g, []).append(i)
        for idx in found.values():
            q = of(idx)
            if len(idx) >= 3 and not small(q) and not big(q):
                out.append(q)
    # one inside another (a hatch, a detail's frame): the outer one
    inside = lambda p, q: p is not q and p[0] >= q[0] - 1e-6 and p[1] >= q[1] - 1e-6 and p[2] <= q[2] + 1e-6 and p[3] <= q[3] + 1e-6
    out = [p for n, p in enumerate(out) if not any(inside(p, q) and (not inside(q, p) or m < n) for m, q in enumerate(out))]
    return sorted(out, key=lambda q: (-(q[2] - q[0]) * (q[3] - q[1])))[:60]


# ---------------------------------------------------------------- sheets
def sheets(dxf):
    from ezdxf import recover
    from ezdxf.addons.drawing import Frontend, RenderContext, config, layout
    from ezdxf.math import BoundingBox2d

    try:
        doc, _ = recover.readfile(str(dxf))
    except Exception as e:
        raise Problem("unreadable") from e
    inventor, own, made = False, {}, {}
    raw = dxf.read_bytes()
    if b"ACAD_PROXY_ENTITY" in raw:
        inventor = fix_inventor(doc, raw.decode("latin-1").replace("\r\n", "\n"), made) > 0
        own = own_views(doc, made)
    if b"GDT" in raw.upper():
        symbols(doc)

    class Windows(Frontend):
        """Tells the collector which window of the sheet is being drawn."""

        def draw_viewport(self, vp):
            # only its own view: the others lie in the same place of the model
            hide = [e for w, e in own.items() if w is not vp and not e.dxf.get("invisible", 0)] if vp in own else []
            for e in hide:
                e.dxf.invisible = 1
            try:
                self.draw_window(vp)
            finally:
                for e in hide:
                    e.dxf.discard("invisible")

        def draw_window(self, vp):
            get = self.get
            if not get or vp.dxf.status == 0 or vp.dxf.id == 1:
                return super().draw_viewport(vp)
            n, get.window = len(get.lines.ents), vp
            try:
                super().draw_viewport(vp)
            finally:
                get.window = None
                if len(get.lines.ents) > n and vp.get_scale() > 0:
                    get.windows.append((vp, n, len(get.lines.ents)))

    def draw(lay, be, lines_only=False):
        kw = dict(line_policy=config.LinePolicy.SOLID, text_policy=config.TextPolicy.IGNORE, hatch_policy=config.HatchPolicy.IGNORE) if lines_only else {}
        f = Windows(RenderContext(doc), be, config=config.Configuration(
            color_policy=config.ColorPolicy.BLACK, background_policy=config.BackgroundPolicy.WHITE, **kw))
        f.get = be if lines_only else None
        f.draw_layout(lay)

    out = []
    for lay in [*(doc.layout(n) for n in doc.layouts.names_in_taborder() if not doc.layout(n).is_modelspace), doc.modelspace()]:
        model = lay.is_modelspace
        if not len(lay) or model and out:   # the sheets are what was drawn to be read; without them, everything there is
            continue
        be = _picture()
        draw(lay, be)
        if model:
            box = be.player().bbox()
            if not box.has_data or box.size.x <= 0 or box.size.y <= 0:
                continue
            x0, y0, w, h = box.extmin.x, box.extmin.y, box.size.x, box.size.y
            pad = max(w, h) * 0.02
            x0, y0, w, h = x0 - pad, y0 - pad, w + 2 * pad, h + 2 * pad
        else:
            d = lay.dxf_layout.dxf
            w, h, x0, y0 = d.paper_width or 0, d.paper_height or 0, 0.0, 0.0
            if d.plot_rotation in (1, 3):
                w, h = h, w
            # an unused sheet of an old drawing holds only an empty window
            if not w or not h or not be.player().bbox().has_data:
                continue
        get = _backend()
        draw(lay, get, True)
        ents = get.lines.ents
        if not ents and not model:
            continue

        views, base, sure = scales(lay, get, model, inventor)
        mine = [v for v, _, _ in get.windows if v in own]
        cut = broken(mine, said(doc, lay, made) if own else [])
        for v in mine:
            if v not in cut and not break_marks(doc, own[v].dxf.name):
                continue
            for q in views:
                if not q[5] and abs((q[0] + q[2]) / 2 - v.dxf.center.x) < 0.1 and abs((q[1] + q[3]) / 2 - v.dxf.center.y) < 0.1:
                    q[5] = 3

        # the picture of a big model is made on a sheet of paper size, so that its lines are not thinner than hair
        k = min(1.0, 1100 / max(w, h)) if model else 1.0
        svg = be.get_string(layout.Page(w * k, h * k, layout.Units.mm, margins=layout.Margins.all(0)),
                            settings=layout.Settings(fit_page=False, scale=k), render_box=BoundingBox2d([(x0, y0), (x0 + w, y0 + h)]))
        r4 = lambda v: round(v, 4)
        moved = []
        for e in ents:
            if e[0] in "ca":
                moved.append([e[0], r4(e[1] - x0), r4(e[2] - y0), *map(r4, e[3:])])
            else:
                moved.append([e[0], *(r4(v - (x0 if i % 2 == 0 else y0)) for i, v in enumerate(e[1:]))])
        out.append({"name": "Model" if model else lay.name, "w": round(w, 2), "h": round(h, 2), "scale": base, "sure": sure, "views": [[r4(v[0] - x0), r4(v[1] - y0), r4(v[2] - x0), r4(v[3] - y0), v[4], *([v[5]] if v[5] else [])] for v in views], "ents": moved, "svg": svg,
                    "texts": [[t[0], *(r4(v - (x0 if n % 2 == 0 else y0)) for n, v in enumerate(t[1:5])), t[5]] for t in be.texts],
                    "tips": [[r4(v - (x0 if n % 2 == 0 else y0)) for n, v in enumerate(t)] for t in be.tips],
                    "areas": [[r4(q[0] - x0), r4(q[1] - y0), r4(q[2] - x0), r4(q[3] - y0)] for q in areas(get, w, h, any(v in own for v, _, _ in get.windows))]})
    if not out:
        raise Problem("emptyDrawing")
    return out


def main(src, dst):
    with tempfile.TemporaryDirectory() as tmp:
        try:
            res = {"sheets": sheets(to_dxf(Path(src), tmp))}
        except Problem as e:
            res = {"error": str(e)}
        except subprocess.TimeoutExpired:
            res = {"error": "dwgFailed"}
    part = Path(dst + f".{os.getpid()}.tmp")
    part.write_text(json.dumps(res, separators=(",", ":")), encoding="utf-8")
    os.replace(part, dst)


BENDS = re.compile(r"bend|upog|kriv|kant|biege", re.I)


def facts(src):
    """What the drawing says about itself, as a few lines of text: layers, bend lines, texts."""
    import ezdxf.recover
    with tempfile.TemporaryDirectory() as tmp:
        doc, _ = ezdxf.recover.readfile(to_dxf(Path(src), tmp))
    layers, texts = {}, []
    for lay in doc.layouts:
        for e in lay:
            for x in [e, *(e.virtual_entities() if e.dxftype() == "INSERT" else [])]:
                kind = x.dxftype()
                layers.setdefault(x.dxf.get("layer", "0"), set()).add(kind)
                if kind in ("TEXT", "ATTRIB", "MTEXT"):
                    t = " ".join((x.plain_text() if kind != "MTEXT" else x.plain_text(split=False)).split())
                    if len(t) > 1 and t not in texts:
                        texts.append(t[:120])
    bends = [n for n, k in layers.items() if BENDS.search(n) and k & {"LINE", "LWPOLYLINE", "POLYLINE"}]
    # long texts say more than single dimensions
    texts.sort(key=lambda t: -sum(c.isalpha() for c in t))
    print("Bend lines in the file: " + ("yes, on layer " + ", ".join(bends[:4]) if bends else "no layer named so"))
    print("Layers: " + "; ".join(sorted(layers)[:30]))
    print("Texts on the drawing: " + "; ".join(texts[:50])[:2500])


if __name__ == "__main__":
    if sys.argv[1] == "--check":
        import ezdxf
        import ezdxf.addons.drawing.svg   # the part that draws has needs of its own: say 'works' only when it does
        print(json.dumps({"ezdxf": ezdxf.__version__, "oda": bool(converter())}))
    elif sys.argv[1] == "--facts":
        try:
            facts(sys.argv[2])
        except (Problem, subprocess.TimeoutExpired) as e:
            sys.exit(str(e) or "timeout")
    else:
        main(sys.argv[1], sys.argv[2])
