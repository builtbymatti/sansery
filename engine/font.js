/**
 * Writes a finished design as a static TrueType font. No shaping library or
 * WebAssembly is involved, so the editor can build a small font every frame.
 */
import { strToU8 } from 'fflate'
import { alternates, slug } from './design.js'
import { kerningRows, scalars } from './masters.js'
import { spacer } from './spacing.js'

export const EM = 2000
const SCALE = EM / 1000
const ASCENT = 1090 * SCALE,
  DESCENT = 320 * SCALE
const STAMP = 3849379200 // Fixed, so the same design always gives the same file.

/** A growing big-endian byte buffer. */
class Bytes {
  constructor(size = 256) {
    this.data = new Uint8Array(size)
    this.view = new DataView(this.data.buffer)
    this.length = 0
  }
  room(n) {
    if (this.length + n <= this.data.length) return
    const next = new Uint8Array(Math.max(this.data.length * 2, this.length + n))
    next.set(this.data)
    this.data = next
    this.view = new DataView(next.buffer)
  }
  u8(...list) {
    this.room(list.length)
    for (const v of list) this.data[this.length++] = v
  }
  u16(...list) {
    this.room(list.length * 2)
    for (const v of list) {
      this.view.setUint16(this.length, v)
      this.length += 2
    }
  }
  i16(...list) {
    this.room(list.length * 2)
    for (const v of list) {
      this.view.setInt16(this.length, v)
      this.length += 2
    }
  }
  u32(...list) {
    this.room(list.length * 4)
    for (const v of list) {
      this.view.setUint32(this.length, v)
      this.length += 4
    }
  }
  bytes(list) {
    this.room(list.length)
    this.data.set(list, this.length)
    this.length += list.length
  }
  pad(to) {
    while (this.length % to) this.u8(0)
  }
  done() {
    return this.data.subarray(0, this.length)
  }
}

function sum(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    whole = bytes.byteLength & ~3
  let s = 0
  for (let i = 0; i < whole; i += 4) s = (s + v.getUint32(i)) >>> 0
  let tail = 0
  for (let i = 0; i < 4; i++) tail = tail * 256 + (whole + i < bytes.length ? bytes[whole + i] : 0)
  return (s + tail) >>> 0
}
function pack(tables) {
  const tags = Object.keys(tables).sort(),
    n = tags.length,
    power = Math.floor(Math.log2(n))
  const total = tags.reduce((len, t) => len + ((tables[t].length + 3) & ~3), 12 + 16 * n)
  const out = new Uint8Array(total),
    v = new DataView(out.buffer)
  v.setUint32(0, 0x10000)
  ;[n, 16 << power, power, n * 16 - (16 << power)].forEach((x, i) => v.setUint16(4 + i * 2, x))
  let pos = 12 + 16 * n,
    head = 0
  tags.forEach((tag, i) => {
    const table = tables[tag],
      at = 12 + i * 16
    out.set(table, pos)
    out.set(strToU8(tag), at)
    v.setUint32(at + 4, sum(table))
    v.setUint32(at + 8, pos)
    v.setUint32(at + 12, table.length)
    if (tag === 'head') head = pos
    pos += (table.length + 3) & ~3
  })
  v.setUint32(head + 8, (0xb1b0afba - sum(out)) >>> 0)
  return out
}

/** Code points with the chosen alternates as the default letters. */
const maps = new WeakMap()
/** Character code to glyph number with alternates applied. Shared, so do not change the result. */
export function charmap(m, features) {
  if (!maps.has(m)) maps.set(m, new Map())
  const kept = maps.get(m),
    key = [...features].sort().join()
  if (!kept.has(key)) {
    if (kept.size > 60) kept.clear()
    kept.set(key, buildMap(m, features))
  }
  return kept.get(key)
}
function buildMap(m, features) {
  const map = new Map(Object.entries(m.cmap).map(([cp, id]) => [+cp, id]))
  const order = ['tnum', ...Object.keys(alternates).filter((f) => f !== 'tnum')]
  for (const tag of order)
    if (features.includes(tag)) for (const [cp, id] of map) map.set(cp, m.features[tag][id] ?? id)
  return map
}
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

/** Quadratic segments become points. On-curve points halfway between two handles are implied. */
function toPoints(contour) {
  const pts = []
  for (const s of contour) {
    pts.push([Math.round(s.x0 * SCALE), Math.round(s.y0 * SCALE), 1])
    if (s.q) pts.push([Math.round(s.x1 * SCALE), Math.round(s.y1 * SCALE), 0])
  }
  const clean = pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length]
    return !(p[0] === q[0] && p[1] === q[1] && (p[2] === q[2] || !p[2]))
  })
  const n = clean.length
  const kept = clean.filter((p, i) => {
    if (!p[2]) return true
    const a = clean[(i + n - 1) % n],
      b = clean[(i + 1) % n]
    if (!a[2] && !b[2])
      return Math.abs(a[0] + b[0] - 2 * p[0]) > 1 || Math.abs(a[1] + b[1] - 2 * p[1]) > 1
    // Points in the middle of a straight line carry nothing.
    if (a[2] && b[2]) {
      const dx = b[0] - a[0],
        dy = b[1] - a[1]
      const off = Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0]))
      return off > 0 || (p[0] - a[0]) * (p[0] - b[0]) > 0 || (p[1] - a[1]) * (p[1] - b[1]) > 0
    }
    return true
  })
  return kept.length > 2 && kept.some((p) => p[2]) ? kept : kept.length > 3 ? kept : null
}
function simple(b, contours) {
  const box = [32767, 32767, -32768, -32768]
  for (const c of contours)
    for (const [x, y] of c) {
      if (x < box[0]) box[0] = x
      if (y < box[1]) box[1] = y
      if (x > box[2]) box[2] = x
      if (y > box[3]) box[3] = y
    }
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
    for (const [x, y, on] of c) {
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
  return box
}
function composite(b, parts, ids, box) {
  b.i16(-1, ...box)
  parts.forEach(({ name, matrix: [xx, xy, yx, yy], x, y }, i) => {
    const plain = xx === 1 && yy === 1 && !xy && !yx
    const flags = 1 | 2 | (i < parts.length - 1 ? 32 : 0) | (plain ? 0 : 128) | (i ? 0 : 0x400)
    b.u16(flags, ids.get(name))
    b.i16(Math.round(x * SCALE), Math.round(y * SCALE))
    if (!plain)
      b.i16(...[xx, xy, yx, yy].map((v) => Math.max(-32768, Math.min(32767, Math.round(v * 16384)))))
  })
}

/** Which pair rows apply to two glyphs, following OpenType lookup order. */
function kernIndex(m) {
  return (m.kernIndex ??= m.kern.lookups.map((subs) =>
    subs.map((s) => {
      if (s.pairs) return { pairs: new Map(s.pairs.map(([a, list]) => [a, new Map(list)])) }
      const left = new Map(),
        right = new Map()
      s.left.forEach((list, c) => list.forEach((g) => left.set(g, c)))
      s.right.forEach((list, c) => list.forEach((g) => right.set(g, c)))
      return { left, right, cols: s.right.length, grid: s.grid }
    }),
  ))
}
export function pairKern(m, values, a, b) {
  let total = 0
  for (const subs of kernIndex(m))
    for (const s of subs) {
      if (s.pairs) {
        const row = s.pairs.get(a)?.get(b)
        if (row === undefined) continue
        total += values[row]
      } else {
        const c = s.left.get(a)
        if (c === undefined) continue
        total += values[s.grid[c * s.cols + (s.right.get(b) ?? 0)]]
      }
      break
    }
  return total
}
/** Pairs set by hand come on top of the drawn kerning. */
function ownPairs(m, d) {
  const k = (1 - d.mono / 100) * SCALE,
    out = new Map()
  if (k)
    for (const [pair, v] of Object.entries(d.pairs ?? {})) {
      const [a, b] = pair.split(' ').map((n) => m.ids.get(n))
      if (a === undefined || b === undefined) continue
      if (!out.has(a)) out.set(a, [])
      out.get(a).push([b, v * k])
    }
  return out
}
const kernScale = (d) => (d.kerning / 100) * (1 - d.mono / 100) * SCALE
const kernValues = (m, d) =>
  kerningRows(
    m,
    scalars(m, {
      wght: d.weight,
      wdth: d.width,
      opsz: d.optical,
      ital: Math.max(0, Math.min(12, d.slant)) / 12,
    }),
  )
/** Kerning of the source for this design, in thousandths of the font size. */
function drawnKern(m, d, values = kernValues(m, d)) {
  const k = kernScale(d) / SCALE
  return (a, b) => (k ? pairKern(m, values, a, b) * k : 0)
}

function coverage(b, glyphs) {
  b.u16(1, glyphs.length, ...glyphs)
}
function classDef(b, lists) {
  const all = lists.flatMap((list, c) => (c ? list.map((g) => [g, c]) : [])).sort((x, y) => x[0] - y[0])
  const runs = []
  for (const [g, c] of all) {
    const r = runs[runs.length - 1]
    if (r && r[1] === g - 1 && r[2] === c) r[1] = g
    else runs.push([g, g, c])
  }
  b.u16(2, runs.length, ...runs.flat())
}
function pairList(pairs, values, k) {
  const list = pairs
    .map(([g, seconds]) => [g, seconds.map(([s, row]) => [s, Math.round(values[row] * k)])])
    .sort((x, y) => x[0] - y[0])
  const b = new Bytes(1024),
    n = list.length
  b.u16(1, 0, 4, 0, n)
  const offsets = b.length
  for (let i = 0; i < n; i++) b.u16(0)
  list.forEach(([, seconds], i) => {
    b.view.setUint16(offsets + i * 2, b.length)
    b.u16(seconds.length)
    for (const [s, v] of seconds.sort((x, y) => x[0] - y[0])) {
      b.u16(s)
      b.i16(v)
    }
  })
  b.view.setUint16(2, b.length)
  coverage(
    b,
    list.map((l) => l[0]),
  )
  return b
}
function pairGrid({ left, right, grid }, values, k) {
  const b = new Bytes(16 + grid.length * 2 + 4096)
  b.u16(2, 0, 4, 0, 0, 0, left.length, right.length)
  for (const row of grid) b.i16(Math.round(values[row] * k))
  b.view.setUint16(2, b.length)
  coverage(
    b,
    left.flat().sort((x, y) => x - y),
  )
  b.view.setUint16(8, b.length)
  classDef(b, left)
  b.view.setUint16(10, b.length)
  classDef(b, right)
  if (b.length > 65535) throw Error('Kerning table is too large.')
  return b
}
/** Attachment points for combining accents, as moved by the design. Each kind of accent has its own table. */
function markTables(glyphs, kinds) {
  const tables = []
  for (let cls = 0; cls < kinds; cls++) {
    const pick = (mark) =>
      glyphs.flatMap((g, id) => {
        const hook = g?.hooks.find((h) => h.cls === cls && h.mark === mark)
        return hook ? [[id, hook]] : []
      })
    const marks = pick(true),
      bases = pick(false)
    if (!marks.length || !bases.length) continue
    const b = new Bytes(4096)
    b.u16(1, 0, 0, 1, 0, 0)
    ;[marks, bases].forEach((list, i) => {
      b.view.setUint16(2 + i * 2, b.length)
      coverage(
        b,
        list.map((x) => x[0]),
      )
    })
    ;[marks, bases].forEach((list, i) => {
      const from = b.length,
        size = i ? 2 : 4
      b.view.setUint16(8 + i * 2, from)
      b.u16(list.length, ...list.flatMap(() => (i ? [0] : [0, 0])))
      list.forEach(([, h], j) => {
        b.view.setUint16(from + size + j * size, b.length - from)
        b.u16(1)
        b.i16(Math.round(h.x * SCALE), Math.round(h.y * SCALE))
      })
    })
    tables.push(b)
  }
  return tables
}
/** Letters with nearly the same needs share one row, which keeps the table small. */
const SAME = 6
function sharedRows(rows) {
  const groups = [{ row: rows[0].map(() => 0), members: [] }]
  const close = (a, b) => {
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > SAME) return false
    return true
  }
  rows.forEach((row, i) => {
    const fits = groups.find((g) => close(g.row, row))
    if (fits) fits.members.push(i)
    else groups.push({ row, members: [i] })
  })
  return groups.slice(1)
}
/** Pairs that need more room than the source gives them: colliding accents first, then all letters. */
function roomTables(glyphs, { near, root, dotted, plain, room }) {
  const list = glyphs.flatMap((g, id) => (g?.advance > 0 && near(id) ? [id] : [])),
    roots = list.filter((id) => root(id) === id),
    accented = list.filter((id) => root(id) !== id),
    dots = accented.filter(dotted)
  if (!roots.length) return []
  const at = new Map(roots.map((id, i) => [id, i])),
    place = new Map(list.map((id) => [id, at.get(root(id))])),
    rows = roots.map((a) => roots.map((b) => plain(a, b) * SCALE)),
    own = [0],
    value = (v) => own.push(v) - 1,
    pairs = [],
    tables = []
  for (const a of list) {
    const row = rows[place.get(a)],
      seconds = []
    for (const b of root(a) === a ? accented : dotted(a) ? [...roots, ...dots] : roots) {
      const add = row[place.get(b)],
        v = room(a, b, add / SCALE) * SCALE
      if (v > add + 0.5) seconds.push([b, value(v)])
    }
    if (seconds.length) pairs.push([a, seconds])
  }
  if (pairs.length) tables.push(pairList(pairs, own, 1))
  const left = sharedRows(rows)
  if (!left.length) return tables
  const right = sharedRows(roots.map((_, i) => left.map((g) => g.row[i])))
  const family = roots.map(() => [])
  for (const id of list) family[place.get(id)].push(id)
  const all = (g) => g.members.flatMap((i) => family[i]).sort((x, y) => x - y)
  const grid = left.flatMap((_, i) => [0, ...right.map((g) => (g.row[i] ? value(g.row[i]) : 0))])
  tables.push(pairGrid({ left: left.map(all), right: [[], ...right.map(all)], grid }, own, 1))
  return tables
}
function positioning(studio, d, glyphs, only) {
  const { m } = studio,
    k = kernScale(d),
    values = kernValues(m, d),
    kern = drawnKern(m, d, values),
    space = spacer(studio, d, kern),
    lookups = [],
    extra = ownPairs(m, d)
  if (only) {
    const list = [...only].filter((g) => glyphs[g]?.advance > 0).sort((x, y) => x - y)
    const pairs = []
    for (const a of list) {
      const seconds = [],
        own = extra.get(a) ?? []
      for (const b of list) {
        const v = (kern(a, b) + space.room(a, b)) * SCALE + (own.find((p) => p[0] === b)?.[1] ?? 0)
        if (Math.abs(v) >= 0.5) seconds.push([b, v])
      }
      if (seconds.length) pairs.push([a, seconds])
    }
    if (!pairs.length) return null
    // Values are already resolved, so every pair is its own row.
    const own = []
    const rows = pairs.map(([a, s]) => [a, s.map(([b, v]) => [b, own.push(v) - 1])])
    lookups.push([2, [pairList(rows, own, 1)]])
  } else {
    if (k)
      for (const subs of m.kern.lookups)
        lookups.push([
          2,
          subs.map((s) => (s.pairs ? pairList(s.pairs, values, k) : pairGrid(s, values, k))),
        ])
    const more = roomTables(glyphs, space)
    if (more.length) lookups.push([2, more])
    if (extra.size) {
      const own = []
      lookups.push([
        2,
        [
          pairList(
            [...extra].map(([a, s]) => [a, s.map(([b, v]) => [b, own.push(v) - 1])]),
            own,
            1,
          ),
        ],
      ])
    }
    const marks = markTables(glyphs, m.marks)
    if (marks.length) lookups.push([4, marks])
  }
  if (!lookups.length) return null
  const kerns = lookups.flatMap(([t], i) => (t === 2 ? [i] : [])),
    marks = lookups.flatMap(([t], i) => (t === 4 ? [i] : []))
  const features = [
    ['kern', kerns],
    ['mark', marks],
  ].filter(([, l]) => l.length)
  const b = new Bytes(8192)
  b.u16(1, 0, 0, 0, 0)
  b.view.setUint16(4, b.length)
  // Default and Latin scripts share one language system.
  const scripts = b.length
  b.u16(2)
  b.bytes(strToU8('DFLT'))
  b.u16(14)
  b.bytes(strToU8('latn'))
  b.u16(14)
  b.u16(4, 0)
  b.u16(0, 0xffff, features.length, ...features.map((_, i) => i))
  if (b.length - scripts !== 14 + 4 + 6 + features.length * 2)
    throw Error('Unexpected script table size.')
  const featureAt = b.length
  b.view.setUint16(6, featureAt)
  b.u16(features.length)
  let next = 2 + features.length * 6
  for (const [tag, list] of features) {
    b.bytes(strToU8(tag))
    b.u16(next)
    next += 4 + list.length * 2
  }
  for (const [, list] of features) b.u16(0, list.length, ...list)
  const lookupAt = b.length
  b.view.setUint16(8, lookupAt)
  b.u16(lookups.length, ...lookups.map(() => 0))
  // Extension records keep every offset inside 16 bits.
  const links = []
  lookups.forEach(([type, subs], i) => {
    const at = b.length
    b.view.setUint16(lookupAt + 2 + i * 2, at - lookupAt)
    b.u16(9, 0, subs.length, ...subs.map((_, j) => 6 + subs.length * 2 + j * 8))
    for (const s of subs) {
      links.push([b.length, s])
      b.u16(1, type)
      b.u32(0)
    }
  })
  for (const [at, s] of links) {
    b.pad(4)
    b.view.setUint32(at + 4, b.length - at)
    b.bytes(s.done())
  }
  return b.done()
}

const RIBBI = ['Regular', 'Bold', 'Italic', 'Bold Italic']
function nameTable(d, style) {
  const full = style === 'Regular' ? d.name : d.name + ' ' + style
  const plain = RIBBI.includes(style),
    italic = / ?Italic$/.test(style)
  const weight = style.replace(/ ?Italic$/, '')
  const recipe = JSON.stringify(d)
  const names = {
    0: 'Copyright 2022 The Mona Sans Project Authors (https://github.com/github/mona-sans), with Reserved Font Name "Mona". Modified with Sansery.',
    1: plain ? d.name : d.name + ' ' + weight,
    2: plain ? style : italic ? 'Italic' : 'Regular',
    3: 'Sansery 2.0 ' + slug(d) + '-' + style.replace(/ /g, ''),
    4: full,
    5: 'Version 1.000',
    6: slug(d) + '-' + style.replace(/ /g, ''),
    8: 'Sansery',
    9: 'Derived from Mona Sans by GitHub and Degarism',
    10:
      recipe.length < 4000
        ? 'Modified typeface. Design parameters ' + recipe
        : 'Modified typeface made with Sansery.',
    13: 'This Font Software is licensed under the SIL Open Font License, Version 1.1. See OFL.txt.',
    14: 'https://openfontlicense.org',
    16: d.name,
    17: style,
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

/**
 * Build a font. `only` limits the outlines to a set of glyph ids while keeping
 * all ids stable, which is what the live preview uses.
 */
export function writeFont(studio, d, { only = null, style = 'Regular' } = {}) {
  const { m } = studio,
    total = m.glyphs.length
  const map = charmap(m, d.features)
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
  const glyphs = new Array(total),
    drawn = new Array(total)
  const glyf = new Bytes(wanted ? 16384 : 262144),
    loca = new Uint32Array(total + 1),
    metrics = new Bytes(total * 4)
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
  // Points of a glyph after resolving its parts, in font units.
  const resolve = (id) => {
    if (drawn[id]) return drawn[id]
    const g = (glyphs[id] = studio.draw(m.glyphs[id], d))
    if (!g.parts) {
      const contours = g.contours.map(toPoints).filter(Boolean)
      return (drawn[id] = { contours, depth: 0, box: box(contours) })
    }
    const contours = []
    let level = 0
    for (const {
      name,
      matrix: [a, b, c, e],
      x,
      y,
    } of g.parts) {
      const part = resolve(m.ids.get(name))
      level = Math.max(level, part.depth + 1)
      const ox = Math.round(x * SCALE),
        oy = Math.round(y * SCALE)
      for (const k of part.contours)
        contours.push(
          k.map(([px, py, on]) => [
            Math.round(a * px + c * py) + ox,
            Math.round(b * px + e * py) + oy,
            on,
          ]),
        )
    }
    return (drawn[id] = { contours, depth: level, box: box(contours) })
  }
  for (let id = 0; id < total; id++) {
    loca[id] = glyf.length
    if (wanted && !wanted.has(id)) {
      metrics.u16(0, 0)
      continue
    }
    const r = resolve(id),
      g = glyphs[id],
      name = m.glyphs[id]
    let advance = g.advance
    if (name === 'space' || name === 'uni00A0') advance += d.wordSpace * (1 - d.mono / 100)
    advance = Math.max(0, Math.round(advance * SCALE))
    if (r.contours.length) {
      if (g.parts) {
        composite(glyf, g.parts, m.ids, r.box)
        maxParts = Math.max(maxParts, g.parts.length)
        depth = Math.max(depth, r.depth)
        maxAll = Math.max(
          maxAll,
          r.contours.reduce((n, c) => n + c.length, 0),
        )
        maxAllContours = Math.max(maxAllContours, r.contours.length)
      } else {
        simple(glyf, r.contours)
        maxPoints = Math.max(
          maxPoints,
          r.contours.reduce((n, c) => n + c.length, 0),
        )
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
    GDEF: m.blob('GDEF'),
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
  os2.u16(Math.max(ASCENT, all[3]), Math.max(DESCENT, -all[1]))
  os2.u32(...m.os2.pages)
  os2.i16(Math.round(x.xh * SCALE), Math.round(x.cap * SCALE))
  os2.u16(0, 32, 3)
  tables['OS/2'] = os2.done()

  const post = new Bytes(only ? 32 : 12000)
  post.u32(only ? 0x30000 : 0x20000)
  post.u32((-65536 * d.slant) >>> 0)
  post.i16(-150 * SCALE, Math.round(x.hair * SCALE))
  post.u32(mono ? 1 : 0, 0, 0, 0, 0)
  if (!only) {
    post.u16(total)
    for (let i = 0; i < total; i++) post.u16(i ? 257 + i : 0)
    for (let i = 1; i < total; i++) {
      post.u8(m.glyphs[i].length)
      post.bytes(strToU8(m.glyphs[i]))
    }
  }
  tables.post = post.done()

  const gpos = positioning(studio, d, glyphs, wanted)
  if (gpos) tables.GPOS = gpos
  if (only) {
    delete tables.GDEF
    tables.name = nameTable({ name: 'Preview' }, 'Regular')
  } else {
    tables.name = nameTable(d, style)
    tables.GSUB = m.blob('GSUB')
    tables.gasp = new Uint8Array([0, 1, 0, 1, 255, 255, 0, 15])
  }
  return pack(tables)
}
function box(contours) {
  const b = [32767, 32767, -32768, -32768]
  for (const c of contours)
    for (const [x, y] of c) {
      if (x < b[0]) b[0] = x
      if (y < b[1]) b[1] = y
      if (x > b[2]) b[2] = x
      if (y > b[3]) b[3] = y
    }
  return contours.length ? b : [0, 0, 0, 0]
}
/** Kerning between two glyph ids, in thousandths of the font size. */
export function kerning(studio, d) {
  const { m } = studio,
    kern = drawnKern(m, d),
    { room } = spacer(studio, d, kern)
  return (a, b) =>
    kern(a, b) + room(a, b) + (d.pairs?.[m.glyphs[a] + ' ' + m.glyphs[b]] ?? 0) * (1 - d.mono / 100)
}
