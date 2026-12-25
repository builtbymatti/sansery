# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.69.1", "uharfbuzz>=0.45", "shapely>=2.1", "opentype-sanitizer==9.2.0"]
# ///
"""Judge exported fonts with tools that share no code with the exporter.

uv run tests/check-font.py builds a set of designs through the Node entry point,
then reads them with fontTools, HarfBuzz and Shapely, and with the sanitizer that
browsers run on every web font. Variable fonts have to show the same letters as
static ones, at any weight.
"""

import json
import subprocess
import tempfile
from io import BytesIO
from pathlib import Path

import ots
import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from shapely.affinity import scale, translate
from shapely.geometry import Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
SOURCE = (ROOT / "engine/Source.ttf").read_bytes()
origin = TTFont(BytesIO(SOURCE))
plain = dict(traps=0, spacing=0)
cases = {
    "plain": plain,
    "light": plain | dict(weight=250, width=82, optical=12),
    "heavy": plain | dict(weight=860, width=121, optical=90, slant=12),
    "kern50": plain | dict(kerning=50),
    "mono": dict(mono=100, serif=30, features=["ss05", "ss08", "tnum"]),
    "slab": dict(serif=60, xHeight=20, weight=700, spacing=-10, features=["tnum"]),
    "wild": dict(
        contrast=70, stress=20, flare=60, terminal=80, traps=60, corner=30, stencil=20,
        ascender=80, descender=60, capHeight=40, slant=-9, squareness=60, features=["ss01", "ss06"],
        glyphs={"a": {"weight": 40, "left": 10}}, points={"n": {"3": [10, -4]}},
    ),
    "mixed": dict(geometric=60, quirky=40, weight=620, features=["liga"]),
    "poster": dict(poster=60, grotesque=40, weight=880, width=75, slant=12, features=["liga", "ss01"]),
    "book": dict(humanist=65, classic=35, weight=380, optical=8, xHeight=-14, features=["ss05", "ss06"]),
}
# These are built as variable fonts too, and at each of the weights by themselves.
moving = ["plain", "mixed", "poster", "book"]
weights = [200, 330, 640, 900]
words = "AVATAR To Ty Yo. LT Wave, fjord kv r. “Ta” 7/4 Öl Éa řa PA, F. xo wa ľ" .split()
script = """
import { build, engine } from './engine/node.js'
import { initial } from './engine/design.js'
import { writeFont } from './engine/font.js'
import { setLine } from './engine/text.js'
import { writeVariable } from './engine/variable.js'
import { writeFileSync } from 'node:fs'
const [dir, cases, words, moving, weights] = process.argv.slice(1)
const studio = await engine()
for (const [name, patch] of Object.entries(JSON.parse(cases))) {
  const design = { ...initial, ...patch, name }
  for (const type of ['ttf', 'woff2']) writeFileSync(dir + '/' + name + '.' + type, (await build(design, type)).data)
  const line = (word) => {
    const { glyphs, width } = setLine(studio, design, word)
    return glyphs.map((g, i) => ((glyphs[i + 1]?.x ?? width) - g.x) * 2)
  }
  writeFileSync(dir + '/' + name + '.json', JSON.stringify(Object.fromEntries(JSON.parse(words).map((w) => [w, line(w)]))))
  if (!JSON.parse(moving).includes(name)) continue
  writeFileSync(dir + '/' + name + '.variable.ttf', writeVariable(studio, design))
  for (const weight of JSON.parse(weights))
    writeFileSync(dir + '/' + name + '.' + weight + '.ttf', writeFont(studio, { ...design, weight }))
}
"""
dir = Path(tempfile.mkdtemp())
parts = [json.dumps(x) for x in (cases, words, moving, weights)]
subprocess.run(["node", "--input-type=module", "-e", script, str(dir), *parts], cwd=ROOT, check=True)


class Rings(BasePen):
    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.rings = []

    def _moveTo(self, p):
        self.points = [p]

    def _lineTo(self, p):
        self.points.append(p)

    def _qCurveToOne(self, c, e):
        a = self.points[-1]
        for j in range(1, 9):
            t = j / 8
            self.points.append(tuple((1 - t) ** 2 * x + 2 * t * (1 - t) * y + t * t * z for x, y, z in zip(a, c, e)))

    def _closePath(self):
        self.rings.append(self.points)


def ink(glyphs, name):
    """Filled area under the nonzero rule, for well-behaved sources."""
    pen = Rings(glyphs)
    glyphs[name].draw(pen)
    solid, holes = [], []
    for r in pen.rings:
        if len(r) < 3:
            continue
        turn = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:] + r[:1]))
        (solid if turn < 0 else holes).append(Polygon(r).buffer(0))
    return unary_union(solid).difference(unary_union(holes)) if solid else Polygon()


def shape(font, text, features=None):
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(font, buf, features or {})
    return [(i.codepoint, p.x_advance, p.x_offset, p.y_offset) for i, p in zip(buf.glyph_infos, buf.glyph_positions)]


def hb_font(data, axes=None):
    face = hb.Face(data)
    font = hb.Font(face)
    if axes:
        font.set_variations(axes)
    return font, face.upem


def unit(shape):
    """The same shape in a box of 1 by 1, to compare shapes of any size."""
    x0, y0, x1, y1 = shape.bounds
    return scale(translate(shape, -x0, -y0), 1 / (x1 - x0), 1 / (y1 - y0), origin=(0, 0))


# The source shows the GitHub logo for missing characters. No font from here may do that.
logos = [unit(ink(origin.getGlyphSet(), name)) for name in (".notdef", "uniF8FF")]
defaults = dict(weight=535, width=101, optical=60, slant=0)
problems = []
for name, patch in cases.items():
    data = (dir / f"{name}.ttf").read_bytes()
    font = TTFont(BytesIO(data), checkChecksums=2)
    for tag in font.keys():
        font[tag]
    assert "fvar" not in font and "gvar" not in font
    assert font["maxp"].numGlyphs == 796 and font["head"].unitsPerEm == 2000
    for g in font.getGlyphOrder():
        font["glyf"][g].expand(font["glyf"])
    # Recompile through fontTools and compare what it derives with what was written.
    before = {t: dict(vars(font[t])) for t in ("maxp", "hhea", "head")}
    out = BytesIO()
    font.save(out)
    for t, old in before.items():
        for k, v in old.items():
            new = getattr(font[t], k)
            if k in ("checkSumAdjustment", "modified", "maxSizeOfInstructions", "indexToLocFormat", "numberOfHMetrics") or v == new:
                continue
            problems.append((name, t, k, v, new))
    assert "uniF8FF" not in font.getGlyphOrder() and 0xF8FF not in font.getBestCmap()
    drawn = font.getGlyphSet()
    for g in font.getGlyphOrder():
        form = ink(drawn, g)
        if form.is_empty:
            continue
        for logo in logos:
            alike = unit(form).intersection(logo).area / unit(form).union(logo).area
            if alike > 0.86:
                problems.append((name, "looks like the GitHub logo", g, round(alike, 3)))
    web = TTFont(dir / f"{name}.woff2")
    assert web["glyf"]["R"].getCoordinates(web["glyf"])[0] == font["glyf"]["R"].getCoordinates(font["glyf"])[0]
    s = defaults | {k: v for k, v in patch.items() if k in defaults}
    axes = dict(wght=s["weight"], wdth=s["width"], opsz=s["optical"], ital=max(0, s["slant"]) / 12)
    mine, upem = hb_font(data)
    if name in ("plain", "light", "heavy", "kern50"):
        theirs, base = hb_font(SOURCE, axes)
        k = upem / base
        # The source tightens all text at large optical sizes. Here that is the Spacing control's job.
        track = shape(theirs, "o")[0][1] - shape(theirs, "o", {"kern": False})[0][1]
        for w in words:
            # Below optical size 20 the source swaps in another a by itself. Here that is a choice.
            if name == "light" and "a" in w:
                continue
            a = shape(mine, w)
            b = shape(theirs, w, {"liga": False})
            loose = shape(theirs, w, {"liga": False, "kern": False})
            half = patch.get("kerning", 100) / 100
            for (g, adv, *_), (h, want, *_), (_, bare, *_) in zip(a, b, loose, strict=True):
                goal = (bare + (want - bare - track) * half) * k
                # The source spaces some accented letters wider than the plain ones. Here they match.
                if font.getGlyphName(g) == "Odieresis":
                    goal += (shape(theirs, "O", {"kern": False})[0][1] - shape(theirs, "Ö", {"kern": False})[0][1]) * k
                # Letters that touch in the heavy source get some room.
                room = 80 if name == "heavy" else 3.1
                if font.getGlyphName(g) != origin.getGlyphName(h) or not goal - 3.1 < adv < goal + room:
                    problems.append((name, w, font.getGlyphName(g), adv, goal))
        if name != "kern50":
            place = {t: v for t, v in axes.items()}
            old, new = TTFont(BytesIO(SOURCE)).getGlyphSet(location=place), font.getGlyphSet()
            for ch in "HOnoagesRQ&8é½“":
                g = font.getBestCmap()[ord(ch)]
                p, q = ink(old, g), ink(new, g)
                off = scale(p, k, k, origin=(0, 0)).symmetric_difference(q).area / q.area
                if off > 0.012:
                    problems.append((name, "ink", g, round(off, 4)))
    if name == "mono":
        widths = {adv for _, adv, *_ in shape(mine, "iIlWm.0@½é“—")}
        if len(widths) != 1 or not font["post"].isFixedPitch:
            problems.append((name, widths))
    # Combining accents land on letters that have no accented form of their own.
    boxes = font["glyf"]
    for text, above in (("x\u0301", True), ("m\u0302", True), ("x\u0323", False)):
        base, mark = shape(mine, text)
        b, m = (boxes[font.getGlyphName(i[0])] for i in (base, mark))
        x, y = mark[2] + base[1], mark[3]
        middle = x + (m.xMin + m.xMax) / 2
        if not b.xMin - 40 < middle < b.xMax + 120:
            problems.append((name, "accent beside the letter", ascii(text), middle, b.xMin, b.xMax))
        if (m.yMin + y < b.yMax - 40) if above else (m.yMax + y > 10):
            problems.append((name, "accent in the letter", ascii(text), y))
    # The editor, SVG files and the font space the same text alike.
    for w, widths in json.loads((dir / f"{name}.json").read_text()).items():
        for (_, adv, _, _), want in zip(shape(mine, w), widths, strict=True):
            if abs(adv - want) > 7:
                problems.append((name, "editor and font differ", w, adv, want))
    print(name, len(data), "bytes", len(font["GPOS"].table.LookupList.Lookup), "lookups", len((dir / f"{name}.woff2").read_bytes()), "as WOFF2")
for name in moving:
    data = (dir / f"{name}.variable.ttf").read_bytes()
    font = TTFont(BytesIO(data), checkChecksums=2)
    for tag in font.keys():
        font[tag]
    axis = font["fvar"].axes[0]
    assert (axis.axisTag, axis.minValue, axis.defaultValue, axis.maxValue) == ("wght", 200, 400, 900)
    assert font["maxp"].numGlyphs == 796 and len(font["gvar"].variations) == 796
    worst = [0, 0]
    for weight in weights:
        still = (dir / f"{name}.{weight}.ttf").read_bytes()
        (a, _), (b, _) = hb_font(data, {"wght": weight}), hb_font(still)
        for w in words:
            for (g, x, *_), (h, y, *_) in zip(shape(a, w), shape(b, w), strict=True):
                worst[0] = max(worst[0], abs(x - y))
                if g != h or abs(x - y) > 8:
                    problems.append((name, "variable width", weight, w, font.getGlyphName(g), x, y))
        move, stay = font.getGlyphSet(location={"wght": weight}), TTFont(BytesIO(still)).getGlyphSet()
        for g in [font.getBestCmap()[ord(ch)] for ch in "HOnoagesRQ&8éßkWð€"] + ["a.ss05", "g.ss06"]:
            p, q = ink(move, g), ink(stay, g)
            off = p.symmetric_difference(q).area / q.area
            worst[1] = max(worst[1], off)
            if off > 0.02:
                problems.append((name, "variable letter", weight, g, round(off, 4)))
    print(name, len(data), "bytes as a variable font, widths within", worst[0], "units, ink within", f"{worst[1]:.2%}")
for path in sorted([*dir.glob("*.ttf"), *dir.glob("*.woff2")]):
    judged = ots.sanitize(str(path), capture_output=True)
    said = (judged.stdout + judged.stderr).decode().strip()
    if judged.returncode or said != "File sanitized successfully!":
        problems.append((path.name, "browsers may refuse it", said[:200]))
for p in problems[:30]:
    print("PROBLEM", *p)
assert not problems, f"{len(problems)} problems"
print("ok")
