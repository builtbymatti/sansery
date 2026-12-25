/**
 * Finds the same places on several drawings of one letter, so they can turn into each other. This is
 * what lets typefaces blend.
 *
 * An outline is measured first: its corners, the points where a stroke turns level, upright or
 * diagonal, and where a line becomes a curve. Then two outlines are laid next to each other, and the
 * cheapest way to walk both at once tells which places belong together. Places that only one of them
 * has are added to the other without changing its shape.
 */
import { at, heading, length } from './geometry.js'

const RAD = Math.PI / 180
/** The same angle between -180 and 180 degrees. */
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))
const angle = (s, t) => {
  const [x, y] = heading(s, t)
  return Math.atan2(y, x)
}
/** A bend sharper than this is a corner. */
const CORNER = 9 * RAD
/** Two lines that meet with less than this are one straight edge that is not quite straight. */
const FAINT = 3.5 * RAD
/** A corner everybody sees. It never matches a corner that points the other way. */
const SHARP = 25 * RAD
const DENSE = 360
/** Places that say the same thing twice become one. The first kinds in this list stay. */
const RANK = { corner: 5, joint: 4, level: 3, turn: 2, diagonal: 1 }

/** One closed contour, measured along its way. */
export class Ring {
  constructor(contour) {
    this.segs = clean(contour)
    this.starts = [0]
    for (const s of this.segs) this.starts.push(this.starts.at(-1) + length(s))
    this.length = this.starts.at(-1)
    this.nodes = this.find()
  }
  find() {
    const c = this.segs,
      n = c.length,
      out = []
    const straight = (s) => !s.q && Math.hypot(s.x2 - s.x0, s.y2 - s.y0) > 9
    for (let i = 0; i < n; i++) {
      const before = c[(i + n - 1) % n],
        s = c[i],
        from = this.starts[i],
        turn = wrap(angle(s, 0) - angle(before, 1))
      if (Math.abs(turn) > (straight(before) && straight(s) ? FAINT : CORNER))
        out.push({ s: from, kind: 'corner', turn })
      else if (straight(before) && straight(s)) out.push({ s: from, kind: 'turn', turn: 0 })
      else if (straight(before) !== straight(s)) out.push({ s: from, kind: 'joint', turn: 0 })
      else {
        const a = bending(before),
          b = bending(s)
        if (a && b && a !== b) out.push({ s: from, kind: 'turn', turn: 0 })
        else {
          // A curve can be level exactly where two of its pieces meet.
          const near = Math.round(angle(s, 0) / (45 * RAD))
          if (Math.abs(angle(s, 0) - near * 45 * RAD) < 0.012)
            out.push({ s: from, kind: near % 2 ? 'diagonal' : 'level', turn: 0 })
        }
      }
      if (!s.q) continue
      const a0 = angle(s, 0),
        a1 = a0 + wrap(angle(s, 1) - a0)
      const [low, high] = a0 < a1 ? [a0, a1] : [a1, a0]
      for (let k = Math.ceil((low + 0.012) / (45 * RAD)); k * 45 * RAD < high - 0.012; k++) {
        const ux = Math.cos(k * 45 * RAD),
          uy = Math.sin(k * 45 * RAD)
        // The direction of a quadratic changes evenly, so this is one division.
        const p = (s.x1 - s.x0) * uy - (s.y1 - s.y0) * ux,
          q = (s.x2 - s.x1) * uy - (s.y2 - s.y1) * ux
        const t = p / (p - q)
        if (t > 0 && t < 1)
          out.push({ s: from + length(s, t), kind: k % 2 ? 'diagonal' : 'level', turn: 0 })
      }
    }
    out.sort((a, b) => a.s - b.s)
    for (let again = true; again && out.length > 2;) {
      again = false
      for (let i = 0; i < out.length; i++) {
        const j = (i + 1) % out.length,
          a = out[i],
          b = out[j],
          gap = (b.s - a.s + this.length) % this.length
        if (a.kind === 'corner' && b.kind === 'corner') continue
        const near = a.kind === 'corner' || b.kind === 'corner' ? 4 : a.kind === b.kind ? 3 : 13
        if (gap > near) continue
        out.splice(RANK[a.kind] >= RANK[b.kind] ? j : i, 1)
        again = true
        break
      }
    }
    for (const node of out) Object.assign(node, this.look(node.s, node.kind === 'corner'))
    return out
  }
  /** The piece at a distance from the start, and the place on it. */
  locate(s) {
    s = ((s % this.length) + this.length) % this.length
    let low = 0,
      high = this.segs.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (this.starts[mid] <= s + 1e-9) low = mid
      else high = mid - 1
    }
    const seg = this.segs[low],
      want = Math.max(0, s - this.starts[low]),
      total = this.starts[low + 1] - this.starts[low]
    if (!seg.q || want <= 0) return [low, total ? Math.min(1, want / total) : 0]
    let a = 0,
      b = 1
    for (let k = 0; k < 26; k++) {
      const mid = (a + b) / 2
      if (length(seg, mid) < want) a = mid
      else b = mid
    }
    return [low, (a + b) / 2]
  }
  /** Place and direction. A corner has one direction before it and one after. */
  look(s, corner = false) {
    const [i, t] = this.locate(s),
      seg = this.segs[i],
      n = this.segs.length
    const [x, y] = at(seg, t)
    if (corner && t < 1e-4)
      return { x, y, into: angle(this.segs[(i + n - 1) % n], 1), out: angle(seg, 0) }
    if (corner && t > 1 - 1e-4)
      return { x, y, into: angle(seg, 1), out: angle(this.segs[(i + 1) % n], 0) }
    const a = angle(seg, t)
    return { x, y, into: a, out: a }
  }
  /** Even steps along the whole way: x, y and direction. */
  get dense() {
    return (this.steps ??= Array.from({ length: DENSE }, (_, k) => {
      const [i, t] = this.locate((k / DENSE) * this.length)
      return [...at(this.segs[i], t), angle(this.segs[i], t)]
    }))
  }
}
const bending = (s) =>
  s.q ? Math.sign((s.x1 - s.x0) * (s.y2 - s.y1) - (s.y1 - s.y0) * (s.x2 - s.x1)) : 0
/** Specks go, and a line in two pieces becomes one. */
function clean(contour) {
  let c = contour.filter((s) => Math.hypot(s.x2 - s.x0, s.y2 - s.y0) > 1).map((s) => ({ ...s }))
  if (c.length < 2) c = contour.map((s) => ({ ...s }))
  c.forEach((s, i) => {
    const before = c[(i + c.length - 1) % c.length]
    s.x0 = before.x2
    s.y0 = before.y2
    if (!s.q) return
    const w = Math.hypot(s.x2 - s.x0, s.y2 - s.y0) || 1,
      off = Math.abs((s.x2 - s.x0) * (s.y1 - s.y0) - (s.x1 - s.x0) * (s.y2 - s.y0)) / w
    if (off < 0.12) s.q = false
  })
  // Two lines that go on become one, and so do two that turn back on themselves and leave a spike.
  for (let i = 0; c.length > 3 && i < c.length;) {
    const j = (i + 1) % c.length,
      a = c[i],
      b = c[j],
      turn = a.q || b.q ? 1 : Math.abs(wrap(angle(b, 0) - angle(a, 0)))
    if (turn < 0.5 * RAD || turn > 179 * RAD) {
      c[i] = { ...a, x2: b.x2, y2: b.y2 }
      c.splice(j, 1)
      if (j < i) i--
      const now = c[i]
      if (Math.hypot(now.x2 - now.x0, now.y2 - now.y0) < 1) {
        const after = c[(i + 1) % c.length]
        after.x0 = now.x0
        after.y0 = now.y0
        c.splice(i, 1)
      }
      i = Math.max(0, i - 1)
    } else i++
  }
  for (const s of c)
    if (!s.q) {
      s.x1 = (s.x0 + s.x2) / 2
      s.y1 = (s.y0 + s.y2) / 2
    }
  return c
}

/**
 * One contour in several drawings at once. Every node knows its place on each ring. `levels` says
 * which rings can be compared: thin with thin, black with black.
 */
export class Profile {
  constructor(rings, levels, nodes) {
    this.rings = rings
    this.levels = levels
    this.nodes = nodes
  }
  static of(ring, level = 0) {
    return new Profile(
      [ring],
      [level],
      ring.nodes.map((n) => ({ at: [n.s], corner: [n.kind === 'corner'], kind: n.kind, turn: n.turn })),
    )
  }
}
export const span = (from, to, whole) => {
  let d = to - from
  while (d <= 1e-7) d += whole
  return d
}

/** A cut is not longer than this. */
const BROAD = 260
/**
 * Marks the two corners of every cut: 1 where it begins and -1 where it ends. A cut is where a stroke
 * ends, so both corners point outwards and the outline leaves the way it came. The corners of a dot
 * belong to two cuts, and get 0 like everything else.
 */
function markCuts(nodes, ring) {
  const n = nodes.length,
    // Ink lies to the right of the outline.
    outwards = nodes.map(({ turn }) => turn < -SHARP),
    inwards = nodes.map(({ turn }) => turn > SHARP)
  for (const node of nodes) node.cut = 0
  nodes.forEach((a, i) => {
    if (!outwards[i]) return
    let k = 1
    while (k < n && !outwards[(i + k) % n] && !inwards[(i + k) % n]) k++
    const b = nodes[(i + k) % n]
    if (k === n || !outwards[(i + k) % n]) return
    const far = span(a.s, b.s, ring.length),
      [from, to] = [ring.look(a.s), ring.look(b.s)],
      whole = Math.abs(a.turn + b.turn + wrap(b.into - a.out))
    if (far > BROAD || Math.hypot(to.x - from.x, to.y - from.y) < far * 0.97) return
    if (whole < 150 * RAD || whole > 220 * RAD) return
    a.cut += 1
    b.cut -= 1
  })
}

/**
 * Lays profile B next to profile A. `frames` turns a place on a ring into a shared frame, one function
 * per ring. Returns pairs of node numbers and what the walk costs.
 */
export function align(A, B, framesA, framesB) {
  const n = A.nodes.length,
    m = B.nodes.length
  if (!n || !m) return { pairs: [], cost: n === m ? 0 : 6 }
  // Rings of the same level are compared. Without any, everything is.
  let couples = []
  A.levels.forEach((l, i) => B.levels.forEach((k, j) => l === k && couples.push([i, j])))
  if (!couples.length) couples = A.levels.flatMap((_, i) => B.levels.map((_, j) => [i, j]))
  const prepare = (P, frames) =>
    P.rings.map((ring, r) => {
      const f = frames[r],
        nodes = P.nodes.map((node) => {
          const look = ring.look(node.at[r], node.corner[r]),
            [x, y] = f(look.x, look.y)
          return {
            x,
            y,
            into: look.into,
            out: look.out,
            turn: wrap(look.out - look.into),
            s: node.at[r],
          }
        })
      markCuts(nodes, ring)
      return { length: ring.length, dense: ring.dense.map(([x, y, a]) => [...f(x, y), a]), nodes }
    })
  const a = prepare(A, framesA),
    b = prepare(B, framesB)
  const each = (f) => {
    let sum = 0
    for (const [i, j] of couples) {
      const v = f(a[i], b[j])
      if (v === Infinity) return Infinity
      sum += v
    }
    return sum / couples.length
  }
  const meet = (i, j) =>
    each((p, q) => {
      const u = p.nodes[i],
        v = q.nodes[j]
      const lean = (Math.abs(wrap(u.into - v.into)) + Math.abs(wrap(u.out - v.out))) / 2
      if (lean > 100 * RAD) return Infinity
      const hardU = Math.abs(u.turn) > SHARP,
        hardV = Math.abs(v.turn) > SHARP
      if (hardU && hardV && u.turn * v.turn < 0) return Infinity
      return (
        Math.hypot(u.x - v.x, u.y - v.y) / 90 +
        lean * 1.1 +
        // Where a cut begins is not where it ends, or a mixture of both gets a stroke with three corners.
        (u.cut * v.cut < 0 ? 3 : 0) +
        (hardU !== hardV ? 0.9 : A.nodes[i].kind === B.nodes[j].kind ? 0 : 0.15)
      )
    })
  const alone = ({ kind, turn }) =>
    kind === 'corner'
      ? 0.7 + Math.min(1.6, Math.abs(turn)) * 0.9
      : { joint: 0.32, level: 0.45, turn: 0.2, diagonal: 0.2 }[kind]
  const cost = Array.from({ length: n }, (_, i) =>
    Float64Array.from({ length: m }, (_, j) => meet(i, j)),
  )
  const freeA = A.nodes.map(alone),
    freeB = B.nodes.map(alone)
  /** How different the ways between two pairs of nodes are. */
  const way = (i, i2, j, j2) =>
    each((p, q) => {
      const from = p.nodes[i].s,
        start = q.nodes[j].s,
        la = span(from, p.nodes[i2].s, p.length),
        lb = span(start, q.nodes[j2].s, q.length)
      let sum = 0
      for (let k = 1; k < 7; k++) {
        const u = p.dense[Math.round(((from + (la * k) / 7) / p.length) * DENSE) % DENSE],
          v = q.dense[Math.round(((start + (lb * k) / 7) / q.length) * DENSE) % DENSE]
        sum += Math.hypot(u[0] - v[0], u[1] - v[1]) / 90 + Math.abs(wrap(u[2] - v[2])) * 0.8
      }
      const shareA = la / p.length,
        shareB = lb / q.length
      return (
        (sum / 6) * (shareA + shareB) * 4.5 +
        Math.abs(Math.log((shareA + 0.02) / (shareB + 0.02))) * 0.12
      )
    })
  const SKIP = 5
  let best = { cost: Infinity, pairs: null }
  // A walk needs a start. The sharpest corners with a good partner are tried first.
  const starts = A.nodes
    .map((node, i) => [i, Math.abs(node.turn) - Math.min(...cost[i]) * 0.8])
    .sort((x, y) => y[1] - x[1])
    .slice(0, 3)
  const limit = starts.some(([i]) => cost[i].some((c) => c < 1.9)) ? 1.9 : 4
  for (const [i0] of starts)
    for (let j0 = 0; j0 < m; j0++) {
      if (!(cost[i0][j0] < limit)) continue
      const sum = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity)),
        from = Array.from({ length: n + 1 }, () => [])
      sum[0][0] = cost[i0][j0]
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          if (!(sum[i][j] < best.cost)) continue
          let skipA = 0
          for (let x = i + 1; x <= Math.min(n, i + SKIP + 1); x++) {
            let skipB = 0
            for (let y = j + 1; y <= Math.min(m, j + SKIP + 1); y++) {
              if ((x === n) === (y === m)) {
                const i2 = (i0 + x) % n,
                  j2 = (j0 + y) % m,
                  c = x === n ? 0 : cost[i2][j2]
                if (c < Infinity) {
                  const v = sum[i][j] + skipA + skipB + c + way((i0 + i) % n, i2, (j0 + j) % m, j2)
                  if (v < sum[x][y]) {
                    sum[x][y] = v
                    from[x][y] = [i, j]
                  }
                }
              }
              if (y < m) skipB += freeB[(j0 + y) % m]
            }
            if (x < n) skipA += freeA[(i0 + x) % n]
          }
        }
      if (sum[n][m] < best.cost) {
        const pairs = []
        for (let x = n, y = m; x || y;) {
          ;[x, y] = from[x][y]
          pairs.push([(i0 + x) % n, (j0 + y) % m])
        }
        best = { cost: sum[n][m], pairs: pairs.reverse() }
      }
    }
  return best
}

/** Points that rest on one spot stay in order, this far apart. */
const SPECK = 1e-6
/** How far an outline turns from the way into one node to the way out of a later one, on average. */
function turning({ rings, nodes }, from, to) {
  let sum = 0
  rings.forEach((ring, r) => {
    for (let i = from, before = null; ; i = (i + 1) % nodes.length) {
      const { into, out } = ring.look(nodes[i].at[r], nodes[i].corner[r])
      if (before !== null) sum += wrap(into - before)
      sum += wrap(out - into)
      before = out
      if (i === to) break
    }
  })
  return sum / rings.length
}
/**
 * A flat tip has two corners where a pointed one has one, and a stroke can end in a cut or in a sharp
 * corner. How many corners of P next to node `from` belong to the same corner of Q as that node: those
 * that make both outlines turn by the same angle. All of them rest on it, or half a tip would be cut
 * at a slant.
 */
function folded(P, from, to, step, Q, node) {
  const count = P.nodes.length,
    whole = turning(Q, node, node)
  if (!Q.nodes[node].corner.every(Boolean) || Math.abs(whole) < 60 * RAD) return 0
  let least = Math.abs(turning(P, from, from) - whole) - 12 * RAD,
    best = 0
  for (let k = 1, i = from; k <= 4; k++) {
    i = (i + step + count) % count
    if (i === to || i === from) break
    const [a, b] = step > 0 ? [from, i] : [i, from],
      far = P.rings.map((ring, r) => span(P.nodes[a].at[r], P.nodes[b].at[r], ring.length) / ring.length)
    if (Math.max(...far) > 0.12) break
    const off = Math.abs(turning(P, a, b) - whole)
    if (P.nodes[i].kind === 'corner' && off < least) {
      least = off
      best = k
    }
  }
  return best
}

/** One profile with the rings of both. Nodes that only one side has get a place on the other. */
export function join(A, B, pairs) {
  const nodes = []
  const n = A.nodes.length,
    m = B.nodes.length
  /** Nodes between two pairs, with their place as a share of the way. */
  const between = (P, from, to) => {
    const count = P.nodes.length,
      whole = P.rings.map((ring, r) => span(P.nodes[from].at[r], P.nodes[to].at[r], ring.length)),
      list = []
    for (let i = (from + 1) % count; i !== to; i = (i + 1) % count) {
      const steps = P.rings.map((ring, r) => span(P.nodes[from].at[r], P.nodes[i].at[r], ring.length)),
        share = steps.reduce((sum, d, r) => sum + d / whole[r], 0) / steps.length
      list.push({ node: P.nodes[i], steps, share: Math.max(share, (list.at(-1)?.share ?? 0) + 1e-6) })
    }
    /** Where a share of the way lies on every ring. */
    const place = (share) =>
      P.rings.map((ring, r) => {
        let s0 = 0,
          d0 = 0,
          s1 = 1,
          d1 = whole[r]
        for (const q of list) {
          if (q.share <= share) {
            s0 = q.share
            d0 = q.steps[r]
          } else {
            s1 = q.share
            d1 = q.steps[r]
            break
          }
        }
        const d = d0 + ((share - s0) / Math.max(1e-9, s1 - s0)) * (d1 - d0)
        return (P.nodes[from].at[r] + d) % ring.length
      })
    return { list, place, whole }
  }
  const both = (p, q) => ({
    at: [...p.at, ...q.at],
    corner: [...p.corner, ...q.corner],
    kind: RANK[p.kind] >= RANK[q.kind] ? p.kind : q.kind,
    turn: Math.abs(p.turn) >= Math.abs(q.turn) ? p.turn : q.turn,
  })
  /** Corners next to a node of P that rest on one node of Q, right before or right after it. */
  const rest = (P, count, from, step, Q, node) => {
    for (let k = step > 0 ? 1 : count; step > 0 ? k <= count : k > 0; k += step) {
      const own = P.nodes[(from + step * k + P.nodes.length) % P.nodes.length],
        spot = Q.rings.map(
          (ring, r) => (Q.nodes[node].at[r] + step * k * SPECK + ring.length) % ring.length,
        ),
        none = Q.rings.map(() => false)
      nodes.push({
        ...own,
        at: P === A ? [...own.at, ...spot] : [...spot, ...own.at],
        corner: P === A ? [...own.corner, ...none] : [...none, ...own.corner],
      })
    }
  }
  pairs.forEach(([i, j], k) => {
    const [i2, j2] = pairs[(k + 1) % pairs.length]
    nodes.push(both(A.nodes[i], B.nodes[j]))
    const headA = folded(A, i, i2, 1, B, j),
      headB = headA ? 0 : folded(B, j, j2, 1, A, i),
      i1 = (i + headA) % n,
      j1 = (j + headB) % m,
      tailA = folded(A, i2, i1, -1, B, j2),
      tailB = tailA ? 0 : folded(B, j2, j1, -1, A, i2)
    rest(A, headA, i, 1, B, j)
    rest(B, headB, j, 1, A, i)
    const a = between(A, i1, (i2 - tailA + n) % n),
      b = between(B, j1, (j2 - tailB + m) % m)
    const smooth = (q) => q.node.kind !== 'corner'
    const lone = b.list.slice()
    const list = a.list.map((p) => {
      // Two smooth places at nearly the same share are one place.
      const near = lone.findIndex(
        (q) => q && smooth(p) && smooth(q) && Math.abs(p.share - q.share) < 0.07 && inOrder(p, q),
      )
      if (near < 0) return { share: p.share, p }
      const q = lone[near]
      lone[near] = null
      return { share: (p.share + q.share) / 2, p, q }
    })
    function inOrder(p, q) {
      // Merging must not swap the order of the nodes around it.
      const before = b.list[b.list.indexOf(q) - 1]?.share ?? 0,
        after = b.list[b.list.indexOf(q) + 1]?.share ?? 1
      const low = a.list[a.list.indexOf(p) - 1]?.share ?? 0,
        high = a.list[a.list.indexOf(p) + 1]?.share ?? 1
      return p.share > before && p.share < after && q.share > low && q.share < high
    }
    for (const q of lone) if (q) list.push({ share: q.share, q })
    list.sort((x, y) => x.share - y.share)
    for (const { share, p, q } of list) {
      if (p && q) nodes.push(both(p.node, q.node))
      else if (p)
        nodes.push({
          ...p.node,
          at: [...p.node.at, ...b.place(share)],
          corner: [...p.node.corner, ...B.rings.map(() => false)],
        })
      else
        nodes.push({
          ...q.node,
          at: [...a.place(share), ...q.node.at],
          corner: [...A.rings.map(() => false), ...q.node.corner],
        })
    }
    rest(A, tailA, i2, -1, B, j2)
    rest(B, tailB, j2, -1, A, i2)
  })
  // The walk starts where the first ring starts, so the result does not depend on the partner.
  const first = nodes.reduce((best, node, i) => (node.at[0] < nodes[best].at[0] ? i : best), 0)
  return new Profile(
    [...A.rings, ...B.rings],
    [...A.levels, ...B.levels],
    [...nodes.slice(first), ...nodes.slice(0, first)],
  )
}

/**
 * The way from one place to another as two quadratics that share a middle. Returns the two handles
 * and how far the result is off. Both ends keep their direction.
 */
export function fit(ring, from, to, cornerFrom, cornerTo) {
  let whole = to - from
  while (whole < -1e-6) whole += ring.length
  const a = ring.look(from, cornerFrom),
    b = ring.look(to, cornerTo)
  if (whole < 0.05) return { c: [a.x, a.y, b.x, b.y], off: 0, line: true }
  const ux = Math.cos(a.out),
    uy = Math.sin(a.out),
    vx = -Math.cos(b.into),
    vy = -Math.sin(b.into)
  const chord = Math.hypot(b.x - a.x, b.y - a.y)
  const N = 12,
    points = [],
    side = []
  for (let k = 1; k < N; k++) {
    const { x, y } = ring.look(from + (whole * k) / N)
    points.push([x, y])
    side.push(Math.abs((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / (chord || 1))
  }
  const bend = Math.max(...side)
  if (bend < 0.16 && chord > whole * 0.98) {
    const c = [0.25, 0.75].flatMap((t) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t])
    return { c, off: bend, line: true }
  }
  // Two quadratics as a spline: the weights of the start, both handles and the end.
  const basis = (t) => {
    if (t <= 0.5) {
      const s = t * 2,
        r = 1 - s
      return [r * r, 2 * r * s + (s * s) / 2, (s * s) / 2, 0]
    }
    const s = t * 2 - 1,
      r = 1 - s
    return [0, (r * r) / 2, (r * r) / 2 + 2 * r * s, s * s]
  }
  let times = points.map((_, k) => (k + 1) / N),
    p = whole / 4,
    q = whole / 4,
    off = 0,
    best = null
  for (let round = 0; round < 7; round++) {
    let c00 = 0,
      c01 = 0,
      c11 = 0,
      x0 = 0,
      x1 = 0
    points.forEach(([x, y], k) => {
      const [w0, w1, w2, w3] = basis(times[k])
      const rx = x - a.x * (w0 + w1) - b.x * (w2 + w3),
        ry = y - a.y * (w0 + w1) - b.y * (w2 + w3)
      c00 += w1 * w1
      c11 += w2 * w2
      c01 += w1 * w2 * (ux * vx + uy * vy)
      x0 += (rx * ux + ry * uy) * w1
      x1 += (rx * vx + ry * vy) * w2
    })
    const det = c00 * c11 - c01 * c01
    if (Math.abs(det) > 1e-7 * c00 * c11) {
      p = (x0 * c11 - x1 * c01) / det
      q = (c00 * x1 - c01 * x0) / det
    }
    const least = chord * 0.03,
      most = whole * 0.9
    p = Math.min(most, Math.max(least, p))
    q = Math.min(most, Math.max(least, q))
    const c = [a.x + ux * p, a.y + uy * p, b.x + vx * q, b.y + vy * q]
    const spot = (t) => {
      const w = basis(t)
      return [
        w[0] * a.x + w[1] * c[0] + w[2] * c[2] + w[3] * b.x,
        w[0] * a.y + w[1] * c[1] + w[2] * c[3] + w[3] * b.y,
      ]
    }
    off = 0
    // Every point moves to the closest place on the curve before the next round.
    times = times.map((t, k) => {
      const [x, y] = points[k]
      let low = Math.max(0, t - 0.06),
        high = Math.min(1, t + 0.06)
      const far = (t) => {
        const [px, py] = spot(t)
        return (px - x) ** 2 + (py - y) ** 2
      }
      for (let i = 0; i < 12; i++) {
        const l = low + (high - low) * 0.382,
          r = low + (high - low) * 0.618
        if (far(l) < far(r)) high = r
        else low = l
      }
      const found = (low + high) / 2
      off = Math.max(off, Math.sqrt(far(found)))
      return found
    })
    if (!best || off < best.off - 1e-4) best = { c, off, line: false }
    else if (round > 2) break
  }
  return best
}

/** This close to a corner, some places may go although that moves the outline by this much. */
const SHORT = 60,
  SLIGHT = 2,
  /** The direction of a place differs between the drawings if it does so by more than this. */
  ASKEW = 12 * RAD
/**
 * Leaves out smooth nodes that no ring needs. `keep` protects some of them. The outermost place of a
 * curve stays, unless a corner is right next to it: a mixture could bend on the last few units there.
 * The same goes for places whose direction differs between the drawings.
 */
export function thin(profile, tolerance = 0.45, keep = () => false) {
  const { rings } = profile
  let nodes = profile.nodes.slice()
  const close = (a, b) =>
    rings.every((ring, r) => {
      const far = span(a.at[r], b.at[r], ring.length)
      return Math.min(far, ring.length - far) < SHORT
    })
  const askew = (q) => {
    const ways = rings.map((ring, r) => ring.look(q.at[r]).out),
      off = ways.map((a) => wrap(a - ways[0]))
    return Math.max(...off) - Math.min(...off) > ASKEW
  }
  /** How far the outline may move without a node. */
  const limit = (q, i) => {
    if (q.corner.some(Boolean) || keep(q)) return 0
    const level = q.kind === 'level',
      [before, after] = [nodes.at(i - 1), nodes[(i + 1) % nodes.length]]
    const ends = [
      before.corner.some(Boolean) && close(before, q),
      after.corner.some(Boolean) && close(q, after),
    ]
    if (ends[0] !== ends[1] && (level || askew(q))) return Math.max(tolerance, SLIGHT)
    return level ? 0 : tolerance
  }
  for (let again = true; again && nodes.length > 2;) {
    again = false
    let best = null
    nodes.forEach((node, i) => {
      const most = limit(node, i)
      if (!most) return
      const before = nodes[(i + nodes.length - 1) % nodes.length],
        after = nodes[(i + 1) % nodes.length]
      node.without ??= Math.max(
        ...rings.map(
          (ring, r) => fit(ring, before.at[r], after.at[r], before.corner[r], after.corner[r]).off,
        ),
      )
      if (node.without < most && (!best || node.without < best.node.without)) best = { node, i }
    })
    if (!best) break
    for (const step of [-1, 1]) delete nodes[(best.i + step + nodes.length) % nodes.length].without
    nodes = nodes.filter((q) => q !== best.node)
    again = true
  }
  for (const q of nodes) delete q.without
  return new Profile(rings, profile.levels, nodes)
}

/** The straight edges of a ring: where each starts, and how long it is. A faint bend belongs to it. */
function edges({ segs, starts }) {
  const n = segs.length,
    line = (k) => !segs[(k + n) % n].q,
    faint = (k) =>
      line(k - 1) &&
      line(k) &&
      Math.abs(wrap(angle(segs[k % n], 0) - angle(segs[(k + n - 1) % n], 1))) < FAINT,
    out = []
  for (let i = 0; i < n; i++) {
    if (!line(i) || faint(i)) continue
    let size = length(segs[i])
    for (let k = i + 1; k < i + n && faint(k); k++) size += length(segs[k % n])
    out.push([starts[i], size])
  }
  return out
}
/**
 * A place on a straight edge can slide along it. When it divides the edge in the same way in every
 * drawing, a blend of straight edges is straight as well.
 */
export function even({ rings, levels, nodes }) {
  const n = nodes.length,
    way = (from, to, whole) => (to - from < -1e-9 ? to - from + whole : to - from),
    share = nodes.map((node, i) => {
      const next = nodes[(i + 1) % n]
      return rings.reduce((sum, { length }, r) => sum + way(node.at[r], next.at[r], length) / length, 0)
    }),
    places = nodes.map(({ at }) => at.slice())
  rings.forEach((ring, r) => {
    for (const [start, size] of edges(ring)) {
      const along = (i) => way(start, nodes[i].at[r], ring.length),
        free = (i) => along(i) > 0.05 && along(i) < size - 0.05
      const first = nodes.findIndex((_, i) => free(i) && !free((i + n - 1) % n))
      if (first < 0) continue
      let count = 1
      while (free((first + count) % n)) count++
      // Both ends of the edge have to be places as well.
      const from = (first + n - 1) % n,
        to = (first + count) % n,
        gap = along(from)
      if (Math.min(gap, ring.length - gap) > 0.6 || Math.abs(along(to) - size) > 0.6) continue
      let whole = 0
      for (let k = 0; k <= count; k++) whole += share[(from + k) % n]
      if (whole < 1e-6) continue
      for (let k = 0, sum = 0; k < count; k++) {
        sum += share[(from + k) % n]
        places[(first + k) % n][r] = (start + (size * sum) / whole) % ring.length
      }
    }
  })
  return new Profile(
    rings,
    levels,
    nodes.map((node, i) => ({ ...node, at: places[i] })),
  )
}

/** What a point is. Everything but a handle lies on the outline. */
export const HANDLE = 0,
  EDGE = 1,
  SMOOTH = 2,
  STOP = 3
/**
 * Every ring of a profile as points that fit together: the same number, in the same order. `flags`
 * says what each point is: a handle, a corner, a smooth place on the way, or a smooth place where the
 * outline is level, upright or turns from a line into a curve.
 */
export function points({ rings, nodes }) {
  const n = nodes.length
  const ways = nodes.map((node, i) => {
    const next = nodes[(i + 1) % n]
    return rings.map((ring, r) => fit(ring, node.at[r], next.at[r], node.corner[r], next.corner[r]))
  })
  const flags = []
  ways.forEach((list, i) => {
    const { corner, kind } = nodes[i]
    flags.push(corner.some(Boolean) ? EDGE : kind === 'level' || kind === 'joint' ? STOP : SMOOTH)
    if (list.some((w) => !w.line)) flags.push(HANDLE, HANDLE)
  })
  return {
    flags,
    off: Math.max(...ways.flat().map((w) => w.off)),
    rings: rings.map((ring, r) =>
      ways.flatMap((list, i) => {
        const { x, y } = ring.look(nodes[i].at[r], nodes[i].corner[r])
        return list.some((w) => !w.line) ? [x, y, ...list[r].c] : [x, y]
      }),
    ),
  }
}

/**
 * A blend of two smooth outlines can have a slight bend where a curve goes on. Both handles turn onto
 * one line there, and keep their length. `from` is where the points of this contour start.
 */
export function smoothen(xs, ys, flags, from = 0, to = flags.length) {
  const n = to - from
  for (let k = 0; k < n; k++) {
    const i = from + k
    if (flags[i] < SMOOTH) continue
    const a = from + ((k + n - 1) % n),
      b = from + ((k + 1) % n)
    if (flags[a] && flags[b]) continue
    const ax = xs[a] - xs[i],
      ay = ys[a] - ys[i],
      bx = xs[b] - xs[i],
      by = ys[b] - ys[i],
      la = Math.hypot(ax, ay),
      lb = Math.hypot(bx, by)
    let dx, dy
    if (flags[a]) {
      if (la < 2) continue
      dx = -ax / la
      dy = -ay / la
    } else if (flags[b]) {
      if (lb < 2) continue
      dx = bx / lb
      dy = by / lb
    } else {
      const l = Math.hypot(bx - ax, by - ay) || 1
      dx = (bx - ax) / l
      dy = (by - ay) / l
    }
    if (!flags[a]) {
      xs[a] = xs[i] - dx * la
      ys[a] = ys[i] - dy * la
    }
    if (!flags[b]) {
      xs[b] = xs[i] + dx * lb
      ys[b] = ys[i] + dy * lb
    }
  }
}
