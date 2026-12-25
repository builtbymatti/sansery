/**
 * Writes a finished design as a TrueType font. No shaping library or WebAssembly is involved, so the
 * editor can build a small font every frame. variable.js uses the same tables for a font with all weights.
 */
import { strFromU8, strToU8 } from 'fflate'
import { Bytes, EM, SCALE, pack } from './bytes.js'
import { charmap, joins } from './characters.js'
import { slug } from './design.js'
import { layoutTable } from './layout.js'
import { positions } from './positions.js'
import { sourcesOf } from './sources.js'

const ASCENT = 1090 * SCALE,
  DESCENT = 320 * SCALE
const STAMP = 3849379200 // Fixed, so the same design always gives the same file.

function cmapTable(map) {
  const runs = []
  for (const [cp, id] of [...map].sort((a, b) => a[0] - b[0])) {
    const last = runs[runs.length - 1]
    if (last && cp === last.end + 1 && id - cp === last.delta) last.end = cp
    else runs.push({ start: cp, end: cp, delta: id - cp })
  }
  runs.push({ start: 65535, end: 65535, delta: 1 })
  const n = runs.length,
    power = Math.floor(Math.log2(n)),
    length = 16 + n * 8
  const b = new Bytes(length + 20)
  b.u16(0, 2)
  b.u16(0, 3)
  b.u32(20)
  b.u16(3, 1)
  b.u32(20)
  b.u16(4, length, 0, n * 2, 2 << power, power, 2 * n - (2 << power))
  for (const r of runs) b.u16(r.end)
  b.u16(0)
  for (const r of runs) b.u16(r.start)
  for (const r of runs) b.u16(r.delta & 0xffff)
  for (const _ of runs) b.u16(0)
  return b.done()
}

/** The letters that a ligature stands for, as the rules of one lookup. */
function joinsTable(rules) {
  const firsts = [...new Set(rules.map(({ from }) => from[0]))].sort((a, b) => a - b),
    b = new Bytes(256)
  b.u16(1, 6 + firsts.length * 2, firsts.length, ...firsts.map(() => 0))
  b.u16(1, firsts.length, ...firsts)
  firsts.forEach((first, i) => {
    const own = rules.filter(({ from }) => from[0] === first),
      at = b.length
    b.view.setUint16(6 + i * 2, at)
    b.u16(own.length)
    let next = 2 + own.length * 2
    for (const { from } of own) {
      b.u16(next)
      next += 2 + from.length * 2
    }
    for (const { from, to } of own) b.u16(to, from.length, ...from.slice(1))
  })
  return b
}
/**
 * The rules of the source with the ligatures of this design. They sit in a lookup that the source has
 * ready for them, so they come after the marks and languages, and before the alternates.
 */
function rulesTable(m, rules) {
  const old = m.blob('GSUB'),
    b = new Bytes(old.length + 256)
  b.bytes(old)
  const { view } = b,
    list = view.getUint16(6)
  // Without ligatures, the feature is there and does nothing.
  if (!rules.length)
    for (let i = 0; i < view.getUint16(list); i++) {
      const at = list + 2 + i * 6
      if (strFromU8(old.subarray(at, at + 4)) === 'liga')
        view.setUint16(list + view.getUint16(at + 4) + 2, 0)
    }
  else {
    const lookups = view.getUint16(8),
      lookup = lookups + view.getUint16(lookups + 2 + m.joins * 2),
      far = lookup + view.getUint16(lookup + 6)
    b.pad(4)
    b.view.setUint32(far + 4, b.length - far)
    b.bytes(joinsTable(rules).done())
  }
  return b.done()
}

/**
 * Quadratic segments become points: on the curve or not, then x and y in units of the font. On-curve
 * points halfway between two handles are implied. `rings` is one contour, or the same contour in several
 * weights. Then every point gets an x and y for each, and it only goes if no weight needs it.
 */
export function toPoints(...rings) {
  const pts = [],
    size = 1 + rings.length * 2,
    round = (v) => Math.round(v * SCALE)
  rings[0].forEach((_, i) => {
    const all = rings.map((ring) => ring[i])
    pts.push([1, ...all.flatMap((s) => [round(s.x0), round(s.y0)])])
    if (all.some((s) => s.q)) pts.push([0, ...all.flatMap((s) => [round(s.x1), round(s.y1)])])
  })
  /** Whether something is true in every weight. `x` is where the place of a point starts in the list. */
  const always = (test) => {
    for (let x = 1; x < size; x += 2) if (!test(x, x + 1)) return false
    return true
  }
  // Rounding puts some points on the same spot. One of them is enough.
  const twice = (p, q) => (p[0] === q[0] || !p[0]) && always((x, y) => p[x] === q[x] && p[y] === q[y]),
    clean = []
  for (const p of pts) if (!clean.length || !twice(p, clean.at(-1))) clean.push(p)
  while (clean.length > 1 && twice(clean[0], clean.at(-1))) clean.shift()
  const kept = []
  clean.forEach((p, i) => {
    const a = kept.at(-1) ?? clean.at(-1),
      b = clean[i + 1] ?? kept[0]
    let idle = false
    if (p[0] && b && !a[0] && !b[0])
      idle = always(
        (x, y) => Math.abs(a[x] + b[x] - 2 * p[x]) <= 1 && Math.abs(a[y] + b[y] - 2 * p[y]) <= 1,
      )
    // Points in the middle of a straight line carry nothing.
    else if (p[0] && b && a[0] && b[0])
      idle = always(
        (x, y) =>
          (b[x] - a[x]) * (p[y] - a[y]) === (b[y] - a[y]) * (p[x] - a[x]) &&
          (p[x] - a[x]) * (p[x] - b[x]) <= 0 &&
          (p[y] - a[y]) * (p[y] - b[y]) <= 0,
      )
    if (!idle) kept.push(p)
  })
  return kept.length > 2 && kept.some((p) => p[0]) ? kept : kept.length > 3 ? kept : null
}
/** The box around contours in the first weight or, with `x`, in another one. */
export function box(contours, x = 1) {
  const b = [32767, 32767, -32768, -32768]
  for (const c of contours)
    for (const p of c) {
      if (p[x] < b[0]) b[0] = p[x]
      if (p[x + 1] < b[1]) b[1] = p[x + 1]
      if (p[x] > b[2]) b[2] = p[x]
      if (p[x + 1] > b[3]) b[3] = p[x + 1]
    }
  return contours.length ? b : [0, 0, 0, 0]
}
function simple(b, contours, box) {
  b.i16(contours.length, ...box)
  let last = -1
  for (const c of contours) b.u16((last += c.length))
  b.u16(0)
  const flags = [],
    xs = [],
    ys = []
  let px = 0,
    py = 0
  for (const c of contours)
    for (const [on, x, y] of c) {
      let f = on
      const dx = x - px,
        dy = y - py
      if (!dx) f |= 16
      else if (dx > -256 && dx < 256) {
        f |= 2 | (dx > 0 ? 16 : 0)
        xs.push(Math.abs(dx))
      } else xs.push((dx >> 8) & 255, dx & 255)
      if (!dy) f |= 32
      else if (dy > -256 && dy < 256) {
        f |= 4 | (dy > 0 ? 32 : 0)
        ys.push(Math.abs(dy))
      } else ys.push((dy >> 8) & 255, dy & 255)
      flags.push(f)
      px = x
      py = y
    }
  for (let i = 0; i < flags.length;) {
    let run = 1
    while (run < 256 && flags[i + run] === flags[i]) run++
    if (run > 2) b.u8(flags[i] | 8, run - 1)
    else for (let k = 0; k < run; k++) b.u8(flags[i])
    i += run
  }
  b.bytes(xs)
  b.bytes(ys)
}
function composite(b, parts, box) {
  b.i16(-1, ...box)
  parts.forEach(({ id, matrix: [xx, xy, yx, yy], x, y }, i) => {
    const plain = xx === 1 && yy === 1 && !xy && !yx
    const flags = 1 | 2 | (i < parts.length - 1 ? 32 : 0) | (plain ? 0 : 128) | (i ? 0 : 0x400)
    b.u16(flags, id)
    b.i16(x, y)
    if (!plain)
      b.i16(...[xx, xy, yx, yy].map((v) => Math.max(-32768, Math.min(32767, Math.round(v * 16384)))))
  })
}

const RIBBI = ['Regular', 'Bold', 'Italic', 'Bold Italic']
/** `more` adds names that only some fonts have, by their number. */
export function nameTable(d, style, more = {}) {
  const full = style === 'Regular' ? d.name : d.name + ' ' + style
  const plain = RIBBI.includes(style),
    italic = / ?Italic$/.test(style)
  const weight = style.replace(/ ?Italic$/, '')
  const recipe = JSON.stringify(d),
    credits = sourcesOf(d)
  const names = {
    0: credits.map((s) => s.copyright.replace(/\.$/, '') + '. ').join('') + 'Modified with Sansery.',
    1: plain ? d.name : d.name + ' ' + weight,
    2: plain ? style : italic ? 'Italic' : 'Regular',
    3: 'Sansery 2.0 ' + slug(d) + '-' + style.replace(/ /g, ''),
    4: full,
    5: 'Version 1.000',
    6: slug(d) + '-' + style.replace(/ /g, ''),
    8: 'Sansery',
    9: 'Derived from ' + credits.map((s) => s.name + ' by ' + s.by).join('; '),
    10:
      recipe.length < 4000
        ? 'Modified typeface. Design parameters ' + recipe
        : 'Modified typeface made with Sansery.',
    13: 'This Font Software is licensed under the SIL Open Font License, Version 1.1. See OFL.txt.',
    14: 'https://openfontlicense.org',
    16: d.name,
    17: style,
    ...more,
  }
  if (plain) {
    delete names[16]
    delete names[17]
  }
  const entries = Object.entries(names),
    b = new Bytes(4096)
  b.u16(0, entries.length, 6 + entries.length * 12)
  let at = 0
  for (const [id, s] of entries) {
    b.u16(3, 1, 0x409, +id, s.length * 2, at)
    at += s.length * 2
  }
  for (const [, s] of entries) for (let i = 0; i < s.length; i++) b.u16(s.charCodeAt(i))
  return b.done()
}

/** The width of a glyph in units of the font. Spaces have a control of their own. */
export function widthOf(name, glyph, d) {
  const extra = name === 'space' || name === 'uni00A0' ? d.wordSpace * (1 - d.mono / 100) : 0
  return Math.max(0, Math.round((glyph.advance + extra) * SCALE))
}

/**
 * The tables that every font has. `shapes` holds the glyphs in units of the font: their width, and either
 * points or the parts they are put together from. Glyphs can be missing in a `sketch`, the small font
 * for the preview. `reach` is the lowest and highest ink if other weights go further than this one.
 */
export function tablesOf(studio, d, shapes, { style = 'Regular', sketch = false, reach = [0, 0] } = {}) {
  const { m } = studio,
    total = m.glyphs.length,
    map = charmap(m, d.features)
  const glyf = new Bytes(sketch ? 16384 : 262144),
    loca = new Uint32Array(total + 1),
    metrics = new Bytes(total * 4),
    done = new Array(total)
  const all = [32767, 32767, -32768, -32768]
  let maxPoints = 0,
    maxContours = 0,
    maxAll = 0,
    maxAllContours = 0,
    maxParts = 0,
    depth = 0,
    widest = 0,
    widths = 0,
    counted = 0,
    minLeft = 32767,
    minRight = 32767,
    maxExtent = -32768
  // Points of a glyph after its parts are put in place.
  const resolve = (id) => {
    if (done[id]) return done[id]
    const shape = shapes[id]
    if (!shape.parts)
      return (done[id] = { contours: shape.contours, depth: 0, box: box(shape.contours) })
    const contours = []
    let level = 0
    for (const part of shape.parts) {
      const [a, b, c, e] = part.matrix,
        inner = resolve(part.id)
      level = Math.max(level, inner.depth + 1)
      for (const k of inner.contours)
        contours.push(
          k.map(([on, x, y]) => [
            on,
            Math.round(a * x + c * y) + part.x,
            Math.round(b * x + e * y) + part.y,
          ]),
        )
    }
    return (done[id] = { contours, depth: level, box: box(contours) })
  }
  const points = (r) => r.contours.reduce((n, c) => n + c.length, 0)
  for (let id = 0; id < total; id++) {
    loca[id] = glyf.length
    if (!shapes[id]) {
      metrics.u16(0, 0)
      continue
    }
    const r = resolve(id),
      { parts, advance } = shapes[id]
    if (r.contours.length) {
      if (parts) {
        composite(glyf, parts, r.box)
        maxParts = Math.max(maxParts, parts.length)
        depth = Math.max(depth, r.depth)
        maxAll = Math.max(maxAll, points(r))
        maxAllContours = Math.max(maxAllContours, r.contours.length)
      } else {
        simple(glyf, r.contours, r.box)
        maxPoints = Math.max(maxPoints, points(r))
        maxContours = Math.max(maxContours, r.contours.length)
      }
      glyf.pad(4)
      all[0] = Math.min(all[0], r.box[0])
      all[1] = Math.min(all[1], r.box[1])
      all[2] = Math.max(all[2], r.box[2])
      all[3] = Math.max(all[3], r.box[3])
      minLeft = Math.min(minLeft, r.box[0])
      minRight = Math.min(minRight, advance - r.box[2])
      maxExtent = Math.max(maxExtent, r.box[2])
    }
    widest = Math.max(widest, advance)
    if (advance) {
      widths += advance
      counted++
    }
    metrics.u16(advance)
    metrics.i16(r.contours.length ? r.box[0] : 0)
  }
  loca[total] = glyf.length
  if (all[0] > all[2]) all.fill(0)

  const slope = Math.tan((d.slant * Math.PI) / 180),
    italic = / ?Italic$/.test(style),
    bold = style.startsWith('Bold'),
    regular = style === 'Regular'
  const x = studio.draw('x', d).metrics,
    mono = d.mono === 100
  const tables = {
    cmap: cmapTable(map),
    glyf: glyf.length ? glyf.done() : new Uint8Array(4),
    hmtx: metrics.done(),
  }

  const head = new Bytes(54)
  head.u32(0x10000, 0x10000, 0, 0x5f0f3cf5)
  head.u16(0b1011, EM)
  head.u32(0, STAMP, 0, STAMP)
  head.i16(...all)
  head.u16((bold ? 1 : 0) | (italic ? 2 : 0), 6)
  head.i16(2, 1, 0)
  tables.head = head.done()

  const hhea = new Bytes(36)
  hhea.u32(0x10000)
  hhea.i16(ASCENT, -DESCENT, 0)
  hhea.u16(widest)
  hhea.i16(
    minLeft === 32767 ? 0 : minLeft,
    minRight === 32767 ? 0 : minRight,
    maxExtent === -32768 ? 0 : maxExtent,
  )
  hhea.i16(1000, Math.round(slope * 1000), 0, 0, 0, 0, 0, 0)
  hhea.u16(total)
  tables.hhea = hhea.done()

  const maxp = new Bytes(32)
  maxp.u32(0x10000)
  maxp.u16(total, maxPoints, maxContours, maxAll, maxAllContours, 2, 0, 0, 0, 0, 0, 0, maxParts, depth)
  tables.maxp = maxp.done()

  const offsets = new Bytes((total + 1) * 4)
  offsets.u32(...loca)
  tables.loca = offsets.done()

  const codes = [...map.keys()]
  const os2 = new Bytes(96)
  os2.u16(4)
  os2.i16(Math.round(widths / Math.max(1, counted)))
  os2.u16(d.weight, Math.max(3, Math.min(7, Math.round((d.width - 100) / 12.5) + 5)), 0)
  os2.i16(...[650, 600, 0, 75, 650, 600, 0, 350].map((v) => v * SCALE))
  os2.i16(Math.round(x.hair * SCALE), Math.round((x.xh / 2 + x.hair / 2) * SCALE), 0)
  const panose = [...m.os2.panose]
  if (mono) panose[3] = 9
  os2.u8(...panose)
  os2.u32(...m.os2.ranges)
  os2.bytes(strToU8('SNSR'))
  os2.u16(
    (italic ? 1 : 0) | (bold ? 32 : 0) | (regular ? 64 : 0) | 128,
    Math.min(...codes),
    Math.min(65535, Math.max(...codes)),
  )
  os2.i16(ASCENT, -DESCENT, 0)
  os2.u16(Math.max(ASCENT, all[3], reach[1]), Math.max(DESCENT, -all[1], -reach[0]))
  os2.u32(...m.os2.pages)
  os2.i16(Math.round(x.xh * SCALE), Math.round(x.cap * SCALE))
  os2.u16(0, 32, 3)
  tables['OS/2'] = os2.done()

  const post = new Bytes(sketch ? 32 : 12000)
  post.u32(sketch ? 0x30000 : 0x20000)
  post.u32((-65536 * d.slant) >>> 0)
  post.i16(-150 * SCALE, Math.round(x.hair * SCALE))
  post.u32(mono ? 1 : 0, 0, 0, 0, 0)
  if (!sketch) {
    post.u16(total)
    for (let i = 0; i < total; i++) post.u16(i ? 257 + i : 0)
    for (let i = 1; i < total; i++) {
      post.u8(m.glyphs[i].length)
      post.bytes(strToU8(m.glyphs[i]))
    }
  }
  tables.post = post.done()
  const rules = joins(m, d).filter(({ to }) => shapes[to])
  if (sketch) {
    if (rules.length) tables.GSUB = layoutTable([['liga', 4, [joinsTable(rules)]]], 7)
  } else {
    tables.GDEF = m.blob('GDEF')
    tables.GSUB = rulesTable(m, rules)
    tables.gasp = new Uint8Array([0, 1, 0, 1, 255, 255, 0, 15])
  }
  return tables
}

/**
 * Build a font. `only` limits the outlines to a set of glyph ids while keeping
 * all ids stable, which is what the live preview uses.
 */
export function writeFont(studio, d, { only = null, style = 'Regular' } = {}) {
  const { m } = studio
  let wanted = null
  if (only) {
    wanted = new Set([0])
    const add = (id) => {
      if (wanted.has(id)) return
      wanted.add(id)
      for (const p of studio.draw(m.glyphs[id], d).parts ?? []) add(m.ids.get(p.name))
    }
    for (const id of only) add(id)
  }
  const glyphs = m.glyphs.map((name, id) => (wanted && !wanted.has(id) ? null : studio.draw(name, d))),
    shapes = glyphs.map(
      (g, id) =>
        g && {
          advance: widthOf(m.glyphs[id], g, d),
          contours: g.parts ? null : g.contours.map((c) => toPoints(c)).filter(Boolean),
          parts: g.parts?.map(({ name, matrix, x, y }) => ({
            id: m.ids.get(name),
            matrix,
            x: Math.round(x * SCALE),
            y: Math.round(y * SCALE),
          })),
        },
    ),
    tables = tablesOf(studio, d, shapes, { style, sketch: !!only }),
    gpos = positions([{ studio, d, glyphs }], { only: wanted })
  if (gpos) tables.GPOS = gpos
  tables.name = only ? nameTable({ name: 'Preview' }, 'Regular') : nameTable(d, style)
  return pack(tables)
}
