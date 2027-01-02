"""Makes an orders folder with neutral sample drawings:  python3 sample_drawings.py <folder>
A sheet with two views (1:5 and 1:2) and dimensions, an old drawing without sheets, a PDF with lines and a "scan"."""
import struct, sys, zlib
from pathlib import Path
import ezdxf

def plate(msp):
    msp.add_lwpolyline([(0, 0), (850, 0), (850, 400), (0, 400)], close=True)
    for x, y in ((60, 60), (790, 60), (790, 340), (60, 340)): msp.add_circle((x, y), 11)
    msp.add_line((0, 200), (850, 200), dxfattribs={"linetype": "CENTER"})
    msp.add_lwpolyline([(300, 170, 0), (550, 170, 1), (550, 230, 0), (300, 230, 1)], format="xyb", close=True)

def sheet(path):
    doc = ezdxf.new("R2018", setup=True); doc.units = 4; msp = doc.modelspace(); plate(msp)
    lay = doc.layout("Layout1"); lay.page_setup(size=(420, 297), margins=(0, 0, 0, 0), units="mm")
    for v in list(lay.query("VIEWPORT")): lay.delete_entity(v)
    lay.add_lwpolyline([(10, 10), (410, 10), (410, 287), (10, 287)], close=True)
    lay.add_viewport(center=(130, 200), size=(200, 110), view_center_point=(425, 200), view_height=550)
    lay.add_viewport(center=(320, 200), size=(100, 100), view_center_point=(60, 60), view_height=200)
    lay.add_text("1606-10-01  PLOŠČA", height=7).set_placement((250, 20))
    doc.saveas(path)

def inventor(path, hidden=False):
    """The sheet of an Inventor DWG as a converter writes it: all views lie in one place of the model, as proxies of Inventor's own block references, and
    each belongs to the window made just before it. The diameter sign is a letter of Inventor's symbol font. The third and the fourth view are drawn with a piece left out: in the third a dimension says so, in the fourth only the break marks.
    hidden: somebody drew in the model with AutoCAD, which moves the views into a block of its own."""
    doc = ezdxf.new("R2010", setup=True); doc.units = 4; msp = doc.modelspace()
    lay = doc.layout("Layout1"); lay.page_setup(size=(420, 297), margins=(0, 0, 0, 0), units="mm")
    for v in list(lay.query("VIEWPORT")): lay.delete_entity(v)
    home = doc.blocks.new_anonymous_block(type_char="U") if hidden else msp
    if hidden: msp.add_line((0, 0), (500, 0))
    for no, (w, h), at, k in ((1, (1000, 600), (120, 200), 5), (2, (300, 200), (330, 200), 2.5), (3, (800, 100), (120, 60), 10), (4, (800, 100), (330, 60), 10)):
        b = doc.blocks.new(f"Sheet_VIEW{no}"); b.add_lwpolyline([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], close=True); b.add_circle((0, 0), 10 * no)
        if no == 4:
            for x in (100, 120): b.add_lwpolyline([(x, -70), (x, -8), (x + 6, -5), (x - 6, 5), (x, 8), (x, 70)])   # the break marks
        lay.add_viewport(center=at, size=(w / k + 6, h / k + 6), view_center_point=(-11000, -11000), view_height=h + 6 * k); home.add_blockref(b.name, (-11000, -11000))
    for no, x0, x1, y, texts in ((1, 20, 220, 130, ["1000"]), (2, 270, 390, 150, ["300"]), (3, 80, 160, 45, ["n x 300 = ", "1200"])):
        b = doc.blocks.new(f"Dim{no}"); b.add_line((x0, y), (x1, y))
        for t, s in ((x0, 1), (x1, -1)): b.add_hatch().paths.add_polyline_path([(t, y), (t + 2.5 * s, y + .5), (t + 2.5 * s, y - .5)])
        for n, t in enumerate(texts): b.add_mtext(t, dxfattribs={"char_height": 3.5, "insert": ((x0 + x1) / 2 + 20 * n, y + 5)})
        lay.add_blockref(b.name, (0, 0))
    lay.add_mtext("\\fAIGDT|b0|i0;\\W1.;n", dxfattribs={"char_height": 5, "insert": (300, 270)}); lay.add_mtext("{\\fAIGDT|b0|i0;o}10 {\\fArial|b0|i0;n}", dxfattribs={"char_height": 5, "insert": (340, 270)})
    rec = {r.dxf.name: r.dxf.handle for r in doc.block_records}; doc.saveas(path)
    s = Path(path).read_text(encoding="utf-8").split("\n"); out, i = [], 0
    bits = lambda v: "00" + "".join(f"{x:08b}" for x in struct.pack("<d", v))
    while i < len(s) - 1:
        j, e = i + 2, {}
        if s[i].strip() == "0" and s[i + 1].strip() == "INSERT":
            while s[j].strip() != "0": e.setdefault(s[j].strip(), s[j + 1].strip()); j += 2
        if e.get("330") in (home.block_record_handle if hidden else msp.layout_key, lay.layout_key):
            t = bits(float(e["10"])) + bits(float(e["20"])) + "10" + "11" + "10"; t += "0" * (-len(t) % 8); data = bytes(int(t[n:n + 8], 2) for n in range(0, len(t), 8)).hex().upper()
            for a, b in (("0", "ACAD_PROXY_ENTITY"), ("5", e["5"]), ("330", e["330"]), ("100", "AcDbEntity"), ("8", "0"), ("160", "8"), ("310", "0800000000000000"), ("100", "AcDbProxyEntity"), ("90", "498"), ("91", "500"), ("95", "109345"), ("70", "0"), ("93", str(len(t))), ("310", data), ("340", rec[e["2"]]), ("94", "0")): out += [a, b]
            i = j
        else: out += s[i:i + 2]; i += 2
    Path(path).write_text("\n".join(out + s[i:]), encoding="utf-8")

def assembly(path):
    """As Inventor writes it: each view a block, the balloons a circle with the number of the position and a line to the part."""
    doc = ezdxf.new("R2018", setup=True); doc.units = 4
    lay = doc.layout("Layout1"); lay.page_setup(size=(420, 297), margins=(0, 0, 0, 0), units="mm")
    for v in list(lay.query("VIEWPORT")): lay.delete_entity(v)
    b = doc.blocks.new("Border A3"); b.add_lwpolyline([(10, 10), (410, 10), (410, 287), (10, 287)], close=True); b.add_lwpolyline([(250, 10), (250, 50), (410, 50)]); b.add_text("1606-10-03  TOP FRAME", height=6).set_placement((255, 20)); lay.add_blockref("Border A3", (0, 0))
    v1 = doc.blocks.new("VIEW1"); v1.add_lwpolyline([(0, 0), (1200, 0), (1200, 600), (0, 600)], close=True); v1.add_lwpolyline([(100, 100), (1100, 100), (1100, 500), (100, 500)], close=True); v1.add_line((0, 0), (100, 100)); v1.add_circle((1000, 300), 40)
    v2 = doc.blocks.new("VIEW2"); v2.add_lwpolyline([(0, 0), (150, 0), (150, 90), (0, 90)], close=True); v2.add_circle((75, 45), 12); v2.add_line((0, 45), (150, 45)); v2.add_line((75, 0), (75, 90))
    lay.add_blockref("VIEW1", (40, 130), dxfattribs={"xscale": .2, "yscale": .2, "zscale": .2}); lay.add_blockref("VIEW2", (320, 160), dxfattribs={"xscale": .4, "yscale": .4, "zscale": .4})
    n = doc.blocks.new("Balloon"); n.add_circle((0, 0), 5); n.add_attdef("NO", (0, 0), height=3.5)
    for no, at, to in (("1", (30, 275), (60, 240)), ("2", (300, 275), (240, 190)), ("4", (395, 230), (350, 178))):
        lay.add_circle(at, 5); lay.add_mtext(no, dxfattribs={"char_height": 3.5, "insert": at, "attachment_point": 5})
        d = ((to[0] - at[0]) ** 2 + (to[1] - at[1]) ** 2) ** .5; lay.add_line((at[0] + (to[0] - at[0]) * 5 / d, at[1] + (to[1] - at[1]) * 5 / d), to)
    lay.add_text("POZ. 4  (1:2.5)", height=5).set_placement((325, 205)); lay.add_text("2", height=3).set_placement((300, 42)); doc.saveas(path)

def old(path):
    doc = ezdxf.new("R2000", setup=True); msp = doc.modelspace(); plate(msp)
    for a, b, y in (((0, 0), (850, 0), -60), ((60, 60), (790, 60), -30)): msp.add_linear_dim(base=(0, y), p1=a, p2=b, dimstyle="EZDXF", override={"dimtxt": 20, "dimlfac": 1}).render()
    msp.add_text("1606-10-02", height=30).set_placement((0, 450)); doc.saveas(path)

def pdf(path, content, extra=b"", res=b""):
    objs = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>", b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 1190.55 841.89]/Contents 4 0 R/Resources<<" + res + b">>>>",
            b"<</Length %d>>stream\n" % len(content) + content + b"\nendstream"] + ([extra] if extra else [])
    out, at = b"%PDF-1.4\n", []
    for n, o in enumerate(objs, 1): at.append(len(out)); out += b"%d 0 obj" % n + o + b"endobj\n"
    x = len(out); out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % a for a in at)
    Path(path).write_bytes(out + b"trailer<</Size %d/Root 1 0 R>>startxref\n%d\n%%%%EOF" % (len(objs) + 1, x))

def main(root):
    d = Path(root, "N26-0668 HOPPER", "RISBE"); d.mkdir(parents=True, exist_ok=True)
    sheet(d / "1606-10-01 Plosca.dxf"); old(d / "1606-10-02.dxf")
    pt = 72 / 25.4   # an A3 sheet at 1:5: a rectangle of 850 x 400 with a hole, as CAD programs write it
    pdf(d / "1606-10-01.pdf", b"q %f 0 0 %f 0 0 cm 0.3 w 60 100 170 80 re S 100 140 m 160 140 l S 200 140 m 200 145.523 195.523 150 190 150 c 184.477 150 180 145.523 180 140 c 180 134.477 184.477 130 190 130 c 195.523 130 200 134.477 200 140 c S Q" % (pt, pt))
    w, h = 1190, 842; px = bytearray(b"\xff" * (w * h))
    for x in range(200, 900): px[300 * w + x] = px[301 * w + x] = 0
    for y in range(300, 600): px[y * w + 200] = px[y * w + 899] = 0
    z = zlib.compress(bytes(px)); pdf(d / "1606-20-01_star nacrt.pdf", b"q 1190.55 0 0 841.89 0 0 cm /I Do Q", b"<</Type/XObject/Subtype/Image/Width %d/Height %d/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode/Length %d>>stream\n" % (w, h, len(z)) + z + b"\nendstream", b"/XObject<</I 5 0 R>>")
    (d / "scan001.pdf").write_bytes((d / "1606-20-01_star nacrt.pdf").read_bytes()); (d / "~$zacasna.dxf").write_text("x"); (d / "zapiski.txt").write_text("x")
    Path(root, "N26-0999 DRUGO", "RISBE").mkdir(parents=True, exist_ok=True)

def more(root):
    """Inventor drawings, apart from the others."""
    for name, hidden in (("Inventor.dxf", False), ("Inventor AutoCAD.dxf", True)): inventor(Path(root, "N26-0668 HOPPER", "RISBE", name), hidden)

if __name__ == "__main__": main(sys.argv[1])
