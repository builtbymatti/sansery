/**
 * The room between letters: kerning, pairs that need more air, and the places where accents hold on.
 *
 * A font is written from one or more cuts, which are the same design in several weights. The first one
 * is what a font shows by itself. Every value here is a list with one entry for each cut, and `changes`
 * keeps how a variable font gets from the first to the others.
 */
import { Bytes, SCALE } from './bytes.js'
import { joins } from './characters.js'
import { layoutTable } from './layout.js'
import { kerningRows } from './masters.js'
import { spacer } from './spacing.js'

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
function pairKern(m, values, a, b) {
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
/**
 * Pairs set by hand, in thousandths of the font size. They come on top of the drawn kerning, and count for
 * a ligature that starts or ends with such a letter too.
 */
function ownPairs(m, d) {
  const k = 1 - d.mono / 100,
    pairs = Object.entries(d.pairs ?? {}),
    out = new Map()
  if (!k || !pairs.length) return out
  const rules = joins(m, d),
    /** A letter and the ligatures that have it at one end. */
    all = (id, end) => [id, ...rules.filter(({ from }) => from.at(end) === id).map(({ to }) => to)]
  for (const [pair, v] of pairs) {
    const [a, b] = pair.split(' ').map((n) => m.ids.get(n))
    if (a === undefined || b === undefined) continue
    for (const left of all(a, -1)) {
      if (!out.has(left)) out.set(left, [])
      for (const right of all(b, 0)) out.get(left).push([right, v * k])
    }
  }
  return out
}
const kernScale = (d) => (d.kerning / 100) * (1 - d.mono / 100) * SCALE
/** Kerning of the source for this design, in thousandths of the font size. */
function drawnKern(studio, d) {
  const { m } = studio,
    { s } = studio.source(d),
    k = kernScale(d) / SCALE,
    values = s.kin ? null : kerningRows(m, s.w),
    kern = s.kin ? studio.alphabet.kerning(s) : (a, b) => pairKern(m, values, a, b)
  return Object.assign((a, b) => (k ? kern(a, b) * k : 0), { values, s })
}
/** Kerning between two glyph ids, in thousandths of the font size. */
export function kerning(studio, d) {
  const kern = drawnKern(studio, d),
    { room } = spacer(studio, d, kern),
    own = ownPairs(studio.m, d)
  return (a, b) =>
    kern(a, b) + room(a, b) + (own.size ? (own.get(a)?.find((p) => p[0] === b)?.[1] ?? 0) : 0)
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
/** Writes values, and after them the places where the font finds how they change. */
function writer(b, changes, from = 0) {
  const links = []
  return {
    value(list) {
      b.i16(Math.round(list[0]))
    },
    /** The second half of a value in a variable font. */
    change(list) {
      if (!changes) return
      const row = changes.find(list)
      if (row >= 0) links.push([b.length, row])
      b.u16(0)
    },
    close() {
      const seen = new Map()
      for (const [at, row] of links) {
        if (!seen.has(row)) {
          seen.set(row, b.length - from)
          b.u16(row >>> 16, row & 0xffff, 0x8000)
        }
        b.view.setUint16(at, seen.get(row))
      }
    },
  }
}
/** Offsets have 16 bits. A table that needs more is written in two halves, and each half may split again. */
const LIMIT = 0xffff
const halves = (list, write) => {
  const half = list.length >> 1
  return [...write(list.slice(0, half)), ...write(list.slice(half))]
}
/** Pairs of single glyphs. `look` gives the values of a row. */
function pairList(pairs, look, changes) {
  const list = pairs
    .map(([g, seconds]) => [g, [...seconds].sort((x, y) => x[0] - y[0])])
    .sort((x, y) => x[0] - y[0])
  const write = (list) => {
    const b = new Bytes(1024),
      n = list.length
    b.u16(1, 0, changes ? 0x44 : 4, 0, n)
    const offsets = b.length
    for (let i = 0; i < n; i++) b.u16(0)
    for (const [i, [, seconds]] of list.entries()) {
      if (b.length > LIMIT && n > 1) return halves(list, write)
      b.view.setUint16(offsets + i * 2, b.length)
      const { value, change, close } = writer(b, changes, b.length)
      b.u16(seconds.length)
      for (const [s, row] of seconds) {
        const v = look(row)
        b.u16(s)
        value(v)
        change(v)
      }
      close()
    }
    if (b.length > LIMIT && n > 1) return halves(list, write)
    b.view.setUint16(2, b.length)
    coverage(
      b,
      list.map((l) => l[0]),
    )
    return [b]
  }
  return write(list)
}
/** Pairs of whole classes. `grid` holds a row for each class on the left with each one on the right. */
function pairGrid({ left, right, grid }, look, changes) {
  const cols = right.length
  const write = (classes) => {
    const b = new Bytes(16 + classes.length * cols * 4 + 4096),
      { value, change, close } = writer(b, changes)
    b.u16(2, 0, changes ? 0x44 : 4, 0, 0, 0, classes.length, cols)
    for (const c of classes)
      for (let i = c * cols; i < (c + 1) * cols; i++) {
        const v = look(grid[i])
        value(v)
        change(v)
      }
    close()
    const own = classes.map((c) => left[c])
    b.view.setUint16(2, b.length)
    coverage(
      b,
      own.flat().sort((x, y) => x - y),
    )
    b.view.setUint16(8, b.length)
    classDef(b, own)
    b.view.setUint16(10, b.length)
    classDef(b, right)
    return b.length > LIMIT && classes.length > 1 ? halves(classes, write) : [b]
  }
  return write(left.map((_, c) => c))
}
/** Attachment points for combining accents, as moved by the design. Each kind of accent has its own table. */
function markTables(cuts, kinds, changes) {
  const tables = [],
    { glyphs } = cuts[0]
  for (let cls = 0; cls < kinds; cls++) {
    const pick = (mark) =>
      glyphs.flatMap((g, id) => {
        const find = (g) => g?.hooks.find((h) => h.cls === cls && h.mark === mark),
          own = find(g)
        if (!own) return []
        const all = cuts.map((cut) => find(cut.glyphs[id]) ?? own)
        return [[id, all.map((h) => h.x * SCALE), all.map((h) => h.y * SCALE)]]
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
      list.forEach(([, x, y], j) => {
        b.view.setUint16(from + size + j * size, b.length - from)
        const { value, change, close } = writer(b, changes, b.length)
        b.u16(changes ? 3 : 1)
        value(x)
        value(y)
        change(x)
        change(y)
        close()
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
/**
 * Tables for a grid of values. `before` and `after` hold the glyphs of each row and column, and rows and
 * columns that are nearly the same become one. Every cell has `n` values, one for each cut.
 */
function sharedGrid(rows, before, after, n, changes) {
  const left = sharedRows(rows)
  if (!left.length) return []
  const cell = ({ row }, i) => row.slice(i * n, (i + 1) * n),
    right = sharedRows(after.map((_, i) => left.flatMap((g) => Array.from(cell(g, i))))),
    all = (members) => (g) => g.members.flatMap((i) => members[i]).sort((x, y) => x - y),
    own = [new Array(n).fill(0)],
    grid = left.flatMap((_, i) => [
      0,
      ...right.map((g) => {
        const values = cell(g, i)
        return values.some(Boolean) ? own.push(values) - 1 : 0
      }),
    ])
  return pairGrid(
    { left: left.map(all(before)), right: [[], ...right.map(all(after))], grid },
    (row) => own[row],
    changes,
  )
}
/** The kerning of a mixture. Letters with the same key share their values. */
function mixtureKern({ alphabet, m }, kerns, k, changes) {
  const { size } = m.skeletons.kern.keys,
    n = kerns.length,
    [before, after] = [true, false].map((last) => {
      const out = Array.from({ length: size }, () => [])
      m.glyphs.forEach((_, id) => out[alphabet.key(id, last)]?.push(id))
      return out
    }),
    rows = before.map((_, i) => {
      const row = new Array(size * n)
      kerns.forEach(({ s }, c) => {
        for (let j = 0; j < size; j++) row[j * n + c] = s.kern[i * size + j] * k
      })
      return row
    })
  return sharedGrid(rows, before, after, n, changes)
}
/** Pairs that need more room than the source gives them: colliding accents first, then all letters. */
function roomTables(cuts, spaces, changes) {
  const [{ near }] = spaces,
    [{ glyphs, studio }] = cuts,
    n = cuts.length,
    list = glyphs.flatMap((g, id) => (g?.advance > 0 && near(id) ? [id] : [])),
    found = new Map()
  // An accented letter follows its plain one if it does so in every weight.
  const root = (id) => {
    if (!found.has(id))
      found.set(
        id,
        spaces.some((s) => s.root(id) === id) ? id : root(studio.m.ids.get(glyphs[id].parts[0].name)),
      )
    return found.get(id)
  }
  const dotted = (id) => root(id) !== id && spaces[0].dotted(id),
    roots = list.filter((id) => root(id) === id),
    accented = list.filter((id) => root(id) !== id),
    dots = accented.filter(dotted)
  if (!roots.length) return []
  const at = new Map(roots.map((id, i) => [id, i])),
    place = new Map(list.map((id) => [id, at.get(root(id))])),
    rows = roots.map((a) => {
      const row = new Array(roots.length * n)
      spaces.forEach(({ room }, c) =>
        roots.forEach((b, i) => {
          row[i * n + c] = room(a, b) * SCALE
        }),
      )
      return row
    }),
    own = [],
    pairs = [],
    tables = []
  for (const a of list) {
    const row = rows[place.get(a)],
      seconds = [],
      plain = spaces.map((s) => s.root(a) === root(a))
    for (const b of root(a) === a ? accented : [...roots, ...(dotted(a) ? accented : dots)]) {
      const from = place.get(b) * n
      let more = false
      const values = spaces.map((s, c) => {
        const add = row[from + c],
          v = (plain[c] && s.root(b) === root(b) ? s.room(a, b, add / SCALE) : s.room(a, b)) * SCALE
        more ||= Math.abs(v - add) > 0.5
        return v
      })
      if (more) seconds.push([b, own.push(values) - 1])
    }
    if (seconds.length) pairs.push([a, seconds])
  }
  if (pairs.length) tables.push(...pairList(pairs, (row) => own[row], changes))
  const family = roots.map(() => [])
  for (const id of list) family[place.get(id)].push(id)
  tables.push(...sharedGrid(rows, family, family, n, changes))
  return tables
}

/**
 * The GPOS table for all `cuts`, each with its `studio`, its design `d` and its drawn `glyphs`. `only`
 * limits it to some glyphs, which is what the live preview uses. Null if there is nothing to say.
 */
export function positions(cuts, { only, changes } = {}) {
  const [{ studio, d, glyphs }] = cuts,
    { m } = studio,
    k = kernScale(d),
    kerns = cuts.map((cut) => drawnKern(cut.studio, cut.d)),
    spaces = cuts.map((cut, i) => spacer(cut.studio, cut.d, kerns[i])),
    lookups = [],
    extra = ownPairs(m, d)
  // Values that are already resolved, so every pair is its own row.
  const single = (pairs) => {
    const own = [],
      rows = pairs.map(([a, s]) => [a, s.map(([b, v]) => [b, own.push(cuts.map(() => v * SCALE)) - 1])])
    return pairList(rows, (row) => own[row], changes)
  }
  if (only) {
    const list = [...only].filter((g) => glyphs[g]?.advance > 0).sort((x, y) => x - y),
      pairs = []
    for (const a of list) {
      const seconds = [],
        own = extra.get(a) ?? []
      for (const b of list) {
        const v = kerns[0](a, b) + spaces[0].room(a, b) + (own.find((p) => p[0] === b)?.[1] ?? 0)
        if (Math.abs(v) * SCALE >= 0.5) seconds.push([b, v])
      }
      if (seconds.length) pairs.push([a, seconds])
    }
    if (!pairs.length) return null
    lookups.push(['kern', 2, single(pairs)])
  } else {
    if (k && kerns[0].values) {
      const look = (row) => kerns.map(({ values }) => values[row] * k)
      for (const subs of m.kern.lookups)
        lookups.push([
          'kern',
          2,
          subs.flatMap((s) => (s.pairs ? pairList(s.pairs, look, changes) : pairGrid(s, look, changes))),
        ])
    } else if (k) {
      const tables = mixtureKern(studio, kerns, k, changes)
      if (tables.length) lookups.push(['kern', 2, tables])
    }
    const more = roomTables(cuts, spaces, changes)
    if (more.length) lookups.push(['kern', 2, more])
    if (extra.size) lookups.push(['kern', 2, single([...extra])])
    const marks = markTables(cuts, m.marks, changes)
    if (marks.length) lookups.push(['mark', 4, marks])
  }
  return lookups.length ? layoutTable(lookups, 9) : null
}
