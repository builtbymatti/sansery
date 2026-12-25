/**
 * Some typefaces draw the top of an A, the foot of a v and the corners of an N as a point. That is fine as
 * long as corners are sharp. Next to round corners and round ends it would be the only needle in a letter,
 * so such a tip opens first, the way it is drawn in a rounded cut. The two strokes that meet there tilt to
 * make room. They stay about as thick as they were, and the letter as high as it was.
 */
import { HANDLE } from './match.js'
import { around, through } from './strokes.js'

const RAD = Math.PI / 180
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const ramp = (v, from, to) => clamp((v - from) / (to - from), 0, 1)
const cross = (a, b) => a.ux * b.uy - a.uy * b.ux
const dot = (a, b) => a.ux * b.ux + a.uy * b.uy
/** Where two lines meet. */
const meet = (a, b) => {
  const s = ((b.x - a.x) * b.uy - (b.y - a.y) * b.ux) / cross(a, b)
  return [a.x + a.ux * s, a.y + a.uy * s]
}
/** How far a tip is open, in degrees, and how long its sides are at least, in stems. Both fade in. */
const NARROW = [15, 19],
  WIDE = [86, 78],
  LONG = [1.8, 2.3]
/** The side of a stroke goes on as long as it bends less than this. */
const STRAIGHT = Math.cos(35 * RAD)
/** Pieces shorter than this, compared with the long one beside them, belong to the notch at its end. */
const SHORT = 0.5
/** A notch moves towards its tip by this much of the way at most. */
const CLOSER = 0.35
/** A tip takes this much of the white beside it at most. */
const TAKEN = 0.3
/** Rises like its input at first, and never gets above `most`. */
const upTo = (most, v) => (most === Infinity ? v : most * Math.tanh(v / most))

/**
 * All tips of a letter that point up or down. The outline is cut into `pieces`, straight ones and curves.
 * Both sides of a tip have the pieces that go along with it: the ones on either side of the stroke, and
 * where they start. `notches` are the places between two strokes, from the end of one long piece to the
 * start of the next.
 */
export function tips(form, { rows, strokes }, { xs, ys, stem }) {
  const { next } = around(form),
    { flags, count } = form,
    inside = new Set(rows.flatMap((row) => row.slice(0, -1))),
    pieces = rows.slice(),
    straight = rows.length,
    line = (from, to) => through(xs[from], ys[from], xs[to], ys[to]),
    found = [],
    list = [],
    notches = []
  for (let i = 0; i < count; i++) {
    if (flags[i] === HANDLE || inside.has(i)) continue
    const piece = [i]
    do piece.push(next[piece.at(-1)])
    while (flags[piece.at(-1)] === HANDLE)
    pieces.push(piece)
  }
  for (let i = 0; i < count; i++) {
    const j = next[i]
    if (flags[i] === HANDLE || flags[j] === HANDLE) continue
    // Both corners may lie in the same place, and then one of the sides has them both.
    const own = (r) => r.length > 2 || r[0] !== i || r[1] !== j,
      a = pieces.findIndex((r) => own(r) && (r.at(-1) === i || (r.at(-1) === j && r.at(-2) === i))),
      b = pieces.findIndex((r) => own(r) && (r[0] === j || (r[0] === i && r[1] === j)))
    if (a < 0 || b < 0 || a === b) continue
    const [one, two] = [pieces[a].filter((k) => k !== j), pieces[b].filter((k) => k !== i)]
    if (one.length < 2 || two.length < 2) continue
    const p = line(one.at(a < straight ? 0 : -2), i),
      q = line(j, two.at(b < straight ? -1 : 1)),
      flat = line(i, j),
      open = 180 + Math.atan2(cross(p, q), dot(p, q)) / RAD
    if (open <= NARROW[0] || open >= WIDE[0]) continue
    // It points up or down. The foot of a counter has two such sides too, but it turns the other way.
    if (Math.abs(p.uy - q.uy) < 1.4 * Math.abs(p.ux - q.ux)) continue
    if (flat.l > 2 && (cross(p, flat) > 0 || cross(flat, q) > 0)) continue
    found.push({ i, j, a, b, way: Math.sign(p.uy), open })
    pieces[a] = one
    pieces[b] = two
  }
  if (!found.length) return { list }
  const starts = new Map(pieces.map((r, e) => [r[0], e])),
    stops = new Map(pieces.map((r, e) => [r.at(-1), e])),
    chords = pieces.map((r) => line(r[0], r.at(-1))),
    after = (e) => starts.get(pieces[e].at(-1)),
    before = (e) => stops.get(pieces[e][0])
  /** The direction a piece has at its start or its end. */
  const heading = (e, end) => {
    const r = pieces[e],
      l = e < straight ? chords[e] : end ? line(r.at(-2), r.at(-1)) : line(r[0], r[1])
    return l.l < 1 ? chords[e] : l
  }
  /** One side of a stroke: all pieces that go on from this one without a corner, one way or both. */
  const side = (e, ways = [true, false]) => {
    const all = [e]
    for (const on of ways)
      for (let a = e; ;) {
        const b = on ? after(a) : before(a)
        if (b === undefined || all.includes(b) || dot(chords[b], chords[e]) < STRAIGHT) break
        if (dot(heading(a, on), heading(b, !on)) < STRAIGHT) break
        all.push(b)
        a = b
      }
    return all
  }
  /**
   * The place between two long pieces. The points up to its bottom belong to the first one, the others to
   * the second one, and the bottom is a point of both or a short floor. Close to it, some typefaces draw
   * strokes thinner, so there it is narrower by `flare`.
   */
  const notch = (p, q, way, tip) => {
    const all = [p, ...way, q],
      floor = way.find((e) => Math.abs(chords[e].uy) < 0.5 && chords[e].l < stem * 0.5),
      turns = all.slice(1).map((e, k) => cross(heading(all[k], true), heading(e, false))),
      split = floor === undefined ? turns.indexOf(Math.max(...turns)) : way.indexOf(floor),
      first = [pieces[p].at(-1)].concat(...way.slice(0, split).map((e) => pieces[e].slice(1))),
      rest = way.slice(floor === undefined ? split : split + 1),
      last = rest.flatMap((e) => pieces[e].slice(0, -1)).concat(pieces[q][0]),
      between = (a, b) => Math.acos(clamp(-dot(a, b), -1, 1)),
      flare = between(chords[p], chords[q]) - between(chords[all[split]], chords[rest[0] ?? q])
    return { p, q, tip, first, last, floor, flare: Math.max(0, flare) }
  }
  for (const { i, j, a, b, way, open } of found) {
    const sides = [a, b].map((e, n) => {
      const outer = side(e, [n > 0]),
        last = pieces[outer.at(-1)],
        behind = strokes.flatMap(({ a, b, sure }) =>
          sure < 0.2 ? [] : outer.includes(a) ? [b] : outer.includes(b) ? [a] : [],
        )
      return {
        e,
        root: n ? last.at(-1) : last[0],
        moves: [...new Set([...outer, ...behind.flatMap((o) => side(o))])],
        behind,
      }
    })
    const long = Math.min(...sides.map(({ root }, n) => line(root, n ? j : i).l)) / stem,
      sure = ramp(open, ...NARROW) * ramp(open, ...WIDE) * ramp(long, ...LONG)
    if (!sure) continue
    // Outlines run clockwise: over the top to the right, and along the foot to the left.
    list.push({ i, j, way, sure, sides })
    // On the inside they run from the second stroke to the first one.
    for (const [n, step] of [
      [1, after],
      [0, before],
    ])
      for (const o of sides[n].behind) {
        const chain = side(o),
          most = Math.max(...chain.map((e) => chords[e].l))
        if (chords[o].l < most * SHORT) continue
        const way = []
        let e = step(o)
        while (e !== undefined && e !== o && way.length < 5 && chords[e].l < chords[o].l * SHORT) {
          way.push(e)
          e = step(e)
        }
        if (e === undefined || e === o || way.length === 5) continue
        const [p, q] = n ? [o, e] : [e, o]
        // A corner with a bar is no notch.
        if (cross(chords[p], chords[q]) < 0.15 || dot(chords[p], chords[q]) > -0.2) continue
        if (Math.abs(chords[p].uy) < 0.5 || Math.abs(chords[q].uy) < 0.5) continue
        if (!notches.some((all) => all.p === p))
          notches.push(notch(p, q, n ? way : way.reverse(), [i, j]))
      }
  }
  return { list, notches, pieces, starts, stops, straight }
}

/** Opens the tips of a letter so far that a circle with this radius fits in. Changes its points in place. */
export function open(form, { list, notches, pieces, starts, stops, straight }, { xs, ys }, radius) {
  if (!list.length || !(radius > 0)) return
  const ends = pieces.map((row) => [row[0], row.at(-1)]),
    line = (from, to, X = xs, Y = ys) => through(X[from], Y[from], X[to], Y[to]),
    was = ends.map(([a, b]) => line(a, b))
  /** How much white there is beside a tip, up to the next stroke of the letter. */
  const beside = (k, out, own) => {
    let least = Infinity
    was.forEach(({ x, y, ux, uy, l }, e) => {
      if (own.includes(e) || Math.abs(uy) < 0.3 || l < radius * 0.5) return
      // Strokes next to it may end a little earlier.
      const s = (ys[k] - y) / uy
      if (s < -radius || s > l + radius) return
      const far = (x + ux * s - xs[k]) * out
      if (far > 1) least = Math.min(least, far)
    })
    return least
  }
  /** All points after every tip has opened by its share, or nothing if that would turn a piece around. */
  const opened = (share) => {
    // How far both ends of every piece move to the side.
    const shift = pieces.map(() => [0, 0])
    for (const { i, j, way, sure, sides } of list) {
      // The flatter side makes most of the room, and an upright one stays.
      const lean = [line(sides[0].root, i), line(j, sides[1].root)].map(({ ux, uy }) =>
          Math.abs(ux / uy),
        ),
        part = lean.map((l) => l / (lean[0] + lean[1])),
        next = [was[sides[0].e], was[sides[1].e]]
      let more = 0
      // The strokes get steeper while they make room, and that takes a little more of it.
      for (let round = 0; round < 3; round++) {
        const room = next.reduce(
          (sum, { ux, uy, l }, n) =>
            sum + Math.tan(Math.atan2(Math.abs(uy) * l, ux * l * way - more * part[n]) / 2),
          0,
        )
        more = Math.max(0, radius * room - (xs[j] - xs[i]) * way)
      }
      sides.forEach(({ root, moves }, n) => {
        const out = way * (n ? 1 : -1),
          room = TAKEN * beside(n ? j : i, out, moves),
          by = share * sure * upTo(room, more * part[n]) * out,
          top = ys[n ? j : i]
        if (by)
          for (const e of moves)
            ends[e].forEach((k, end) => {
              shift[e][end] += by * clamp((ys[k] - ys[root]) / (top - ys[root]), 0, 1)
            })
      })
    }
    const [X, Y] = [Float64Array.from(xs), Float64Array.from(ys)],
      moved = shift.map(([a, b]) => Math.abs(a) + Math.abs(b) > 1e-6),
      now = ends.map(([a, b], e) => through(xs[a] + shift[e][0], ys[a], xs[b] + shift[e][1], ys[b])),
      done = new Set()
    for (const { i, j, sides } of list) {
      X[i] += shift[sides[0].e][1]
      X[j] += shift[sides[1].e][0]
      done.add(i).add(j)
    }
    // Notches go along with the long edges beside them. While these close in, they lose their flare.
    for (const { p, q, tip, first, last, floor, flare } of notches) {
      if ((!moved[p] && !moved[q]) || [...first, ...last].some((k) => done.has(k))) continue
      if (cross(was[p], was[q]) < 0.05) continue
      const [x, y] = meet(was[p], was[q]),
        // Strokes that get thinner towards their joint would close it like scissors and cut the tip in two.
        [tx, ty] = [xs, ys].map((V, axis) => (V[tip[0]] + V[tip[1]]) / 2 - (axis ? y : x)),
        [mx, my] =
          cross(now[p], now[q]) < 0.02
            ? [tx * 50, ty * 50]
            : meet(now[p], now[q]).map((v, axis) => v - (axis ? y : x)),
        far = Math.hypot(mx, my),
        most = CLOSER * Math.hypot(tx, ty),
        much = far < 1e-6 ? 0 : upTo(most, far) / far,
        [nx, ny] = [x + mx * much, y + my * much],
        [from, to] = [ends[p][0], ends[q][1]]
      now[p] = through(xs[from] + shift[p][0], ys[from], nx, ny)
      now[q] = through(nx, ny, xs[to] + shift[q][1], ys[to])
      const closed =
          Math.acos(clamp(-dot(was[p], was[q]), -1, 1)) - Math.acos(clamp(-dot(now[p], now[q]), -1, 1)),
        left = 1 - clamp(closed / Math.max(flare, 1e-6), 0, 1)
      // Every point keeps its place along its edge.
      const follow = (e, k) => {
        const [a, b] = [was[e], now[e]],
          [dx, dy] = [xs[k] - x, ys[k] - y],
          s = dx * a.ux + dy * a.uy,
          d = (dx * a.nx + dy * a.ny) * left,
          // A flare may reach deeper than the place where both edges would meet.
          on = (e === p ? s > 0 : s < 0) ? s * left : s
        return [nx + b.ux * on + b.nx * d, ny + b.uy * on + b.ny * d]
      }
      for (const k of first) [X[k], Y[k]] = follow(p, k)
      for (const k of last) {
        const [x, y] = follow(q, k),
          both = k === first.at(-1)
        ;[X[k], Y[k]] = both ? [(X[k] + x) / 2, (Y[k] + y) / 2] : [x, y]
      }
      if (floor !== undefined) {
        // A floor stays as wide as it was.
        const [a, b] = ends[floor],
          less = Math.hypot(xs[b] - xs[a], ys[b] - ys[a]) - Math.hypot(X[b] - X[a], Y[b] - Y[a]),
          back = less / Math.max(0.1, Math.hypot(now[p].ux + now[q].ux, now[p].uy + now[q].uy))
        X[a] -= now[p].ux * back
        Y[a] -= now[p].uy * back
        X[b] += now[q].ux * back
        Y[b] += now[q].uy * back
      }
      for (const k of [...first, ...last]) done.add(k)
    }
    /** The line of a piece at its start or its end. A curve has another direction there. */
    const at = (e, end) => {
      const h = pieces[e].at(end ? -2 : 1),
        { x, y, ux, uy, l } = was[e]
      if (e < straight || l < 1) return now[e]
      const t = clamp(((xs[h] - x) * ux + (ys[h] - y) * uy) / l, 0, 1),
        hx = xs[h] + shift[e][0] + (shift[e][1] - shift[e][0]) * t,
        k = ends[e][end],
        kx = xs[k] + shift[e][end]
      if (Math.hypot(hx - kx, ys[h] - ys[k]) < 1) return now[e]
      return end ? through(hx, ys[h], kx, ys[k]) : through(kx, ys[k], hx, ys[h])
    }
    for (const [k, q] of starts) {
      const p = stops.get(k)
      if (done.has(k) || (!moved[p] && !moved[q])) continue
      const [a, b] = [at(p, 1), at(q, 0)]
      if (Math.abs(cross(a, b)) > 0.25) [X[k], Y[k]] = meet(a, b)
      else X[k] += moved[p] && moved[q] ? (shift[p][1] + shift[q][0]) / 2 : shift[p][1] + shift[q][0]
    }
    // Points on the way keep their place between both ends of their piece.
    pieces.forEach((row, e) => {
      const [a, b] = ends[e],
        { x, y, ux, uy, l } = was[e],
        from = [X[a] - xs[a], Y[a] - ys[a]],
        to = [X[b] - xs[b], Y[b] - ys[b]]
      if (![...from, ...to].some(Boolean)) return
      for (const k of row.slice(1, -1)) {
        if (done.has(k)) continue
        const t = l < 1 ? 0.5 : clamp(((xs[k] - x) * ux + (ys[k] - y) * uy) / l, 0, 1)
        X[k] = xs[k] + from[0] + (to[0] - from[0]) * t
        Y[k] = ys[k] + from[1] + (to[1] - from[1]) * t
      }
    })
    const sound = ends.every(([a, b], e) => {
      const l = line(a, b, X, Y)
      return was[e].l < 8 || (dot(l, was[e]) > 0.8 && l.l > was[e].l * 0.3)
    })
    return sound ? [X, Y] : null
  }
  let points = opened(1)
  if (!points)
    for (let step = 0.5, share = 0.5; step > 0.03;) {
      const less = opened(share)
      step /= 2
      share += less ? step : -step
      points = less ?? points
    }
  if (points) for (let k = 0; k < form.count; k++) [xs[k], ys[k]] = [points[0][k], points[1][k]]
}
