# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.69.1"]
# ///
"""Pack the pinned Mona Sans masters into engine/masters.bin.

Run with uv run engine/extract.py. The browser and Node read the packed file.
All drawing happens in outline.js, this script only reads. The payload is a
gzip stream holding a little-endian uint32 header length, a JSON header and
one int16 array. Offsets in the header are int16 indices.
"""

import gzip
import json
from array import array
from pathlib import Path

from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables as ot
from fontTools.ttLib.tables.TupleVariation import TupleVariation

ROOT = Path(__file__).resolve().parent
font = TTFont(ROOT / "Source.ttf", recalcTimestamp=False)
font.ensureDecompiled(recurse=True)
glyf, hmtx, gvar = font["glyf"], font["hmtx"], font["gvar"]
order = font.getGlyphOrder()
gid = font.getGlyphID
tags = [a.axisTag for a in font["fvar"].axes]
data = array("h")
regions, lookup = [], {}

# The source draws the GitHub logo for missing characters and for U+F8FF. Fonts made
# here show an empty box instead, and the glyph for U+F8FF does not exist in them.
LOGO = "uniF8FF"
order = [name for name in order if name != LOGO]
del glyf[LOGO], hmtx.metrics[LOGO], gvar.variations[LOGO]
font.setGlyphOrder(order)


def box(width, stroke):
    right, top = 70 + width, 729
    inner = [70 + stroke, stroke, right - stroke, top - stroke]
    return [(70, 0), (70, top), (right, top), (right, 0)] + [
        (inner[i], inner[j]) for i, j in ((0, 1), (2, 1), (2, 3), (0, 3))
    ]


light = box(460, 34)
pen = TTGlyphPen(None)
for ring in (light[:4], light[4:]):
    pen.moveTo(ring[0])
    for point in ring[1:]:
        pen.lineTo(point)
    pen.closePath()
missing = pen.glyph()
missing.recalcBounds(glyf)
glyf[".notdef"], hmtx[".notdef"] = missing, (600, 70)
gvar.variations[".notdef"] = [
    TupleVariation(
        {axis: (min(peak, 0), peak, max(peak, 0))},
        [(x - x0, y - y0) for (x, y), (x0, y0) in zip(box(width, stroke), light)]
        + [(0, 0), (width - 460, 0), (0, 0), (0, 0)],
    )
    for axis, peak, width, stroke in (
        ("wght", 1.0, 520, 104),
        ("wdth", -1.0, 340, 34),
        ("wdth", 1.0, 560, 34),
    )
]
characters = {cp: name for cp, name in font.getBestCmap().items() if name != LOGO}


def region(axes):
    key = tuple(
        (tags.index(t), *(round(v, 5) for v in axes[t])) for t in tags if t in axes and axes[t][1]
    )
    if key not in lookup:
        lookup[key] = len(regions)
        regions.append(key)
    return lookup[key]


# Attachment points travel with the outline so accents follow every edit.
gdef = font["GDEF"].table
store = gdef.VarStore
store_regions = [
    region(
        {
            t: (a.StartCoord, a.PeakCoord, a.EndCoord)
            for t, a in zip(tags, r.VarRegionAxis)
        }
    )
    for r in store.VarRegionList.Region
]


def deltas(device):
    if not device or device.DeltaFormat != 0x8000:
        return {}
    block = store.VarData[device.StartSize]
    row = block.Item[device.EndSize]
    return {store_regions[r]: v for r, v in zip(block.VarRegionIndex, row) if v}


def anchor(a):
    return (
        a.XCoordinate,
        a.YCoordinate,
        deltas(getattr(a, "XDeviceTable", None)),
        deltas(getattr(a, "YDeviceTable", None)),
    )


gpos = font["GPOS"].table
bases, marks = {}, {}
classes = 0
for lk in gpos.LookupList.Lookup:
    for st in lk.SubTable:
        st = getattr(st, "ExtSubTable", st)
        if not isinstance(st, ot.MarkBasePos):
            continue
        for name, rec in zip(st.MarkCoverage.glyphs, st.MarkArray.MarkRecord):
            marks.setdefault(name, []).append((classes + rec.Class, anchor(rec.MarkAnchor)))
        for name, rec in zip(st.BaseCoverage.glyphs, st.BaseArray.BaseRecord):
            if glyf[name].isComposite():
                continue
            for c, a in enumerate(rec.BaseAnchor):
                if a:
                    bases.setdefault(name, []).append((classes + c, anchor(a)))
        classes += st.ClassCount

# In some cuts the crossbars inside a ligature stop short of what follows. Here they overlap, so no seam
# shows. The points at their ends, and how much longer they get.
SEAMS = {
    name: {15: 36, 16: 36, 35: 36, 36: 36, 41: 8, 42: 8} for name in ("f_f_i.liga", "f_f_i.liga.ss01")
} | {name: {21: 10, 22: 10} for name in ("fi", "fi.ss01", "fl.ss03")}

# The dot of these ligatures is smaller than the one of i. They take the dot of another ligature, which is
# the one of i, and keep its place above the stem. First the point where the dot starts and the corner at
# the top right of the stem, then the same two points of the other ligature.
DOTS = {
    "t_i.liga": ("fi", 22, 10, 28, 25),
    "t_i.liga.ss01": ("fi.ss01", 22, 10, 28, 25),
}


def layers_of(name, pts, adv, hooks=()):
    """How a drawing changes: for every region of the design space the way of each point and of the advance."""
    g = glyf[name]
    ends = [] if g.isComposite() else getattr(g, "endPtsOfContours", [])
    layers = {}
    for v in gvar.variations.get(name, []):
        if g.isComposite():
            v.coordinates = [c or (0, 0) for c in v.coordinates]
        else:
            v.calcInferredDeltas(pts + [(0, 0), (adv, 0), (0, 0), (0, 0)], ends)
        v.roundDeltas()
        c = v.coordinates
        left = c[-4][0]
        layer = layers.setdefault(region(v.axes), [[0, 0] for _ in range(len(pts) + len(hooks))] + [0])
        for i, (x, y) in enumerate(c[:-4]):
            layer[i][0] += x - left
            layer[i][1] += y
        layer[-1] += c[-3][0] - left
    return layers


def borrow(name, pts, layers):
    """Replace the dot of a ligature."""
    other, dot, corner, its_dot, its_corner = DOTS[name]
    its_pts = list(glyf[other].coordinates)
    its = layers_of(other, its_pts, hmtx[other][0])
    n = len(its_pts) - its_dot
    assert len(pts) - dot == n and list(glyf[name].flags[dot:]) == list(glyf[other].flags[its_dot:]), name
    for i in range(n):
        x, y = its_pts[its_dot + i]
        pts[dot + i] = (x - its_pts[its_corner][0] + pts[corner][0], y)
    still = [[0, 0] for _ in its_pts] + [0]
    for r in {**layers, **its}:
        layer = layers.setdefault(r, [[0, 0] for _ in pts] + [0])
        from_ = its.get(r, still)
        for i in range(n):
            x, y = from_[its_dot + i]
            layer[dot + i] = [x - from_[its_corner][0] + layer[corner][0], y]


# A glyph record: kind, advance, then the drawing followed by its deltas.
index = []
for name in order:
    index.append(len(data))
    g = glyf[name]
    adv, lsb = hmtx[name]
    assert g.isComposite() or not g.numberOfContours or lsb == g.xMin, name
    hooks = [(0, *h) for h in bases.get(name, [])] + [(1, *h) for h in marks.get(name, [])]
    if g.isComposite():
        parts = g.components
        pts = [(c.x, c.y) for c in parts]
        data.extend([2, adv, len(parts)])
        for c in parts:
            t = getattr(c, "transform", ((1, 0), (0, 1)))
            data.extend([gid(c.glyphName), *(round(v * 16384 / 2) for row in t for v in row)])
    elif g.numberOfContours:
        pts = list(g.coordinates)
        data.extend([1, adv, len(pts), len(g.endPtsOfContours), *g.endPtsOfContours])
        data.extend(f & 1 for f in g.flags)
    else:
        pts = []
        data.extend([0, adv])
    layers = layers_of(name, pts, adv, hooks)
    if name in DOTS:
        borrow(name, pts, layers)
    longer = SEAMS.get(name, {})
    assert all(pts[i][0] == pts[i + 1][0] for i in [*longer][::2]), name
    for i, (x, y) in enumerate(pts):
        data.extend([x + longer.get(i, 0), y])
    data.append(len(hooks))
    for kind, cls, (x, y, *_) in hooks:
        data.extend([kind, cls, x, y])
    for i, (_, _, (_, _, dx, dy)) in enumerate(hooks):
        for axis, table in enumerate((dx, dy)):
            for r, v in table.items():
                layer = layers.setdefault(r, [[0, 0] for _ in range(len(pts) + len(hooks))] + [0])
                layer[len(pts) + i][axis] += v
    layers = {r: l for r, l in layers.items() if l[-1] or any(a or b for a, b in l[:-1])}
    data.append(len(layers))
    for r, layer in layers.items():
        data.extend([r, layer[-1]])
        for x, y in layer[:-1]:
            data.extend([x, y])

# Kerning keeps the source class structure. Values become rows of a table.
rows, row_ids, kern = [], {}, []


def value(v):
    if not v:
        return 0
    row = (getattr(v, "XAdvance", 0) or 0, tuple(sorted(deltas(getattr(v, "XAdvDevice", None)).items())))
    if row == (0, ()):
        return 0
    if row not in row_ids:
        row_ids[row] = len(rows) + 1
        rows.append(row)
    return row_ids[row]


for lk in gpos.LookupList.Lookup[:3]:
    subs = []
    for st in lk.SubTable:
        st = getattr(st, "ExtSubTable", st)
        first = st.Coverage.glyphs
        if st.Format == 1:
            pairs = [
                [gid(a), [[gid(p.SecondGlyph), value(p.Value1)] for p in s.PairValueRecord]]
                for a, s in zip(first, st.PairSet)
            ]
            subs.append(dict(pairs=sorted(pairs)))
        else:
            c1, c2 = st.ClassDef1.classDefs, st.ClassDef2.classDefs
            left = [[] for _ in range(st.Class1Count)]
            right = [[] for _ in range(st.Class2Count)]
            for g in first:
                left[c1.get(g, 0)].append(gid(g))
            for g, c in c2.items():
                right[c].append(gid(g))
            subs.append(
                dict(
                    left=left,
                    right=right,
                    grid=[value(c.Value1) for r in st.Class1Record for c in r.Class2Record],
                )
            )
    kern.append(subs)
kern_at = len(data)
used = sorted({r for _, d in rows for r, _ in d})
for base, d in rows:
    d = dict(d)
    data.extend([base, *(d.get(r, 0) for r in used)])

# Discretionary substitutions stay available in exported fonts. Automatic optical swaps do not, the
# editor owns those decisions. Ligatures depend on the design, so their lookup is empty here and gets
# its rules when a font is written.
gsub = font["GSUB"].table
gsub.FeatureVariations = None
gsub.Version = 0x00010000
features = {}
for rec in gsub.FeatureList.FeatureRecord:
    if rec.FeatureTag.startswith("ss") or rec.FeatureTag == "tnum":
        features[rec.FeatureTag] = {
            gid(k): gid(v)
            for i in rec.Feature.LookupListIndex
            for sub in gsub.LookupList.Lookup[i].SubTable
            for k, v in sub.mapping.items()
        }
    if rec.FeatureTag in ("aalt", "rlig"):
        rec.Feature.LookupListIndex = []
        rec.Feature.LookupCount = 0
    if rec.FeatureTag == "liga":
        (joins,) = rec.Feature.LookupListIndex
hole = ot.LigatureSubst()
hole.ligatures = {}
link = ot.ExtensionSubst()
link.Format, link.ExtensionLookupType, link.ExtSubTable = 1, 4, hole
lookup = gsub.LookupList.Lookup[joins]
lookup.LookupType, lookup.LookupFlag, lookup.SubTable, lookup.SubTableCount = 7, 0, [link], 1


def add_ligatures(tag, sets):
    """A feature of our own, for every script and language."""

    def ligature(glyph, rest):
        lig = ot.Ligature()
        lig.LigGlyph, lig.Component, lig.CompCount = glyph, rest, len(rest) + 1
        return lig

    rules, lookup, rec = ot.LigatureSubst(), ot.Lookup(), ot.FeatureRecord()
    rules.ligatures = {first: [ligature(*l) for l in ligs] for first, ligs in sets.items()}
    lookup.LookupType, lookup.LookupFlag, lookup.SubTable, lookup.SubTableCount = 4, 0, [rules], 1
    lookups, records = gsub.LookupList, gsub.FeatureList.FeatureRecord
    lookups.Lookup.append(lookup)
    lookups.LookupCount = len(lookups.Lookup)
    rec.FeatureTag, rec.Feature = tag, ot.Feature()
    rec.Feature.FeatureParams = None
    rec.Feature.LookupListIndex, rec.Feature.LookupCount = [lookups.LookupCount - 1], 1
    # Features are sorted by their tag, and languages count them.
    at = next(i for i, r in enumerate(records) if r.FeatureTag > tag)
    records.insert(at, rec)
    gsub.FeatureList.FeatureCount = len(records)
    for script in gsub.ScriptList.ScriptRecord:
        languages = [script.Script.DefaultLangSys, *(r.LangSys for r in script.Script.LangSysRecord)]
        for language in languages:
            index = [i + (i >= at) for i in language.FeatureIndex]
            language.FeatureIndex = sorted([*index, at])
            language.FeatureCount = len(language.FeatureIndex)


# Arrows as people type them. Apps keep this feature off until somebody asks for it.
add_ligatures(
    "dlig",
    {
        "less": [("arrowboth", ["hyphen", "greater"]), ("arrowleft", ["hyphen"])],
        "hyphen": [("arrowright", ["greater"])],
    },
)
# Version 1.2 is the one that keeps the sets of accents, which some substitutions look for.
gdef.VarStore = None
gdef.Version = 0x00010002
blobs = {}
for tag in ("GSUB", "GDEF"):
    raw = font[tag].compile(font)
    blobs[tag] = [len(data), len(raw)]
    data.frombytes(raw + b"\0" * (len(raw) % 2))

os2 = font["OS/2"]
header = dict(
    glyphs=order,
    axes=[
        [a.axisTag, a.minValue, a.defaultValue, a.maxValue, sorted(font["avar"].segments[a.axisTag].items())]
        for a in font["fvar"].axes
    ],
    regions=regions,
    index=index,
    cmap={cp: gid(n) for cp, n in sorted(characters.items())},
    features=features,
    joins=joins,
    kern=dict(lookups=kern, at=kern_at, regions=used, rows=len(rows)),
    marks=classes,
    blobs=blobs,
    os2=dict(
        ranges=[getattr(os2, f"ulUnicodeRange{i}") for i in range(1, 5)],
        pages=[os2.ulCodePageRange1, os2.ulCodePageRange2],
        panose=[getattr(os2.panose, k) for k in ("bFamilyType", "bSerifStyle", "bWeight", "bProportion", "bContrast", "bStrokeVariation", "bArmStyle", "bLetterForm", "bMidline", "bXHeight")],
    ),
)
text = json.dumps(header, separators=(",", ":")).encode()
text += b" " * (-len(text) % 2)
raw = len(text).to_bytes(4, "little") + text + data.tobytes()
(ROOT / "masters.bin").write_bytes(gzip.compress(raw, 9, mtime=0))
print(len(raw), (ROOT / "masters.bin").stat().st_size, "regions", len(regions), "kern rows", len(rows), "text", len(text))
