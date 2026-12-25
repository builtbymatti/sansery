/**
 * How the points of all glyphs move from weight to weight: the gvar table of a variable font. Many
 * points move just like their neighbors. A font finds those by itself, so they are left out.
 */
import { Bytes } from './bytes.js'
import { tents } from './changes.js'

/** How far a point may be off when it only follows its neighbors, in units of the font. */
const LOOSE = 1
/** So many points in a row can follow. */
const ROW = 14

const small = (v) => v >= -128 && v <= 127
/** Numbers in a row: a count for zeros, one byte for each small one and two for the others. */
function packed(b, list) {
  const n = list.length
  for (let i = 0; i < n;) {
    let end = i
    const far = Math.min(n, i + 64)
    if (!list[i]) {
      while (end < far && !list[end]) end++
      b.u8(0x80 | (end - i - 1))
    } else if (small(list[i])) {
      // One zero between small numbers costs less than a new row.
      while (end < far && small(list[end]) && (list[end] || (end + 1 < n && list[end + 1]))) end++
      b.u8(end - i - 1)
      for (let k = i; k < end; k++) b.u8(list[k] & 255)
    } else {
      while (end < far && list[end] && (!small(list[end]) || (end + 1 < n && !small(list[end + 1]))))
        end++
      b.u8(0x40 | (end - i - 1))
      for (let k = i; k < end; k++) b.i16(list[k])
    }
    i = end
  }
}
/** Which points take part, as steps from one to the next. A zero says all of them. */
function numbered(b, list, total) {
  if (list.length === total) return b.u8(0)
  if (list.length < 128) b.u8(list.length)
  else b.u16(0x8000 | list.length)
  const steps = list.map((v, i) => v - (i ? list[i - 1] : 0))
  for (let i = 0; i < steps.length;) {
    const wide = steps[i] > 255
    let end = i
    while (end < steps.length && end < i + 128 && steps[end] > 255 === wide) end++
    b.u8((wide ? 0x80 : 0) | (end - i - 1))
    for (; i < end; i++) wide ? b.u16(steps[i]) : b.u8(steps[i])
  }
}

/** Where a font moves a point that it only knows the neighbors of. All values are for one axis. */
function follows(at, a, moveA, b, moveB) {
  if (a === b) return moveA === moveB ? moveA : 0
  const [low, first, high, last] = a < b ? [a, moveA, b, moveB] : [b, moveB, a, moveA]
  return at <= low ? first : at >= high ? last : first + ((at - low) * (last - first)) / (high - low)
}
/** The fewest points of a contour that bring all others along. `x` is where a weight starts in a point. */
function needed(points, x) {
  const n = points.length,
    move = (i, k) => points[i][x + k] - points[i][1 + k],
    still = (i) => Math.hypot(move(i, 0), move(i, 1)) <= LOOSE
  if (points.every((_, i) => still(i))) return []
  if (points.every((_, i) => move(i, 0) === move(0, 0) && move(i, 1) === move(0, 1))) return [0]
  const off = (i, a, b) => {
    const side = (k) =>
      follows(points[i][1 + k], points[a][1 + k], move(a, k), points[b][1 + k], move(b, k)) - move(i, k)
    return Math.hypot(side(0), side(1))
  }
  // Start at the point that follows the least. The font has to know that one in any case.
  let start = 0,
    most = -1
  for (let i = 0; i < n; i++) {
    const v = off(i, (i + n - 1) % n, (i + 1) % n)
    if (v > most) [most, start] = [v, i]
  }
  const cost = [0],
    from = [0],
    id = (i) => (start + i) % n
  for (let j = 1; j <= n; j++) {
    cost[j] = cost[j - 1] + 1
    from[j] = j - 1
    for (let i = j - 2; i >= Math.max(0, j - ROW); i--) {
      if (cost[i] + 1 >= cost[j]) continue
      let k = i + 1
      while (k < j && off(id(k), id(i), id(j)) <= LOOSE) k++
      if (k < j) continue
      cost[j] = cost[i] + 1
      from[j] = i
    }
  }
  const out = []
  for (let j = n; j > 0; j = from[j]) out.push(id(from[j]))
  return out
}

/**
 * The moves of one glyph for every place but home, with the points that a font needs to know. After the
 * points or parts come four more numbers for its sides. The second one is the width.
 */
function movesOf({ places, widths, contours, parts }) {
  const points = contours?.flat(),
    n = (points ?? parts).length,
    regions = tents(places),
    out = []
  for (let k = 1; k < places.length; k++) {
    const x = 1 + k * 2,
      wider = widths[k] - widths[0],
      side = (i) =>
        points
          ? points.map((p) => p[x + i] - p[1 + i])
          : parts.map(({ spots }) => spots[k][i] - spots[0][i]),
      xs = [...side(0), 0, wider, 0, 0],
      ys = [...side(1), 0, 0, 0, 0],
      need = []
    if (points) {
      let first = 0
      for (const c of contours) {
        need.push(...needed(c, x).map((i) => first + i))
        first += c.length
      }
    } else for (let i = 0; i < n; i++) if (xs[i] || ys[i]) need.push(i)
    if (wider) need.push(n + 1)
    if (need.length) out.push({ region: regions[k], xs, ys, need })
  }
  return { total: n + 4, moves: out }
}

/** `glyphs` have their points at several places, home first. `peaks` are the places most of them use. */
export function movesTable(glyphs, peaks) {
  const data = new Bytes(262144),
    offsets = []
  for (const glyph of glyphs) {
    offsets.push(data.length)
    const { total, moves } = movesOf(glyph)
    if (!moves.length) continue
    const sorted = (list) => [...new Set(list)].sort((a, b) => a - b),
      lists = moves.map((m) => sorted(m.need))
    /** All moves in bytes. With `shared`, they are about the same points. Otherwise each names its own. */
    const write = (shared) => {
      const body = new Bytes(256),
        sizes = []
      if (shared) numbered(body, shared, total)
      moves.forEach(({ xs, ys }, i) => {
        const from = body.length,
          list = shared ?? lists[i]
        if (!shared) numbered(body, list, total)
        for (const side of [xs, ys])
          packed(
            body,
            list.map((k) => side[k]),
          )
        sizes.push(body.length - from)
      })
      return { shared, body, sizes }
    }
    const all = Array.from({ length: total }, (_, i) => i),
      [best] = [write(sorted(lists.flat())), write(all), write(null)].sort(
        (a, b) => a.body.length - b.body.length,
      ),
      headers = new Bytes(64)
    moves.forEach(({ region: [start, peak, end] }, i) => {
      const known = peaks.indexOf(peak),
        // A place without neighbors reaches from home to its peak, and that needs no words.
        plain = start === Math.min(peak, 0) && end === Math.max(peak, 0)
      headers.u16(
        best.sizes[i],
        (known < 0 ? 0x8000 : known) | (plain ? 0 : 0x4000) | (best.shared ? 0 : 0x2000),
      )
      if (known < 0) headers.i16(peak)
      if (!plain) headers.i16(start, end)
    })
    data.u16((best.shared ? 0x8000 : 0) | moves.length, 4 + headers.length)
    data.bytes(headers.done())
    data.bytes(best.body.done())
    data.pad(4)
  }
  offsets.push(data.length)
  const b = new Bytes(data.length + offsets.length * 4 + 64),
    start = 20 + offsets.length * 4
  b.u16(1, 0, 1, peaks.length)
  b.u32(start)
  b.u16(glyphs.length, 1)
  b.u32(start + peaks.length * 2, ...offsets)
  b.i16(...peaks)
  b.bytes(data.done())
  return b.done()
}
