/**
 * Curve geometry for closed quadratic outlines. A segment is a line or one
 * quadratic from (x0, y0) to (x2, y2). Contours are arrays of segments with
 * the ink on their right, so outer contours run clockwise with y pointing up.
 */
export const line = (x0, y0, x2, y2) => ({
  x0,
  y0,
  x1: (x0 + x2) / 2,
  y1: (y0 + y2) / 2,
  x2,
  y2,
  q: false,
})
export const quad = (x0, y0, x1, y1, x2, y2) => ({ x0, y0, x1, y1, x2, y2, q: true })
export const at = (s, t) => {
  if (!s.q) return [s.x0 + (s.x2 - s.x0) * t, s.y0 + (s.y2 - s.y0) * t]
  const u = 1 - t
  return [u * u * s.x0 + 2 * u * t * s.x1 + t * t * s.x2, u * u * s.y0 + 2 * u * t * s.y1 + t * t * s.y2]
}
/** Unit direction of travel at t. */
export function heading(s, t) {
  let x = s.x2 - s.x0,
    y = s.y2 - s.y0
  if (s.q) {
    const u = 1 - t
    const dx = u * (s.x1 - s.x0) + t * (s.x2 - s.x1),
      dy = u * (s.y1 - s.y0) + t * (s.y2 - s.y1)
    if (Math.abs(dx) + Math.abs(dy) > 1e-6) {
      x = dx
      y = dy
    }
  }
  const n = Math.hypot(x, y) || 1
  return [x / n, y / n]
}
export function split(s, t) {
  const [x, y] = at(s, t)
  if (!s.q) return [line(s.x0, s.y0, x, y), line(x, y, s.x2, s.y2)]
  const mix = (a, b) => a + (b - a) * t
  return [
    quad(s.x0, s.y0, mix(s.x0, s.x1), mix(s.y0, s.y1), x, y),
    quad(x, y, mix(s.x1, s.x2), mix(s.y1, s.y2), s.x2, s.y2),
  ]
}
const GAUSS = [
  [0.0694318442, 0.1739274226],
  [0.3300094782, 0.3260725774],
  [0.6699905218, 0.3260725774],
  [0.9305681558, 0.1739274226],
]
export function length(s, end = 1) {
  if (!s.q) return Math.hypot(s.x2 - s.x0, s.y2 - s.y0) * end
  let sum = 0
  for (const [p, w] of GAUSS) {
    const t = p * end,
      u = 1 - t
    sum += w * Math.hypot(u * (s.x1 - s.x0) + t * (s.x2 - s.x1), u * (s.y1 - s.y0) + t * (s.y2 - s.y1))
  }
  return 2 * sum * end
}
function timeAt(s, d) {
  const total = length(s)
  if (d <= 0) return 0
  if (d >= total) return 1
  if (!s.q) return d / total
  let lo = 0,
    hi = 1,
    t = d / total
  for (let i = 0; i < 9; i++) {
    const e = length(s, t) - d
    if (Math.abs(e) < 0.01) break
    if (e > 0) hi = t
    else lo = t
    const speed =
      2 *
      Math.hypot(
        (1 - t) * (s.x1 - s.x0) + t * (s.x2 - s.x1),
        (1 - t) * (s.y1 - s.y0) + t * (s.y2 - s.y1),
      )
    const next = t - e / (speed || 1)
    t = next > lo && next < hi ? next : (lo + hi) / 2
  }
  return t
}
export const measure = (path) => path.reduce((n, s) => n + length(s), 0)
/** Remove d0 units from the start of a path and d1 from its end. */
export function trim(path, d0, d1) {
  let out = path
  if (d0 > 1e-4) {
    let left = d0,
      i = 0
    while (i < out.length - 1 && length(out[i]) <= left + 1e-4) left -= length(out[i++])
    const t = Math.min(0.99999, timeAt(out[i], left))
    out = [t > 1e-6 ? split(out[i], t)[1] : out[i], ...out.slice(i + 1)]
  }
  if (d1 > 1e-4) {
    let left = d1,
      i = out.length - 1
    while (i > 0 && length(out[i]) <= left + 1e-4) left -= length(out[i--])
    const t = Math.max(0.00001, timeAt(out[i], length(out[i]) - left))
    out = [...out.slice(0, i), t < 1 - 1e-6 ? split(out[i], t)[0] : out[i]]
  }
  return out
}
export function pointAlong(path, d) {
  let left = d
  for (const s of path) {
    const n = length(s)
    if (left <= n) return at(s, timeAt(s, left))
    left -= n
  }
  const s = path[path.length - 1]
  return [s.x2, s.y2]
}

/** Expand TrueType points with implied on-curve positions. */
export function fromPoints(xs, ys, on, ends) {
  const out = []
  let start = 0
  for (const end of ends) {
    const n = end - start + 1,
      base = start
    start = end + 1
    if (n < 3) continue
    let first = 0
    while (first < n && !on[base + first]) first++
    const segs = []
    let x, y, begin
    if (first === n) {
      x = (xs[base] + xs[base + n - 1]) / 2
      y = (ys[base] + ys[base + n - 1]) / 2
      begin = -1
    } else {
      x = xs[base + first]
      y = ys[base + first]
      begin = first
    }
    const x0 = x,
      y0 = y
    const count = first === n ? n : n - 1
    for (let k = 1; k <= count; k++) {
      const i = base + ((begin + k) % n)
      if (on[i]) {
        segs.push(line(x, y, xs[i], ys[i]))
        x = xs[i]
        y = ys[i]
        continue
      }
      const j = base + ((begin + k + 1) % n)
      let ex, ey
      if (k === count) {
        ex = x0
        ey = y0
      } else if (on[j]) {
        ex = xs[j]
        ey = ys[j]
        k++
      } else {
        ex = (xs[i] + xs[j]) / 2
        ey = (ys[i] + ys[j]) / 2
      }
      segs.push(quad(x, y, xs[i], ys[i], ex, ey))
      x = ex
      y = ey
    }
    if (Math.hypot(x - x0, y - y0) > 1e-6) segs.push(line(x, y, x0, y0))
    out.push(segs)
  }
  return out
}
export function area(contour) {
  let a = 0
  for (const s of contour) {
    const cross = (x0, y0, x1, y1) => x0 * y1 - x1 * y0
    a += s.q
      ? (2 * cross(s.x0, s.y0, s.x1, s.y1) +
          2 * cross(s.x1, s.y1, s.x2, s.y2) +
          cross(s.x0, s.y0, s.x2, s.y2)) /
        6
      : cross(s.x0, s.y0, s.x2, s.y2) / 2
  }
  return a
}
export function bounds(contours) {
  const b = [Infinity, Infinity, -Infinity, -Infinity]
  const add = (x, y) => {
    if (x < b[0]) b[0] = x
    if (y < b[1]) b[1] = y
    if (x > b[2]) b[2] = x
    if (y > b[3]) b[3] = y
  }
  for (const c of contours)
    for (const s of c) {
      add(s.x0, s.y0)
      if (!s.q) continue
      for (const [p0, p1, p2] of [
        [s.x0, s.x1, s.x2],
        [s.y0, s.y1, s.y2],
      ]) {
        const t = (p0 - p1) / (p0 - 2 * p1 + p2)
        if (t > 0 && t < 1) add(...at(s, t))
      }
    }
  return b
}
export function reverse(contour) {
  return contour
    .map((s) => (s.q ? quad(s.x2, s.y2, s.x1, s.y1, s.x0, s.y0) : line(s.x2, s.y2, s.x0, s.y0)))
    .reverse()
}
export function polygon(points) {
  return points.map(([x, y], i) => {
    const [x2, y2] = points[(i + 1) % points.length]
    return line(x, y, x2, y2)
  })
}

// Intersections, reported as [time on a, time on b].
function lineLine(a, b, out) {
  const ax = a.x2 - a.x0,
    ay = a.y2 - a.y0,
    bx = b.x2 - b.x0,
    by = b.y2 - b.y0
  const det = ax * by - ay * bx
  if (Math.abs(det) < 1e-7 * (Math.hypot(ax, ay) * Math.hypot(bx, by) + 1)) return
  const dx = b.x0 - a.x0,
    dy = b.y0 - a.y0
  out.push([(dx * by - dy * bx) / det, (dx * ay - dy * ax) / det])
}
function lineQuad(a, b, out) {
  const dx = a.x2 - a.x0,
    dy = a.y2 - a.y0
  const f = (x, y) => dx * (y - a.y0) - dy * (x - a.x0)
  const p = f(b.x0, b.y0),
    q = f(b.x1, b.y1),
    r = f(b.x2, b.y2)
  for (const u of roots(p - 2 * q + r, 2 * (q - p), p)) {
    if (u < -1e-6 || u > 1 + 1e-6) continue
    const [x, y] = at(b, u)
    out.push([((x - a.x0) * dx + (y - a.y0) * dy) / (dx * dx + dy * dy), u])
  }
}
function roots(a, b, c) {
  if (Math.abs(a) < 1e-9 * (Math.abs(b) + Math.abs(c) + 1e-9)) return b ? [-c / b] : []
  const d = b * b - 4 * a * c
  if (d < 0) return []
  const k = -(b + (b < 0 ? -1 : 1) * Math.sqrt(d)) / 2
  return k ? [k / a, c / k] : [0]
}
const apart = (a, b) =>
  Math.max(a.x0, a.x1, a.x2) < Math.min(b.x0, b.x1, b.x2) - 1e-3 ||
  Math.max(b.x0, b.x1, b.x2) < Math.min(a.x0, a.x1, a.x2) - 1e-3 ||
  Math.max(a.y0, a.y1, a.y2) < Math.min(b.y0, b.y1, b.y2) - 1e-3 ||
  Math.max(b.y0, b.y1, b.y2) < Math.min(a.y0, a.y1, a.y2) - 1e-3
const bulge = (s) => Math.abs(s.x0 - 2 * s.x1 + s.x2) + Math.abs(s.y0 - 2 * s.y1 + s.y2)
function quadQuad(a, b, a0, a1, b0, b1, depth, out) {
  if (out.length > 12 || apart(a, b)) return
  const fa = bulge(a),
    fb = bulge(b)
  if ((fa < 0.04 && fb < 0.04) || depth > 16) {
    const hit = []
    lineLine(a, b, hit)
    for (const [t, u] of hit)
      if (t >= -1e-3 && t <= 1.001 && u >= -1e-3 && u <= 1.001)
        out.push([a0 + (a1 - a0) * t, b0 + (b1 - b0) * u])
    return
  }
  if (fa > fb) {
    const [p, q] = split(a, 0.5),
      m = (a0 + a1) / 2
    quadQuad(p, b, a0, m, b0, b1, depth + 1, out)
    quadQuad(q, b, m, a1, b0, b1, depth + 1, out)
  } else {
    const [p, q] = split(b, 0.5),
      m = (b0 + b1) / 2
    quadQuad(a, p, a0, a1, b0, m, depth + 1, out)
    quadQuad(a, q, a0, a1, m, b1, depth + 1, out)
  }
}
export function intersect(a, b) {
  if (apart(a, b)) return []
  const out = []
  if (!a.q && !b.q) lineLine(a, b, out)
  else if (!a.q) lineQuad(a, b, out)
  else if (!b.q) {
    lineQuad(b, a, out)
    for (const p of out) p.reverse()
  } else quadQuad(a, b, 0, 1, 0, 1, 0, out)
  return out.filter(([t, u]) => t > -1e-4 && t < 1.0001 && u > -1e-4 && u < 1.0001)
}

/** Pieces that never turn vertically, for winding tests. */
function climbing(contours) {
  const out = []
  for (const c of contours)
    for (const s of c) {
      if (s.q) {
        const t = (s.y0 - s.y1) / (s.y0 - 2 * s.y1 + s.y2)
        if (t > 1e-6 && t < 1 - 1e-6) {
          out.push(...split(s, t))
          continue
        }
      }
      out.push(s)
    }
  return out
}
/** Winding number where clockwise contours count as positive ink. */
function winding(pieces, x, y) {
  let n = 0
  for (const s of pieces) {
    if (s.y0 <= y === s.y2 <= y) continue
    if (s.x0 < x && s.x1 < x && s.x2 < x) continue
    let cx
    if (s.q) {
      const ts = roots(s.y0 - 2 * s.y1 + s.y2, 2 * (s.y1 - s.y0), s.y0 - y)
      const t = ts.find((v) => v >= -1e-6 && v <= 1 + 1e-6) ?? 0.5
      cx = at(s, t)[0]
    } else cx = s.x0 + ((y - s.y0) / (s.y2 - s.y0)) * (s.x2 - s.x0)
    if (cx > x) n += s.y2 > s.y0 ? -1 : 1
  }
  return n
}
export const inside = (contours, x, y) => winding(climbing(contours), x, y) > 0

/**
 * Merge overlapping contours and drop folds. Areas with a positive winding
 * number are ink, so an added counterclockwise contour cuts a hole.
 */
function union(contours) {
  const segs = [],
    rings = []
  for (const c of contours) {
    const first = segs.length
    for (const s of c)
      if (Math.abs(s.x2 - s.x0) + Math.abs(s.y2 - s.y0) > 1e-3 || (s.q && bulge(s) > 1e-2)) segs.push(s)
    if (segs.length - first > 1) rings.push([first, segs.length])
    else segs.length = first
  }
  const following = new Int32Array(segs.length)
  for (const [a, b] of rings) for (let i = a; i < b; i++) following[i] = i + 1 < b ? i + 1 : a
  const nodes = [],
    cuts = segs.map(() => []),
    corner = new Int32Array(segs.length).fill(-1)
  const node = (x, y) => {
    let i = nodes.findIndex((n) => Math.abs(n[0] - x) + Math.abs(n[1] - y) < 0.06)
    if (i < 0) i = nodes.push([x, y]) - 1
    return i
  }
  const mark = (i, t, n) => {
    const s = segs[i],
      [x, y] = nodes[n]
    if (Math.abs(s.x0 - x) + Math.abs(s.y0 - y) < 0.09) corner[i] = n
    else if (Math.abs(s.x2 - x) + Math.abs(s.y2 - y) < 0.09) corner[following[i]] = n
    else cuts[i].push([t, n])
  }
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const a = segs[i],
        b = segs[j]
      if (apart(a, b)) continue
      const after = following[i] === j,
        before = following[j] === i
      if ((after || before) && !a.q && !b.q) continue
      for (const [t, u] of intersect(a, b)) {
        const [x, y] = at(a, t),
          [x2, y2] = at(b, u)
        if (after && Math.abs(x - a.x2) + Math.abs(y - a.y2) < 0.08) continue
        if (before && Math.abs(x - a.x0) + Math.abs(y - a.y0) < 0.08) continue
        const n = node((x + x2) / 2, (y + y2) / 2)
        mark(i, t, n)
        mark(j, u, n)
      }
    }
  const simple = !nodes.length
  if (simple && rings.length === 1) return area(segs) < 0 ? [segs] : []
  const pieces = climbing(rings.map(([a, b]) => segs.slice(a, b)))
  const visible = (path) => {
    const s = path[path.length >> 1],
      [x, y] = at(s, 0.47),
      [dx, dy] = heading(s, 0.47)
    const e = 0.035
    return winding(pieces, x + dy * e, y - dx * e) > 0 && winding(pieces, x - dy * e, y + dx * e) <= 0
  }
  const out = [],
    chains = []
  for (const [a, b] of rings) {
    const parts = []
    for (let i = a; i < b; i++) {
      let s = segs[i],
        done = 0
      if (corner[i] >= 0) s = { ...s, x0: nodes[corner[i]][0], y0: nodes[corner[i]][1] }
      const last = corner[following[i]]
      if (last >= 0) s = { ...s, x2: nodes[last][0], y2: nodes[last][1] }
      let from = corner[i]
      for (const [t, n] of cuts[i].sort((p, q) => p[0] - q[0])) {
        const [p, q] = split(s, Math.min(1, Math.max(0, (t - done) / (1 - done))))
        ;[p.x2, p.y2] = [q.x0, q.y0] = nodes[n]
        parts.push([p, from])
        from = n
        s = q
        done = t
      }
      parts.push([s, from])
    }
    const start = parts.findIndex((p) => p[1] >= 0)
    if (start < 0) {
      const ring = parts.map((p) => p[0])
      if (visible(ring)) out.push(ring)
      continue
    }
    let chain
    for (let k = 0; k < parts.length; k++) {
      const [s, n] = parts[(start + k) % parts.length]
      if (n >= 0) {
        if (chain) chain.to = n
        chain = { from: n, to: -1, path: [] }
        chains.push(chain)
      }
      chain.path.push(s)
    }
    chain.to = parts[start][1]
  }
  const kept = []
  for (const c of chains) {
    const long = c.path.reduce((n, s) => n + Math.abs(s.x2 - s.x0) + Math.abs(s.y2 - s.y0), 0)
    if (c.from === c.to && long < 0.3) continue
    if (!visible(c.path)) continue
    const m = pointAlong(c.path, measure(c.path) / 2)
    const twin = kept.some(
      (k) => k.from === c.from && k.to === c.to && Math.hypot(k.m[0] - m[0], k.m[1] - m[1]) < 0.12,
    )
    if (!twin) kept.push({ ...c, m })
  }
  while (kept.length) {
    const first = kept.pop()
    let path = first.path,
      end = first.to
    for (let guard = 0; end !== first.from; guard++) {
      const [dx, dy] = heading(path[path.length - 1], 1)
      let best = -1,
        score = Infinity
      kept.forEach((k, i) => {
        if (k.from !== end) return
        const [ex, ey] = heading(k.path[0], 0)
        const turn = Math.atan2(dx * ey - dy * ex, dx * ex + dy * ey)
        if (turn < score) {
          score = turn
          best = i
        }
      })
      if (best < 0 || guard > 400) return null
      const [next] = kept.splice(best, 1)
      path = path.concat(next.path)
      end = next.to
    }
    out.push(path)
  }
  return out
}
const inked = (contours) => contours.reduce((n, c) => n - area(c), 0)
/**
 * Merge overlapping contours. Edges that almost coincide can hide a crossing and
 * lose a whole shape. When ink goes missing, a nudge of 1/10000 em settles the tie.
 */
export function unite(contours) {
  const ink = inked(contours)
  for (const [e, apart] of [
    [0, 0],
    [11e-5, 0],
    [-23e-5, 0],
    [47e-5, 0],
    // Bars that share an edge, as in fi, stay on one line however they lean.
    [0, 0.013],
    [0, -0.031],
    [0, 0.07],
  ]) {
    const nudge = (x, y, i) => [x + y * e + i * apart, y - x * e * 0.7 + i * apart * 1.7]
    const out = union(
      e || apart
        ? contours.map((c, k) =>
            c.map((s) => {
              const next = { ...s }
              for (const i of [0, 1, 2])
                [next['x' + i], next['y' + i]] = nudge(s['x' + i], s['y' + i], k)
              return next
            }),
          )
        : contours,
    )
    if (out && inked(out) > ink * 0.4) return out
  }
  return null
}
/** Remove slivers and points that lie on a straight line. */
export function tidy(contours, dust = 0.35) {
  const out = []
  for (const c of contours) {
    let segs = []
    for (const s of c) {
      const prev = segs[segs.length - 1]
      if (Math.hypot(s.x2 - s.x0, s.y2 - s.y0) < dust && (!s.q || bulge(s) < dust)) {
        if (prev) {
          prev.x2 = s.x2
          prev.y2 = s.y2
        }
        continue
      }
      const next = { ...s }
      if (prev) {
        next.x0 = prev.x2
        next.y0 = prev.y2
        if (!prev.q && !next.q && straight(prev, next)) {
          prev.x2 = next.x2
          prev.y2 = next.y2
          continue
        }
      }
      segs.push(next)
    }
    if (segs.length < 2) continue
    let first = segs[0],
      last = segs[segs.length - 1]
    last.x2 = first.x0
    last.y2 = first.y0
    if (!first.q && !last.q && segs.length > 3 && straight(last, first)) {
      first.x0 = last.x0
      first.y0 = last.y0
      segs.pop()
    }
    for (const s of segs)
      if (!s.q) {
        s.x1 = (s.x0 + s.x2) / 2
        s.y1 = (s.y0 + s.y2) / 2
      }
    if (Math.abs(area(segs)) > 6) out.push(segs)
  }
  return out
}
function straight(a, b) {
  const [ax, ay] = heading(a, 0),
    [bx, by] = heading(b, 0)
  return ax * bx + ay * by > 0 && Math.abs(ax * by - ay * bx) < 0.004
}

/**
 * Thicken or thin a contour. push(nx, ny, x, y) is a linear map from a normal to a
 * displacement, so horizontal and vertical strokes can change separately. It also gets
 * the place, for what differs between the parts of a letter.
 * Smooth points and handles follow their averaged normal. Hard corners are
 * solved so that straight edges keep their direction. Sharp ones only move so far, or they
 * would turn into spikes. With `closing`, both sides of a sharp notch go on until they cross
 * instead, and whoever asks for that has to unite the outline.
 */
export function offset(contour, push, closing = false) {
  const pts = [],
    curve = []
  for (const s of contour) {
    pts.push([s.x0, s.y0])
    curve.push(s.q)
    if (s.q) {
      pts.push([s.x1, s.y1])
      curve.push(null)
    }
  }
  const n = pts.length,
    normals = pts.map(([x, y], i) => {
      const [x2, y2] = pts[(i + 1) % n],
        d = Math.hypot(x2 - x, y2 - y)
      return d < 1e-3 ? null : [-(y2 - y) / d, (x2 - x) / d]
    })
  if (!normals.some(Boolean)) return contour
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) normals[i] ??= normals[(i + n - 1) % n]
  const smooth = [],
    // Where the second side of a sharp notch starts.
    others = new Map()
  const moved = pts.map(([x, y], i) => {
    const [ax, ay] = normals[(i + n - 1) % n],
      [bx, by] = normals[i]
    const dot = ax * bx + ay * by
    smooth.push(curve[i] !== null && dot > 0.985)
    if (curve[i] === null || dot > 0.93) {
      const k = 1 / Math.max(0.35, 1 + dot)
      const [dx, dy] = push((ax + bx) * k, (ay + by) * k, x, y)
      return [x + dx, y + dy]
    }
    const p = push(ax, ay, x, y),
      q = push(bx, by, x, y)
    const pa = p[0] * ax + p[1] * ay,
      qb = q[0] * bx + q[1] * by
    const det = ax * by - ay * bx
    let dx, dy
    if (Math.abs(det) < 0.05) {
      dx = (p[0] + q[0]) / 2
      dy = (p[1] + q[1]) / 2
    } else {
      dx = (pa * by - qb * ay) / det
      dy = (qb * ax - pa * bx) / det
    }
    const far = Math.hypot(dx, dy),
      limit = 2.4 * Math.max(Math.hypot(...p), Math.hypot(...q))
    if (far > limit) {
      if (closing && det > 0 && pa + qb > 0) {
        others.set(i, [x + q[0], y + q[1]])
        return [x + p[0], y + p[1]]
      }
      dx *= limit / far
      dy *= limit / far
    }
    return [x + dx, y + dy]
  })
  // Put smooth joins back on the line between their two handles.
  for (let i = 0; i < n; i++) {
    const j = (i + n - 1) % n,
      k = (i + 1) % n
    if (!smooth[i] || curve[j] !== null || curve[i] !== true) continue
    const a = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]),
      b = Math.hypot(pts[k][0] - pts[i][0], pts[k][1] - pts[i][1])
    const r = a / (a + b || 1)
    moved[i] = [
      moved[j][0] + (moved[k][0] - moved[j][0]) * r,
      moved[j][1] + (moved[k][1] - moved[j][1]) * r,
    ]
  }
  const out = [],
    crossed = new Set()
  for (let i = 0; i < n; i++) {
    if (curve[i] === null) continue
    const [x, y] = others.get(i) ?? moved[i]
    if (others.has(i)) crossed.add(out.length)
    if (curve[i]) out.push(quad(x, y, ...moved[i + 1], ...moved[(i + 2) % n]))
    else out.push(line(x, y, ...moved[(i + 1) % n]))
  }
  return pullBack(contour, out, crossed)
}
/**
 * A corner that slid back along a curve must not leave that curve's handles sticking out. The sides of a
 * notch that have `crossed` stay, and only get a line from one to the other.
 */
function pullBack(before, after, crossed) {
  const n = after.length,
    gone = new Set()
  for (let i = 0; i < n; i++) {
    if (crossed.has(i)) continue
    const h = (i + n - 1) % n
    const [ax, ay] = heading(before[h], 1),
      [bx, by] = heading(before[i], 0)
    if (ax * bx + ay * by > 0.93) continue
    let tx = after[i].x0,
      ty = after[i].y0
    // Where the straight side of the corner meets the curve that is left over.
    const settle = (left, other) => {
      if (after[other].q) return
      const [dx, dy] = heading(before[other], 0)
      const side = line(tx - dx * 200, ty - dy * 200, tx + dx * 200, ty + dy * 200)
      const hits = intersect(side, after[left]).map(([t, u]) => [Math.abs(t - 0.5), u])
      if (!hits.length) return
      ;[tx, ty] = at(after[left], hits.sort((a, b) => a[0] - b[0])[0][1])
    }
    // The corner followed the tangent past the bend of a short curve. The curve itself knows better.
    const onCurve = (k, other, start) => {
      if (after[other].q || !before[k].q) return
      const from = before[k],
        [mx, my] = start
          ? [after[k].x2 - from.x2, after[k].y2 - from.y2]
          : [after[k].x0 - from.x0, after[k].y0 - from.y0]
      const slid = quad(
        from.x0 + mx,
        from.y0 + my,
        from.x1 + mx,
        from.y1 + my,
        from.x2 + mx,
        from.y2 + my,
      )
      const [dx, dy] = heading(before[other], 0)
      const side = line(tx - dx * 60, ty - dy * 60, tx + dx * 60, ty + dy * 60)
      const [hit] = intersect(slid, side)
      if (!hit) return
      const part = split(slid, hit[0])[start ? 1 : 0]
      ;[tx, ty] = start ? [part.x0, part.y0] : [part.x2, part.y2]
      after[k] = part
      after[other] = start
        ? line(after[other].x0, after[other].y0, tx, ty)
        : line(tx, ty, after[other].x2, after[other].y2)
      return true
    }
    for (let k = h, guard = 0; after[k].q && guard < 4; guard++) {
      const s = after[k],
        [dx, dy] = heading(before[k], 1)
      const p = (k + n - 1) % n
      if ((tx - s.x0) * dx + (ty - s.y0) * dy < 0.5 && after[p].q && !gone.has(p) && p !== i) {
        gone.add(k)
        settle(p, i)
        after[p] = { ...after[p], x2: tx, y2: ty }
        after[i] = after[i].q ? { ...after[i], x0: tx, y0: ty } : line(tx, ty, after[i].x2, after[i].y2)
        k = p
        continue
      }
      if ((tx - s.x1) * dx + (ty - s.y1) * dy < 0.2 && !(k === h && onCurve(k, i, false)))
        after[k] = quad(s.x0, s.y0, (s.x0 + tx) / 2, (s.y0 + ty) / 2, tx, ty)
      break
    }
    for (let k = i, guard = 0; after[k].q && guard < 4; guard++) {
      const s = after[k],
        [dx, dy] = heading(before[k], 0)
      const p = (k + 1) % n
      if ((s.x2 - tx) * dx + (s.y2 - ty) * dy < 0.5 && after[p].q && !gone.has(p) && p !== h) {
        gone.add(k)
        settle(p, h)
        after[p] = { ...after[p], x0: tx, y0: ty }
        after[h] = after[h].q ? { ...after[h], x2: tx, y2: ty } : line(after[h].x0, after[h].y0, tx, ty)
        k = p
        continue
      }
      if ((s.x1 - tx) * dx + (s.y1 - ty) * dy < 0.2 && !(k === i && onCurve(k, h, true)))
        after[k] = quad(tx, ty, (s.x2 + tx) / 2, (s.y2 + ty) / 2, s.x2, s.y2)
      break
    }
  }
  if (!gone.size && !crossed.size) return after
  return after.flatMap((s, i) => {
    if (gone.has(i)) return []
    if (!crossed.has(i)) return [s]
    let h = i
    do h = (h + n - 1) % n
    while (gone.has(h))
    return [line(after[h].x2, after[h].y2, s.x0, s.y0), s]
  })
}
/** Distance along a ray to the first crossing beyond a small gap. */
export function cast(contours, x, y, dx, dy, far = 2000, near = 1) {
  const ray = line(x, y, x + dx * far, y + dy * far)
  let best = far
  for (const c of contours)
    for (const s of c)
      for (const [t] of intersect(ray, s)) if (t * far > near && t * far < best) best = t * far
  return best
}
