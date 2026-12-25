/**
 * Keeps leaning strokes even when a letter gets narrower or wider. Stems and bars are easy: x and y are
 * read at the weights that make them right. The diagonals of N, k and z come out too thin or too dark
 * that way. So each of them is measured, and its edges move until it is as thick as it was drawn.
 *
 * The silhouette stays. A pointed top or the corner of a z keeps its place, and the edge turns around
 * it. All other corners slide along the edge next to them.
 *
 * Strokes also have to hold together where they meet. The lightest and the narrowest cuts would leave
 * next to nothing of a thin joint, so its notches move apart again.
 */
import { EDGE, HANDLE, STOP } from './match.js'

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const bell = (t) => t * t * (3 - 2 * t)
/** Below this, two edges at a corner count as one smooth line. The value is the sine of the turn. */
const SMOOTH = 0.2

/** The outline of a drawing with points in short straight pieces. */
export function trace({ xs, ys, on, ends }, add) {
  let start = 0
  for (const end of ends) {
    const n = end - start + 1,
      at = (k) => start + (k % n)
    for (let k = 0; k < n; k++) {
      const [h, i, j] = [at(k + n - 1), at(k), at(k + 1)]
      if (on[i]) {
        if (on[j]) add(xs[i], ys[i], xs[j], ys[j])
        continue
      }
      const [ax, ay] = on[h] ? [xs[h], ys[h]] : [(xs[h] + xs[i]) / 2, (ys[h] + ys[i]) / 2],
        [bx, by] = on[j] ? [xs[j], ys[j]] : [(xs[i] + xs[j]) / 2, (ys[i] + ys[j]) / 2]
      let [x, y] = [ax, ay]
      for (const t of [0.25, 0.5, 0.75, 1]) {
        const u = 1 - t,
          nx = u * u * ax + 2 * u * t * xs[i] + t * t * bx,
          ny = u * u * ay + 2 * u * t * ys[i] + t * t * by
        add(x, y, nx, ny)
        x = nx
        y = ny
      }
    }
    start = end + 1
  }
}
/** Places from the left to the right of a letter where the white between its level strokes is measured. */
const PLACES = Array.from({ length: 48 }, (_, i) => (i + 6.5) / 60)
/**
 * The white between the level strokes of a letter: at each place all gaps from low to high, in the light,
 * the regular and the black drawing. It is measured once. Gaps that close in a heavier cut would
 * otherwise be missing there, and the letter would change its mind from one weight to the next.
 */
export function gaps({ flags, ends }, drawings, lowest) {
  const on = Array.from(flags, (f) => +(f !== HANDLE)),
    all = drawings.map(({ xs, ys }) => {
      const [left, right] = [Math.min(...xs), Math.max(...xs)],
        places = PLACES.map((t) => ({ x: left + (right - left) * t, hits: [] }))
      trace({ xs, ys, on, ends }, (x0, y0, x1, y1) => {
        for (const { x, hits } of places)
          if (x0 <= x !== x1 <= x) hits.push([y0 + ((y1 - y0) * (x - x0)) / (x1 - x0), x0 < x1 ? 1 : -1])
      })
      return places.map(({ hits }) => {
        const out = []
        let depth = 0,
          from = null
        hits.sort((a, b) => a[0] - b[0])
        for (const [y, turn] of hits) {
          if (!depth && from !== null) out.push(y - from)
          depth += turn
          if (!depth) from = y
        }
        return lowest ? out.slice(0, 1) : out
      })
    }),
    found = all[1].flatMap((list, i) => {
      const [light, , black] = all.map((places) => places[i])
      return list.length && light.length === list.length && black.length === list.length
        ? [list.map((v, k) => [light[k], v, black[k]])]
        : []
    })
  return found.length < 6 ? [] : found
}
/**
 * The level that leaves enough white between strokes this close: `least` in the narrowest third of all
 * places. `thick` says how thick the strokes are at a level. Where thinner ones would not make more room,
 * they stay as they are.
 */
export function roomy(found, least, level, thick) {
  if (!found.length) return level
  const n = found.length / 3,
    white = (level) => {
      const l = level < 1 ? 0 : 1,
        rows = found.map((list) => Math.min(...list.map((g) => g[l] + (g[l + 1] - g[l]) * (level - l))))
      return rows.sort((a, b) => a - b).reduce((sum, v, i) => sum + v * clamp(n - i, 0, 1), 0) / n
    },
    full = thick(level),
    // What is missing of the white, and what is missing of the strokes.
    cost = (level) => Math.max(0, 1 - white(level) / least) ** 2 + (1 - thick(level) / full) ** 2
  let [at, best, step] = [level, cost(level), 0.16]
  if (best < 1e-6) return level
  while (step > 0.002) {
    const next = at - step,
      now = cost(next)
    if (now < best && level - next < 1.6) [at, best] = [next, now]
    else {
      at = Math.min(level, at + step / 2)
      best = cost(at)
      step /= 4
    }
  }
  return at
}

/** The points before and after each point. */
export function around(form) {
  if (form.around) return form.around
  const { ends, count } = form,
    next = new Int32Array(count),
    prev = new Int32Array(count)
  let start = 0
  for (const end of ends) {
    for (let i = start; i <= end; i++) {
      next[i] = i === end ? start : i + 1
      prev[next[i]] = i
    }
    start = end + 1
  }
  return (form.around = { next, prev })
}
/**
 * Straight edges, each as a row of points. Points on the way belong to other typefaces that bend there,
 * and a line can be a curve in one of them. Bends up to `slack` count as straight. The first drawing
 * leads, and all others have to agree.
 */
function straight({ flags, ends }, drawings) {
  const [{ xs, ys }] = drawings
  const rows = []
  let start = 0
  for (const end of ends) {
    const n = end - start + 1,
      place = (k) => start + (((k % n) + n) % n)
    /** All points between two others are on the line between them, in order. */
    const level = (a, b) => drawings.every((drawing) => flat(drawing, a, b))
    const flat = ({ xs, ys, slack }, a, b) => {
      const i = place(a),
        dx = xs[place(b)] - xs[i],
        dy = ys[place(b)] - ys[i],
        l = Math.hypot(dx, dy)
      if (!l) return b === a + 1
      let last = -1
      for (let k = a + 1; k < b; k++) {
        const x = xs[place(k)] - xs[i],
          y = ys[place(k)] - ys[i],
          s = (x * dx + y * dy) / l
        if (Math.abs(x * dy - y * dx) / l > slack || s < last - 0.5 || s > l + 0.5) return false
        last = s
      }
      return true
    }
    // Begin where the outline turns most, so no line starts in its own middle.
    let first = 0,
      most = -1
    for (let k = 0; k < n; k++) {
      if (!flags[place(k)]) continue
      const [a, b, c] = [place(k - 1), place(k), place(k + 1)],
        [ux, uy, vx, vy] = [xs[b] - xs[a], ys[b] - ys[a], xs[c] - xs[b], ys[c] - ys[b]],
        turn = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy))
      if (turn > most) [first, most] = [k, turn]
    }
    for (let k = first; k < first + n;) {
      let far = k + 1
      while (far < first + n && level(k, far + 1)) far++
      while (far > k && !flags[place(far)]) far--
      if (far > k && flags[place(k)])
        rows.push(Array.from({ length: far - k + 1 }, (_, i) => place(k + i)))
      k = Math.max(k + 1, far)
      while (k < first + n && !flags[place(k)]) k++
    }
    start = end + 1
  }
  return rows
}

/** A line through two points: direction, length and the normal that points into the ink. */
export function through(x, y, x2, y2) {
  const l = Math.hypot(x2 - x, y2 - y) || 1e-9,
    [ux, uy] = [(x2 - x) / l, (y2 - y) / l]
  return { x, y, ux, uy, nx: uy, ny: -ux, l }
}

const ramp = (v, from, to) => clamp((v - from) / (to - from), 0, 1)
/** How much an edge leans, from level or upright to a diagonal. */
const leaning = ({ ux, uy }) => ramp(Math.min(Math.abs(ux), Math.abs(uy)), 0.03, 0.08)
/** How much white there is on a way through a letter that starts in its ink. */
function white(outline, x, y, x2, y2) {
  const [dx, dy] = [x2 - x, y2 - y],
    l = Math.hypot(dx, dy),
    hits = []
  for (let k = 0; k < outline.length; k += 4) {
    const a = (outline[k] - x) * dy - (outline[k + 1] - y) * dx,
      b = (outline[k + 2] - x) * dy - (outline[k + 3] - y) * dx
    if (a > 0 === b > 0) continue
    const t = a / (a - b),
      s =
        (outline[k] + (outline[k + 2] - outline[k]) * t - x) * dx +
        (outline[k + 1] + (outline[k + 3] - outline[k + 1]) * t - y) * dy
    if (s > l && s < l * (l - 1)) hits.push([s / l, a > 0 ? 1 : -1])
  }
  hits.sort((a, b) => a[0] - b[0])
  let [depth, from, sum] = [1, 0, 0]
  for (const [s, turn] of hits) {
    if (depth <= 0) sum += s - from
    depth += turn
    from = s
  }
  return depth <= 0 ? sum + l - from : sum
}
/**
 * Pairs of edges that lean, run side by side and have ink between them. `sure` fades in and out, so
 * a pair never shows up all at once while a slider moves.
 */
function pairs(edges, { rows, starts, stops }, thickest, { flags, ends }, { xs, ys }) {
  const out = []
  let outline = null
  // A stem or a bar that goes on without a corner runs into a curve, and that is no stroke of its own.
  const own = edges.map((p, e) =>
    [stops.get(rows[e][0]), starts.get(rows[e].at(-1))].reduce((own, k) => {
      const q = edges[k]
      if (!q || p.ux * q.ux + p.uy * q.uy < 0) return own
      const turn = Math.abs(p.ux * q.uy - p.uy * q.ux)
      return (
        own * (1 - (1 - leaning(q)) * ramp(turn, SMOOTH * 1.25, SMOOTH * 0.75) * ramp(q.l / p.l, 0.5, 1))
      )
    }, leaning(p)),
  )
  for (let a = 0; a < edges.length; a++) {
    const p = edges[a]
    if (!own[a] || p.l < 9) continue
    for (let b = a + 1; b < edges.length; b++) {
      const q = edges[b],
        against = -(p.ux * q.ux + p.uy * q.uy)
      if (q.l < 9 || against < 0.92) continue
      // The part of p that has q on its other side.
      const near = (q.x - p.x) * p.ux + (q.y - p.y) * p.uy,
        far = near + q.l * (q.ux * p.ux + q.uy * p.uy),
        from = Math.max(0, far),
        to = Math.min(p.l, near)
      if (to - from < 1) continue
      const nx = p.nx - q.nx,
        ny = p.ny - q.ny,
        n = Math.hypot(nx, ny),
        s = (from + to) / 2,
        [x, y] = [p.x + p.ux * s, p.y + p.uy * s],
        back = (x - q.x) * q.ux + (y - q.y) * q.uy
      const thick = ((q.x + q.ux * back - x) * nx + (q.y + q.uy * back - y) * ny) / n
      const sure =
        own[a] *
        ramp((to - from) / thick, 0.1, 0.6) *
        ramp(Math.min(p.l, q.l), 9, 16) *
        ramp(against, 0.92, 0.96) *
        ramp(thick, 2, 6) *
        ramp(thick, thickest * 1.08, thickest * 0.92)
      if (!sure) continue
      if (!outline) {
        outline = []
        trace({ xs, ys, on: Array.from(flags, (f) => +(f !== HANDLE)), ends }, (...way) =>
          outline.push(...way),
        )
      }
      // The next stroke has edges as well. Only the ones of this stroke have no white in between.
      const gap = Math.min(
        ...[0.5, 0.25, 0.75].map((share) => {
          const s = from + (to - from) * share,
            [x, y] = [p.x + p.ux * s, p.y + p.uy * s],
            far = (x - q.x) * q.ux + (y - q.y) * q.uy
          return white(outline, x, y, q.x + q.ux * far, q.y + q.uy * far)
        }),
      )
      const solid = ramp(gap / thick, 0.1, 0.02)
      if (solid) out.push({ a, b, thick, sure: sure * solid, at: [s / p.l, clamp(back / q.l, 0, 1)] })
    }
  }
  return out
}

/** The way from a point to the next one that is not in the same place. */
function beside(i, step, forward, X, Y) {
  let k = step[i]
  while (k !== i && Math.hypot(X[k] - X[i], Y[k] - Y[i]) < 1) k = step[k]
  return forward ? through(X[i], Y[i], X[k], Y[k]) : through(X[k], Y[k], X[i], Y[i])
}

/** The outline from a place to the next one, as points on it. */
function stretch(a, { flags }, next, X, Y) {
  const h = next[a]
  if (flags[h] !== HANDLE) return [X[a], Y[a], X[h], Y[h]]
  const k = next[h],
    b = next[k],
    [mx, my] = [(X[h] + X[k]) / 2, (Y[h] + Y[k]) / 2],
    out = [X[a], Y[a]]
  for (const [x0, y0, x1, y1, x2, y2] of [
    [X[a], Y[a], X[h], Y[h], mx, my],
    [mx, my, X[k], Y[k], X[b], Y[b]],
  ])
    for (const t of [1 / 3, 2 / 3, 1]) {
      const u = 1 - t
      out.push(u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2)
    }
  return out
}
/** Calls `look` with the way from a point to the closest place on every piece of a stretch. */
function closest(x, y, line, look) {
  for (let k = 0; k + 3 < line.length; k += 2) {
    const [x0, y0, x1, y1] = [line[k], line[k + 1], line[k + 2], line[k + 3]],
      l = Math.hypot(x1 - x0, y1 - y0)
    if (l < 1e-6) continue
    const [ex, ey] = [(x1 - x0) / l, (y1 - y0) / l],
      s = clamp((x - x0) * ex + (y - y0) * ey, 0, l)
    look(x0 + ex * s - x, y0 + ey * s - y, ex, ey)
  }
}
/** Joints thinner than this many stems are watched. */
const SLENDER = 0.62
/**
 * What is left of every joint: compared with a stem, but in units no more than `FIRM`. Two notches that
 * face each other carry a whole arm or leg, so they also keep some of what was drawn, up to `STRONG`.
 */
const HELD = 0.42,
  FIRM = 15,
  DRAWN = 0.8,
  STRONG = 40
/**
 * The way from a notch to the other side of its joint, and how long it is. It is negative behind it.
 * `even` is what upright edges still move outwards later on, and with them the notch.
 */
function across(form, { i, on }, xs, ys, even = 0) {
  const { next, prev } = around(form)
  let far = Infinity,
    side = 0,
    [x, y] = [0, 0]
  for (const a of on)
    closest(xs[i], ys[i], stretch(a, form, next, xs, ys), (dx, dy, ex, ey) => {
      const d = Math.hypot(dx, dy),
        // Ink lies to the right of an edge. At a corner, the edge that faces the notch decides.
        turn = ex * dy - ey * dx
      if (d > far + 1e-6 || (d > far - 1e-6 && Math.abs(turn) <= Math.abs(side))) return
      ;[far, side, x, y] = [d, turn, dx, dy]
    })
  if (side < 0) far = -far
  if (!even || Math.abs(far) < 1) return [far, x, y, far]
  const [a, b] = [beside(i, prev, false, xs, ys), beside(i, next, true, xs, ys)],
    det = a.nx * b.ny - a.ny * b.nx,
    [ux, uy] = [x / far, y / far],
    [p, q] = [-even * a.nx * a.nx, -even * b.nx * b.nx]
  // Both edges of the notch move, and it stays where they meet.
  const most = 3 * Math.abs(even),
    [dx, dy] =
      Math.abs(det) > 0.1
        ? [(p * b.ny - q * a.ny) / det, (q * a.nx - p * b.nx) / det]
        : [((p + q) / 2) * a.nx, ((p + q) / 2) * a.ny]
  return [far + even * ux * ux - clamp(dx * ux + dy * uy, -most, most), x, y, far]
}
/**
 * Notches with little ink behind them, in any weight: the notch, the stretches of the outline on the
 * other side of the joint, the way there, and how thick the joint is in each drawing, compared with a
 * stem. Two notches that face each other share the work. A notch that ends in a short flat edge has two
 * corners, and `floor` says which ones move together.
 */
function joints(form, { rows, starts, stops }, drawings) {
  const { next, prev } = around(form),
    { flags, count, ends } = form,
    places = Array.from({ length: count }, (_, i) => i).filter((i) => flags[i] !== HANDLE),
    ring = Int32Array.from({ length: count }, (_, i) => ends.findIndex((end) => i <= end)),
    found = new Map()
  const notch = (i, xs, ys) => {
    if (flags[i] !== EDGE) return false
    const [a, b] = [beside(i, prev, false, xs, ys), beside(i, next, true, xs, ys)]
    return a.ux * b.uy - a.uy * b.ux > SMOOTH
  }
  drawings.forEach(({ xs, ys, stem }) => {
    const lines = new Map(places.map((a) => [a, stretch(a, form, next, xs, ys)])),
      // How far each place is along its contour.
      along = new Float64Array(count),
      whole = ends.map(() => 0)
    for (const a of places) {
      const line = lines.get(a),
        k = ring[a]
      along[a] = whole[k]
      for (let i = 0; i + 3 < line.length; i += 2)
        whole[k] += Math.hypot(line[i + 2] - line[i], line[i + 3] - line[i + 1])
    }
    for (const i of places) {
      if (!notch(i, xs, ys)) continue
      const [a, b] = [beside(i, prev, false, xs, ys), beside(i, next, true, xs, ys)]
      let best = null
      for (const [from, line] of lines) {
        if (from === i) continue
        closest(xs[i], ys[i], line, (dx, dy, ex, ey) => {
          const far = Math.hypot(dx, dy)
          if (far < 0.05 || far > stem * SLENDER || far >= (best?.far ?? Infinity)) return
          const [ux, uy] = [dx / far, dy / far]
          // Away from both edges of the notch, into the ink, and against an edge that faces it.
          if (-(a.ux * ux + a.uy * uy) > 0.17 || b.ux * ux + b.uy * uy > 0.17) return
          if (Math.max(a.uy * ux - a.ux * uy, b.uy * ux - b.ux * uy) < 0.1) return
          if (ex * uy - ey * ux < 0.35) return
          if (ring[from] === ring[i]) {
            const gap = Math.abs(along[from] - along[i])
            if (Math.min(gap, whole[ring[i]] - gap) < far * 4 + 8) return
          }
          best = { far, from, ux, uy }
        })
      }
      if (!best) continue
      const known = found.get(i)
      if (!known || best.far / stem < known.far) found.set(i, { ...best, i, far: best.far / stem })
    }
  })
  function after(a) {
    let k = next[a]
    while (flags[k] === HANDLE) k = next[k]
    return k
  }
  function before(a) {
    let k = prev[a]
    while (flags[k] === HANDLE) k = prev[k]
    return k
  }
  const floor = (i) => {
    const all = new Set([i])
    for (const { xs, ys, stem } of drawings)
      for (const step of [next, prev])
        for (let a = i, b = step[i], long = 0; b !== i; a = b, b = step[b]) {
          long += Math.hypot(xs[b] - xs[a], ys[b] - ys[a])
          if (long > stem * 0.4) break
          if (notch(b, xs, ys)) all.add(b)
          else if (flags[b] === EDGE) break
        }
    return [...all]
  }
  /** Whether the outline from here to the next place belongs to a notch: its floor or an edge beside it. */
  const own = (a, floor) =>
    floor.some(
      (i) =>
        a === i ||
        after(a) === i ||
        [rows[stops.get(i)], rows[starts.get(i)]].some(
          (row) => row?.includes(a) && row.includes(after(a)),
        ),
    )
  return [...found.values()].map(({ i, from, ux, uy }) => {
    const around = floor(i)
    const joint = {
      i,
      ux,
      uy,
      floor: around,
      shared: [from, after(from)].some((j) => j !== i && found.has(j)),
      // Its neighbours count as well, because the closest place wanders in other weights. Beside a short
      // arm they reach the notch itself, which is not on its other side.
      on: [before(before(from)), before(from), from, after(from), after(after(from))].filter(
        (a, k, list) => !own(a, around) && list.indexOf(a) === k,
      ),
    }
    const [regular, light, black] = drawings.map(
      ({ xs, ys, stem }) => across(form, joint, xs, ys)[0] / stem,
    )
    return { ...joint, thick: [light, regular, black] }
  })
}

/**
 * What all weights of a letter have in common: which points form a straight edge, which corners end a
 * stroke and which ones have to stay. It is decided once, on the regular weight, so a letter does not
 * change its mind while it gets bolder. `drawings` are the regular, the light and the black one, each
 * with its stem.
 */
export function plan(form, drawings) {
  const rows = straight(
      form,
      drawings.map(({ xs, ys, stem }, i) => ({
        xs,
        ys,
        slack: Math.max(1, stem * 0.045) * (i ? 2 : 1),
      })),
    ),
    [{ xs, ys, stem }] = drawings,
    { next, prev } = around(form),
    edges = rows.map((r) => through(xs[r[0]], ys[r[0]], xs[r.at(-1)], ys[r.at(-1)])),
    starts = new Map(rows.map((r, e) => [r[0], e])),
    stops = new Map(rows.map((r, e) => [r.at(-1), e])),
    corners = [...new Set([...starts.keys(), ...stops.keys()])]
  // Every corner lies between two lines. A curve counts with the direction it starts in.
  const sides = (i, all, X, Y) => [
    all[stops.get(i)] ?? beside(i, prev, false, X, Y),
    all[starts.get(i)] ?? beside(i, next, true, X, Y),
  ]
  // Ink lies to the right, so a corner that sticks out turns right.
  const turns = (i, all, X, Y) => {
    const [a, b] = sides(i, all, X, Y)
    return a.ux * b.uy - a.uy * b.ux
  }
  const turn = new Map(corners.map((i) => [i, turns(i, edges, xs, ys)]))
  /** Where two strokes meet, the white often ends in a short flat edge. It moves in one piece. */
  const flats = new Map()
  rows.forEach((row, e) => {
    const [i, j] = [row[0], row.at(-1)],
      [before, after] = [stops.get(i), starts.get(j)]
    if (before === undefined || after === undefined || edges[e].l > stem * 0.4) return
    if (turn.get(i) < SMOOTH || turn.get(j) < SMOOTH) return
    if (edges[before].l < edges[e].l * 2 || edges[after].l < edges[e].l * 2) return
    // Its two sides close in on it. Where they open, it is the bar of an A instead.
    const [far, away] = [rows[before][0], rows[after].at(-1)]
    if (Math.hypot(xs[away] - xs[far], ys[away] - ys[far]) < edges[e].l) return
    flats.set(i, [before, after]).set(j, [before, after])
  })
  const cut = new Set()
  /** The end of a stroke: a short way from one edge to the other. */
  const ending = (from, to, thick) => {
    const way = [from]
    let long = 0
    for (let i = from; i !== to; i = next[i]) {
      long += Math.hypot(xs[next[i]] - xs[i], ys[next[i]] - ys[i])
      if (long > thick * 2.2 || way.length > 20) return
      way.push(next[i])
    }
    way.forEach((i) => cut.add(i))
  }
  const strokes = pairs(edges, { rows, starts, stops }, stem * THICKEST, form, { xs, ys })
  for (const { a, b, thick, sure } of strokes) {
    if (sure < 0.2) continue
    ending(rows[a].at(-1), rows[b][0], thick)
    ending(rows[b].at(-1), rows[a][0], thick)
  }
  const pinned = new Set(corners.filter((i) => !cut.has(i) && turn.get(i) < -SMOOTH)),
    known = { rows, starts, stops, corners, flats, pinned, sides, turns, strokes }
  return { ...known, thin: joints(form, known, drawings), inner: tails(form, known, turn, drawings) }
}
/** The thickest stroke of a letter, compared with its stems. */
const THICKEST = 1.7

/**
 * Changes the points of `now` in place. `drawn` has the same points before the letter got its width, and
 * its stems are as wide as `stem`. `want(nx, ny)` says how thick a stroke with this normal gets, compared
 * with how it was drawn, and `lack` what stems will still gain later on. `level` is the weight of the
 * drawing, from light to black.
 */
export function steady(form, known, drawn, now, want, lack, stem, level) {
  const { rows, starts, stops, corners, flats, pinned, sides, turns, thin } = known,
    lines = (X, Y) => rows.map((r) => through(X[r[0]], Y[r[0]], X[r.at(-1)], Y[r.at(-1)])),
    list = pairs(lines(drawn.xs, drawn.ys), known, stem * THICKEST, form, drawn)
  if (!list.length) return
  const { next, prev } = around(form),
    { flags } = form,
    { xs, ys } = now,
    edges = lines(xs, ys)
  const wants = list.map(({ a, b, thick, sure, at }) => {
    const p = edges[a],
      q = edges[b],
      n = Math.hypot(p.nx - q.nx, p.ny - q.ny) || 1,
      [nx, ny] = [(p.nx - q.nx) / n, (p.ny - q.ny) / n]
    const have =
        (q.x + q.ux * q.l * at[1] - p.x - p.ux * p.l * at[0]) * nx +
        (q.y + q.uy * q.l * at[1] - p.y - p.uy * p.l * at[0]) * ny,
      goal = thick * want(nx, ny) - lack * nx * nx,
      by = clamp(goal - have, -0.5 * goal, 0.9 * goal) * sure
    return by * ramp(Math.abs(by), 0.2, 0.6)
  })
  if (!wants.some(Boolean)) return
  const turn = new Map(corners.map((i) => [i, turns(i, edges, xs, ys)]))

  const place = rows.map(() => [0, 0])
  list.forEach(({ a, b, at, sure }) => {
    ;[a, b].forEach((e, k) => {
      place[e][0] += at[k] * sure
      place[e][1] += sure
    })
  })
  // The arms of a K hold on to its stem between two notches. These stay as much as they have to.
  const loose = new Set(thin.flatMap(({ floor }) => floor))
  let fixed = 0
  const moved = (much) => {
    const pin = (i) => (pinned.has(i) ? 1 : loose.has(i) ? fixed : 0),
      pins = rows.map((r) => [pin(r[0]), pin(r.at(-1))])
    // Each stroke needs so much. Its two edges share that, but an edge with a fixed corner gives way.
    const push = rows.map(() => 0),
      free = pins.map(([p, q]) => Math.max(1 - p - q, p + q > 1.5 ? 0 : 1e-9))
    for (let round = 0; round < 12; round++)
      list.forEach(({ a, b, sure }, k) => {
        if (!free[a] && !free[b]) return
        const share = free[a] / (free[a] + free[b]),
          rest = (wants[k] - push[a] - push[b]) * Math.min(1, sure * 4)
        push[a] += rest * share
        push[b] += rest * (1 - share)
      })
    const to = edges.map((l, e) => {
      const d = push[e] * much
      if (!d) return l
      const f = clamp(place[e][0] / place[e][1], 0.3, 0.7),
        [first, last] = pins[e],
        u = first >= last ? d * (1 - first) : (d - d * (1 - last) * f) / (1 - f),
        v = first >= last ? (d - u * (1 - f)) / f : d * (1 - last),
        [x2, y2] = [l.x + l.ux * l.l, l.y + l.uy * l.l]
      return through(l.x - l.nx * u, l.y - l.ny * u, x2 - l.nx * v, y2 - l.ny * v)
    })
    const X = Float64Array.from(xs),
      Y = Float64Array.from(ys)
    for (const i of corners) {
      const [p, q] = flats.get(i) ?? [stops.get(i), starts.get(i)],
        [was, will] = [edges, to].map((all) =>
          flats.has(i) ? [all[p], all[q]] : sides(i, all, xs, ys),
        ),
        free = [p, q].map((e, k) => will[k] !== was[k] && e !== undefined)
      if ((!free[0] && !free[1]) || pinned.has(i)) continue
      // Each line has to pass where the corner was, moved by what the line itself moved.
      const [d0, d1] = will.map((l, k) => {
          const end = flats.has(i) ? rows[[p, q][k]].at(k ? 0 : -1) : i
          return (l.x - xs[end]) * l.nx + (l.y - ys[end]) * l.ny
        }),
        [a, b] = will,
        det = a.nx * b.ny - a.ny * b.nx
      // A line that runs into a curve takes the start of the curve with it. Two lines cross somewhere.
      const cross = ramp(Math.abs(det), SMOOTH * 0.75, SMOOTH * 1.25)
      let dx = 0,
        dy = 0
      if (cross < 1) {
        const l = !free[0] ? b : a,
          d = free[0] && free[1] ? (d0 + d1) / 2 : free[0] ? d0 : d1
        dx = l.nx * d
        dy = l.ny * d
      }
      if (cross) {
        let ex = (d0 * b.ny - d1 * a.ny) / det,
          ey = (d1 * a.nx - d0 * b.nx) / det
        // It slides along the edges next to it, but never past the middle of one of them.
        was.forEach((l, k) => {
          const slide = (ex * l.ux + ey * l.uy) * (k ? 1 : -1)
          if (slide > l.l * 0.45) {
            ex *= (l.l * 0.45) / slide
            ey *= (l.l * 0.45) / slide
          }
        })
        dx += (ex - dx) * cross
        dy += (ey - dy) * cross
      }
      X[i] += dx
      Y[i] += dy
      if (cross === 1) continue
      for (const [step, e] of [
        [next, q],
        [prev, p],
      ]) {
        if (e !== undefined) continue
        // The curve follows, less and less until it is level or upright.
        const way = []
        let long = 0
        for (let a = i, b = step[i]; ; a = b, b = step[b]) {
          long += Math.hypot(xs[b] - xs[a], ys[b] - ys[a])
          if (flags[b] === EDGE || flags[b] === STOP || b === i) break
          way.push([b, long])
        }
        for (const [k, s] of way) {
          const f = (1 - bell(s / (long || 1))) * (1 - cross)
          X[k] += dx * f
          Y[k] += dy * f
        }
      }
    }
    // Points on the way move with the line, each by its share.
    rows.forEach((row, e) => {
      const [i, j] = [row[0], row.at(-1)],
        { x, y, ux, uy, l } = edges[e],
        [a, b, c, d] = [X[i] - xs[i], Y[i] - ys[i], X[j] - xs[j], Y[j] - ys[j]]
      if (!a && !b && !c && !d) return
      for (const k of row.slice(1, -1)) {
        const s = clamp(((xs[k] - x) * ux + (ys[k] - y) * uy) / l, 0, 1)
        X[k] = xs[k] + a + (c - a) * s
        Y[k] = ys[k] + b + (d - b) * s
      }
    })
    return [X, Y]
  }
  /** No edge turned around, and no corner turned inside out. */
  const whole = ([X, Y]) => {
    const all = lines(X, Y)
    return (
      all.every(({ ux, uy, l }, e) => {
        const was = edges[e]
        return was.l < 8 || (was.ux * ux + was.uy * uy > 0.5 && l > was.l * 0.3)
      }) && corners.every((i) => Math.abs(turn.get(i)) < SMOOTH || turns(i, all, X, Y) * turn.get(i) > 0)
    )
  }
  const sound = (points) => points.every((list) => list.every(Number.isFinite)) && whole(points)
  /** Whether every joint is as thick as it has to be, or at least as it was. */
  const joined = ([X, Y]) =>
    thin.every((joint) => {
      const far = across(form, joint, X, Y, lack / 2)[0]
      return (
        far > needed(joint, stem, level) - 0.1 || far > across(form, joint, xs, ys, lack / 2)[0] - 0.1
      )
    })
  let points = moved(1)
  if (!joined(points)) {
    let low = 0
    fixed = 1
    for (let i = 0; i < 6; i++) {
      const mid = (low + fixed) / 2,
        high = fixed
      fixed = mid
      if (!joined(moved(1))) [low, fixed] = [mid, high]
    }
    points = moved(1)
  }
  if (!sound(points)) {
    // As much as the letter can take.
    let [low, high] = [0, 1]
    points = null
    for (let i = 0; i < 7; i++) {
      const mid = (low + high) / 2,
        next = moved(mid)
      if (sound(next)) {
        low = mid
        points = next
      } else high = mid
    }
    if (!points) return
  }
  // The letter stays as wide as it was.
  const [a, b] = [Math.min(...xs), Math.max(...xs)],
    [c, d] = [Math.min(...points[0]), Math.max(...points[0])],
    k = (b - a) / (d - c)
  for (let i = 0; i < xs.length; i++) {
    xs[i] = a + (points[0][i] - c) * k
    ys[i] = points[1][i]
  }
}

/**
 * An edge that is straight but for a hair becomes exactly straight, with all points on the way. Some
 * typefaces draw level and upright ones a hair askew, and that shows as a step in large letters, so these
 * turn as well. The longer an edge is, the more counts as a hair. A slant or a curve that is meant stays.
 */
export function align({ rows, sides }, { xs, ys }) {
  const all = rows.map((r) => through(xs[r[0]], ys[r[0]], xs[r.at(-1)], ys[r.at(-1)]))
  /** Where an edge flows into a curve it stays, or the curve would get a bend. A corner is free to move. */
  const free = (i) => {
    const [a, b] = sides(i, all, xs, ys)
    return (
      0.001 + ramp(Math.atan2(Math.abs(a.ux * b.uy - a.uy * b.ux), a.ux * b.ux + a.uy * b.uy), 0.1, 0.3)
    )
  }
  const ends = rows.map((r) => [free(r[0]), free(r.at(-1))])
  rows.forEach((row, e) => {
    const [i, j] = [row[0], row.at(-1)],
      { x, y, nx, ny, l } = through(xs[i], ys[i], xs[j], ys[j]),
      off = row.map((k) => (xs[k] - x) * nx + (ys[k] - y) * ny),
      slack = Math.min(0.5, l * 0.002),
      sure = 1 - ramp(Math.max(...off.map(Math.abs)), slack, slack * 2)
    if (!sure || l < 60) return
    row.forEach((k, n) => {
      xs[k] -= nx * off[n] * sure
      ys[k] -= ny * off[n] * sure
    })
    for (const [along, across] of [
      [xs, ys],
      [ys, xs],
    ]) {
      const [start, long] = [along[i], along[j] - along[i]],
        askew = across[j] - across[i],
        most = Math.min(1.6, l * 0.008),
        by = sure * (1 - ramp(Math.abs(askew), most, most * 1.6)),
        share = ends[e][0] / (ends[e][0] + ends[e][1])
      if (by) for (const k of row) across[k] += askew * by * (share - (along[k] - start) / long)
    }
  })
}

/** How much ink a joint needs at a level between light and black, with stems of this width. */
function needed({ thick, shared }, stem, level) {
  const least = Math.min(stem * HELD, FIRM)
  if (!shared) return least
  const l = level < 1 ? 0 : 1,
    drawn = thick[l] + (thick[l + 1] - thick[l]) * (clamp(level, 0, 2) - l)
  return Math.max(least, Math.min(stem * Math.min(drawn * DRAWN, HELD), STRONG))
}
/**
 * Moves the notches of thin joints apart until enough ink holds the strokes together. `level` is the
 * weight of the drawing, from light to black, `stem` how thick its stems get, and `even` how much of that
 * each side of them still gains later on.
 */
export function hold(form, { rows, starts, stops, thin }, { xs, ys }, stem, level, even) {
  if (!thin.length) return
  const { next, prev } = around(form),
    { flags } = form
  /**
   * The way a notch goes, and how far, to gain `need` in the direction x, y. It slides along the stem or
   * the bar next to it, or else along its only straight edge. Between two of them it goes straight there.
   */
  const way = ({ floor }, x, y, need) => {
    const sides = []
    for (const k of floor)
      for (const [e, end] of [
        [stops.get(k), 0],
        [starts.get(k), -1],
      ]) {
        const to = e === undefined ? k : rows[e].at(end)
        if (floor.includes(to)) continue
        const [wx, wy] = [xs[to] - xs[k], ys[to] - ys[k]],
          long = Math.hypot(wx, wy)
        const upright = Math.min(Math.abs(wx), Math.abs(wy)) < long * 0.03
        if (long > (upright ? need * 2 : stem * 2))
          sides.push({ long, upright, ux: wx / long, uy: wy / long })
      }
    sides.sort((a, b) => b.upright - a.upright || b.long - a.long)
    if (sides.length > 1 && !sides[0].upright) return [x * need, y * need]
    let [best] = sides
    if (!best) {
      // Between two curves, the notch gets less deep.
      const first = floor.find((k) => !floor.includes(corner(k, prev))) ?? floor[0],
        last = floor.find((k) => !floor.includes(corner(k, next))) ?? floor[0],
        [a, b] = [beside(first, prev, false, xs, ys), beside(last, next, true, xs, ys)],
        long = Math.hypot(b.ux - a.ux, b.uy - a.uy) || 1
      best = { long: Infinity, ux: (b.ux - a.ux) / long, uy: (b.uy - a.uy) / long }
    }
    const cos = best.ux * x + best.uy * y,
      size = Math.min((need / Math.max(cos, 0.3)) * ramp(cos, 0.1, 0.3), best.long * 0.4, stem * 1.2)
    return size ? [best.ux * size, best.uy * size] : null
  }
  /** The next corner from here. */
  const corner = (i, step) => {
    let k = step[i]
    while (k !== i && flags[k] !== EDGE) k = step[k]
    return k
  }
  const sharp = (i) => {
    const [a, b] = [beside(i, prev, false, xs, ys), beside(i, next, true, xs, ys)]
    return Math.abs(a.ux * b.uy - a.uy * b.ux) > SMOOTH * 1.5 || a.ux * b.ux + a.uy * b.uy < 0
  }
  /**
   * Moves corners, all at once. The lines next to them turn, and a curve follows: less and less until it
   * is upright or level. That place stays, so a bowl never leaves its line. Of corners that rest on each
   * other, the outer ones take the lines along, each on its side.
   */
  const carry = (moves) => {
    const [X, Y] = [Float64Array.from(xs), Float64Array.from(ys)]
    for (const [i, { size, move, floor }] of moves) {
      const [dx, dy] = move,
        same = floor.filter((k) => Math.hypot(xs[k] - xs[i], ys[k] - ys[i]) < 1)
      X[i] += dx
      Y[i] += dy
      for (const [lines, step] of [
        [stops, prev],
        [starts, next],
      ]) {
        const beyond = corner(i, step)
        if (beyond !== i && same.includes(beyond)) {
          if (step === next)
            for (let k = next[i]; k !== beyond; k = next[k]) {
              X[k] += dx
              Y[k] += dy
            }
          continue
        }
        // The straight edge on this side, which may end in any of them.
        let [row, far, edge] = [[i], i, 0]
        for (const k of same) {
          const line = rows[lines.get(k)] ?? [i],
            end = step === next ? line.at(-1) : line[0],
            long = Math.hypot(xs[i] - xs[end], ys[i] - ys[end])
          if (long > edge) [row, far, edge] = [line, end, long]
        }
        if (edge > size * 4) {
          // Points on a straight edge stay on it.
          for (const k of row.slice(1, -1)) {
            if (same.includes(k)) continue
            const s = clamp(Math.hypot(xs[k] - xs[far], ys[k] - ys[far]) / edge, 0, 1)
            X[k] += dx * s
            Y[k] += dy * s
          }
          continue
        }
        const way = [],
          still = [null, null]
        let long = 0,
          b = step[i]
        for (let a = i; b !== i; a = b, b = step[b]) {
          long += Math.hypot(xs[b] - xs[a], ys[b] - ys[a])
          if (flags[b] === EDGE && sharp(b)) break
          way.push([b, long])
          if (flags[b] !== STOP) continue
          const axis = +(Math.abs(xs[step[b]] - xs[a]) > Math.abs(ys[step[b]] - ys[a])),
            all = [xs, ys][axis]
          if (Math.abs(all[b] - all[i]) > Math.abs(move[axis]) * 1.25) still[axis] ??= way.length - 1
        }
        // The two corners of a notch take what is between them along.
        const both = floor.includes(b)
        ;[
          [xs, X],
          [ys, Y],
        ].forEach(([all, out], axis) => {
          const by = move[axis],
            end = both ? null : still[axis],
            [from, to] = [all[i], all[way[end]?.[0]]],
            // The curve stays with the corner at first, unless it would have to fold for that.
            soft = end === null ? 1 : clamp(1.5 / Math.max(by / (to - from), 1e-9) - 2, 0, 1)
          for (const [k, s] of way.slice(0, end ?? way.length)) {
            const t = end === null ? s / (long || 1) : clamp((all[k] - from) / (to - from), 0, 1)
            out[k] += by * (1 - t - soft * (bell(t) - t))
          }
        })
      }
    }
    for (let i = 0; i < xs.length; i++) [xs[i], ys[i]] = [X[i], Y[i]]
  }
  for (let round = 0; round < 4; round++) {
    const moves = new Map()
    for (const joint of thin) {
      const { ux, uy, shared, floor } = joint,
        [far, dx, dy, now] = across(form, joint, xs, ys, even),
        need = (needed(joint, stem, level) - far) * (shared ? 0.5 : 1)
      // Far behind the other side, it is no joint any more, but another way to draw the letter.
      if (!(need > 0.1) || far < (shared ? -0.6 : -0.3) * stem) continue
      const d = Math.hypot(dx, dy) * (now < 0 ? -1 : 1),
        move = Math.abs(d) > 2 ? way(joint, -dx / d, -dy / d, need) : way(joint, -ux, -uy, need)
      if (!move) continue
      const size = Math.hypot(...move)
      for (const k of floor) if (size > (moves.get(k)?.size ?? 0)) moves.set(k, { size, move, floor })
    }
    if (!moves.size) return
    carry(moves)
  }
}

/**
 * Strokes that end inside a counter, such as the tail of Q: both corners of the end, the straight edges
 * that lead there, and the wall of the counter around it.
 */
function tails(form, { rows, starts, stops }, turn, [{ xs, ys }]) {
  const { next } = around(form),
    { flags, ends } = form,
    found = []
  ends.forEach((end, c) => {
    const start = c ? ends[c - 1] + 1 : 0,
      places = Array.from({ length: end - start + 1 }, (_, k) => start + k)
    // A counter runs the other way round than ink.
    if (places.reduce((sum, i) => sum + xs[i] * ys[next[i]] - xs[next[i]] * ys[i], 0) <= 0) return
    for (const i of places) {
      const cut = rows[starts.get(i)],
        j = cut?.at(-1),
        [a, b] = [rows[stops.get(i)], rows[starts.get(j)]]
      if (!a || !b || !(turn.get(i) < -0.3 && turn.get(j) < -0.3)) continue
      const own = [a, cut, b].flatMap((row) => row.slice(0, -1))
      found.push({ a, cut, b, wall: places.filter((k) => flags[k] !== HANDLE && !own.includes(k)) })
    }
  })
  return found
}
/**
 * The white around the end of a tail: how far the wall is from each of its two corners and in which direction,
 * and how far it is ahead of them. Behind the wall, the way is negative.
 */
function space(form, { a, cut, b, wall }, xs, ys, even) {
  const { next } = around(form),
    way = (from, to) => through(xs[from], ys[from], xs[to], ys[to]),
    [p, q] = [way(a[0], a.at(-1)), way(b.at(-1), b[0])],
    long = Math.hypot(p.ux + q.ux, p.uy + q.uy) || 1,
    [vx, vy] = [(p.ux + q.ux) / long, (p.uy + q.uy) / long],
    none = { far: Infinity, side: 0, ux: 0, uy: 0 }
  // Where two pieces of the wall meet, the one that faces the corner says on which side it is.
  const nearer = (one, two) =>
    one.far < two.far - 1e-6 || (one.far < two.far + 1e-6 && Math.abs(one.side) > Math.abs(two.side))
  let ahead = none
  const corners = [cut[0], cut.at(-1)].map((i) => {
    let best = none
    for (const k of wall)
      closest(xs[i], ys[i], stretch(k, form, next, xs, ys), (dx, dy, ex, ey) => {
        const d = Math.hypot(dx, dy) || 1e-9,
          // White lies to the left of an edge.
          side = (ey * dx - ex * dy) / d,
          [ux, uy] = side < 0 ? [-dx / d, -dy / d] : [dx / d, dy / d],
          now = { far: (side < 0 ? -d : d) - 2 * even * ux * ux, side, ux, uy }
        if (nearer(now, best)) best = now
        if (ux * vx + uy * vy > 0.3 && nearer(now, ahead)) ahead = now
      })
    return best
  })
  return { ahead: ahead.far, corners }
}
/** From one of its places to the next one, a wall bends by no more than this to the wrong and to its own side. */
const FOLD = [8 * (Math.PI / 180), 55 * (Math.PI / 180)]
/**
 * A narrow heavy counter folds up right before a tail: the last short pieces of its wall run back or straight
 * up. The tail starts at the last place where the wall still goes on to its side.
 */
function unfold({ flags }, root, step, side, longest, xs, ys) {
  // The places of the wall next to the tail, from the tail on, and all points between them.
  const row = [root],
    places = [0]
  while (places.length < 4) {
    row.push(step[row.at(-1)])
    if (flags[row.at(-1)] !== HANDLE) places.push(row.length - 1)
  }
  const way = (from, to) => [xs[row[to]] - xs[row[from]], ys[row[to]] - ys[row[from]]]
  for (let n = places.length - 2; n >= 0; n--) {
    // The piece from one place to the next one, and how the wall arrives there.
    const [at, to] = [places[n + 1], places[n]],
      [x, y] = way(at, to)
    let k = at + 1
    while (k < row.length - 1 && Math.hypot(...way(k, at)) < 2) k++
    const [u, v] = way(k, at),
      bend = side * Math.atan2(u * y - v * x, u * x + v * y)
    let long = 0
    for (let m = 0; m <= n; m++) long += Math.hypot(...way(places[m], places[m + 1]))
    if (long > longest || (bend > -FOLD[0] && bend < FOLD[1])) continue
    for (const i of row.slice(0, at)) [xs[i], ys[i]] = [xs[row[at]], ys[row[at]]]
    return
  }
}
/** The white a tail wants ahead of it and beside its corners, in stems, and between how many units. */
const AHEAD = [0.12, 8, 30],
  BESIDE = [0.1, 6, 22],
  /** It gives this share of its length for that, and this share of its width at each corner. */
  SHORTER = 0.5,
  SLIMMER = 0.2,
  /** A shorter rest than this many stems looks like a mistake, and less white than this share like a crack. */
  STUMP = 0.25,
  CRACK = 0.5,
  TRIES = 16
/** A tail ends earlier where a narrow or heavy counter has no room for it. Without any room it goes completely. */
export function clear(form, { inner }, { xs, ys }, stem, even) {
  const { prev, next } = around(form),
    [front, beside] = [AHEAD, BESIDE].map(([share, least, most]) => clamp(stem * share, least, most))
  for (const tail of inner) {
    const { a, cut, b } = tail,
      [i, j] = [cut[0], cut.at(-1)]
    unfold(form, a[0], prev, 1, stem / 2, xs, ys)
    unfold(form, b.at(-1), next, -1, stem / 2, xs, ys)
    const [X, Y] = [xs.slice(), ys.slice()],
      way = (from, to) => {
        const [x, y] = [X[to] - X[from], Y[to] - Y[from]],
          long = Math.hypot(x, y) || 1
        return { long, ux: x / long, uy: y / long }
      },
      sides = [way(i, a[0]), way(j, b.at(-1))],
      across = way(i, j),
      short = Math.min(sides[0].long, sides[1].long)
    /** Moves both corners back along their sides and towards each other. */
    const end = (backs, slim) => {
      ;[
        [a, a[0], i, 1],
        [b, b.at(-1), j, -1],
      ].forEach(([row, root, corner, to], n) => {
        const { long, ux, uy } = sides[n],
          [x, y] = [ux * backs[n] + across.ux * slim[n] * to, uy * backs[n] + across.uy * slim[n] * to]
        for (const k of row) {
          const share = Math.hypot(X[k] - X[root], Y[k] - Y[root]) / long
          ;[xs[k], ys[k]] = [X[k] + x * share, Y[k] + y * share]
        }
      })
      for (const k of cut.slice(1, -1)) {
        const share = Math.hypot(X[k] - X[i], Y[k] - Y[i]) / across.long
        ;[xs[k], ys[k]] = [xs[i] + (xs[j] - xs[i]) * share, ys[i] + (ys[j] - ys[i]) * share]
      }
    }
    /** Ends the tail this much earlier, and narrower where a corner is still too close to the wall. */
    const attempt = (back) => {
      end([back, back], [0, 0])
      const slim = space(form, tail, xs, ys, even).corners.map(({ far, ux, uy }, n) => {
        const cos = (ux * across.ux + uy * across.uy) * (n ? 1 : -1)
        return far < beside && cos > 0.3 ? Math.min((beside - far) / cos, across.long * SLIMMER) : 0
      })
      if (slim[0] || slim[1]) end([back, back], slim)
      const { ahead, corners } = space(form, tail, xs, ys, even)
      return { back, slim, white: Math.min(ahead / front, ...corners.map(({ far }) => far / beside)) }
    }
    const most = Math.max(0, Math.min(short * SHORTER, short - STUMP * stem))
    let best = attempt(0)
    for (let n = 1; n <= TRIES && best.white < 1; n++) {
      const now = attempt((most * n) / TRIES)
      if (now.white > best.white) best = now
    }
    if (short < STUMP * stem || best.white < CRACK) end([sides[0].long, sides[1].long], [0, 0])
    else end([best.back, best.back], best.slim)
  }
}
