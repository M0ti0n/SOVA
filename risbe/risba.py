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


def fix_inventor(doc, text):
    """Replace Inventor block-reference proxies (views, title block, parts list) with real INSERTs."""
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
                    sp.add_blockref(names[info["block"]], (x, y), dxfattribs={
                        "xscale": sx, "yscale": sy, "rotation": math.degrees(rot), "layer": e.dxf.layer})
                    placed += 1
            elif info and len(info["data"]) > 40 and "center" in e.dxf.layer.lower():
                # Inventor centre mark (cross of two lines) / centre line (one line): the points lie in the data
                for a, b in _center_lines(info["data"], 2 if "mark" in e.dxf.layer.lower() else 1):
                    sp.add_line(a, b, dxfattribs={"layer": e.dxf.layer})
            sp.delete_entity(e)
    return placed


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
            self.lines, self.stack, self.off, self.blocks = Lines(), [], 0, []

        def enter_entity(self, entity, properties):
            super().enter_entity(entity, properties)
            self.stack.append((entity, len(self.lines.ents)))
            self.off += entity.dxftype() in SKIP

        def exit_entity(self, entity):
            super().exit_entity(entity)
            e, n = self.stack.pop()
            self.off -= e.dxftype() in SKIP
            if not self.stack and e.dxftype() == "INSERT" and len(self.lines.ents) > n:
                self.blocks.append((abs(e.dxf.get("xscale", 1)), n, len(self.lines.ents)))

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


def _dim_ratios(lay):
    """What the drawing's own linear dimensions say about the scale: (x, y, mm on the sheet for 1 mm of the part)."""
    out = []
    for d in lay.query("DIMENSION"):
        try:
            if d.dimtype not in (0, 1) or (d.dxf.get("text", "") or "<>") not in ("", "<>"):
                continue
            a, b = d.dxf.defpoint2, d.dxf.defpoint3
            v = b - a
            if d.dimtype == 0:
                t = math.radians(d.dxf.get("angle", 0))
                size = abs(v.x * math.cos(t) + v.y * math.sin(t))
            else:
                size = math.hypot(v.x, v.y)
            shown = d.dxf.get("actual_measurement", 0) * abs(d.override().get("dimlfac", 1) or 1)
            if size > 1 and shown > 1:
                out.append(((a.x + b.x) / 2, (a.y + b.y) / 2, size / shown))
        except Exception:   # a damaged dimension must not stop the drawing
            continue
    return out


def _agreed(ratios):
    """The scale at least three quarters of the dimensions agree on; None when there are too few or they differ."""
    if len(ratios) < 2:
        return None
    r = sorted(ratios)[len(ratios) // 2]
    return r if sum(abs(x / r - 1) < 0.01 for x in ratios) >= 0.75 * len(ratios) else None


# ---------------------------------------------------------------- sheets
def sheets(dxf):
    from ezdxf import recover
    from ezdxf.addons.drawing import Frontend, RenderContext, config, layout
    from ezdxf.addons.drawing import svg as dsvg
    from ezdxf.math import BoundingBox2d

    try:
        doc, _ = recover.readfile(str(dxf))
    except Exception as e:
        raise Problem("unreadable") from e
    inventor = False
    raw = dxf.read_bytes()
    if b"ACAD_PROXY_ENTITY" in raw:
        inventor = fix_inventor(doc, raw.decode("latin-1").replace("\r\n", "\n")) > 0

    def draw(lay, be, lines_only=False):
        kw = dict(line_policy=config.LinePolicy.SOLID, text_policy=config.TextPolicy.IGNORE, hatch_policy=config.HatchPolicy.IGNORE) if lines_only else {}
        Frontend(RenderContext(doc), be, config=config.Configuration(
            color_policy=config.ColorPolicy.BLACK, background_policy=config.BackgroundPolicy.WHITE, **kw)).draw_layout(lay)

    out = []
    for lay in [*(x for x in doc.layouts if not x.is_modelspace), doc.modelspace()]:
        model = lay.is_modelspace
        if not len(lay) or model and out:   # the sheets are what was drawn to be read; without them, everything there is
            continue
        be = dsvg.SVGBackend()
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

        views = []
        if not model:
            for vp in lay.query("VIEWPORT"):
                try:
                    if vp.dxf.id != 1 and vp.dxf.status != 0 and (k := vp.get_scale()) > 0:
                        c, a, b = vp.dxf.center, vp.dxf.width / 2, vp.dxf.height / 2
                        views.append([c.x - a, c.y - b, c.x + a, c.y + b, k])
                except Exception:
                    continue
            if inventor:
                views += [[*_box(ents[a:b]), k] for k, a, b in get.blocks if abs(k - 1) > 1e-6 and k > 0]
        dims = _dim_ratios(lay)
        for v in views:
            v[4] = _agreed([r for x, y, r in dims if v[0] <= x <= v[2] and v[1] <= y <= v[3]]) or v[4]
        base = (_agreed([r for _, _, r in dims]) if not views else None) or 1.0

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
        out.append({"name": "Model" if model else lay.name, "w": round(w, 2), "h": round(h, 2), "scale": base, "views": [[*map(r4, v[:4]), v[4]] for v in views], "ents": moved, "svg": svg})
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
