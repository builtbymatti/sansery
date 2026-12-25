# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools==4.69.1", "skia-pathops==0.9.2", "uharfbuzz==0.57.0"]
# ///
"""Read the letters of every source typeface at the same stroke weights.

engine/skeletons.mjs runs this script and matches the result. Each source is
an open typeface from the Google Fonts repository, pinned by commit and
checksum. Downloads stay in the folder of the first argument. The second one
is the JSON file to write.
"""

import hashlib
import json
import sys
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import pathops
import uharfbuzz as hb
from fontTools.pens.basePen import decomposeQuadraticSegment
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent
COMMIT = "ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9"
RAW = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/ofl/"

# Where a source draws a letter of ours, when it is not the plain one: `a` has one storey, `a.ss05`
# two. A `q` without its tail is an `a` with one storey. None means that the source has nothing.
SOURCES = {
    "base": dict(at=dict(wdth=100, opsz=50)),
    "geometric": dict(
        file="jost/Jost[wght].ttf",
        sha="6343b70971000b04c5d401c96ae08ce371086135e999d5e1e1413039c0213076",
        alt={"a": "a.alt", "a.ss05": "a"},
    ),
    "deco": dict(
        file="josefinsans/JosefinSans[wght].ttf",
        sha="9255abdb5f393bc51e101abbd07a716a977fd3e15472b1b84b260f426a342bfd",
        alt={"a.ss05": None},
    ),
    "classic": dict(
        file="ysabeauoffice/YsabeauOffice[wght].ttf",
        sha="0f305c8451c1566f0ae62dca9921831fa59f09f6468b012fd6c9161362b5d360",
        alt={
            "a": "a.ss01",
            "a.ss05": "a",
            "g": "g.ss01",
            "g.ss06": "g",
            "l.ss03": "l.ss01",
            "R": "R.short",
            "f": "f.short",
        },
    ),
    "humanist": dict(
        file="commissioner/Commissioner[FLAR,VOLM,slnt,wght].ttf",
        sha="866b403dd8ab4168858e1e8fca6485eea5c3ea7b99f7342039d083f28d561912",
        alt={"a": "q", "a.ss05": "a", "g": None, "g.ss06": "g", "G": "G.ss01"},
    ),
    "soft": dict(
        file="afacadflux/AfacadFlux[slnt,wght].ttf",
        sha="28aa3569ad95f7f7b363890085ad231aad280b3f7f73d37bf6d80285189ea636",
        alt={"a.ss05": "a.ss02", "l.ss03": "l.ss03"},
    ),
    "gothic": dict(
        file="publicsans/PublicSans[wght].ttf",
        sha="d75a7dc1a27eb9e336d5b33f55489d2ecb5621bf694d5c43b2415bce2ca830a8",
        alt={"a": "q", "a.ss05": "a", "g": "g.ss01", "g.ss06": "g", "l": "l.ss01", "l.ss03": "l"},
    ),
    "grotesque": dict(
        file="epilogue/Epilogue[wght].ttf",
        sha="012f651b45f47c10c7714cb7e3f2f7d9ccb7f235a2cc72c6b273ddc735705c67",
        alt={
            "a": "a.ss01",
            "a.ss05": "a",
            "g": "g.ss01",
            "g.ss06": "g",
            "l.ss03": "l.ss01",
            "I.ss02": "I.ss01",
        },
    ),
    "quirky": dict(
        file="bricolagegrotesque/BricolageGrotesque[opsz,wdth,wght].ttf",
        sha="413e7357809ddd12fd80a96a8a396de0e401638d4acd3cb3e37532f0472ac682",
        at=dict(opsz=20, wdth=100),
        alt={"a": "q", "a.ss05": "a", "g": None, "g.ss06": "g"},
    ),
    "highway": dict(
        file="overpass/Overpass[wght].ttf",
        sha="970717df17a7f9911dee45f60695d05bfa9d745fa0a11fc5c348371fa21f0073",
        alt={"a": "q", "a.ss05": "a"},
    ),
    "square": dict(
        file="saira/Saira[wdth,wght].ttf",
        sha="9d050fc5a01c85f74c4257c207d50b55d1e40c37308c642f974a2c5003231dde",
        at=dict(wdth=100),
        alt={"a": "q", "a.ss05": "a", "G.ss07": "G.ss01"},
    ),
    "poster": dict(
        file="bigshoulders/BigShoulders[opsz,wght].ttf",
        sha="4b4b24aa6f799aa73cdcd5b6fa840cbcbbb38b81fa9fa82c25126a4530c1ba44",
        at=dict(opsz=72),
        alt={"a": "q", "a.ss05": "a", "g": "g.ss01", "g.ss06": "g"},
    ),
    "wide": dict(
        file="tiktoksans/TikTokSans[opsz,slnt,wdth,wght].ttf",
        sha="0e7f0a3e924c9a86478fc6fc2946de2e4ab8fc704ed72ee40434ade94bb9b0c6",
        at=dict(wdth=150, opsz=36),
        alt={"a": "q", "a.ss05": "a", "l.ss03": "l.cv02", "I.ss02": "I.cv01"},
    ),
}
UPPER = (
    "A AE B C D E Eng F G H I J K L Lcaron M N O OE P Q R S T Tbar Thorn U V W X Y Z uni1E9E "
    "I.ss02 G.ss07 Q.ss09 J.ss10"
).split()
LOWER = (
    "a ae b c d dcaron dotlessi e eng eth f g germandbls h k l lcaron m n o oe p q r s t tcaron "
    "thorn u uni0237 v w x y z a.ss05 g.ss06 l.ss03"
).split()
FIGURES = "zero one two three four five six seven eight nine".split()
SIGNS = (
    "ampersand question at dollar Euro sterling yen cent percent section parenleft parenright "
    "braceleft braceright asterisk numbersign"
).split()
# Signs that only take part in kerning.
NEAR = {
    "period": ".", "comma": ",", "colon": ":", "semicolon": ";", "hyphen": "-", "endash": "–",
    "emdash": "—", "quoteleft": "‘", "quoteright": "’", "quotedblleft": "“", "quotedblright": "”",
    "quotesinglbase": "‚", "quotedblbase": "„", "quotesingle": "'", "quotedbl": '"',
    "guilsinglleft": "‹", "guilsinglright": "›", "guillemotleft": "«", "guillemotright": "»",
    "parenleft": "(", "parenright": ")", "bracketleft": "[", "bracketright": "]", "braceleft": "{",
    "braceright": "}", "slash": "/", "backslash": "\\", "exclam": "!", "question": "?",
    "asterisk": "*", "ampersand": "&", "at": "@", "bullet": "•", "periodcentered": "·",
    "trademark": "™", "registered": "®", "degree": "°",
}  # fmt: skip
# Stems of small letters and of capitals with a cap height of 729, light, regular and black.
LEVELS = [(37, 38), (89, 93), (190, 201)]
CAP = 729


def fetch(source, folder):
    if "file" not in source:
        return ROOT / "Source.ttf"
    path = Path(folder) / source["sha"][:12] / "font.ttf"
    if not path.exists():
        url = RAW + urllib.request.quote(source["file"])
        data = urllib.request.urlopen(url, timeout=60).read()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    if hashlib.sha256(path.read_bytes()).hexdigest() != source["sha"]:
        raise SystemExit(f"{path} is not the pinned version of {source['file']}")
    return path


def flat(glyphs, name):
    """Contours as polygons, for measuring."""
    pen = DecomposingRecordingPen(glyphs)
    glyphs[name].draw(pen)
    contours, ring = [], None
    for op, args in pen.value:
        if op == "moveTo":
            ring = [args[0]]
            contours.append(ring)
        elif op == "lineTo":
            ring.append(args[0])
        elif op == "qCurveTo":
            if args[-1] is None:
                off = list(args[:-1])
                start = ((off[-1][0] + off[0][0]) / 2, (off[-1][1] + off[0][1]) / 2)
                ring = [start]
                contours.append(ring)
                args = (*off, start)
            for q, e in decomposeQuadraticSegment(args):
                p = ring[-1]
                for i in range(1, 9):
                    t = i / 8
                    u = 1 - t
                    ring.append(
                        tuple(u * u * p[k] + 2 * u * t * q[k] + t * t * e[k] for k in (0, 1))
                    )
    return contours


def first(contours, at, axis):
    """Thickness of the first stroke on a line across the letter."""
    hits, other = [], 1 - axis
    for ring in contours:
        for p, q in zip(ring, ring[1:] + ring[:1]):
            if (p[axis] > at) != (q[axis] > at):
                share = (at - p[axis]) / (q[axis] - p[axis])
                hits.append((p[other] + share * (q[other] - p[other]), 1 if q[axis] > p[axis] else -1))
    winding, start = 0, None
    for x, way in sorted(hits):
        if not winding:
            start = x
        winding += way
        if not winding:
            return x - start
    return 0


def pieces(path, k):
    """Lines as four numbers, curves as six."""
    contours, ring = [], None
    last = start = None
    for verb, points in path.segments:
        if verb == "moveTo":
            ring = []
            contours.append(ring)
            last = start = points[0]
        elif verb == "lineTo":
            if points[0] != last:
                ring.append([*last, *points[0]])
                last = points[0]
        elif verb == "qCurveTo":
            off = list(points[:-1])
            if points[-1] is None:
                start = last = ((off[-1][0] + off[0][0]) / 2, (off[-1][1] + off[0][1]) / 2)
                ring = []
                contours.append(ring)
                points = (*off, last)
            for i, q in enumerate(off):
                e = (
                    points[-1]
                    if i == len(off) - 1
                    else ((q[0] + off[i + 1][0]) / 2, (q[1] + off[i + 1][1]) / 2)
                )
                ring.append([*last, *q, *e])
                last = e
        elif verb in ("closePath", "endPath") and last != start:
            ring.append([*last, *start])
    return [[[round(v * k, 3) for v in s] for s in ring] for ring in contours if ring]


def united(glyphs, name, k):
    path = pathops.Path()
    glyphs[name].draw(path.getPen(glyphSet=glyphs))
    path.simplify(fix_winding=True, keep_starting_points=True)
    return pieces(path, k)


def cropped(contours):
    """An a with one storey is a q whose stem stops at the baseline."""
    path = pathops.Path()
    pen = path.getPen()
    for ring in contours:
        pen.moveTo(ring[0][:2])
        for s in ring:
            pen.qCurveTo(s[2:4], s[4:]) if len(s) == 6 else pen.lineTo(s[2:])
        pen.closePath()
    left = min(s[0] for ring in contours for s in ring if s[1] < -100) - 0.6
    below = pathops.Path()
    pen = below.getPen()
    pen.moveTo((left, -900))
    for corner in ((left + 900, -900), (left + 900, 0), (left, 0)):
        pen.lineTo(corner)
    pen.closePath()
    return pieces(pathops.op(path, below, pathops.PathOp.DIFFERENCE, fix_winding=True), 1)


def read(job):
    key, source, path = job
    font = TTFont(path)
    cmap, order = font.getBestCmap(), set(font.getGlyphOrder())
    names = {}
    for cp, name in TTFont(ROOT / "Source.ttf", lazy=True).getBestCmap().items():
        names.setdefault(name, cp)
    names.update({"germandbls": 0xDF, "uni1E9E": 0x1E9E})
    alt, at = source.get("alt", {}), source.get("at", {})
    axis = next(a for a in font["fvar"].axes if a.axisTag == "wght")
    kept = {}

    def look(weight):
        if weight in kept:
            return kept[weight]
        glyphs = font.getGlyphSet(location={**at, "wght": weight})
        shape = lambda c: flat(glyphs, cmap[ord(c)])
        top = lambda c: max(y for ring in shape(c) for _, y in ring)
        k = CAP / top("H")

        def hair(c):
            xs = [x for ring in shape(c) for x, _ in ring]
            return first(shape(c), (min(xs) + max(xs)) / 2, 0) * k

        kept[weight] = dict(
            k=k,
            stem=(first(shape("n"), top("x") * 0.4, 1) * k, first(shape("H"), top("H") * 0.3, 1) * k),
            hair=(hair("o"), hair("O")),
            xh=top("x") * k,
            asc=top("l") * k,
            desc=min(y for ring in shape("p") for _, y in ring) * k,
            fig=top("7") * k,
            en=glyphs[cmap[ord("n")]].width * k,
        )
        return kept[weight]

    def solve(stem, i):
        low, high = axis.minValue, axis.maxValue
        if stem <= look(low)["stem"][i]:
            return low
        if stem >= look(high)["stem"][i]:
            return high
        for _ in range(16):
            mid = (low + high) / 2
            if look(mid)["stem"][i] < stem:
                low = mid
            else:
                high = mid
        return (low + high) / 2

    def find(letter):
        if letter in alt:
            return alt[letter]
        if key == "base":
            return letter if letter in order else None
        return None if "." in letter else cmap.get(names.get(letter))

    levels = []
    for lower, upper in LEVELS:
        weights = solve(lower, 0), solve(upper, 1)
        letters = {}
        for group, i in ((LOWER, 0), (UPPER + FIGURES + SIGNS, 1)):
            glyphs, k = font.getGlyphSet(location={**at, "wght": weights[i]}), look(weights[i])["k"]
            for letter in group:
                name = find(letter)
                if not name or name not in order:
                    continue
                shape = united(glyphs, name, k)
                if letter == "a" and name[0] == "q":
                    shape = cropped(shape)
                letters[letter] = dict(adv=round(glyphs[name].width * k, 2), c=shape)
        a, b = look(weights[0]), look(weights[1])
        level = {n: round(a[n], 2) for n in ("xh", "asc", "desc", "en")}
        level["fig"] = round(b["fig"], 2)
        for n in ("stem", "hair"):
            level[n] = [round(a[n][0], 2), round(b[n][1], 2)]
        levels.append(dict(level, weights=weights, letters=letters))
    return key, levels, kerning(path, cmap, names, at, [l["weights"] for l in levels])


def kerning(path, cmap, names, at, weights):
    """What the source takes away or adds between two letters, as a shaping engine sees it."""
    chars = {n: chr(names[n]) for n in UPPER + LOWER + FIGURES if "." not in n} | NEAR
    chars = {n: c for n, c in chars.items() if ord(c) in cmap}
    features = "liga calt clig dlig ccmp locl rlig rclt cpsp case".split()
    features = {"kern": True, **{f: False for f in features}}
    font, levels = hb.Font(hb.Face(hb.Blob.from_file_path(str(path)))), []
    for pair in weights:
        found = {}
        for i, weight in enumerate(pair):
            font.set_variations({**at, "wght": weight})
            k = CAP / font.get_glyph_extents(font.get_nominal_glyph(ord("H"))).y_bearing
            for a, char in chars.items():
                if (a in LOWER or a in NEAR) != (i == 0):
                    continue
                own = font.get_glyph_h_advance(font.get_nominal_glyph(ord(char)))
                buffer = hb.Buffer()
                buffer.add_str("".join(char + c + " " for c in chars.values()))
                buffer.guess_segment_properties()
                buffer.cluster_level = hb.BufferClusterLevel.CHARACTERS
                hb.shape(font, buffer, features)
                at_glyph = buffer.glyph_positions
                if len(at_glyph) != 3 * len(chars):
                    raise SystemExit(f"{path} joins letters after {a}")
                for j, b in enumerate(chars):
                    value = (at_glyph[3 * j].x_advance - own) * k
                    if abs(value) >= 1.5:
                        found[a + " " + b] = round(value)
        levels.append(found)
    return levels


if __name__ == "__main__":
    folder, target = sys.argv[1:3]
    jobs = [(key, source, str(fetch(source, folder))) for key, source in SOURCES.items()]
    with ProcessPoolExecutor(min(8, len(jobs))) as pool:
        result = {key: dict(levels=levels, kern=kern) for key, levels, kern in pool.map(read, jobs)}
    Path(target).write_text(json.dumps(result))
