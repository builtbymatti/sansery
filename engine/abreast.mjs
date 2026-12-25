/**
 * Finds the places on the curves of a letter where its drawings go best with each other. Only the
 * build of the skeletons needs this.
 *
 * A place on a curve can slide along it without changing the drawing. The average of two drawings
 * does change: it is as even as they are when it takes both of them where they go the same way. When
 * one has most of its bend behind it where the other one only starts to turn, the average bends twice.
 *
 * 1. Corners, lines and places that are level or upright in all drawings stay. Between them are rows
 *    of places that can slide.
 * 2. There are several ways to choose the places of a row, such as where the drawings have the same
 *    direction, or at the same shares of the way. Every typeface gets the one that makes its averages
 *    with all others best. Both sides of a stroke choose together.
 * 3. After that, single places slide as long as the averages get better.
 *
 * An average is good when it bends as evenly as both of its typefaces, and when its strokes are as thick
 * as theirs. That has to hold for light and black letters, and for narrow and wide ones.
 */
import { length } from './geometry.js'
import { Profile, fit, span } from './match.js'

const RAD = Math.PI / 180
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))
const ramp = (v, from, to) => Math.min(1, Math.max(0, (v - from) / (to - from)))
/** How far a direction is from the closest level or upright one. */
const lean = (a) => wrap(a * 4) / 4
const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length

/** This is as good as level or upright. */
const PLUMB = 2.5 * RAD,
  /** A place that is this close to it on average becomes exactly that. */
  NEARLY = 8 * RAD,
  /** It moves by no more than this share of its stretch. */
  REACH = 0.3,
  /** The least way between two places. */
  LEAST = 0.05
/** Many of the drawings of a row have to bend to one side only: none of them back by more than this. */
const WAVE = 8 * RAD,
  MANY = 0.75,
  /** A row that turns by less than this is as good as a line. */
  STRAIGHT = 15 * RAD
/** How many places tell how a curve turns, and how many tell what an average looks like, per piece. */
const LOOKS = 256,
  STEPS = 8
/** Being off by this direction counts as much as being off by this share of the way. */
const ASTRAY = 10 * RAD,
  APART = 0.25,
  /** A drawing that starts or ends in another direction follows it less, by this much. */
  LOOSE = 2.5
/** A dent shows on a piece that is this share of a curve, looked at in so many places. */
const PIECE = 1 / 7,
  SPOTS = 28
/**
 * The cuts to look at: which drawing gives x, which one y, from light to black, how much narrower or wider
 * the letter is, and how much the cut counts. A narrow letter takes x from a bolder drawing, so that its
 * stems stay as they are.
 */
const CUTS = [
  [0, 0, 1, 1],
  [1, 1, 1, 1],
  [2, 2, 1, 1],
  [0.35, -0.15, 0.58, 0.6],
  [1.45, 0.75, 0.62, 0.6],
  [2.1, 1.35, 0.68, 0.6],
  [2.4, 1.8, 0.74, 0.6],
  [1.2, 1.3, 1.14, 0.6],
]
/** Nobody sees less than this. */
const FINE = 3 * RAD,
  /** What counts in an average: turning back, directions at its ends, and being worse than it was. */
  BACK = 3,
  ENDS = 0.7,
  WORSE = 4,
  /** A typeface on its own counts as much as so many averages. */
  OWN = 6,
  /** Moving all places by ten units has to be worth this much. */
  EFFORT = 0.06,
  /** A curve between two places that is further off than one unit. */
  OFF = 4,
  /** Places closer than this leave a piece so small that its direction means little. */
  ROOM = 20,
  CROWD = 10
/** Two sides of a stroke face each other on this share of their way, or at least on some of it. */
const FACING = 0.4,
  SOME = 0.15,
  /** In a thin stroke, the same difference is harder to see. */
  THIN = 40,
  /** Where a stroke is measured, as shares of its way. */
  MARKS = [0.1, 0.26, 0.42, 0.58, 0.74, 0.9]
/** Single places slide by these shares of the way, so many times at most, and never closer than that. */
const SLIDES = [0.06, 0.03, 0.015],
  ROUNDS = 3,
  GAP = 0.03,
  /** Below this, a typeface goes well with all others. */
  ENOUGH = 0.2
/** So many drawings in a row are one typeface: regular, light and black. */
const TEAM = 3
/** The end of a stroke that turns by less than this can get a curve of its own. See ends.js. */
const HOOK = [105 * RAD, 85 * RAD]

/** The pace of a curve is known at so many steps. */
const PACE = 28,
  /** A curve that turns by less has no pace of its own, and one that turns by more has. */
  TURNS = [10 * RAD, 30 * RAD]

const long = new Float64Array(400),
  dirs = new Float64Array(400),
  seen = new Float64Array(SPOTS + 1),
  bends = new Float64Array(SPOTS + 1),
  after = new Float64Array(SPOTS + 1),
  paces = new Float64Array(PACE + 1)
/**
 * How a curve spreads its bend: at even steps through both its way and its turn, how much further it is on
 * its way than in its turn. A circle has 0 everywhere. `long` and `dirs` hold `n` pieces of the curve.
 */
function pace(n, way, out) {
  const whole = dirs[n - 1] - dirs[0],
    sure = ramp(Math.abs(whole), ...TURNS)
  if (!sure) return out.fill(0)
  let k = 0,
    [s, u, s2, u2] = [0, 0, 0, 0]
  for (let q = 0; q <= PACE; q++) {
    const v = (2 * q) / PACE
    while (k <= n && s2 + u2 < v) {
      ;[s, u] = [s2, u2]
      ;[s2, u2] = k < n ? [long[k] / way, Math.max(u, Math.min(1, (dirs[k] - dirs[0]) / whole))] : [1, 1]
      k++
    }
    const t = s2 + u2 > s + u ? ramp(v, s + u, s2 + u2) : 1
    out[q] = sure * (s + (s2 - s) * t - u - (u2 - u) * t)
  }
  return out
}
/** By how much a curve turns back on its way, there and back again. */
function backs(n) {
  let round = 0
  for (let i = 1; i < n; i++) round += Math.abs(dirs[i] - dirs[i - 1])
  return (round - Math.abs(dirs[n - 1] - dirs[0])) / 2
}
/** How much less a curve bends somewhere in its middle than before and after that. */
function dents(n, way) {
  const side = Math.sign(dirs[n - 1] - dirs[0]) || 1
  // The same directions at even steps.
  for (let i = 0, k = 0; i <= SPOTS; i++) {
    const s = (way * i) / SPOTS
    while (k < n - 2 && long[k + 1] < s) k++
    seen[i] = dirs[k] + (dirs[k + 1] - dirs[k]) * ramp(s, long[k], long[k + 1])
  }
  const step = Math.round(SPOTS * PIECE),
    count = SPOTS + 1 - step
  for (let k = 0; k < count; k++) bends[k] = side * (seen[k + step] - seen[k])
  for (let k = count - 1, most = -Infinity; k >= 0; k--) {
    after[k] = most
    most = Math.max(most, bends[k])
  }
  let [dent, before] = [0, -Infinity]
  for (let k = 0; k < count; k++) {
    dent = Math.max(dent, Math.min(before, after[k]) - bends[k])
    before = Math.max(before, bends[k])
  }
  return dent
}
/** What a drawing is like by nature on its way through `spots`, narrower or wider. */
function natural(spots, wide) {
  let n = 0,
    way = 0
  for (let i = 2; i < spots.length; i += 2) {
    const [dx, dy] = [wide * (spots[i] - spots[i - 2]), spots[i + 1] - spots[i - 1]],
      l = Math.hypot(dx, dy)
    if (l < 1e-6) continue
    const a = Math.atan2(dy, dx)
    dirs[n] = n ? dirs[n - 1] + wrap(a - dirs[n - 1]) : a
    long[n++] = way + l / 2
    way += l
  }
  const out = new Float64Array(PACE + 1)
  return n < 4
    ? { pace: out, back: 0, dent: 0 }
    : { pace: pace(n, way, out), back: backs(n), dent: dents(n, way) }
}
/**
 * How uneven the average of two curves looks: by how much more than both of them it turns back or has a
 * dent, how far its ends are from the directions `from` and `to`, and how far its pace is from the middle
 * of both. `P` and `Q` hold places of the curves, x and y in turns. `A` and `B` say what the curves are
 * like by nature.
 */
function uneven(P, Q, from, to, A, B) {
  let n = 0,
    way = 0,
    x = (P[0] + Q[0]) / 2,
    y = (P[1] + Q[1]) / 2
  for (let i = 2; i < P.length; i += 2) {
    const x2 = (P[i] + Q[i]) / 2,
      y2 = (P[i + 1] + Q[i + 1]) / 2,
      l = Math.hypot(x2 - x, y2 - y)
    if (l < 0.4 && i < P.length - 2) continue
    const a = Math.atan2(y2 - y, x2 - x)
    dirs[n] = n ? dirs[n - 1] + wrap(a - dirs[n - 1]) : a
    long[n++] = way + l / 2
    way += l
    x = x2
    y = y2
  }
  if (n < 4) return 0
  const ends = Math.abs(wrap(dirs[0] - from)) + Math.abs(wrap(dirs[n - 1] - to))
  let other = 0
  pace(n, way, paces)
  for (let q = 0; q <= PACE; q++)
    other = Math.max(other, Math.abs(paces[q] - (A.pace[q] + B.pace[q]) / 2))
  return (
    BACK * Math.max(0, backs(n) - (A.back + B.back) / 2) +
    Math.max(0, dents(n, way) - (A.dent + B.dent) / 2) +
    ENDS * ends +
    other * Math.abs(dirs[n - 1] - dirs[0])
  )
}

/** How bad several cuts are that are so uneven. It counts more when one is worse than it was. */
const bad = (now, was) =>
  now.reduce((sum, v, c) => {
    const worse = Math.max(0, v - Math.max(was[c], FINE) - RAD)
    return (
      sum + CUTS[c][3] * ((Math.max(0, v - FINE) / (10 * RAD)) ** 2 + WORSE * (worse / (10 * RAD)) ** 2)
    )
  }, 0)

/** How far it is to the closest place where a drawing goes in the direction `way`, if there is one. */
function goes(ring, s, back, on, way) {
  const off = (d) => wrap(ring.look(s + d).out - way)
  if (Math.abs(off(0)) < 0.1 * RAD) return 0
  return [-back, on]
    .flatMap((most) => {
      let [d, a] = [0, off(0)]
      for (let k = 1; k <= 60; k++) {
        const next = (most * k) / 60,
          b = off(next)
        if (a * b <= 0 && Math.abs(a - b) < 60 * RAD) {
          let [low, high] = [d, next]
          for (let i = 0; i < 24; i++) {
            const mid = (low + high) / 2
            if (off(mid) * a > 0) low = mid
            else high = mid
          }
          return [(low + high) / 2]
        }
        ;[d, a] = [next, b]
      }
      return []
    })
    .sort((a, b) => Math.abs(a) - Math.abs(b))[0]
}

/** One contour of a letter in all of its drawings. */
class Contour {
  constructor(profile) {
    const { rings, nodes } = profile,
      n = nodes.length
    this.profile = profile
    this.rings = rings
    this.nodes = nodes
    this.places = nodes.map(({ at }) => at.slice())
    const ways = nodes.map((node, i) => {
      const next = nodes[(i + 1) % n]
      return this.each((ring, r) => ({
        size: span(node.at[r], next.at[r], ring.length),
        line: fit(ring, node.at[r], next.at[r], node.corner[r], next.corner[r]).line,
      }))
    })
    this.line = ways.map((list) => list.every((way) => way.line))
    // Several corners can rest on one spot, and that is where they belong.
    const spot = ways.map((list) => list.some((way) => way.size < 0.5))
    this.rests = nodes.map((node, i) => {
      const before = (i + n - 1) % n
      if (node.corner.every(Boolean) || [this.line, spot].some((l) => l[i] || l[before])) return true
      if (node.corner.some(Boolean)) return false
      const off = this.each((ring, r) => lean(ring.look(node.at[r]).out))
      return Math.max(...off.map(Math.abs)) < PLUMB * 2 && Math.abs(mean(off)) < PLUMB
    })
    // Where a line of one drawing ends, it has a place of its own as well.
    this.joints = rings.map(({ segs, starts }) => {
      const line = (s) => !s.q && length(s) > 9
      return segs.flatMap((s, k) => (line(s) !== line(segs.at(k - 1)) ? [starts[k]] : []))
    })
  }
  each(f) {
    return this.rings.map(f)
  }
  /** Whether a drawing needs this place where it is, because of a corner or the end of a line. */
  holds(i, r) {
    if (this.nodes[i].corner[r]) return true
    const whole = this.rings[r].length
    return this.joints[r].some((s) => {
      const d = s - this.places[i][r]
      return Math.abs(d - whole * Math.round(d / whole)) < 0.6
    })
  }
  /** Every row of places from one that stays to the next one. */
  get stretches() {
    const { rests, line, nodes } = this,
      out = []
    nodes.forEach((_, start) => {
      if (!rests[start] || line[start]) return
      const row = [start]
      do row.push((row.at(-1) + 1) % nodes.length)
      while (!rests[row.at(-1)])
      out.push(row)
    })
    return out
  }
  /**
   * Where the drawings are level or upright on average, all of them become exactly that, and the place
   * stays. When several places in a row are close to it, the closest one does.
   */
  level(row) {
    const { rings, nodes, places, rests } = this,
      [start, end] = [row[0], row.at(-1)],
      from = (r, i) => (i === start ? 0 : span(places[start][r], places[i][r], rings[r].length)),
      whole = this.each((ring, r) => span(places[start][r], places[end][r], ring.length)),
      groups = []
    row.slice(1, -1).forEach((i, k, list) => {
      if (nodes[i].corner.some(Boolean)) return
      const out = this.each((ring, r) => ring.look(places[i][r]).out),
        middle = out[0] + mean(out.map((a) => wrap(a - out[0]))),
        way = middle - lean(middle)
      if (Math.abs(lean(middle)) > NEARLY) return
      const found = { i, way, off: mean(out.map((a) => Math.abs(wrap(a - way)))) },
        last = groups.at(-1)?.at(-1)
      if (k && last?.i === list[k - 1] && Math.abs(wrap(way - last.way)) < RAD) groups.at(-1).push(found)
      else groups.push([found])
    })
    let before = this.each(() => 0)
    for (const group of groups) {
      const { i, way } = group.reduce((a, b) => (b.off < a.off ? b : a)),
        place = row.indexOf(i),
        moves = this.each((ring, r) => {
          const at = from(r, i),
            [back, on] = [at - before[r], whole[r] - at].map((v) => Math.min(v, whole[r] * REACH) * 0.98)
          return goes(ring, places[i][r], back, on, way)
        }),
        fits = moves.every((d, r) => {
          const at = from(r, i) + d
          return at - before[r] >= LEAST * place && whole[r] - at >= LEAST * (row.length - place)
        })
      if (!fits) continue
      moves.forEach((d, r) => {
        const at = from(r, i) + d,
          old = row.map((j) => from(r, j)),
          put = (j, s) => (places[j][r] = (places[start][r] + s) % rings[r].length)
        // The places next to it make room.
        row.forEach((j, k) => {
          if (k < place && !rests[j]) put(j, Math.min(old[k], at - LEAST * (place - k)))
          if (k > place && !rests[j]) put(j, Math.max(old[k], at + LEAST * (k - place)))
        })
        put(i, at)
        before[r] = at
      })
      rests[i] = true
    }
  }
  /** All rows that have a choice. */
  rows() {
    for (const row of this.stretches) this.level(row)
    return this.stretches.flatMap((row) => {
      const found = this.row(row)
      if (found !== false) return found ?? []
      // Without a common way it has one more rest at every corner that only some of them have.
      const cuts = row.flatMap((i, k) =>
        k && k < row.length - 1 && this.nodes[i].corner.some(Boolean) ? [k] : [],
      )
      return [0, ...cuts].flatMap((k, m) => {
        const part = row.slice(k, (cuts[m] ?? row.length - 1) + 1)
        return (part.length < row.length && this.row(part)) || []
      })
    })
  }
  /**
   * The places between both ends of a row, with everything that says how good they are. Nothing when it
   * has no choice, and false when its drawings do not agree on how it bends.
   */
  row(row) {
    const { rings, nodes, places } = this,
      count = row.length - 1,
      [first, last] = [row[0], row[count]].map((i) => ({ at: places[i], corner: nodes[i].corner }))
    if (count < 2) return
    // How every drawing turns on this way: where it is at even steps, how it goes there, and its nodes.
    const ways = this.each((ring, r) => {
      const whole = span(first.at[r], last.at[r], ring.length),
        start = ring.look(first.at[r], first.corner[r]),
        turn = [start.out],
        spots = Float64Array.of(start.x, start.y, ...new Float64Array(LOOKS * 2))
      for (let k = 1; k <= LOOKS; k++) {
        const look = ring.look(first.at[r] + (whole * k) / LOOKS, k === LOOKS && last.corner[r])
        turn.push(turn[k - 1] + wrap(look.into - turn[k - 1]))
        spots[k * 2] = look.x
        spots[k * 2 + 1] = look.y
      }
      const share = (i) => span(first.at[r], places[i][r], ring.length) / whole,
        side = Math.sign(turn[LOOKS] - turn[0])
      let [far, back] = [0, 0]
      for (const a of turn) {
        back = Math.max(back, far - side * (a - turn[0]))
        far = Math.max(far, side * (a - turn[0]))
      }
      return {
        whole,
        turn,
        spots,
        bends: back < WAVE,
        at: row.map((i, k) => (!k ? 0 : k === count ? 1 : share(i))),
        held: row.map((i, k) => !k || k === count || this.holds(i, r)),
      }
    })
    const teams = Array.from({ length: rings.length / TEAM }, (_, t) => t * TEAM),
      good = teams.filter((r) => ways.slice(r, r + TEAM).every((way) => way.bends))
    if (good.length < Math.max(2, teams.length * MANY)) return false

    // All of them turn to the left from now on, and count from the direction of the first one.
    const zero = ways[0].turn[0],
      side = Math.sign(mean(ways.map(({ turn }) => turn[LOOKS] - turn[0]))) || 1
    for (const way of ways) {
      const start = wrap(way.turn[0] - zero)
      way.turn = way.turn.map((a) => side * (start + a - way.turn[0]))
    }
    const [from, to] = [0, LOOKS].map((k) => mean(ways.map((way) => way.turn[k])))
    if (Math.abs(to - from) < STRAIGHT) return
    // Where they leave a corner in different directions, they can count from the middle there.
    for (const way of ways) {
      const [a, b] = [way.turn[0] - from, way.turn[LOOKS] - to]
      way.like = way.turn.map((v, k) => v - a * (1 - k / LOOKS) - b * (k / LOOKS))
      way.miss = Math.max(Math.abs(a), Math.abs(b))
    }
    return new Row(this, row, ways, side, zero)
  }
}

/** Whatever the three drawings of a typeface have, at a weight from light to black. */
function between(level, light, regular, black) {
  const [a, b, t] = level < 1 ? [light, regular, level] : [regular, black, level - 1]
  return a + (b - a) * t
}

/** A row of places between two that stay, in all drawings of a letter. */
class Row {
  constructor(contour, row, ways, side, zero) {
    Object.assign(this, { contour, row, ways })
    this.count = row.length - 1
    this.start = contour.places[row[0]]
    this.order = [0, 1, 2].map((level) => contour.profile.levels.indexOf(level))
    this.teams = Array.from({ length: ways.length / TEAM }, (_, t) => t)
    this.offs = new Map()
    const at = (t, level, pick) => between(level, ...this.order.map((l) => pick(ways[t * TEAM + l])))
    // How typefaces leave the first place and arrive at the last one, as a way in x and y.
    this.aims = this.teams.map((t) =>
      CUTS.map(([a, b, wide]) =>
        [0, LOOKS].map((k) => {
          const way = (level) => zero + side * at(t, level, ({ turn }) => turn[k])
          return [wide * Math.cos(way(a)), Math.sin(way(b))]
        }),
      ),
    )
    // What they are like by nature in a cut.
    for (const way of ways) way.natural = CUTS.map(([, , wide]) => natural(way.spots, wide))
    this.natural = this.teams.map((t) =>
      CUTS.map(([a, b], c) => {
        const v = (pick) => (at(t, a, pick) + at(t, b, pick)) / 2
        return {
          pace: Float64Array.from({ length: PACE + 1 }, (_, q) =>
            v(({ natural }) => natural[c].pace[q]),
          ),
          back: v(({ natural }) => natural[c].back),
          dent: v(({ natural }) => natural[c].dent),
        }
      }),
    )
    // Every way to choose its places, and how good the averages are when they stay.
    const list = choices(ways, side, zero)
    this.tries = this.teams.map((t) =>
      list.map((all) => this.state(t, all.slice(t * TEAM, (t + 1) * TEAM))),
    )
    this.was = this.teams.map((a) =>
      this.teams.map((b) => a <= b && this.looks(a, b, this.tries[a][STAY], this.tries[b][STAY])),
    )
    // An end that both of them cut in another direction gets a curve of its own later, if it is no hook.
    const turns = ways.map(({ turn }) => Math.abs(turn[LOOKS] - turn[0])),
      short = ramp(Math.max(...turns), ...HOOK)
    this.weight = this.teams.map((a) =>
      this.teams.map((b) => {
        const ends = [0, LOOKS].map((k) => Math.abs(ways[a * TEAM].turn[k] - ways[b * TEAM].turn[k]))
        return a === b ? OWN : 1 - 0.8 * short * ramp(Math.max(...ends), 15 * RAD, 40 * RAD)
      }),
    )
  }
  /** A typeface with its places at some shares of the way, as it looks in every cut: x and y in turns. */
  state(t, shares) {
    const n = this.count * STEPS + 1,
      spots = this.order.map((l) => {
        const { spots } = this.ways[t * TEAM + l],
          at = shares[l],
          out = new Float64Array(n * 2)
        for (let q = 0; q < n; q++) {
          const k = Math.min(this.count - 1, Math.floor(q / STEPS)),
            s = (at[k] + ((at[k + 1] - at[k]) * (q - k * STEPS)) / STEPS) * LOOKS,
            m = Math.min(LOOKS - 1, Math.floor(s)) * 2,
            part = s - m / 2
          out[q * 2] = spots[m] + (spots[m + 2] - spots[m]) * part
          out[q * 2 + 1] = spots[m + 1] + (spots[m + 3] - spots[m + 1]) * part
        }
        return out
      }),
      cuts = CUTS.map(([a, b, wide]) => {
        const out = new Float64Array(n * 2)
        for (let q = 0; q < n * 2; q += 2) {
          out[q] = wide * between(a, spots[0][q], spots[1][q], spots[2][q])
          out[q + 1] = between(b, spots[0][q + 1], spots[1][q + 1], spots[2][q + 1])
        }
        return out
      })
    return { shares, cuts }
  }
  /** How uneven the average of two typefaces is in every cut. */
  looks(a, b, P, Q) {
    return CUTS.map((_, c) => {
      const [from, to] = [0, 1].map((k) => {
        const [p, q] = [this.aims[a][c][k], this.aims[b][c][k]]
        return Math.atan2(p[1] + q[1], p[0] + q[0])
      })
      return uneven(P.cuts[c], Q.cuts[c], from, to, this.natural[a][c], this.natural[b][c])
    })
  }
  /** What it costs that two typefaces, or one with itself, look like that. */
  cost(a, b, P, Q) {
    const [p, q] = [P(this), Q(this)],
      sum = this.weight[a][b] * bad(this.looks(a, b, p, q), this.was[a][b])
    return a === b ? sum + this.keeps(a, p.shares) : sum
  }
  /** How well a typeface keeps its shape with these places, and how far they moved. */
  keeps(t, shares) {
    let [sum, moves] = [0, 0]
    shares.forEach((at, l) => {
      const r = t * TEAM + l,
        { whole } = this.ways[r],
        stay = this.tries[t][STAY].shares[l]
      for (let k = 0; k < this.count; k++) {
        moves += (((at[k] - stay[k]) * whole) / 10) ** 2
        const key = `${r} ${k} ${at[k]} ${at[k + 1]}`
        let off = this.offs.get(key)
        if (off === undefined) {
          const ring = this.contour.rings[r],
            [a, b] = [this.contour.nodes[this.row[k]], this.contour.nodes[this.row[k + 1]]],
            s = (share) => (this.start[r] + whole * share) % ring.length
          off = fit(ring, s(at[k]), s(at[k + 1]), a.corner[r], b.corner[r]).off
          this.offs.set(key, off)
        }
        sum += OFF * Math.max(0, (off - 1) / 4) ** 2
        const held = this.ways[r].held
        if (!held[k] || !held[k + 1])
          sum += CROWD * Math.max(0, 1 - ((at[k + 1] - at[k]) * whole) / ROOM) ** 2
      }
    })
    return sum + (EFFORT * moves) / TEAM / (this.count - 1)
  }
  /** The present state of a typeface with one place moved in all of its drawings, if it can. */
  slide(t, k, by) {
    let moved = false
    const shares = this.now[t].shares.map((at, l) => {
      const v = at[k] + by
      if (this.ways[t * TEAM + l].held[k] || v < at[k - 1] + GAP || v > at[k + 1] - GAP) return at
      moved = true
      return at.with(k, v)
    })
    return moved && this.state(t, shares)
  }
  /** Whether a place of a drawing lies on it, and where a share of its way is. */
  has(r, s) {
    return span(this.start[r], s, this.contour.rings[r].length) < this.ways[r].whole
  }
  along(r, share) {
    return this.start[r] + this.ways[r].whole * share
  }
  /** Moves the places of its contour to where they are now. */
  put() {
    this.ways.forEach((_, r) => {
      const at = this.now[Math.floor(r / TEAM)].shares[r % TEAM]
      for (let k = 1; k < this.count; k++)
        this.contour.places[this.row[k]][r] = this.along(r, at[k]) % this.contour.rings[r].length
    })
  }
}

/** The shortest way from a place to a line through points, x and y in turns. `near` gets it. */
const near = { dx: 0, dy: 0, inside: false }
function reach(x, y, line) {
  let least = Infinity
  for (let i = 0; i + 3 < line.length; i += 2) {
    const bx = line[i + 2] - line[i],
      by = line[i + 3] - line[i + 1],
      l = bx * bx + by * by,
      t = l ? Math.min(1, Math.max(0, ((x - line[i]) * bx + (y - line[i + 1]) * by) / l)) : 0,
      dx = line[i] + bx * t - x,
      dy = line[i + 1] + by * t - y,
      d = dx * dx + dy * dy
    if (d >= least) continue
    least = d
    near.dx = dx
    near.dy = dy
    near.inside = (i > 0 || t > 0) && (i + 4 < line.length || t < 1)
  }
  return Math.sqrt(least)
}

/** The stroke between two rows that face each other. It should be as thick as in both typefaces. */
class Stroke {
  constructor(one, two) {
    this.sides = [one, two]
    // How thick every typeface is at some places, in every cut. 0 is where a stroke ends or begins.
    this.thick = [
      [one, two],
      [two, one],
    ].map(([a, b]) =>
      one.teams.map((t) => {
        const ways = MARKS.map((share) => {
          const i = Math.round(share * LOOKS) * 2
          return one.order.map((l) => {
            const [p, q] = [a, b].map(({ ways }) => ways[t * TEAM + l].spots),
              size = reach(p[i], p[i + 1], q)
            return { size, x: near.dx / size, y: near.dy / size, inside: near.inside }
          })
        })
        return CUTS.map(([a, b, wide]) =>
          ways.map((way) => {
            if (!way.every((w) => w.inside)) return 0
            const v = (level, key) => between(level, ...way.map((w) => w[key])),
              [x, y] = [v(a, 'x') + v(b, 'x'), v(a, 'y') + v(b, 'y')],
              l = Math.hypot(x, y)
            return Math.hypot((wide * v(a, 'size') * x) / l, (v(b, 'size') * y) / l)
          }),
        )
      }),
    )
    this.was = one.teams.map((a) =>
      one.teams.map((b) => {
        const stays = (t) => (row) => row.tries[t][STAY]
        return a <= b && this.looks(a, b, stays(a), stays(b))
      }),
    )
  }
  /** How far the average of two typefaces is from being as thick as both, in every cut. */
  looks(a, b, P, Q) {
    const [p, q] = [P, Q].map((state) => this.sides.map((row) => state(row).cuts))
    return CUTS.map((_, c) => {
      const lines = this.sides.map((_, n) => p[n][c].map((v, i) => (v + q[n][c][i]) / 2))
      let worst = 0
      lines.forEach((line, n) => {
        let way = 0
        for (let k = 2; k < line.length; k += 2)
          way += Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1])
        let [k, s] = [2, 0]
        MARKS.forEach((share, m) => {
          const [one, two] = [this.thick[n][a][c][m], this.thick[n][b][c][m]]
          if (!one || !two) return
          let l = Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1])
          while (s + l < share * way && k + 2 < line.length) {
            s += l
            k += 2
            l = Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1])
          }
          const t = l ? Math.min(1, (share * way - s) / l) : 0,
            x = line[k - 2] + (line[k] - line[k - 2]) * t,
            y = line[k - 1] + (line[k + 1] - line[k - 1]) * t
          const size = (one + two) / 2
          worst = Math.max(worst, Math.abs(reach(x, y, lines[1 - n]) - size) / (size + THIN))
        })
      })
      return worst * 100 * RAD
    })
  }
  cost(a, b, P, Q) {
    return (a === b ? OWN : 1) * bad(this.looks(a, b, P, Q), this.was[a][b])
  }
}

/** The choice that leaves everything where it is. */
const STAY = 4
/**
 * Ways to choose the places of a row. Each of them holds the shares of the way for every drawing.
 * `ways` say how the drawings turn, and all turn to the left.
 */
function choices(ways, side, zero) {
  const count = ways[0].at.length - 1
  const look = (turn, share) => {
    const k = Math.min(LOOKS - 1, Math.floor(share * LOOKS))
    return turn[k] + (turn[k + 1] - turn[k]) * (share * LOOKS - k)
  }
  /** Puts free places in order again, each of them between the held ones around it. */
  const ordered = ({ held }, at) => {
    for (let a = 0, b = 1; a < count; a = b, b++) {
      while (!held[b]) b++
      const least = Math.min(1 / LOOKS, (at[b] - at[a]) / (b - a) / 2)
      for (let k = a + 1; k < b; k++) at[k] = Math.max(at[k], at[k - 1] + least)
      for (let k = b - 1; k > a; k--) at[k] = Math.min(at[k], at[k + 1] - least)
    }
    return at
  }
  // A drawing that needs a place where it is decides where the others have it.
  const leads = ways[0].at.map((_, k) => {
      const held = ways.filter((way) => way.held[k])
      return held.length ? held : ways
    }),
    shares = leads.map((list, k) => mean(list.map((way) => way.at[k])))
  /**
   * Every drawing where it goes the way that a place has on average. `turn` says which directions count,
   * and `loose` how much less they do for a drawing that starts or ends in another one.
   */
  const same = (turn, loose) => {
    const marks = leads.map((list, k) => {
      const middle = mean(list.map((way) => look(way.turn, way.at[k]))),
        // A direction close to level or upright becomes exactly that, if all drawings have it.
        off = side * lean(zero + side * middle),
        plumb =
          list === ways &&
          Math.abs(off) < 7 * RAD &&
          ways.every(
            ({ turn }) =>
              Math.min(...turn) < middle - off + PLUMB && Math.max(...turn) > middle - off - PLUMB,
          )
      return plumb
        ? { a: middle - off, plumb }
        : { a: mean(list.map((way) => look(way[turn], way.at[k]))) }
    })
    return ways.map((way) => {
      const astray = ASTRAY + way.miss * loose
      return ordered(
        way,
        marks.map(({ a, plumb }, k) => {
          if (way.held[k]) return way.at[k]
          let [best, least] = [0, Infinity]
          for (let m = 1; m < LOOKS; m++) {
            const off = plumb ? (way.turn[m] - a) * 3 : way[turn][m] - a,
              cost = (off / astray) ** 2 + ((m / LOOKS - shares[k]) / APART) ** 2
            if (cost < least) [best, least] = [m / LOOKS, cost]
          }
          return best
        }),
      )
    })
  }
  const halfway = (A, B) =>
    A.map((at, r) =>
      ordered(
        ways[r],
        at.map((v, k) => (v + B[r][k]) / 2),
      ),
    )
  const list = [
    same('turn', 0),
    same('like', 0),
    same('like', LOOSE),
    ways.map((way) =>
      ordered(
        way,
        shares.map((v, k) => (way.held[k] ? way.at[k] : v)),
      ),
    ),
    ways.map((way) => way.at),
  ]
  return [...list, halfway(list[0], list[2]), halfway(list[0], list[STAY]), halfway(list[2], list[STAY])]
}

/** The strokes between rows, and groups of rows that lie on both sides of one. */
function facing(rows, contours) {
  const drawings = contours[0].rings.map((_, r) => contours.map(({ rings }) => rings[r])),
    SHARES = [0.15, 0.325, 0.5, 0.675, 0.85]
  /** Which row lies across the ink from a place, if any. */
  const across = (row, r, share) => {
    const { x, y, out } = row.contour.rings[r].look(row.along(r, share)),
      [nx, ny] = [Math.sin(out), -Math.cos(out)]
    let [least, found, at] = [Infinity, null, 0]
    drawings[r].forEach((ring, c) => {
      const all = ring.dense
      all.forEach((p, k) => {
        const q = all[(k + 1) % all.length],
          a = (p[0] - x) * ny - (p[1] - y) * nx,
          b = (q[0] - x) * ny - (q[1] - y) * nx
        if (a * b > 0 || a === b) return
        const t = a / (a - b),
          d = (p[0] + (q[0] - p[0]) * t - x) * nx + (p[1] + (q[1] - p[1]) * t - y) * ny
        if (d > 2 && d < least)
          [least, found, at] = [d, contours[c], ((k + t) / all.length) * ring.length]
      })
    })
    return rows.findIndex((row) => row.contour === found && row.has(r, at))
  }
  const votes = rows.map((row) => {
    const sum = rows.map(() => 0)
    drawings.forEach((_, r) =>
      SHARES.forEach((share) => {
        const j = across(row, r, share)
        if (j >= 0) sum[j] += 1 / SHARES.length / drawings.length
      }),
    )
    return sum
  })
  const groups = rows.map((row) => [row]),
    strokes = []
  rows.forEach((a, i) =>
    rows.forEach((b, j) => {
      const sure = Math.min(votes[i][j], votes[j][i])
      if (i >= j || sure < SOME) return
      strokes.push(new Stroke(a, b))
      if (sure < FACING) return
      const [A, B] = [a, b].map((row) => groups.findIndex((g) => g.includes(row)))
      if (A !== B) groups[A].push(...groups.splice(B, 1, [])[0])
    }),
  )
  return { strokes, groups: groups.filter((g) => g.length) }
}

/** The best choice for every typeface, from several starts. All rows of a group take the same one. */
function settle(rows, strokes) {
  const { teams, tries } = rows[0],
    ways = tries[0].map((_, i) => i),
    parts = [...rows, ...strokes],
    pick = (t, i) => (row) => row.tries[t][i],
    costs = teams.map((a) =>
      teams.map((b) => {
        const sum = (i, j) =>
          parts.reduce((sum, part) => sum + part.cost(a, b, pick(a, i), pick(b, j)), 0)
        if (a > b) return null
        return ways.map((i) => (a === b ? sum(i, i) : ways.map((j) => sum(i, j))))
      }),
    ),
    cost = (choice, t, i) =>
      choice.reduce(
        (sum, j, u) => (u === t ? sum : sum + (t < u ? costs[t][u][i][j] : costs[u][t][j][i])),
        costs[t][t][i],
      )
  let best = null
  for (const start of ways) {
    const choice = teams.map(() => start)
    for (let round = 0, again = true; again && round < 12; round++) {
      again = false
      for (const t of teams) {
        const all = ways.map((i) => cost(choice, t, i)),
          i = all.indexOf(Math.min(...all))
        if (all[i] < all[choice[t]] - 1e-9) {
          choice[t] = i
          again = true
        }
      }
    }
    const sum = teams.reduce(
      (sum, t) => sum + (cost(choice, t, choice[t]) + costs[t][t][choice[t]]) / 2,
      0,
    )
    if (sum < (best?.sum ?? Infinity)) best = { sum, choice }
  }
  for (const row of rows) row.now = teams.map((t) => row.tries[t][best.choice[t]])
}

/** Moves single places as long as that makes the averages better. */
function refine(rows, strokes) {
  const parts = new Map(
      rows.map((row) => [row, [row, ...strokes.filter(({ sides }) => sides.includes(row))]]),
    ),
    now = (t) => (row) => row.now[t],
    cost = (row, t, P) =>
      parts
        .get(row)
        .reduce(
          (sum, part) =>
            row.teams.reduce(
              (sum, u) =>
                u === t ? sum : sum + (t < u ? part.cost(t, u, P, now(u)) : part.cost(u, t, now(u), P)),
              sum + part.cost(t, t, P, P),
            ),
          0,
        )
  for (const step of SLIDES)
    for (let round = 0, again = true; again && round < ROUNDS; round++) {
      again = false
      for (const row of rows)
        for (const t of row.teams) {
          let least = cost(row, t, now(t))
          const before = least
          for (let k = 1; k < row.count; k++)
            for (const by of [step, -step]) {
              const state = least > ENOUGH && row.slide(t, k, by)
              if (!state) continue
              const sum = cost(row, t, (r) => (r === row ? state : r.now[t]))
              if (!(sum < least * 0.99)) continue
              least = sum
              row.now[t] = state
              break
            }
          if (least < before * 0.95) again = true
        }
    }
}

/** All contours of a letter with the best places. Every three rings in a row are one typeface. */
export function abreast(profiles) {
  const contours = profiles.map((profile) => new Contour(profile)),
    rows = contours.flatMap((contour) => contour.rows()),
    { groups, strokes } = facing(rows, contours)
  for (const group of groups)
    settle(
      group,
      strokes.filter(({ sides }) => sides.every((row) => group.includes(row))),
    )
  refine(rows, strokes)
  for (const row of rows) row.put()
  return contours.map(
    ({ rings, places, nodes, profile }) =>
      new Profile(
        rings,
        profile.levels,
        nodes.map((node, i) => ({ ...node, at: places[i] })),
      ),
  )
}
