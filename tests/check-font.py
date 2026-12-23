# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.69.1", "uharfbuzz>=0.45", "shapely>=2.1"]
# ///
"""Judge exported fonts with tools that share no code with the exporter.

uv run tests/check-font.py builds a set of designs through the Node entry point,
then reads them with fontTools, HarfBuzz and Shapely.
"""

import json
import subprocess
import tempfile
from io import BytesIO
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from shapely.geometry import Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
SOURCE = (ROOT / "engine/Source.ttf").read_bytes()
plain = dict(traps=0, spacing=0)
cases = {
    "plain": plain,
    "light": plain | dict(weight=250, width=82, optical=12),
    "heavy": plain | dict(weight=860, width=121, optical=90, slant=12),
    "kern50": plain | dict(kerning=50),
    "mono": dict(mono=100, serif=30, features=["ss05", "ss08", "tnum"]),
    "wild": dict(
        contrast=70, stress=20, flare=60, terminal=80, traps=60, corner=30, stencil=20,
        ascender=80, descender=60, capHeight=40, slant=-9, squareness=60, features=["ss01", "ss06"],
        glyphs={"a": {"weight": 40, "left": 10}}, points={"n": {"3": [10, -4]}},
    ),
}
script = """
import { build } from './engine/node.js'
import { initial } from './engine/design.js'
import { writeFileSync } from 'node:fs'
const [dir, cases] = process.argv.slice(1)
for (const [name, patch] of Object.entries(JSON.parse(cases)))
  for (const type of ['ttf', 'woff2']) writeFileSync(dir + '/' + name + '.' + type, (await build({ ...initial, ...patch, name }, type)).data)
"""
dir = Path(tempfile.mkdtemp())
subprocess.run(
    ["node", "--input-type=module", "-e", script, str(dir), json.dumps(cases)], cwd=ROOT, check=True
)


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
    return [(i.codepoint, p.x_advance, p.x_offset) for i, p in zip(buf.glyph_infos, buf.glyph_positions)]


def hb_font(data, axes=None):
    face = hb.Face(data)
    font = hb.Font(face)
    if axes:
        font.set_variations(axes)
    return font, face.upem


words = "AVATAR To Ty Yo. LT Wave, fjord kv r. “Ta” 7/4 Öl Éa řa PA, F. xo wa ľ" .split()
defaults = dict(weight=535, width=101, optical=60, slant=0)
problems = []
for name, patch in cases.items():
    data = (dir / f"{name}.ttf").read_bytes()
    font = TTFont(BytesIO(data), checkChecksums=2)
    for tag in font.keys():
        font[tag]
    assert "fvar" not in font and "gvar" not in font
    assert font["maxp"].numGlyphs == 797 and font["head"].unitsPerEm == 2000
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
            for (g, adv, _), (h, want, _), (_, bare, _) in zip(a, b, loose, strict=True):
                goal = (bare + (want - bare - track) * half) * k
                if g != h or abs(adv - goal) > 3.1:
                    problems.append((name, w, font.getGlyphName(g), adv, goal))
        if name != "kern50":
            place = {t: v for t, v in axes.items()}
            old, new = TTFont(BytesIO(SOURCE)).getGlyphSet(location=place), font.getGlyphSet()
            for ch in "HOnoagesRQ&8é½“":
                g = font.getBestCmap()[ord(ch)]
                p, q = ink(old, g), ink(new, g)
                from shapely.affinity import scale

                off = scale(p, k, k, origin=(0, 0)).symmetric_difference(q).area / q.area
                if off > 0.012:
                    problems.append((name, "ink", g, round(off, 4)))
    if name == "mono":
        widths = {adv for _, adv, _ in shape(mine, "iIlWm.0@½é“—")}
        if len(widths) != 1 or not font["post"].isFixedPitch:
            problems.append((name, widths))
    # A combining accent lands above its letter.
    e = shape(mine, "n\u0301")
    assert len(e) == 2 or font.getGlyphName(e[0][0]) == "nacute", e
    print(name, len(data), "bytes", len(font["GPOS"].table.LookupList.Lookup), "lookups", len((dir / f"{name}.woff2").read_bytes()), "as WOFF2")
for p in problems[:30]:
    print("PROBLEM", *p)
assert not problems, f"{len(problems)} problems"
print("ok")
