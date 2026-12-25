/**
 * Makes engine/skeletons.bin: every letter of thirteen typefaces with matching points, so any mixture
 * of them is a clean drawing again. Run it with npm run skeletons. It needs uv for reading the fonts,
 * and takes about two minutes.
 *
 * 1. engine/skeletons.py reads the letters at the same stroke weights, light, regular and black.
 * 2. The three weights of each letter are matched, then the same letter of all typefaces.
 * 3. Two typefaces share a form of a letter only when their halfway blends are clean in all weights.
 *    Otherwise the letter gets more than one form, such as a t with and without a foot.
 * 4. The points are thinned out, and slide to the places where the typefaces go best with each other.
 *    See abreast.mjs. Then they are packed and written.
 */
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { abreast } from './abreast.mjs'
import { area, bounds, line, quad, reverse } from './geometry.js'
import { EDGE, Profile, Ring, align, even, join, points, smoothen, thin } from './match.js'

/**
 * Letters that match on paper and still are built differently: a foot, a spur or a crossbar that only
 * some of them have. Half a foot is no design, so each group here keeps to itself, and so do the rest.
 */
const APART = {
  t: [['geometric', 'soft', 'square', 'deco']],
  tcaron: [['geometric', 'soft', 'square', 'deco']],
  u: [['wide']],
  uni0237: [['wide'], ['deco', 'classic', 'humanist']],
  w: [['deco']],
  y: [['wide'], ['base', 'gothic', 'grotesque']],
  z: [['deco']],
  k: [['square']],
  g: [['highway']],
  oe: [['deco']],
  eng: [['poster']],
  germandbls: [
    ['base', 'deco', 'humanist'],
    ['geometric', 'classic', 'gothic', 'grotesque'],
  ],
  AE: [['base', 'square', 'soft']],
  G: [['poster'], ['deco', 'classic', 'humanist', 'soft', 'square']],
  J: [['deco', 'classic', 'humanist']],
  K: [['square']],
  Q: [['square']],
  R: [['wide'], ['base', 'grotesque']],
  W: [['deco']],
  Y: [['wide']],
  Z: [['deco']],
  uni1E9E: [['deco'], ['geometric'], ['highway'], ['base', 'soft', 'wide']],
  one: [['soft']],
  two: [['deco'], ['geometric'], ['poster'], ['soft'], ['square']],
  three: [['deco', 'soft', 'quirky', 'poster']],
  six: [['quirky'], ['geometric', 'deco', 'classic', 'soft', 'highway', 'wide']],
  seven: [['base']],
  nine: [['quirky'], ['geometric', 'deco', 'classic', 'soft', 'highway', 'wide']],
  ampersand: [['base'], ['highway']],
  braceleft: [['square']],
  braceright: [['square']],
  at: [['geometric', 'grotesque', 'highway']],
  question: [['geometric'], ['humanist']],
  sterling: [['classic'], ['geometric'], ['grotesque'], ['square'], ['base', 'deco', 'gothic']],
}
/**
 * Diagonals with flat tips and thinner ends that only fit the narrow letters they are made for. A
 * mixture takes these letters from its other typefaces, unless there is hardly anything else in it.
 */
const ALONE = {
  poster: ['A', 'K', 'M', 'N', 'V', 'W', 'X', 'Y', 'k', 'v', 'w', 'x', 'y', 'yen'],
}
/**
 * Signs much lighter than their letters, drawings that close up in heavy narrow cuts, such as a dollar
 * with a bar all the way through, and a letter unlike its own plain one. Others stand in for them.
 */
const UNFIT = {
  deco: ['four', 'dollar', 'cent'],
  classic: ['cent'],
  humanist: ['dollar', 'cent'],
  gothic: ['numbersign', 'lcaron'],
  grotesque: ['percent', 'uni1E9E', 'dollar', 'cent'],
  highway: ['percent', 'germandbls'],
}
/**
 * Points moved by hand in one weight: where it is, where it goes, and how far around it the outline
 * follows. The black v would hang far below its w, and this end of a ß bends once it gets even heavier.
 */
const MOVED = {
  geometric: { v: [2, [294, -64], [294, -42], 20] },
  quirky: { germandbls: [2, [293, 61], [297, 65], 60] },
}
/** Where a typeface borrows a letter that it does not have. */
const STAND = {
  geometric: ['gothic', 'base'],
  deco: ['geometric', 'classic', 'base'],
  classic: ['humanist', 'base'],
  humanist: ['soft', 'gothic', 'base'],
  soft: ['geometric', 'humanist', 'base'],
  gothic: ['grotesque', 'base'],
  grotesque: ['gothic', 'base'],
  quirky: ['grotesque', 'base'],
  highway: ['gothic', 'base'],
  square: ['base'],
  poster: ['gothic', 'base'],
  wide: ['grotesque', 'base'],
}
/** Two letters that cost more than this to match are built differently. */
const LIMIT = 90
/** Points may move the outline by this much, in thousandths of the font size. */
const TOLERANCE = 0.7
/** The regular weight leads. */
const ORDER = [1, 0, 2]
const SMALL =
  /^(a|ae|b|c|d|dcaron|dotlessi|e|eng|eth|f|g|germandbls|h|k|l|lcaron|m|n|o|oe|p|q|r|s|t|tcaron|thorn|u|uni0237|v|w|x|y|z)(\.|$)/

const contours = (list) => {
  const out = list
    .map((c) => c.map((s) => (s.length === 4 ? line(...s) : quad(...s))))
    .filter((c) => Math.abs(area(c)) > 20)
  // Ink runs clockwise in the engine.
  return out.reduce((n, c) => n + area(c), 0) > 0 ? out.map(reverse) : out
}
/** Puts letters of different proportions into one box, so that the same places come close together. */
function frame([left, bottom, right, top], { xh }, small, width) {
  const k = width / Math.max(1, right - left),
    asc = Math.max(top, xh + 60),
    tall = top > xh + 60
  return (x, y) => {
    let v = y
    if (small) {
      if (y < 0) v = bottom < -60 ? (y / bottom) * -190 : y
      else if (y <= xh) v = (y / xh) * 520
      else v = tall ? 520 + ((y - xh) / (asc - xh)) * 215 : 520 + (y - xh)
    } else if (bottom < -60 && y < 0) v = (y / bottom) * -120
    return [(x - left) * k, v]
  }
}
/** Which contour of B belongs to which contour of A. */
function pairRings(A, B, frameA, frameB) {
  if (A.length !== B.length) return null
  const middle = (ring, f) => {
    let x = 0,
      y = 0
    for (const p of ring.dense) {
      const q = f(p[0], p[1])
      x += q[0] / ring.dense.length
      y += q[1] / ring.dense.length
    }
    const size = area(ring.segs)
    return [x, y, Math.sign(size), Math.sqrt(Math.abs(size))]
  }
  const a = A.map((r) => middle(r, frameA)),
    b = B.map((r) => middle(r, frameB))
  let best = null,
    least = Infinity
  const go = (i, used, order, sum) => {
    if (sum >= least) return
    if (i === a.length) {
      least = sum
      best = order
      return
    }
    b.forEach((q, j) => {
      const p = a[i]
      if (used & (1 << j) || p[2] !== q[2]) return
      const cost = Math.hypot(p[0] - q[0], p[1] - q[1]) + Math.abs(p[3] - q[3]) / 2
      go(i + 1, used | (1 << j), [...order, j], sum + cost)
    })
  }
  go(0, 0, [], 0)
  return best
}
const joined = (p, q, pairs) =>
  pairs.length
    ? join(p, q, pairs)
    : new Profile([...p.rings, ...q.rings], [...p.levels, ...q.levels], [])

function moved(list, level, fix) {
  if (fix?.[0] !== level) return list
  const [, [x, y], [toX, toY], reach] = fix
  let found = false
  const out = list.map((ring) =>
    ring.map((s) =>
      s.map((v, i) => {
        const far = Math.hypot(s[i & ~1] - x, s[i | 1] - y)
        if (far < 1) found = true
        return v + (i & 1 ? toY - y : toX - x) * Math.max(0, 1 - far / reach)
      }),
    ),
  )
  if (!found) throw Error(`There is no point at ${x}, ${y}`)
  return out
}

/** All weights of one letter of one source, one profile per contour. */
function letter(source, levels, glyph) {
  if (!levels[1].letters[glyph] || UNFIT[source]?.includes(glyph)) return null
  const small = SMALL.test(glyph)
  const sets = levels.map((level, l) => {
    const { adv, c } = level.letters[glyph],
      shape = contours(moved(c, l, MOVED[source]?.[glyph])),
      box = bounds(shape)
    return { rings: shape.map((k) => new Ring(k)), box, adv, frame: (w) => frame(box, level, small, w) }
  })
  const width = sets[1].box[2] - sets[1].box[0],
    profiles = sets[1].rings.map((ring) => Profile.of(ring, 1))
  for (const l of ORDER.slice(1)) {
    const order = pairRings(sets[1].rings, sets[l].rings, sets[1].frame(width), sets[l].frame(width))
    if (!order) return { source, bad: 'has ' + sets.map((s) => s.rings.length).join('/') + ' contours' }
    for (const [i, p] of profiles.entries()) {
      const q = Profile.of(sets[l].rings[order[i]], l),
        frames = p.levels.map((k) => sets[k].frame(width))
      const { pairs } = align(p, q, frames, [sets[l].frame(width)])
      if (!pairs) return { source, bad: 'changes its shape between the weights' }
      profiles[i] = joined(p, q, pairs)
    }
  }
  return { source, sets, profiles, width }
}
/** Matches two letters with all of their weights. Null when they have nothing in common. */
function compare(A, B) {
  const width = (A.width + B.width) / 2
  const order = pairRings(
    A.sets[1].rings,
    B.sets[1].rings,
    A.sets[1].frame(width),
    B.sets[1].frame(width),
  )
  if (!order) return null
  let cost = 0
  for (const [i, p] of A.profiles.entries()) {
    const q = B.profiles[order[i]],
      frames = (letter, profile) => profile.levels.map((l) => letter.sets[l].frame(width))
    const found = align(p, q, frames(A, p), frames(B, q))
    if (!found.pairs) return null
    cost += found.cost
  }
  return { cost, order }
}
/** One group out of two, each with one profile per contour. Null when a contour finds no partner. */
function merge(A, B, order) {
  const width = (A.width + B.width) / 2,
    frames = (group) => group.letters.flatMap((l) => ORDER.map((k) => l.sets[k].frame(width)))
  const found = A.profiles.map((p, i) => align(p, B.profiles[order[i]], frames(A), frames(B)).pairs)
  if (!found.every(Boolean)) return null
  const profiles = A.profiles.map((p, i) => joined(p, B.profiles[order[i]], found[i]))
  return { letters: [...A.letters, ...B.letters], profiles, width }
}
/** Points of a group: for every contour its flags, then for every member the three weights. */
const shapeOf = ({ profiles, letters }, last = (list) => list) =>
  last(profiles.map((p) => thin(even(p), TOLERANCE))).map((p) => {
    const { flags, rings } = points(p)
    return { flags, at: letters.map((_, m) => [0, 1, 2].map((l) => rings[m * 3 + ORDER.indexOf(l)])) }
  })

/**
 * A tip that points up or down and has only one corner gets a second one in the same place. So it can
 * open where a design has round corners, see tips.js. The tips of most letters have two anyway.
 */
function blunt({ flags, at }) {
  const n = flags.length
  const pointed = (i, [, regular]) => {
    const [a, b] = [i + n - 1, i + 1].map((k) => {
        const [x, y] = [0, 1].map((axis) => regular[(k % n) * 2 + axis] - regular[i * 2 + axis]),
          long = Math.hypot(x, y)
        return { x: x / long, y: y / long, long }
      }),
      open = Math.acos(a.x * b.x + a.y * b.y) / (Math.PI / 180)
    // Ink lies to the right, so a corner that sticks out turns right.
    return (
      Math.min(a.long, b.long) > 250 &&
      a.x * b.y - a.y * b.x > 0 &&
      open < 86 &&
      Math.abs(a.y + b.y) > 1.4 * Math.abs(a.x + b.x)
    )
  }
  const twice = flags.map((flag, i) => (flag === EDGE && at.every((m) => pointed(i, m)) ? 2 : 1)),
    copy = (list, size) =>
      twice.flatMap((times, i) =>
        Array(times)
          .fill(Array.from(list.slice(i * size, (i + 1) * size)))
          .flat(),
      )
  return { flags: copy(flags, 1), at: at.map((levels) => levels.map((p) => copy(p, 2))) }
}

/** A blend as polygons, to look for faults. */
function polygons(shape, shares, level) {
  return shape.map(({ flags, at }) => {
    const n = flags.length,
      xs = new Float64Array(n),
      ys = new Float64Array(n)
    shares.forEach((share, m) => {
      for (let i = 0; i < n; i++) {
        xs[i] += share * at[m][level][i * 2]
        ys[i] += share * at[m][level][i * 2 + 1]
      }
    })
    smoothen(xs, ys, flags)
    const out = []
    for (let i = 0; i < n; i++) {
      if (flags[i]) {
        out.push([xs[i], ys[i]])
        continue
      }
      const h = (i + n - 1) % n,
        j = (i + 1) % n
      const half = (k) => (flags[k] ? [xs[k], ys[k]] : [(xs[k] + xs[i]) / 2, (ys[k] + ys[i]) / 2])
      const a = half(h),
        b = half(j)
      for (let k = 1; k <= 4; k++) {
        if (k === 4 && flags[j]) break
        const t = k / 4,
          u = 1 - t
        out.push([
          u * u * a[0] + 2 * u * t * xs[i] + t * t * b[0],
          u * u * a[1] + 2 * u * t * ys[i] + t * t * b[1],
        ])
      }
    }
    return out
  })
}
/** How far a polygon turns altogether. Waves and loops add to it. */
function turning(polygon) {
  const n = polygon.length,
    far = polygon.filter((p, i) => {
      const q = polygon[(i + 1) % n]
      return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.8
    }),
    way = far.map((p, i) => {
      const q = far[(i + 1) % far.length]
      return Math.atan2(q[1] - p[1], q[0] - p[0])
    })
  return way.reduce((sum, a, i) => {
    const d = a - way[(i + way.length - 1) % way.length]
    return sum + Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI)))
  }, 0)
}
function crossings(shape) {
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const all = shape.flatMap((ring, k) =>
    ring.map((p, i) => [p, ring[(i + 1) % ring.length], k, i, ring.length]),
  )
  let count = 0
  all.forEach(([a, b, k, x, size], i) => {
    for (let j = i + 1; j < all.length; j++) {
      const [c, d, m, y] = all[j]
      if (k === m && (Math.abs(x - y) <= 1 || Math.abs(x - y) === size - 1)) continue
      if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]))
        continue
      if (Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1]))
        continue
      if (side(a, b, c) * side(a, b, d) < -1e-3 && side(c, d, a) * side(c, d, b) < -1e-3) count++
    }
  })
  return count
}
/** The thinnest place of the ink, measured straight from one edge to the opposite one. */
function thinnest(shape) {
  const all = shape
    .flatMap((ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]]))
    .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.5)
  let least = Infinity
  for (const [a, b] of all) {
    const size = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (size < 6) continue
    const ux = (b[0] - a[0]) / size,
      uy = (b[1] - a[1]) / size,
      x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2
    let hit = Infinity
    for (const [c, d] of all) {
      if (c === a) continue
      const ex = d[0] - c[0],
        ey = d[1] - c[1],
        det = uy * ey + ux * ex
      if (Math.abs(det) < 1e-9) continue
      const t = ((c[0] - x) * ey - (c[1] - y) * ex) / det,
        u = ((c[0] - x) * -ux - (c[1] - y) * uy) / det
      if (t < 0.01 || u < 0 || u > 1 || t > hit) continue
      hit = det / Math.hypot(ex, ey) < -0.7 ? t : Math.min(hit, 1e5 + t)
    }
    least = Math.min(least, hit)
  }
  return least
}
/** Halfway between two letters, in every weight, nothing may curl, cross or get thin. */
function clean(shape) {
  const look = (shares, level) => {
    const p = polygons(shape, shares, level)
    return { turn: p.map(turning), cross: crossings(p), thin: thinnest(p) }
  }
  return [0, 1, 2].every((level) => {
    const half = look([0.5, 0.5], level),
      a = look([1, 0], level),
      b = look([0, 1], level),
      least = Math.min(a.thin, b.thin)
    const curl = Math.max(...half.turn.map((t, k) => t - Math.max(a.turn[k], b.turn[k])))
    return curl <= 0.72 && half.cross <= a.cross + b.cross && (least <= 14 || half.thin > least * 0.6)
  })
}

/** All forms of one letter. Sources join while every pair among them blends well. */
function forms(glyph, sources) {
  const all = Object.entries(sources)
      .map(([source, { levels }]) => letter(source, levels, glyph))
      .filter(Boolean),
    list = all.filter((l) => !l.bad),
    single = (l) => ({ letters: [l], profiles: l.profiles, width: l.width })
  const cost = new Map(),
    alone = ({ source }) => Boolean(ALONE[source]?.includes(glyph)),
    group = (l) => (alone(l) ? l.source : (APART[glyph] ?? []).findIndex((g) => g.includes(l.source)))
  list.forEach((a, i) => {
    for (const b of list.slice(i + 1)) {
      const found = group(a) === group(b) ? compare(a, b) : null
      const both = found?.cost < LIMIT && merge(single(a), single(b), found.order)
      if (both && clean(shapeOf(both)))
        cost.set(a.source + b.source, found.cost).set(b.source + a.source, found.cost)
    }
  })
  let groups = list.map(single)
  const between = (A, B) => {
    const each = A.letters.flatMap((a) => B.letters.map((b) => cost.get(a.source + b.source)))
    return each.includes(undefined) ? Infinity : each.reduce((n, c) => n + c, 0) / each.length
  }
  for (;;) {
    let best = null
    groups.forEach((A, i) =>
      groups.slice(i + 1).forEach((B) => {
        const c = between(A, B)
        if (c < (best?.c ?? Infinity)) best = { c, A, B }
      }),
    )
    if (!best) break
    const { A, B } = best,
      both = merge(A, B, compare(A.letters[0], B.letters[0]).order)
    if (both) groups = groups.flatMap((g) => (g === A ? both : g === B ? [] : g))
    else {
      // Without a common way around the outline these two stay apart.
      const [a, b] = [A.letters[0].source, B.letters[0].source]
      cost.delete(a + b)
      cost.delete(b + a)
    }
  }
  return {
    glyph,
    bad: all.flatMap((l) => (l.bad ? [`${glyph} of ${l.source} ${l.bad}`] : [])),
    forms: groups.map((g) => ({
      members: g.letters.map((l) => l.source),
      alone: g.letters.some(alone),
      adv: g.letters.map((l) => l.sets.map((s) => s.adv)),
      contours: shapeOf(g, abreast).map(blunt),
    })),
  }
}

/**
 * A gzip stream holding the length of a JSON header, the header, and bytes. Outlines are half units,
 * written as differences: along the contour, to the regular weight, and to the first member. First come
 * all x values, then all y values. A number that does not fit into one byte is 255 there, and two
 * bytes further back. Kerning comes last, one byte for each pair.
 */
function pack(sources, letters) {
  const names = Object.keys(sources),
    small = [],
    large = []
  const put = (v) => {
    const z = v < 0 ? -2 * v - 1 : 2 * v
    if (z < 255) small.push(z)
    else {
      small.push(255)
      large.push(z & 255, z >> 8)
    }
  }
  const all = letters.flatMap((l) => l.forms)
  for (const axis of [0, 1])
    for (const form of all)
      for (const { flags, at } of form.contours) {
        const q = at.map((levels) => levels.map((v) => v.map((n) => Math.round(n * 2))))
        for (const l of ORDER)
          for (const m of at.keys()) {
            let before = 0
            for (let i = axis; i < flags.length * 2; i += 2) {
              const own = (m) => q[m][l][i] - (l === 1 ? 0 : q[m][1][i]),
                v = own(m) - (m ? own(0) : 0)
              put(v - before)
              before = v
            }
          }
      }
  const { keys, bytes } = packKerning(sources, names)
  const text = JSON.stringify({
    sources: names,
    stand: Object.fromEntries(Object.entries(STAND).filter(([k]) => k in sources)),
    levels: names.map((n) =>
      sources[n].levels.map(({ stem, hair, xh, asc, desc, fig, en }) => ({
        stem,
        hair,
        xh,
        asc,
        desc,
        fig,
        en,
      })),
    ),
    letters: Object.fromEntries(
      letters.map(({ glyph, forms }) => [
        glyph,
        forms.map((f) => ({
          members: f.members.map((s) => names.indexOf(s)),
          adv: f.adv.flat(),
          flags: f.contours.map((c) => c.flags.join('')),
          alone: f.alone || undefined,
        })),
      ]),
    ),
    kern: keys,
    large: small.length,
    pairs: small.length + large.length,
  })
  const head = Buffer.from(text),
    size = Buffer.alloc(4)
  size.writeUInt32LE(head.length)
  return gzipSync(Buffer.concat([size, head, Buffer.from(small), Buffer.from(large), bytes]), {
    level: 9,
  })
}
/**
 * Pairs of every source in units of two, then what the light and the black weight add in units of four.
 * Some sources leave pairs alone that most others correct. They get three quarters of what is usual.
 *
 * Points, hyphens and quotes come from the base in every mixture. Two of them stand as they do there. A
 * source may give its own ones more room and take it back in every pair. What it takes back between two
 * of the same sign shows how much that is.
 */
function packKerning(sources, names) {
  const median = (list) => list.sort((a, b) => a - b)[list.length >> 1],
    pairs = new Map(),
    found = names.flatMap((n) => sources[n].kern.flatMap(Object.keys)),
    all = [...new Set(found.flatMap((pair) => pair.split(' ')))],
    drawn = new Set(names.flatMap((n) => Object.keys(sources[n].levels[1].letters))),
    room = (level, sign) => (drawn.has(sign) ? 0 : Math.max(0, -(level[`${sign} ${sign}`] ?? 0) / 2))
  for (const [a, b] of all.flatMap((a) => all.map((b) => [a, b]))) {
    const read = (n) => sources[n].kern.map((level) => level[`${a} ${b}`] ?? 0)
    let values = names.map(read)
    if (!drawn.has(a) && !drawn.has(b)) values = names.map(() => read('base'))
    else {
      const usual = values.map((v) => v[1]),
        low = usual.filter((v) => v <= -10),
        high = usual.filter((v) => v >= 10)
      const fill = Math.round(
        0.75 * (low.length >= 7 ? median(low) : high.length >= 7 ? median(high) : 0),
      )
      values.forEach((v) => v.every((n) => !n) && v.fill(fill))
      values.forEach((v, i) =>
        sources[names[i]].kern.forEach((level, l) => (v[l] += room(level, a) + room(level, b))),
      )
    }
    if (values.some((v) => v.some((n) => Math.abs(n) >= 4))) pairs.set(`${a} ${b}`, values)
  }
  const keys = [...new Set([...pairs.keys()].flatMap((p) => p.split(' ')))].sort(),
    clamp = (v) => Math.max(-127, Math.min(127, v)) & 255,
    bytes = [[], [], []]
  names.forEach((_, s) => {
    for (const a of keys)
      for (const b of keys) {
        const [light, regular, black] = pairs.get(a + ' ' + b)?.[s] ?? [0, 0, 0]
        bytes[0].push(clamp(Math.round(regular / 2)))
        bytes[1].push(clamp(Math.round((light - regular) / 4)))
        bytes[2].push(clamp(Math.round((black - regular) / 4)))
      }
  })
  return { keys, bytes: Buffer.from(bytes.flat()) }
}

if (isMainThread) {
  const cache = fileURLToPath(new URL('../node_modules/.cache/skeletons/', import.meta.url)),
    file = cache + 'letters.json'
  mkdirSync(cache, { recursive: true })
  const reader = fileURLToPath(new URL('./skeletons.py', import.meta.url))
  execFileSync('uv', ['run', '-q', reader, cache, file], { stdio: 'inherit' })
  const sources = JSON.parse(readFileSync(file))
  const glyphs = [...new Set(Object.values(sources).flatMap((s) => Object.keys(s.levels[1].letters)))]
  // The slowest letters go first, so no worker is left alone with one at the end.
  const work = (g) =>
      Object.values(sources).reduce((n, s) => n + (s.levels[1].letters[g]?.c.flat().length ?? 0), 0),
    queue = [...glyphs].sort((a, b) => work(b) - work(a)),
    done = new Map()
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() - 2) }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: file })
      while (queue.length) {
        worker.postMessage(queue.shift())
        const [result] = await once(worker, 'message')
        done.set(result.glyph, result)
      }
      await worker.terminate()
    }),
  )
  const letters = glyphs.map((g) => done.get(g)),
    data = pack(sources, letters)
  writeFileSync(new URL('./skeletons.bin', import.meta.url), data)
  for (const { glyph, forms, bad } of letters) {
    if (forms.length > 1)
      console.log(glyph.padEnd(10), forms.map((f) => f.members.join(' ')).join(' | '))
    for (const line of bad) console.log(line)
  }
  const count = letters.reduce((n, l) => n + l.forms.length, 0)
  console.log(`${letters.length} letters in ${count} forms, ${data.length} bytes`)
} else {
  const sources = JSON.parse(readFileSync(workerData))
  parentPort.on('message', (glyph) => parentPort.postMessage(forms(glyph, sources)))
}
