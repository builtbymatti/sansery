/**
 * The ends of strokes in a mixture. One typeface lets the end of its C run straight down before it cuts
 * it, another one stops while it is almost level. Between both of them, the average has a hook or a dent
 * right before the cut. There, the way to the cut becomes one even curve that ends halfway.
 */
import { EDGE, HANDLE } from './match.js'

const RAD = Math.PI / 180
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const ramp = (v, from, to) => clamp((v - from) / (to - from), 0, 1)
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))
/** How far a direction is from the closest level or upright one. */
const lean = (a) => wrap(a * 4) / 4

/** This is as good as level or upright. */
const PLUMB = 2.5 * RAD,
  /** The way to a cut turns by this much. */
  LEAST = 6 * RAD,
  MOST = 130 * RAD

/** The points of one member at one weight. */
const drawn = ({ points, count }, m, l) => {
  const from = (m * 3 + l) * 2 * count
  return { xs: points.subarray(from, from + count), ys: points.subarray(from + count, from + 2 * count) }
}
/** The direction from a point to the next one that is not in the same place. */
function heading({ xs, ys }, i, step) {
  let k = step[i]
  while (k !== i && Math.hypot(xs[k] - xs[i], ys[k] - ys[i]) < 1) k = step[k]
  return Math.atan2(ys[k] - ys[i], xs[k] - xs[i])
}
/** The middle of some directions that are not far from each other. */
function middle(list) {
  const off = list.map((a) => wrap(a - list[0]))
  return { mean: list[0] + off.reduce((sum, v) => sum + v, 0) / off.length, off }
}
/**
 * The direction in which a way comes back from its cut. A point that is very close to it says little, so
 * the next one helps.
 */
function comes({ xs, ys }, row) {
  const end = row.at(-1)
  let left = 1,
    way = 0,
    first = null
  for (let k = row.length - 2; k >= 0 && left > 1e-3; k--) {
    const [dx, dy] = [xs[row[k]] - xs[end], ys[row[k]] - ys[end]],
      sure = left * ramp(Math.hypot(dx, dy), 4, 16)
    if (!sure) continue
    const a = Math.atan2(dy, dx)
    first ??= a
    way += sure * wrap(a - first)
    left -= sure
  }
  return first === null ? null : first + way / (1 - left)
}
/**
 * The ways from the outermost places of strokes to their cuts, each as a row of points: `outer` says on
 * which side of the stroke, and `aims` how every drawing comes back from the cut. All of them are curves,
 * so there are two handles after every point on the outline. They are the same for every mixture.
 */
function cuts(form, { next, prev }) {
  const { flags, count, members } = form,
    all = members.flatMap((_, m) => [0, 1, 2].map((l) => drawn(form, m, l))),
    found = [],
    turn = (i) => middle(all.map((d) => wrap(heading(d, i, next) - heading(d, i, prev) - Math.PI))).mean,
    /** Whether the drawings are level or upright on this side of a point. */
    plumb = (i, step) => {
      const off = all.map((d) => lean(heading(d, i, step))),
        sum = (f) => off.reduce((sum, a) => sum + f(a), 0) / off.length
      return Math.abs(sum((a) => a)) < PLUMB && sum(Math.abs) < 2 * PLUMB
    }
  for (let i = 0; i < count; i++) {
    const j = next[i]
    if (flags[i] !== EDGE || flags[j] !== EDGE) continue
    // Ink lies to the right, so both corners of a cut turn right, and the outline leaves the way it came.
    const [a, b] = [turn(i), turn(j)]
    if (Math.max(a, b) > -25 * RAD || a + b < -230 * RAD || a + b > -MOST) continue
    const ways = []
    for (const [end, step, back] of [
      [i, prev, next],
      [j, next, prev],
    ]) {
      const row = [end]
      for (let k = end; row.length < 40 && flags[step[k]] === HANDLE;) {
        const h = step[k]
        k = step[step[h]]
        row.push(h, step[h], k)
        if (flags[k] === EDGE) break
        const { mean } = middle(
            all.map((d) => wrap(heading(d, k, back) + Math.PI - heading(d, end, step))),
          ),
          size = Math.abs(mean)
        // Many ends run straight for a while. The curve before that belongs to them.
        if (size < PLUMB || !plumb(k, back)) continue
        if (size > LEAST && size < MOST) {
          row.reverse()
          const aims = members.map((_, m) => [0, 1, 2].map((l) => comes(drawn(form, m, l), row)))
          if (aims.flat().every((v) => v !== null))
            ways.push({ row, outer: mean > 0 === (step === prev), aims })
        }
        break
      }
    }
    if (ways.length) found.push(ways)
  }
  return found
}
/** A dent shows on a piece that is this share of a way, looked at in so many places. */
const PIECE = 1 / 7,
  SPOTS = 28,
  seen = new Float64Array(SPOTS + 1)
/**
 * How far a way turns, and how uneven it is: by how much it turns back, and how much less it bends
 * somewhere in its middle than before and after that.
 */
function shape({ xs, ys }, row) {
  const dirs = [],
    long = []
  let way = 0,
    [x, y] = [xs[row[0]], ys[row[0]]]
  const to = (x2, y2) => {
    const l = Math.hypot(x2 - x, y2 - y)
    if (l < 0.4) return
    const a = Math.atan2(y2 - y, x2 - x)
    dirs.push(dirs.length ? dirs.at(-1) + wrap(a - dirs.at(-1)) : a)
    long.push(way + l / 2)
    way += l
    x = x2
    y = y2
  }
  for (let k = 0; k + 3 < row.length; k += 3) {
    const [a, h, m, b] = [row[k], row[k + 1], row[k + 2], row[k + 3]],
      X = [xs[a], xs[h], xs[m], xs[b]],
      Y = [ys[a], ys[h], ys[m], ys[b]]
    for (let i = 1; i <= 10; i++) {
      const at = spot(X, Y, i / 10)
      to(at.x, at.y)
    }
  }
  const n = dirs.length
  if (n < 4) return { turn: 0, uneven: 0 }
  let round = 0
  for (let i = 1; i < n; i++) round += Math.abs(dirs[i] - dirs[i - 1])
  const whole = dirs[n - 1] - dirs[0],
    side = Math.sign(whole) || 1
  for (let i = 0, k = 0; i <= SPOTS; i++) {
    const s = (way * i) / SPOTS
    while (k < n - 2 && long[k + 1] < s) k++
    seen[i] = dirs[k] + (dirs[k + 1] - dirs[k]) * ramp(s, long[k], long[k + 1])
  }
  const step = Math.round(SPOTS * PIECE),
    count = SPOTS + 1 - step,
    bend = (k) => side * (seen[k + step] - seen[k])
  let dent = 0
  for (let i = 1, before = -Infinity; i < count - 1; i++) {
    before = Math.max(before, bend(i - 1))
    let after = -Infinity
    for (let k = i + 1; k < count; k++) after = Math.max(after, bend(k))
    dent = Math.max(dent, Math.min(before, after) - bend(i))
  }
  return { turn: Math.abs(whole), uneven: (round - Math.abs(whole)) / 2 + dent }
}

/**
 * Where a curve of two quadratics that share a middle is at `t`, and which way it goes. `x` and `y` hold
 * its start, both handles and its end.
 */
function spot(x, y, t) {
  const second = t > 0.5,
    s = t * 2 - +second,
    r = 1 - s,
    w = second
      ? [0, (r * r) / 2, (r * r) / 2 + 2 * r * s, s * s]
      : [r * r, 2 * r * s + (s * s) / 2, (s * s) / 2, 0],
    d = second ? [0, -r, r - 2 * s, 2 * s] : [-2 * r, 2 * r - s, s, 0],
    sum = (w, v) => w[0] * v[0] + w[1] * v[1] + w[2] * v[2] + w[3] * v[3]
  return { w, x: sum(w, x), y: sum(w, y), dx: sum(d, x), dy: sum(d, y) }
}
/**
 * The way between two points that starts in the direction `u`, comes back from its end in the direction
 * `v`, and is closest to `spots`. `limits` says how much of the way to where both directions meet its
 * handles take: the least at its start, the most, and the least at its end. Null when they do not meet
 * between the points.
 */
function closest([x0, y0], [x3, y3], [ux, uy], [vx, vy], [from, most, to], spots) {
  const [cx, cy] = [x3 - x0, y3 - y0],
    chord = Math.hypot(cx, cy),
    det = ux * vy - uy * vx,
    s = (cx * vy - cy * vx) / det,
    t = (cx * uy - cy * ux) / det
  if (Math.abs(det) < 0.02 || !(Math.min(s, t) > chord * 0.02)) return null
  const n = spots.length,
    steps = spots.map(([x, y], k) => {
      const [px, py] = k ? spots[k - 1] : [x0, y0]
      return Math.hypot(x - px, y - py)
    }),
    long = [...steps, Math.hypot(x3 - spots[n - 1][0], y3 - spots[n - 1][1])],
    whole = long.reduce((a, b) => a + b, 0),
    x = [x0, x0, x3, x3],
    y = [y0, y0, y3, y3]
  let way = 0
  const times = steps.map((d) => (way += d) / whole)
  for (let round = 0; round < 5; round++) {
    // The best length of both handles. A long stretch between two places counts more.
    let [a, b, c, p, q] = [0, 0, 0, 0, 0]
    spots.forEach(([px, py], k) => {
      const { w } = spot(x, y, times[k]),
        dx = px - x0 * (w[0] + w[1]) - x3 * (w[2] + w[3]),
        dy = py - y0 * (w[0] + w[1]) - y3 * (w[2] + w[3]),
        g = long[k] + long[k + 1]
      a += g * w[1] * w[1]
      b += g * w[1] * w[2] * (ux * vx + uy * vy)
      c += g * w[2] * w[2]
      p += g * w[1] * (dx * ux + dy * uy)
      q += g * w[2] * (dx * vx + dy * vy)
    })
    const f = clamp((p * c - q * b) / (a * c - b * b), s * from, s * most),
      g = clamp((q - f * b) / c, t * to, t * most)
    x[1] = x0 + ux * f
    y[1] = y0 + uy * f
    x[2] = x3 + vx * g
    y[2] = y3 + vy * g
    spots.forEach(([px, py], k) => {
      for (let i = 0; i < 2; i++) {
        const at = spot(x, y, times[k]),
          by = ((px - at.x) * at.dx + (py - at.y) * at.dy) / (at.dx * at.dx + at.dy * at.dy) / 2
        times[k] = clamp(times[k] + by, 0.002, 0.998)
      }
    })
  }
  return { x, y, times, open: Math.min(s, t) / chord, chord }
}

/**
 * How much of the way to where both ends would meet a handle takes. A straight stretch before a cut only
 * looks right when it is level or upright, so a leaning end gets a rounder curve.
 */
const SQUARE = 0.86,
  ROUND = 0.6,
  /** With less of it, a curve looks pointed where it begins. Only a cut may have that. */
  POINTED = 0.4,
  SHORT = 0.2,
  /** A single curve stands for a way that is not further off than this share of its size. */
  CLOSE = [0.12, 0.08],
  /** Ends that differ by this many degrees on average begin to become one curve, and are one. */
  APART = [4 * RAD, 10 * RAD],
  /** The same for how uneven the way is on one of its sides. */
  ROUGH = [2 * RAD, 6 * RAD],
  /** A single curve can not turn by this much. A long hook stays as it is. */
  HOOK = [105 * RAD, 85 * RAD]

/** Draws a way to a cut as one curve that is as close to it as possible, in all three drawings. */
function single({ flags }, { prev, next }, { row, outer, aims }, drawings, shares, need) {
  const size = row.length - 1,
    [a, b] = [row[0], row[size]],
    before = row[1] === next[a] ? prev[a] : next[a]
  let most = 0
  const found = drawings.map(({ xs, ys }, l) => {
    // How the drawings come back from the cut, by their shares.
    let sum = 0,
      apart = 0,
      square = 0
    const first = aims[shares.findIndex(Boolean)][l]
    shares.forEach((share, m) => share && (sum += share * wrap(aims[m][l] - first)))
    shares.forEach((share, m) => {
      if (!share) return
      const off = wrap(aims[m][l] - first) - sum
      apart += share * Math.abs(off)
      square += share * off * off
    })
    most = Math.max(most, apart)
    const [mean, spread] = [first + sum, Math.sqrt(square)]
    const toward = (i, k) => {
      const [x, y] = [xs[k] - xs[i], ys[k] - ys[i]],
        l = Math.hypot(x, y)
      return l < 0.5 ? null : [x / l, y / l]
    }
    // A curve goes on in the direction of the line before it.
    let u = flags[before] !== HANDLE ? toward(before, a) : null
    for (let i = 1; !u && i < size; i++) u = toward(a, row[i])
    if (!u) return null
    // How far it turns until the cut. Where the drawings do not agree, the outer side takes the most even
    // bend, and the inner one at least some.
    const from = Math.atan2(u[1], u[0]),
      chord = wrap(Math.atan2(ys[b] - ys[a], xs[b] - xs[a]) - from),
      side = Math.sign(chord),
      turn = side * wrap(mean + Math.PI - from),
      even = 2 * side * chord,
      best = outer ? even : clamp(turn, even * 0.7, even),
      way = from + Math.PI + side * (turn + clamp(best - turn, -spread, spread)),
      v = [Math.cos(way), Math.sin(way)],
      limits = [POINTED, SQUARE + (ROUND - SQUARE) * ramp(Math.abs(lean(way)), 8 * RAD, 30 * RAD), SHORT]
    // Every point on the outline, and two places between each of them.
    const spots = []
    for (let k = 0; k < size; k += 3) {
      const [a, h, m, b] = row.slice(k, k + 4),
        [mx, my] = [(xs[h] + xs[m]) / 2, (ys[h] + ys[m]) / 2]
      spots.push([(xs[a] + 2 * xs[h] + mx) / 4, (ys[a] + 2 * ys[h] + my) / 4])
      spots.push([(mx + 2 * xs[m] + xs[b]) / 4, (my + 2 * ys[m] + ys[b]) / 4], [xs[b], ys[b]])
    }
    spots.pop()
    const curve = closest([xs[a], ys[a]], [xs[b], ys[b]], u, v, limits, spots)
    if (!curve) return null
    const places = curve.times.map((t) => spot(curve.x, curve.y, t)),
      off = Math.max(...places.map(({ x, y }, k) => Math.hypot(x - spots[k][0], y - spots[k][1])))
    return { u, v, places, by: ramp(curve.open, 0.03, 0.12) * ramp(off / curve.chord, ...CLOSE) }
  })
  if (!found.every(Boolean)) return
  const by = need * ramp(most, ...APART) * Math.min(...found.map((f) => f.by))
  if (!by) return
  drawings.forEach(({ xs, ys }, l) => {
    const { u, v, places } = found[l],
      last = [xs[b], ys[b]]
    const move = (i, x, y) => {
      xs[i] += (x - xs[i]) * by
      ys[i] += (y - ys[i]) * by
    }
    let [x, y, ax, ay] = [xs[a], ys[a], ...u]
    for (let k = 0; k < size; k += 3) {
      const at = places[k + 2],
        long = at ? Math.hypot(at.dx, at.dy) : 1,
        [x2, y2, bx, by] = at ? [at.x, at.y, -at.dx / long, -at.dy / long] : [...last, ...v],
        [gx, gy] = [x2 - x, y2 - y],
        whole = Math.hypot(gx, gy),
        det = ax * by - ay * bx
      // A piece of a quadratic: its two halves have their handles halfway to where its ends would meet.
      let [p, q] = [(gx * by - gy * bx) / det, (gx * ay - gy * ax) / det]
      if (!(Math.min(p, q) > whole * 0.1 && Math.max(p, q) < whole * 2)) p = q = whole / 2
      move(row[k + 1], x + (ax * p) / 2, y + (ay * p) / 2)
      move(row[k + 2], x2 + (bx * q) / 2, y2 + (by * q) / 2)
      if (at) move(row[k + 3], x2, y2)
      ;[x, y, ax, ay] = [x2, y2, -bx, -by]
    }
  })
}

/** The three drawings of a mixture, by weight. `shares` says what every member of the form adds to it. */
export function blend(form, shares, around) {
  const { count, points } = form
  const drawings = [0, 1, 2].map((l) => {
    const out = [new Float64Array(count), new Float64Array(count)]
    shares.forEach((share, m) => {
      if (!share) return
      out.forEach((list, axis) => {
        const from = ((m * 3 + l) * 2 + axis) * count
        for (let i = 0; i < count; i++) list[i] += (share / 2) * points[from + i]
      })
    })
    return { xs: out[0], ys: out[1] }
  })
  if (shares.filter(Boolean).length > 1) {
    form.cuts ??= cuts(form, around)
    for (const ways of form.cuts) {
      const shapes = ways.flatMap(({ row }) => drawings.map((d) => shape(d, row))),
        need = ramp(Math.max(...shapes.map((s) => s.uneven)), ...ROUGH),
        short = ramp(Math.max(...shapes.map((s) => s.turn)), ...HOOK)
      for (const way of ways) single(form, around, way, drawings, shares, need * short)
    }
  }
  return drawings
}
