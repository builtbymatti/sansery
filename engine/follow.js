/**
 * Follows the points of a letter from weight to weight. A variable font moves one set of points through
 * all of its weights. Here every weight is a finished drawing of its own: strokes merge a little
 * elsewhere, a trap appears, a corner has one point more. So the drawings of two weights are laid next
 * to each other, and a point that only one of them has is added to all the others. Adding a point splits
 * a line or a curve and never changes the shape.
 *
 * What lies between two weights is checked against the real drawing. If it is off, the weight in the
 * middle joins in, and so on. Some letters also change at one point, when a slab no longer fits. Half a
 * slab would look broken, so the letter switches from one drawing to the other right there.
 */
import { area, at, bounds, heading, length, line, quad, split } from './geometry.js'

const RAD = Math.PI / 180
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))
const angle = (s, t) => {
  const [x, y] = heading(s, t)
  return Math.atan2(y, x)
}
/** A piece shorter than this has no direction of its own. */
const SPECK = 0.35
/** Points that belong together are never further apart than this between two weights. */
const FAR = 70
/** The same for their directions. */
const ASTRAY = 62 * RAD
/** So many points in a row can be missing on one side. */
const MISSING = 4

/** Specks go, and a line in two pieces becomes one. */
function clean(contour) {
  let c = contour.filter((s) => length(s) > SPECK)
  if (c.length < 2) return null
  c = c.map((s, i) => {
    const before = c[(i + c.length - 1) % c.length],
      [x0, y0] = [before.x2, before.y2]
    if (!s.q) return line(x0, y0, s.x2, s.y2)
    const w = Math.hypot(s.x2 - x0, s.y2 - y0),
      off = Math.abs((s.x2 - x0) * (s.y1 - y0) - (s.x1 - x0) * (s.y2 - y0)) / (w || 1)
    return w > 1 && off < 0.12 ? line(x0, y0, s.x2, s.y2) : quad(x0, y0, s.x1, s.y1, s.x2, s.y2)
  })
  for (let i = 0; c.length > 3 && i < c.length;) {
    const j = (i + 1) % c.length,
      a = c[i],
      b = c[j]
    if (a.q || b.q || Math.abs(wrap(angle(b, 0) - angle(a, 0))) > 0.4 * RAD) i++
    else {
      c[i] = line(a.x0, a.y0, b.x2, b.y2)
      c.splice(j, 1)
      if (j < i) i--
    }
  }
  return c
}
/** The points of a contour with the directions before and after each of them. */
function nodesOf(segs) {
  const n = segs.length,
    solid = segs.map((s) => length(s) > SPECK)
  return segs.map((s, i) => {
    let a = (i + n - 1) % n,
      b = i
    for (let k = 0; k < n && !solid[a]; k++) a = (a + n - 1) % n
    for (let k = 0; k < n && !solid[b]; k++) b = (b + 1) % n
    const into = angle(segs[a], 1),
      out = angle(segs[b], 0)
    return { x: s.x0, y: s.y0, into, out, turn: Math.abs(wrap(out - into)) }
  })
}
/** Moves the box of one contour onto the box between both, so strokes that grow still lie close together. */
function framed(nodes, box, other) {
  const axis = (lo, hi) => {
    const from = box[hi] - box[lo],
      to = (from + other[hi] - other[lo]) / 2,
      k = from > 20 ? to / from : 1
    return [k, (box[lo] + other[lo]) / 2 - box[lo] * k]
  }
  const [kx, dx] = axis(0, 2),
    [ky, dy] = axis(1, 3)
  const move = (x, y) => [x * kx + dx, y * ky + dy]
  return { move, spots: nodes.map((q) => move(q.x, q.y)) }
}

/** How far a curve is from its chord. */
const bow = (s) => (s.q ? Math.hypot(s.x1 - (s.x0 + s.x2) / 2, s.y1 - (s.y0 + s.y2) / 2) / 2 : 0)
/** The length of some pieces in a row, and the places at a quarter, half and three quarters of it. */
function ways(segs, move) {
  const n = segs.length,
    lengths = segs.map((s) => length(s)),
    kept = []
  return (i, count) =>
    (kept[i * (MISSING + 2) + count] ??= (() => {
      let long = 0
      for (let k = 0; k < count; k++) long += lengths[(i + k) % n]
      const spots = []
      let k = 0,
        done = 0
      for (const share of [0.25, 0.5, 0.75]) {
        const want = share * long
        while (k < count - 1 && done + lengths[(i + k) % n] < want) done += lengths[(i + k++) % n]
        const [x, y] = at(segs[(i + k) % n], Math.min(1, (want - done) / (lengths[(i + k) % n] || 1)))
        spots.push(...move(x, y))
      }
      return { long, spots }
    })())
}

/**
 * Which points of two contours belong together, in order. Null if the shapes have too little in common.
 */
function align(a, b) {
  const A = nodesOf(a),
    B = nodesOf(b),
    n = A.length,
    m = B.length,
    boxA = bounds([a]),
    boxB = bounds([b]),
    fa = framed(A, boxA, boxB),
    fb = framed(B, boxB, boxA)
  const compare = (i, j) => {
    const p = A[i],
      q = B[j],
      far = Math.hypot(fa.spots[i][0] - fb.spots[j][0], fa.spots[i][1] - fb.spots[j][1])
    if (far > FAR) return Infinity
    const lean = (Math.abs(wrap(p.into - q.into)) + Math.abs(wrap(p.out - q.out))) / 2
    if (lean > ASTRAY) return Infinity
    return far / 28 + lean / (24 * RAD) + Math.abs(p.turn - q.turn) / (60 * RAD)
  }
  // Most of the time both have the same points already.
  if (n === m && a.every((s, i) => s.q === b[i].q && compare(i, i) < 1.1))
    return A.map((_, i) => ({ i, x: 1, j: i, y: 1 }))
  const pair = A.map((_, i) => B.map((_, j) => compare(i, j)))
  const alone = ({ turn }) => 0.3 + turn / (45 * RAD),
    lonelyA = A.map(alone),
    lonelyB = B.map(alone),
    wayA = ways(a, fa.move),
    wayB = ways(b, fb.move)
  /** How different the ways between two pairs are, when `x` and `y` pieces lie on them. */
  const way = (i, x, j, y) => {
    // A corner on one side and a short edge on the other: the edge grows out of the corner.
    if (!x || !y) return (x ? wayA(i, x) : wayB(j, y)).long / 22 + 0.15
    const p = wayA(i, x),
      q = wayB(j, y),
      ratio = Math.abs(Math.log((p.long + 6) / (q.long + 6))) * 0.5
    if (x === 1 && y === 1) return ratio + Math.abs(bow(a[i]) - bow(b[j])) / 14
    let far = 0
    for (let k = 0; k < 6; k += 2)
      far += Math.hypot(p.spots[k] - q.spots[k], p.spots[k + 1] - q.spots[k + 1])
    return ratio + far / 40
  }
  const starts = A.map((p, i) => {
    const [first = Infinity, second = 9] = pair[i].filter((v) => v < Infinity).sort((x, y) => x - y)
    return [i, Math.min(second, 4) - first * 2 + p.turn * 0.4]
  })
    .filter(([, v]) => v > -Infinity)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 3)
  let best = null,
    least = Infinity
  for (const [i0] of starts) {
    const options = pair[i0].map((v, j) => [j, v]).filter(([, v]) => v < Infinity)
    for (const [j0, first] of options.sort((x, y) => x[1] - y[1]).slice(0, 2)) {
      const sum = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity)),
        from = Array.from({ length: n + 1 }, () => [])
      sum[0][0] = first
      for (let x = 0; x < n; x++)
        for (let y = 0; y < m; y++) {
          const now = sum[x][y]
          if (!(now < least)) continue
          const i = (i0 + x) % n,
            j = (j0 + y) % m
          const take = (x2, y2, v) => {
            if (v >= sum[x2][y2]) return
            sum[x2][y2] = v
            from[x2][y2] = [x, y]
          }
          // Two points that fit and an even piece between them need no other try.
          if (x + 1 < n && y + 1 < m) {
            const c = pair[(i + 1) % n][(j + 1) % m],
              even = c < 0.4 && c + way(i, 1, j, 1)
            if (even && even < 0.5) {
              take(x + 1, y + 1, now + even)
              continue
            }
          }
          let skipA = 0
          for (let dx = 0; dx <= MISSING + 1 && x + dx <= n; dx++) {
            if (dx > 1) skipA += lonelyA[(i + dx - 1) % n]
            let skipB = 0
            for (let dy = 0; dy <= MISSING + 1 && y + dy <= m; dy++) {
              if (dy > 1) skipB += lonelyB[(j + dy - 1) % m]
              if (dx + dy === 0 || (dx === 0 && dy > 1) || (dy === 0 && dx > 1)) continue
              const x2 = x + dx,
                y2 = y + dy
              if ((x2 === n) !== (y2 === m)) continue
              const c = x2 === n ? 0 : pair[(i + dx) % n][(j + dy) % m]
              if (c === Infinity) continue
              const v = now + skipA + skipB + c
              if (v >= sum[x2][y2]) continue
              take(x2, y2, v + way(i, dx, j, dy))
            }
          }
        }
      if (sum[n][m] >= least) continue
      least = sum[n][m]
      best = []
      for (let x = n, y = m; x || y;) {
        const [x0, y0] = from[x][y]
        best.push({ i: (i0 + x0) % n, x: x - x0, j: (j0 + y0) % m, y: y - y0 })
        x = x0
        y = y0
      }
      best.reverse()
    }
  }
  return best
}

/**
 * The same for a contour that got points from other weights. Where they rest on top of each other, they
 * hide what comes next, so a second try leaves them out.
 */
function matched(a, b) {
  const steps = align(a, b)
  if (steps) return steps
  const kept = a.flatMap((s, i) => (length(s) > SPECK ? [i] : [])),
    n = kept.length,
    all = a.length
  if (n < 3 || n === all) return null
  const pieces = (i, x) => (x ? ((kept[(i + x) % n] - kept[i] + all - 1) % all) + 1 : 0)
  return (
    align(
      kept.map((i) => a[i]),
      b,
    )?.map(({ i, x, j, y }) => ({ i: kept[i], x: pieces(i, x), j, y })) ?? null
  )
}

/** How far along a way its points are, counted in length and in turning, and the place for any share. */
function progress(path) {
  const lengths = path.map((s) => length(s)),
    whole = lengths.reduce((x, y) => x + y, 0) || 1,
    bends = path.map((s) => (s.q ? Math.abs(wrap(angle(s, 1) - angle(s, 0))) : 0)),
    corners = path.map((s, i) => (i ? Math.abs(wrap(angle(s, 0) - angle(path[i - 1], 1))) : 0)),
    turning = bends.reduce((x, y) => x + y, 0) + corners.reduce((x, y) => x + y, 0)
  return {
    turning,
    /** `share` says how much of the progress is length. The rest is turning. */
    read(share) {
      const step = (k, t) => {
        const s = path[k],
          run = (length(s, t) / whole) * share
        if (share === 1) return run
        const bend = s.q ? Math.abs(wrap(angle(s, t) - angle(s, 0))) : 0
        return run + (bend / turning) * (1 - share)
      }
      const starts = [],
        ends = []
      let sum = 0
      path.forEach((_, k) => {
        if (share < 1) sum += (corners[k] / turning) * (1 - share)
        starts.push(sum)
        sum += step(k, 1)
        ends.push(sum)
      })
      // An inner point of the way sits in the middle of its corner.
      const inner = path.slice(1).map((_, k) => (ends[k] + starts[k + 1]) / 2)
      const find = (u) => {
        for (let k = 0; k < path.length; k++) {
          if (u <= starts[k]) return [k, 0]
          if (u >= ends[k]) continue
          let low = 0,
            high = 1
          for (let i = 0; i < 18; i++) {
            const mid = (low + high) / 2
            if (starts[k] + step(k, mid) < u) low = mid
            else high = mid
          }
          const t = (low + high) / 2,
            size = lengths[k]
          return size * t < SPECK ? [k, 0] : size * (1 - t) < SPECK ? [k, 1] : [k, t]
        }
        return [path.length - 1, 1]
      }
      return { inner, find }
    },
  }
}
/** A piece cut at several places. A cut at the very end leaves a piece without length. */
function cut(s, times) {
  const out = []
  let rest = s,
    done = 0
  for (const t of times) {
    const [first, next] =
      t >= 1
        ? [rest, stay(s.x2, s.y2)]
        : t <= 0
          ? [stay(s.x0, s.y0), rest]
          : split(rest, (t - done) / (1 - done))
    out.push(first)
    rest = next
    if (t < 1) done = Math.max(done, t)
  }
  return [...out, rest]
}
const stay = (x, y) => line(x, y, x, y)

/**
 * Adds one more contour to contours that already share their points. `near` is the one that is most
 * alike. Null if they don't fit.
 */
function add(rings, near, next) {
  const a = rings[near],
    steps = matched(a, next)
  if (!steps) return null
  const old = rings.map(() => []),
    fresh = []
  for (const { i, x, j, y } of steps) {
    const at = (k) => (i + k) % a.length,
      ways = Array.from({ length: x }, (_, k) => a[at(k)]),
      path = Array.from({ length: y }, (_, k) => next[(j + k) % next.length])
    if (!x || !y) {
      // The point on one side turns into an edge on the other.
      const spot = next[j]
      rings.forEach((ring, r) =>
        old[r].push(
          ...(x ? ways.map((_, k) => ring[at(k)]) : path.map(() => stay(ring[i].x0, ring[i].y0))),
        ),
      )
      fresh.push(...(y ? path : ways.map(() => stay(spot.x0, spot.y0))))
      continue
    }
    if (x === 1 && y === 1) {
      rings.forEach((ring, r) => old[r].push(ring[i]))
      fresh.push(path[0])
      continue
    }
    const pa = progress(ways),
      pb = progress(path),
      share = Math.min(pa.turning, pb.turning) > 14 * RAD ? 0.4 : 1,
      ra = pa.read(share),
      rb = pb.read(share)
    // Where the points of one side lie on the other.
    const onA = ways.map(() => []),
      onB = path.map(() => [])
    for (const u of rb.inner) {
      const [k, t] = ra.find(u)
      onA[k].push(t)
    }
    for (const u of ra.inner) {
      const [k, t] = rb.find(u)
      onB[k].push(t)
    }
    rings.forEach((ring, r) => ways.forEach((_, k) => old[r].push(...cut(ring[at(k)], onA[k]))))
    path.forEach((s, k) => fresh.push(...cut(s, onB[k])))
  }
  return [...old, fresh]
}

const middle = (contour) => {
  const [x0, y0, x1, y1] = bounds([contour])
  return [(x0 + x1) / 2, (y0 + y1) / 2]
}
/** Which contours of two drawings are the same part of the letter. */
function partners(before, after) {
  const sizes = [before, after].map((list) => list.map((c) => c && area(c))),
    spots = [before, after].map((list) => list.map((c) => c && middle(c))),
    frame = bounds(before.filter(Boolean)),
    size = Math.max(60, frame[2] - frame[0], frame[3] - frame[1]),
    options = []
  before.forEach((a, i) =>
    after.forEach((b, j) => {
      if (!a || !b || sizes[0][i] * sizes[1][j] < 0) return
      const far = Math.hypot(spots[0][i][0] - spots[1][j][0], spots[0][i][1] - spots[1][j][1]) / size,
        grown = Math.abs(Math.log((Math.abs(sizes[0][i]) + 60) / (Math.abs(sizes[1][j]) + 60)))
      if (far < 0.3 && grown < 2.3) options.push([far * 4 + grown * 0.5, i, j])
    }),
  )
  const out = new Map(),
    taken = new Set()
  for (const [, i, j] of options.sort((x, y) => x[0] - y[0])) {
    if (out.has(i) || taken.has(j)) continue
    out.set(i, j)
    taken.add(j)
  }
  return { out, taken }
}

const shrunk = (ring, [x, y]) => ring.map((s) => (s.q ? quad(x, y, x, y, x, y) : stay(x, y)))
const vanished = (ring) => ring.every((s) => length(s) < SPECK)

/**
 * One more drawing for contours that share their points. A counter that closes in a heavy weight shrinks
 * to a point. Null if a stroke comes or goes, because that makes another letter.
 */
function grow(tracks, near, drawing) {
  const now = tracks.map((rings) => (vanished(rings[near]) ? null : rings[near])),
    { out, taken } = partners(now, drawing),
    found = drawing.filter((_, j) => !taken.has(j))
  if (now.some((c, i) => c && !out.has(i) && area(c) < 0) || found.some((c) => area(c) < 0)) return null
  const next = []
  for (const [i, rings] of tracks.entries()) {
    const ring = rings[near],
      joined = out.has(i)
        ? add(rings, near, drawing[out.get(i)])
        : [...rings, shrunk(ring, middle(ring))]
    if (!joined) return null
    next.push(joined)
  }
  const before = tracks[0]?.length ?? 0
  for (const c of found) next.push([...Array.from({ length: before }, () => shrunk(c, middle(c))), c])
  return next
}

/** The outline as short lines, close enough that nobody could tell. */
function traced(contours) {
  const out = []
  for (const c of contours)
    for (const s of c) {
      const bow = s.q ? Math.hypot(s.x0 - 2 * s.x1 + s.x2, s.y0 - 2 * s.y1 + s.y2) / 4 : 0,
        n = Math.max(1, Math.ceil(Math.sqrt(bow / 0.12)))
      let [x, y] = [s.x0, s.y0]
      for (let k = 1; k <= n; k++) {
        const [x2, y2] = k === n ? [s.x2, s.y2] : at(s, k / n)
        out.push([x, y, x2 - x, y2 - y])
        x = x2
        y = y2
      }
    }
  return out
}
/** Whether every place of outline `a` has outline `b` close by. */
function covered(a, b, limit) {
  const most = limit * limit
  let last = 0
  const close = (x, y) => {
    for (let k = 0; k < b.length; k++) {
      // Both outlines run the same way, so the next place is close to the last one.
      const i = (last + k) % b.length,
        [x0, y0, dx, dy] = b[i],
        l = dx * dx + dy * dy
      let t = l ? ((x - x0) * dx + (y - y0) * dy) / l : 0
      t = t < 0 ? 0 : t > 1 ? 1 : t
      if ((x - x0 - t * dx) ** 2 + (y - y0 - t * dy) ** 2 > most) continue
      last = i
      return true
    }
    return false
  }
  return a.every(([x, y, dx, dy]) => close(x, y) && close(x + dx / 2, y + dy / 2))
}
const alike = (a, b, limit) => {
  const [p, q] = [traced(a), traced(b)]
  return covered(p, q, limit) && covered(q, p, limit)
}
const halfway = (a, b) =>
  a.map((s, i) => {
    const e = b[i],
      mid = (k) => (s[k] + e[k]) / 2
    return {
      x0: mid('x0'),
      y0: mid('y0'),
      x1: mid('x1'),
      y1: mid('y1'),
      x2: mid('x2'),
      y2: mid('y2'),
      q: s.q || e.q,
    }
  })

/** How far a shape in between may be off, in thousandths of the font size. */
const EXACT = 1.4
/** The same for a width or the place of an accent. */
const CLOSE = 0.8
/** Two weights that are this close show the same letter. If they don't, the letter switches here. */
const NARROW = 10
/** What a letter can grow between two such weights, or the tip of an ink trap can jump. */
const GROWTH = 24

/**
 * Goes from `home` to all other weights. `join` tries to reach the next one and returns whether that is
 * right. It gets a weight in the middle to check. Without one, both are so close that they have to show
 * the same letter, and if they don't, a new chain starts.
 */
function walk(home, stops, chains, join, start) {
  for (const side of [stops.filter((w) => w > home), stops.filter((w) => w < home).reverse()]) {
    let chain = chains[0],
      from = home
    const reach = (to) => {
      const mid = Math.round((from + to) / 2),
        close = Math.abs(to - from) <= NARROW
      if (join(chain, from, to, close ? null : mid)) chain.weights.push(to)
      else if (close) chains.push((chain = start(to, from)))
      else {
        reach(mid)
        return reach(to)
      }
      from = to
    }
    side.forEach(reach)
  }
  return chains
}

/**
 * The points of one letter through all weights. `draw` returns the letter for a weight, with its
 * `contours` and its `advance`. `home` is the weight to start from, and `stops` are the others that have
 * to be right, in order. The result is a list of chains. The drawings of one chain share their points,
 * and a letter leaves one chain where the next one starts.
 */
export function follow(draw, home, stops) {
  const seen = new Map(),
    drawing = (w) => {
      if (!seen.has(w)) seen.set(w, draw(w).contours.map(clean).filter(Boolean))
      return seen.get(w)
    },
    start = (w, after) => ({ after, weights: [w], tracks: drawing(w).map((c) => [c]) })
  const join = (chain, from, to, mid) => {
    const near = chain.weights.indexOf(from),
      next = even([draw(from).advance], [draw(to).advance], mid && [draw(mid).advance])
        ? grow(chain.tracks, near, drawing(to))
        : null
    if (!next) return false
    const shape = (pick) => next.map(pick).filter((c) => !vanished(c)),
      fits = mid
        ? alike(
            shape((rings) => halfway(rings[near], rings.at(-1))),
            drawing(mid),
            EXACT,
          )
        : alike(
            shape((rings) => rings[near]),
            drawing(to),
            GROWTH,
          )
    if (fits) chain.tracks = next
    return fits
  }
  return walk(home, stops, [start(home)], join, start)
}
/** The same for numbers. `read` returns the numbers for a weight. */
export function pace(read, home, stops) {
  const start = (w, after) => ({ after, weights: [w] }),
    join = (_, from, to, mid) => even(read(from), read(to), mid && read(mid))
  return walk(home, stops, [start(home)], join, start)
}
/** Whether the way from `a` to `b` passes the middle, or is short if there is no middle. */
const even = (a, b, mid) =>
  a.every((v, i) => (mid ? Math.abs((v + b[i]) / 2 - mid[i]) <= CLOSE : Math.abs(v - b[i]) <= GROWTH))
