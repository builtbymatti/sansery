/**
 * Squareness of a mixture.
 *
 * A mixture has points wherever one of its typefaces has one, so nothing here depends on where they
 * lie. Between two places where an outline is level or upright, it makes a quarter turn at most. Each
 * of those turns gets squarer as a whole: a smooth map moves the places on it and turns the outline
 * there along, and the handles follow from both.
 */
import { HANDLE } from './match.js'

const RAD = Math.PI / 180
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const ease = (t) => t * t * (3 - 2 * t)
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]]
const cross = (a, b) => a[0] * b[1] - a[1] * b[0]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
const halfway = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
/** The angle from one direction to another, from minus to plus half a turn. */
const between = (a, b) => Math.atan2(cross(a, b), dot(a, b))

/**
 * Counters stop at a distance from the edge behind them, or the arch of n would come off its stem.
 * Lean is how far upright strokes move to the right with every unit up.
 */
export function squared({ xs, ys, flags, ends }, amount, keep, lean = 0) {
  const k = amount > 0 ? amount * 0.0036 : amount * 0.0044,
    contours = ends.map((end, i) => trace(xs, ys, flags, i ? ends[i - 1] + 1 : 0, end + 1)),
    curves = contours.flatMap((contour) => (contour.turns = turnsOf(contour, lean)))
  const rim = contours.flatMap(({ turns }) => turns.map((turn) => turn.from)),
    counters = []
  for (const turn of curves) {
    if (!turn.corner) continue
    turn.map = squarer(turn, k)
    // Ink lies to the right. A corner on that side means that the curve moves into the ink.
    if (k > 0 && cross(minus(turn.to, turn.from), minus(turn.corner, turn.from)) < 0) counters.push(turn)
    else for (const place of turn.trail) rim.push(turn.map(place))
  }
  for (const turn of counters) {
    // The curve stays between its ends and its corner.
    const [left, right, bottom, top] = [0, 1].flatMap((i) => {
        const all = [turn.from[i], turn.to[i], turn.corner[i]]
        return [Math.min(...all) - keep, Math.max(...all) + keep]
      }),
      near = rim.filter(([x, y]) => x > left && x < right && y > bottom && y < top)
    const thin = (map) =>
      turn.trail.some((place) => {
        const [x, y] = map(place),
          [dx, dy] = [turn.corner[0] - x, turn.corner[1] - y],
          ahead = Math.hypot(dx, dy) / 2
        for (const [px, py] of near)
          if (Math.hypot(px - x, py - y) < keep && (px - x) * dx + (py - y) * dy > ahead) return true
        return false
      })
    if (!thin(turn.map)) continue
    let low = 0,
      high = k
    for (let step = 0; step < 6; step++) {
      const middle = (low + high) / 2
      if (thin(squarer(turn, middle))) high = middle
      else low = middle
    }
    turn.map = squarer(turn, low)
  }
  for (const contour of contours) redraw(contour, xs, ys)
}

/** An outline in sections from one point to the next, and in arcs with one handle each. */
function trace(xs, ys, flags, from, to) {
  const at = (i) => [xs[i], ys[i]],
    places = [],
    sections = [],
    arcs = []
  for (let i = from; i < to; i++) if (flags[i] !== HANDLE) places.push(i)
  places.forEach((a, k) => {
    const b = places[(k + 1) % places.length],
      next = (i) => (i + 1 < to ? i + 1 : from),
      handles = []
    for (let i = next(a); i !== b; i = next(i)) handles.push(i)
    const [p, q] = [at(a), at(b)],
      way = minus(q, p),
      far = Math.hypot(...way)
    if (!handles.length && far < 0.01) return
    const ways = handles.map(at),
      section = { a, b, handles, first: arcs.length }
    if (!ways.length) arcs.push([p, halfway(p, q), q])
    ways.forEach((h, j) =>
      arcs.push([j ? halfway(ways[j - 1], h) : p, h, j < ways.length - 1 ? halfway(h, ways[j + 1]) : q]),
    )
    // A straight section ends a curve next to it. One that bends a little does so in part.
    const off = Math.max(
      ...[minus(ways[0] ?? q, p), minus(q, ways.at(-1) ?? p)].map((d) =>
        far > 2 && Math.hypot(...d) > 0.5 ? Math.abs(between(way, d)) : 0,
      ),
    )
    section.straight = 1 - ease(clamp((off / RAD - 0.6) / 2.6, 0, 1))
    sections.push(section)
  })
  return { arcs, sections }
}

const bent = ([p, h, q], t) => {
  const u = 1 - t
  return [0, 1].map((i) => u * u * p[i] + 2 * u * t * h[i] + t * t * q[i])
}
/** The direction of an arc on the way. A handle right next to a point says nothing. */
const heading = ([p, h, q], t) => {
  const [a, b] = [minus(h, p), minus(q, h)],
    d = [0, 1].map((i) => (1 - t) * a[i] + t * b[i])
  return Math.hypot(...d) > 0.05 ? d : minus(q, p)
}

/** An arc of just a few units points anywhere, so it says nothing about the direction of an outline. */
const SPECK = 3

/** The parts of an outline between two places where it is level, upright or has a corner. */
function turnsOf({ arcs, sections }, lean) {
  const n = arcs.length,
    counts = arcs.map(([p, h, q]) => Math.hypot(...minus(h, p)) + Math.hypot(...minus(q, h)) > SPECK)
  if (counts.filter(Boolean).length < 2) return []
  /** The closest arc that counts, from one on and in one direction. */
  const real = (i, step) => {
    while (!counts[((i % n) + n) % n]) i += step
    return i
  }
  const stops = new Set(),
    straightened = ([x, y]) => [x - y * lean, y]
  arcs.forEach((arc, i) => {
    if (!counts[i]) return
    const last = real(i - 1, -1),
      [before, start, end] = [heading(arcs[(last + n) % n], 1), heading(arc, 0), heading(arc, 1)]
    if (Math.abs(between(before, start)) > 12 * RAD) stops.add(i).add((last + 1 + n) % n)
    for (const axis of [0, 1]) {
      const [a, b, c] = [before, start, end].map((d) => straightened(d)[axis])
      if (a * b <= 0) stops.add(i)
      if (b * c < 0) stops.add(i + b / (b - c))
    }
  })
  const point = (u) => {
      const i = Math.floor(u)
      return bent(arcs[i % n], u - i)
    },
    /** The direction before or after a place. */
    along = (u, after) => {
      const i = Math.floor(u)
      if (u > i && counts[i % n]) return heading(arcs[i % n], u - i)
      const j = after ? real(i, 1) : real(u > i ? i : i - 1, -1)
      return heading(arcs[((j % n) + n) % n], after ? 0 : 1)
    }
  // Where a curve starts to bend the other way, one turn ends and another begins.
  const ordered = [...stops].sort((a, b) => a - b)
  ordered.forEach((from, i) => {
    const to = ordered[i + 1] ?? ordered[0] + n
    let angle = 0,
      last = along(from, true),
      most = 3 * RAD,
      split
    const joints = []
    for (let u = Math.floor(from) + 1; u < to; u++) {
      for (const d of [along(u, false), along(u, true)]) {
        angle += between(last, d)
        last = d
      }
      joints.push([u, angle])
    }
    angle += between(last, along(to, false))
    for (const [u, now] of joints) {
      const beyond = Math.max(now - Math.max(0, angle), Math.min(0, angle) - now)
      if (beyond > most) [most, split] = [beyond, u]
    }
    if (split !== undefined) stops.add(split % n)
  })
  /** The section that holds a place, looking one way or the other. */
  const holds = (u, step) => {
      const v = (((step > 0 ? u : u - 1e-9) % n) + n) % n
      let k = sections.length - 1
      while (k > 0 && sections[k].first > v) k--
      const end = sections[k + 1]?.first ?? n
      return [k, step > 0 ? end - v : v - sections[k].first]
    },
    /** Past the straight sections next to a stop. */
    past = (u, step, most) => {
      let share = 1,
        by = 0,
        at = u
      for (let guard = 0; guard < 8 && share > 0.01 && by < most; guard++) {
        const [k, left] = holds(at, step)
        share *= sections[k].straight
        by += left * share
        at += step * left
      }
      return u + step * Math.min(by, most)
    },
    pairs = () => {
      const all = [...stops].sort((a, b) => a - b)
      return all.map((stop, i) => {
        const next = all[i + 1] ?? all[0] + n
        return { stop, next, u0: past(stop, 1, next - stop), u1: past(next, -1, next - stop) }
      })
    }
  // A long straight piece in the middle makes two turns of one, like those around the middle of §.
  for (const { u0, u1 } of pairs()) {
    let whole = 0
    for (let i = Math.floor(u0); i < u1; i++)
      whole += Math.hypot(...minus(point(Math.min(i + 1, u1)), point(Math.max(i, u0))))
    const pieces = []
    for (const round of [0, n])
      sections.forEach(({ first, straight }, k) => {
        const [from, to] = [first + round, (sections[k + 1]?.first ?? n) + round]
        if (from < u0 || to > u1 || straight < 0.5) return
        const last = pieces.at(-1)
        if (last?.to === from) last.to = to
        else pieces.push({ from, to })
      })
    for (const { from, to } of pieces)
      if (Math.hypot(...minus(point(to), point(from))) > whole * 0.3) stops.add(from % n).add(to % n)
  }
  return pairs().map(({ stop, next, u0, u1 }) => {
    const turn = { u0: stop, u1: next, from: point(stop), to: point(next) }
    if (u1 - u0 < 1e-3) return turn
    const [A, B] = [point(u0), point(u1)],
      [a, b] = [along(u0, true), minus([0, 0], along(u1, false))],
      way = Math.abs(between(a, minus([0, 0], b))) / RAD,
      det = cross(a, b),
      [u, v] = [cross(minus(B, A), b) / det, cross(minus(B, A), a) / det]
    if (way < 38 || way > 142 || !(u > 0 && v > 0)) return turn
    const trail = []
    for (let i = Math.floor(u0); i < u1; i++) {
      const [low, high] = [Math.max(u0 - i, 0), Math.min(u1 - i, 1)]
      for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const s = low + (high - low) * t
        trail.push(bent(arcs[i % n], s))
      }
    }
    return Object.assign(turn, {
      from: A,
      to: B,
      u0,
      u1,
      trail,
      corner: [A[0] + a[0] * u, A[1] + a[1] * u],
      // Not much of a corner to go to where a curve hardly turns, such as at the ends of an open C.
      bendy: ease(clamp((way - 38) / 37, 0, 1)),
    })
  })
}

/**
 * The size of a place, and how that grows in both directions. It is 1 on a quarter curve that is as
 * soft as those of the base: two arcs that meet in the middle, at c of both ways.
 */
function size([p, q], c) {
  const [x, y] = [Math.abs(p), Math.abs(q)],
    [far, near] = x > y ? [x, y] : [y, x],
    m = near / (far || 1),
    h = 2 * c - 1,
    // How far along its arc the curve crosses the way to this place.
    t = (2 * m) / (2 * h + Math.sqrt(4 * h * h + 4 * (c - 2 * h + m * (1 - c)) * m) || 1),
    [u, v] = [1 - (1 - c) * t * t, 2 * h * t * (1 - t) + c * t * t],
    [nu, nv] = [2 * h * (1 - 2 * t) + 2 * c * t, 2 * (1 - c) * t],
    r = u * nu + v * nv,
    [gx, gy] = x > y ? [nu / r, nv / r] : [nv / r, nu / r]
  return [far / u, Math.sign(p) * gx, Math.sign(q) * gy]
}

/**
 * The map that makes a turn squarer, or more pointed with a negative amount. How square it is already
 * gets measured where it is closest to the corner. With a direction, that turns along.
 */
function squarer({ from, to, corner, trail, bendy }, amount) {
  // The turn in parts of its two ways: it leads from 1, 0 to 0, 1, and the corner is 1, 1.
  const [ux, uy] = minus(corner, to),
    [vx, vy] = minus(corner, from),
    det = ux * vy - uy * vx,
    origin = [from[0] - ux, from[1] - uy],
    parts = ([x, y]) => [(x * vy - y * vx) / det, (ux * y - uy * x) / det],
    k = amount * bendy
  let closest = 0.5
  const ways = [[1, 0], ...trail.map((place) => parts(minus(place, origin))), [0, 1]]
  ways.forEach(([p, q], j) => {
    const [x, y] = ways[j - 1] ?? [p, q]
    if (x - y > 0 !== p - q > 0) closest = Math.max(closest, x + ((p - x) * (x - y)) / (x - y - p + q))
  })
  // A circle passes the middle at 0.71. Close to 0.9, a curve looks like a box with round corners.
  const before = clamp(closest, 0.56, 0.98),
    after = k > 0 ? before + 1.72 * k * Math.max(0, 0.9 - before) : Math.max(0.55, before + 0.211 * k),
    // A turn that is not quite regular gets more so.
    calm = Math.min(1, Math.abs(k) * 2)
  return (place, way) => {
    const at = parts(minus(place, origin)),
      [r0, x0, y0] = size(at, before),
      [r1, x1, y1] = size(at, after),
      top = (1 - calm) * r0 + calm,
      by = top / r1,
      back = ([p, q]) => [p * ux + q * vx, p * uy + q * vy],
      moved = back([at[0] * by, at[1] * by])
    if (!way) return [origin[0] + moved[0], origin[1] + moved[1]]
    const d = parts(way),
      more = ((1 - calm) * (x0 * d[0] + y0 * d[1]) * r1 - top * (x1 * d[0] + y1 * d[1])) / (r1 * r1)
    return [
      [origin[0] + moved[0], origin[1] + moved[1]],
      back([d[0] * by + at[0] * more, d[1] * by + at[1] * more]),
    ]
  }
}

/** Points on their new places, and handles to match. */
function redraw({ arcs, sections, turns }, xs, ys) {
  const n = arcs.length,
    mapped = turns.filter((turn) => turn.map)
  if (!mapped.length) return
  /** The turn that holds a place between two points, or none. */
  const holds = (u) => {
      for (const turn of mapped)
        for (const v of [u, u + n]) if (v > turn.u0 - 1e-9 && v < turn.u1 + 1e-9) return turn
    },
    /** Place and direction after the change. */
    now = (u, arc, t, turn) => {
      const [place, way] = [bent(arc, t), heading(arc, t)]
      return turn ? turn.map(place, way) : [place, way]
    }
  const fresh = sections.map(({ a, b, handles, first }) => {
    const m = handles.length,
      arcsHere = arcs.slice(first, first + Math.max(1, m)),
      inside = arcsHere.map(
        (_, j) => holds(first + j + 0.5) ?? holds(first + j + 0.02) ?? holds(first + j + 0.98),
      )
    if (!inside.some(Boolean)) return null
    const [P, d0] = now(first, arcsHere[0], 0, holds(first + 1e-6)),
      [Q, d1] = now(first + arcsHere.length, arcsHere.at(-1), 1, holds(first + arcsHere.length - 1e-6))
    if (!m) return { P, Q, handles: [] }
    const start = [P[0] + d0[0], P[1] + d0[1]],
      end = [Q[0] - d1[0], Q[1] - d1[1]]
    if (m === 1) {
      const det = cross(d0, d1),
        u = cross(minus(Q, P), d1) / det,
        v = cross(minus(Q, P), d0) / -det
      return {
        P,
        Q,
        handles: [u > 0 && -v > 0 && u < 3 && -v < 3 ? [P[0] + d0[0] * u, P[1] + d0[1] * u] : start],
      }
    }
    if (m > 2)
      return {
        P,
        Q,
        handles: handles.map((_, j) => {
          if (!j) return start
          if (j === m - 1) return end
          const turn = holds(first + j + 0.5)
          return turn ? turn.map(arcsHere[j][1]) : arcsHere[j][1]
        }),
      }
    // Two handles: the curve touches the line between them in its middle. They lie where the line that
    // touches the new curve there meets the directions at both points.
    let s = 1,
      low = 0.15,
      high = 1.85,
      found = null
    for (let step = 0; step < 14; step++) {
      const j = s < 1 ? 0 : 1,
        [X, d] = now(first + s, arcsHere[j], s - j, holds(first + s)),
        u = cross(minus(X, P), d) / cross(d0, d),
        v = cross(minus(X, Q), d) / cross(d1, d),
        one = [P[0] + d0[0] * u, P[1] + d0[1] * u],
        two = [Q[0] + d1[0] * v, Q[1] + d1[1] * v],
        line = minus(two, one),
        good = u > 0 && v < 0 && u < 3 && v > -3 && dot(line, d) > 0,
        // Where the curve touches the line. On one parabola, this is half as far along as s.
        share = dot(minus(X, one), line) / dot(line, line)
      if (good && Math.abs(share - 0.5) < 0.03) found = [one, two]
      if (good && Math.abs(share - 0.5) < 0.004) break
      if (share < 0.5) low = s
      else high = s
      const next = s + (0.5 - share) * 2
      s = good && step < 5 && next > low && next < high ? next : (low + high) / 2
    }
    return { P, Q, handles: found ?? [start, end] }
  })
  sections.forEach(({ a, b, handles }, k) => {
    if (!fresh[k]) return
    const { P, Q, handles: places } = fresh[k]
    ;[xs[a], ys[a]] = P
    ;[xs[b], ys[b]] = Q
    handles.forEach((i, j) => ([xs[i], ys[i]] = places[j]))
  })
}
