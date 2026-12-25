/**
 * Letters that are made from other letters: tabular and small figures, ligatures, and signs that
 * repeat a letter. The typefaces in a mixture do not bring them, so they are built from the letters
 * that the mixture has. Distances come from the same letter of the base.
 */
import { at, cast, fromPoints } from './geometry.js'
import { EDGE, HANDLE, STOP } from './match.js'

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const FIGURES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const stem = (name) => name.split('.')[0]

/** Tells corners from round points in a drawing that only knows points on and off the outline. */
function flagged(g) {
  if (g.flags) return g.flags
  const flags = new Uint8Array(g.count)
  let start = 0
  for (const end of g.ends) {
    const n = end - start + 1
    for (let k = 0; k < n; k++) {
      const [h, i, j] = [k + n - 1, k, k + 1].map((v) => start + (v % n))
      if (!g.on[i]) continue
      const [ax, ay, bx, by] = [
        g.xs[i] - g.xs[h],
        g.ys[i] - g.ys[h],
        g.xs[j] - g.xs[i],
        g.ys[j] - g.ys[i],
      ]
      flags[i] =
        (g.on[h] && g.on[j]) || Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) > 0.12
          ? EDGE
          : STOP
    }
    start = end + 1
  }
  return flags
}
/** Several drawings as one. */
export function joined(list, more = {}) {
  const count = list.reduce((sum, g) => sum + g.count, 0),
    xs = new Float64Array(count),
    ys = new Float64Array(count),
    flags = new Uint8Array(count),
    ends = []
  let at = 0
  for (const g of list) {
    xs.set(g.xs.subarray(0, g.count), at)
    ys.set(g.ys.subarray(0, g.count), at)
    flags.set(flagged(g), at)
    for (const end of g.ends) ends.push(at + end)
    at += g.count
  }
  return {
    kind: 1,
    count,
    xs,
    ys,
    flags,
    on: Array.from(flags, (f) => (f === HANDLE ? 0 : 1)),
    ends,
    parts: [],
    hooks: [],
    advance: list[0].advance,
    lack: list[0].lack ?? 0,
    form: list.map((g) => g.form ?? '').join('-'),
    ...more,
  }
}
/** A copy with every point sent through a function. */
export function bent(g, move) {
  const xs = new Float64Array(g.count),
    ys = new Float64Array(g.count)
  for (let i = 0; i < g.count; i++) [xs[i], ys[i]] = move(g.xs[i], g.ys[i], i)
  return { ...g, xs, ys, hooks: [] }
}
export const moved = (g, dx, dy = 0) => bent(g, (x, y) => [x + dx, y + dy])
/** The contours as drawings of their own. */
const pieces = (g) =>
  g.ends.map((end, c) => {
    const from = c ? g.ends[c - 1] + 1 : 0,
      cut = (list) => list?.slice(from, end + 1)
    return {
      count: end + 1 - from,
      xs: cut(g.xs),
      ys: cut(g.ys),
      on: cut(g.on),
      flags: cut(g.flags),
      ends: [end - from],
      form: g.form,
    }
  })
/** The same contours seen from the other side, so ink becomes a hole. */
const hollow = (g) =>
  joined(
    pieces(g).map((c) => ({
      ...c,
      xs: c.xs.reverse(),
      ys: c.ys.reverse(),
      on: c.on.reverse(),
      flags: c.flags?.reverse(),
    })),
  )
/** A shape with straight edges, clockwise. */
const shape = (points) => ({
  count: points.length,
  xs: Float64Array.from(points, (p) => p[0]),
  ys: Float64Array.from(points, (p) => p[1]),
  on: points.map(() => 1),
  flags: Uint8Array.from(points, () => EDGE),
  ends: [points.length - 1],
})
const block = (x0, y0, x1, y1) =>
  shape([
    [x0, y0],
    [x0, y1],
    [x1, y1],
    [x1, y0],
  ])
export function extent(g) {
  if (!g.count) return [0, 0, 0, 0]
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity
  for (let i = 0; i < g.count; i++) {
    a = Math.min(a, g.xs[i])
    c = Math.max(c, g.xs[i])
    b = Math.min(b, g.ys[i])
    d = Math.max(d, g.ys[i])
  }
  return [a, b, c, d]
}
/** The first stroke at a height, seen from the left or the right: its left and right edge. */
export function strokeAt(g, y, right = false) {
  const contours = fromPoints(g.xs.subarray(0, g.count), g.ys.subarray(0, g.count), g.on, g.ends),
    [low, , high] = extent(g),
    dir = right ? -1 : 1,
    from = right ? high + 50 : low - 50,
    near = cast(contours, from, y, dir, 0, 4000),
    far = near + 1 + cast(contours, from + dir * (near + 1), y, dir, 0, 4000)
  const edges = [from + dir * near, from + dir * far]
  return right ? edges.reverse() : edges
}
/** The upper edge of a drawing at one place. */
export function topAt(g, x) {
  const contours = fromPoints(g.xs.subarray(0, g.count), g.ys.subarray(0, g.count), g.on, g.ends),
    from = extent(g)[3] + 50
  return from - cast(contours, x, from, 0, -1, 4000)
}
/** The least white between two drawings side by side, the second one moved by `x`. */
export function clearance(a, b, x) {
  const [p, q] = [a, b].map(extent),
    [low, high] = [Math.max(p[1], q[1]), Math.min(p[3], q[3])]
  let least = Infinity
  for (let i = 0.5; i < 48; i++) {
    const y = low + ((high - low) * i) / 48
    least = Math.min(least, x + strokeAt(b, y)[0] - strokeAt(a, y, true)[1])
  }
  return least
}
/**
 * The flat ends of the bar of f and t, on the right and on the left: their upper and lower corner, each
 * with the next point along the bar. Nothing when the bar ends in another way.
 */
function barEnds(g, height, thick) {
  const found = [null, null],
    miss = [height * 0.25, height * 0.25]
  let start = 0
  for (const end of g.ends) {
    const n = end - start + 1,
      at = (k) => start + ((k + n) % n)
    for (let k = 0; k < n; k++) {
      const [i, j] = [at(k), at(k + 1)]
      if (g.flags[i] !== EDGE || g.flags[j] !== EDGE) continue
      const drop = g.ys[i] - g.ys[j],
        side = drop > 0 ? 0 : 1,
        tall = Math.abs(drop)
      if (tall < thick * 0.45 || tall > thick * 1.8 || Math.abs(g.xs[i] - g.xs[j]) > tall * 0.7) continue
      const [top, low] = side ? [j, i] : [i, j],
        [nextTop, nextLow] = side ? [at(k + 2), at(k - 1)] : [at(k - 1), at(k + 2)],
        off = Math.abs(g.ys[top] - height)
      if (off >= miss[side]) continue
      miss[side] = off
      found[side] = { top, low, nextTop, nextLow }
    }
    start = end + 1
  }
  return found
}
/** A point a little further along the edge of a bar. */
function further(g, from, to, step) {
  const [dx, dy] = [g.xs[to] - g.xs[from], g.ys[to] - g.ys[from]],
    long = Math.hypot(dx, dy) || 1
  return [g.xs[from] + (dx / long) * step, g.ys[from] + (dy / long) * step]
}

/** A figure in the one width that all tabular figures share. */
function tabular(a, name, s, shares) {
  const root = stem(name),
    wide = a.table(s),
    natural = a.advance(a.id(root), s, shares)
  if (root === 'one') return footed(a, s, shares, wide)
  const g = a.drawn(root, s, shares, clamp(wide / natural, 0.86, 1.12)),
    out = { ...moved(g, (wide - g.advance) / 2), advance: wide }
  if (root !== 'zero') return out
  // The stroke inside the zero, where the base has it.
  const old = a.old(name, s),
    [x0, , x1] = extent(old),
    [l, , r] = extent(out),
    tall = s.kin.fig / s.near.cap,
    bar = bent(pieces(old).at(-1), (x, y) => [l + ((x - x0) / (x1 - x0)) * (r - l), y * tall]),
    middle = (l + r) / 2
  // Its ends lie in the middle of the sides, wherever these are in this mixture.
  const { xs, ys } = bar,
    slope = (from, to) => (ys[to] - ys[from]) / (xs[to] - xs[from])
  const ends = Array.from(xs, (x, i) => {
    // The other end of the same edge.
    const j = [(i + 1) % 4, (i + 3) % 4].find((j) => xs[j] > middle !== x > middle),
      [from, to] = strokeAt(out, ys[i], x > middle),
      goal = (from + to) / 2
    return [goal, ys[i] + (goal - x) * slope(i, j)]
  })
  return joined([out, bent(bar, (x, y, i) => ends[i])], { advance: wide })
}
/** The figure one fills its width with a foot, unless it stands on one already. */
function footed(a, s, shares, wide) {
  const g = a.drawn('one', s, shares),
    [left, right] = strokeAt(g, s.kin.fig * 0.3, true)
  let [l, r] = [Infinity, -Infinity]
  for (let i = 0; i < g.count; i++)
    if (g.ys[i] < 4) {
      l = Math.min(l, g.xs[i])
      r = Math.max(r, g.xs[i])
    }
  if (r - l > 1.7 * (right - left)) return { ...moved(g, (wide - g.advance) / 2), advance: wide }
  const old = a.old('one.tf', s),
    [stroke, foot] = pieces(old),
    ends = extent(foot).map((v) => v / old.advance),
    [from, to] = strokeAt({ ...stroke, count: stroke.count }, 200, true),
    middle = (from + to) / 2 / old.advance
  return joined(
    [
      moved(g, middle * wide - (left + right) / 2),
      block(ends[0] * wide, 0, ends[2] * wide, s.kin.hair[1] * 0.95),
    ],
    { advance: wide },
  )
}
/** Figures and letters in a small size keep the weight of the text around them. */
function small(a, name, s, shares, root) {
  const old = a.old(name, s),
    full = a.old(root, s),
    lower = a.small(root),
    side = lower ? 0 : 1,
    // Round figures are a little taller, so the flat one tells the height.
    [, low, , high] = extent(lower ? old : a.old(name.startsWith('uni') ? 'uni2081' : 'one.dnom', s)),
    [, bottom, , top] = extent(lower ? full : a.old('one', s)),
    scale = (high - low) / (top - bottom),
    [from, to] = strokeAt(a.old('one.dnom', s), 100, true),
    thin = (to - from) / s.near.stem.upper
  const g = a.drawn(root, s, shares, old.advance / full.advance, {
    scale,
    stem: s.kin.stem[side] * thin,
    hair: s.kin.hair[side] * thin,
  })
  // Ordinals hang from the height of the capitals, small figures stand on their line.
  return moved(g, 0, lower ? high - extent(g)[3] : low)
}

/** The letters of a ligature. The bars of f and t reach the next letter. */
const LIGATURES = {
  fi: ['f', 'i'],
  'fi.ss01': ['f', 'i.ss01'],
  fl: ['f', 'l'],
  'fl.ss03': ['f', 'l.ss03'],
  'f_f.liga': ['f', 'f'],
  'f_f_i.liga': ['f', 'f', 'i'],
  'f_f_i.liga.ss01': ['f', 'f', 'i.ss01'],
  't_t.liga': ['t', 't'],
  't_i.liga': ['t', 'i'],
  't_i.liga.ss01': ['t', 'i.ss01'],
}
function ligature(a, name, s, shares) {
  const thick = s.kin.hair[0],
    // White between the hook of f and the dot of i, as in the base.
    fi = pieces(a.old('fi', s)).map(extent),
    free = Math.min(...fi.slice(2).map((box) => box[0])) - fi[0][2],
    kern = a.kerning(s)
  let last = null
  const all = LIGATURES[name].map((letter) => {
    const id = a.id(letter),
      dotted = stem(letter) === 'i',
      g = a.whole(id, s, shares),
      [end, start] = dotted || stem(letter) === 'l' ? [] : barEnds(g, s.xh, thick)
    let x = 0
    if (last) {
      x = last.x + last.g.advance + kern(last.id, id)
      // Above the bar, the strokes keep their distance.
      const height = last.end ? last.g.ys[last.end.top] + 8 : s.xh
      x += Math.max(0, free * (last.letter === 't' ? 0.6 : 1) - clear(last.g, g, height, x - last.x))
    }
    if (last?.end) {
      const { g: before, end: bar } = last,
        top = before.ys[bar.top],
        away = x - last.x
      // The top of i lies level with the bar, or stands clear of it. Its dot stays.
      if (dotted && Math.abs(s.xh - top) < thick * 0.35 + 6)
        for (let k = 0; k <= g.ends[0]; k++) if (g.ys[k] > s.xh - thick * 0.5) g.ys[k] = top
      if (start) {
        // Two bars become one, without a step where they meet.
        ;[before.xs[bar.top], before.ys[bar.top]] = further(g, start.top, start.nextTop, 3)
        ;[before.xs[bar.low], before.ys[bar.low]] = further(g, start.low, start.nextLow, 3)
        before.xs[bar.top] += away
        before.xs[bar.low] += away
      } else {
        const [l, r] = strokeAt(g, (top + before.ys[bar.low]) / 2),
          reach = away + (l + r) / 2
        if (reach > before.xs[bar.top]) before.xs[bar.top] = before.xs[bar.low] = reach
      }
    }
    return (last = { g, x, letter, id, end })
  })
  return joined(
    all.map(({ g, x }) => moved(g, x)),
    { advance: last.x + last.g.advance, lack: all[0].g.lack ?? 0 },
  )
}
/** White between two drawings above a height, when the second one starts at `x`. */
function clear(a, b, height, x) {
  let right = -Infinity,
    left = Infinity
  for (let i = 0; i < a.count; i++) if (a.ys[i] > height) right = Math.max(right, a.xs[i])
  for (let i = 0; i < b.count; i++) if (b.ys[i] > height) left = Math.min(left, b.xs[i])
  return right === -Infinity || left === Infinity ? Infinity : left + x - right
}

/** The contours of a question mark: which one is the dot, and the white above it. */
function dotted(g, cap) {
  const list = pieces(g),
    boxes = list.map(extent),
    dot = boxes.findIndex((b) => b[1] < 40 && b[3] < cap * 0.4),
    low = Math.min(...boxes.filter((_, i) => i !== dot).map((b) => b[1]))
  return { list, dot, box: boxes[dot], low }
}
/**
 * The dot of a question mark is the one of the period, round or square. Where a typeface leaves less
 * white above it than the base, the stroke ends higher.
 */
function question(a, name, s, shares) {
  const { cap } = s.near,
    g = a.drawn('question', s, shares),
    { list, dot, box, low } = dotted(g, cap)
  if (dot < 0) return g
  const point = a.old(name.replace('question', 'period'), s),
    [left, , right, top] = extent(point),
    own = dotted(a.old(name, s), cap),
    white = own.dot < 0 ? 0 : (own.low - own.box[3]) * 0.9,
    from = low + cap * 0.4,
    up = clamp(white - (low - top), 0, cap * 0.12),
    // The stroke still gets wider by what it lacks later on, and the dot by half of it.
    k = (1 - Math.max(0, g.lack) / 2 / (right - left)) / 2
  const sized = (x, y) => [(box[0] + box[2]) / 2 + (2 * x - left - right) * k, y],
    lifted = (x, y) => [x, y + up * clamp((from - y) / (from - low), 0, 1) ** 2]
  return joined(
    list.map((c, i) => (i === dot ? bent(point, sized) : up ? bent(c, lifted) : c)),
    { advance: g.advance, lack: g.lack },
  )
}
/** Brackets around capitals are shorter and sit in their middle. */
function raised(a, name, s, shares) {
  const g = a.drawn(stem(name), s, shares),
    [, low, , high] = extent(g),
    [, from, , to] = extent(a.old('parenleft.case', s)),
    [, lowest, , highest] = extent(a.old('parenleft', s)),
    k = (to - from) / (highest - lowest),
    middle = (from + to) / 2
  return bent(g, (x, y) => [x, middle + (y - (low + high) / 2) * k])
}
/** A stroke through a whole letter reaches as far beyond it as in the base. */
function through(root) {
  return (a, name, s, shares) => {
    const old = a.old(name, s),
      [x0, y0, x1, y1] = extent(old),
      [l, b, r, t] = extent(a.old(root, s)),
      [L, B, R, T] = extent(a.drawn(root, s, shares)),
      wide = x1 - x0 + (R - L) - (r - l),
      tall = y1 - y0 + (T - B) - (t - b)
    // Both ends are cut level, so the thickness depends on the slope.
    const thick = Math.min(
        ...[0, 1, 2].map((i) => Math.abs(old.xs[i + 1] - old.xs[i])).filter((v) => v > 1),
      ),
      long = Math.hypot(x1 - x0 - thick, y1 - y0) / (y1 - y0)
    if (y1 - y0 < 1.5 * s.near.hair.upper) return { ...block(x0, y0, x0 + wide, y1), ...FLAT }
    const fat = (thick * Math.hypot(wide - thick, tall)) / tall / long
    return {
      ...shape([
        [x0 + wide - fat, y0 + tall],
        [x0 + wide, y0 + tall],
        [x0 + fat, y0],
        [x0, y0],
      ]),
      ...FLAT,
    }
  }
}
const FLAT = { kind: 1, parts: [], hooks: [], advance: 0, lack: 0 }
/** Letters with an accent that the base has drawn in one piece. */
const ACCENTED = { uni0162: ['T', 'uni0327'], Uogonek: ['U', 'uni0328'], eogonek: ['e', 'uni0328'] }

export const recipes = new Map([
  ...FIGURES.flatMap((figure, n) => [
    [figure + '.tf', tabular],
    [figure + '.dnom', (a, name, s, shares) => small(a, name, s, shares, figure)],
    ['uni208' + n, (a, name, s, shares) => small(a, name, s, shares, figure)],
  ]),
  ['zero.tf.ss08', tabular],
  ['ordfeminine', (a, name, s, shares) => small(a, name, s, shares, 'a')],
  ['ordmasculine', (a, name, s, shares) => small(a, name, s, shares, 'o')],
  ...Object.keys(LIGATURES).map((name) => [name, ligature]),
  ['f.longarm', (a, name, s, shares) => a.drawn('f', s, shares)],
  ['question', question],
  ['question.ss01', question],
  ['parenleft.case', raised],
  ['parenright.case', raised],
  ['braceleft.case', raised],
  ['braceright.case', raised],
  ['uni0338.case', through('O')],
  ['uni0338', through('o')],
  ['uni0336', through('H')],
  ...Object.entries(ACCENTED).map(([name, letters]) => [
    name,
    (a, _, s, shares) => a.assembled(name, s, shares, letters),
  ]),
  [
    'uni03BC',
    (a, name, s, shares) => {
      // The left stem of u goes down.
      const g = a.drawn('u', s, shares),
        [l, r] = strokeAt(g, s.xh * 0.6)
      return joined([g, block(l, s.desc * 0.77, r, s.xh * 0.5)], { advance: g.advance })
    },
  ],
  [
    'tbar',
    (a, name, s, shares) => {
      const g = a.drawn('t', s, shares),
        [l, , r] = extent(g),
        [from, to] = strokeAt(g, s.xh * 0.5),
        half = (s.kin.hair[0] * 0.84) / 2,
        side = Math.max(from - l, s.kin.stem[0] * 0.55),
        // White between this bar and the one above it.
        under = Math.min(...barEnds(g, s.xh, s.kin.hair[0]).map((end) => (end ? g.ys[end.low] : s.xh))),
        close = Math.max(0, s.xh / 2 + half + clamp(s.kin.stem[0] * 0.12, 8, 22) - under)
      return joined(
        [
          g,
          block(
            from - side,
            s.xh / 2 - half - close / 2,
            Math.max(r, to + side),
            s.xh / 2 + half - close,
          ),
        ],
        { advance: g.advance },
      )
    },
  ],
  ['l.ss04', flag],
  ['lcaron.ss03', withCaron],
  ['lcaron.ss04', withCaron],
  // Circles with a hole in the form of a figure.
  ...[
    'uni24FF',
    ...Array.from({ length: 9 }, (_, i) => 'uni277' + (6 + i).toString(16).toUpperCase()),
  ].map((name, n) => [
    name,
    (a, _, s, shares) => {
      const disc = pieces(a.old('circle', s))[0],
        g = a.glyph(a.id('uni208' + n), s, shares)
      return joined([disc, hollow(moved(g, ...centred(disc, g)))], {
        advance: a.old('circle', s).advance,
      })
    },
  ]),
  ...Array.from({ length: 9 }, (_, i) => [
    'uni246' + i,
    (a, name, s, shares) => {
      const circle = a.old('circle', s),
        small = 'uni208' + (i + 1),
        [x, y] = centred(circle, a.glyph(a.id(small), s, shares))
      return {
        ...FLAT,
        kind: 2,
        count: 2,
        parts: ['circle', small].map((part) => ({ id: a.id(part), matrix: [1, 0, 0, 1] })),
        ends: [],
        on: [],
        xs: Float64Array.of(0, x),
        ys: Float64Array.of(0, y),
        advance: circle.advance,
      }
    },
  ]),
])
function centred(circle, g) {
  const a = extent(circle),
    b = extent(g)
  return [(a[0] + a[2] - b[0] - b[2]) / 2, (a[1] + a[3] - b[1] - b[3]) / 2]
}
/** The l with a small flag at its top. The flag goes on at the slope that the stem ends with. */
function flag(a, name, s, shares) {
  const g = a.drawn('l', s, shares),
    [, , , top] = extent(g),
    [l, r] = strokeAt(g, s.xh),
    old = a.old('l.ss04', s),
    long = strokeAt(old, s.near.xh)[0] - extent(old)[0],
    // The upper corners of the stem.
    [left, right] = [l, r].map((x) => {
      let high = -Infinity
      for (let i = 0; i < g.count; i++)
        if (g.flags[i] !== HANDLE && Math.abs(g.xs[i] - x) < 8) high = Math.max(high, g.ys[i])
      return high > s.xh ? high : top
    }),
    slope = clamp((right - left) / (r - l), 0, 0.5),
    at = (x) => left + (x - l) * slope,
    low = at(l - long) - s.kin.hair[0] * 0.88
  return joined(
    [
      g,
      shape([
        [l - long, low],
        [l - long, at(l - long)],
        [l + 4, at(l + 4)],
        [l + 4, low],
      ]),
    ],
    { advance: g.advance },
  )
}
/** Spots along the outline of a drawing. */
function spots(g) {
  const contours = fromPoints(g.xs.subarray(0, g.count), g.ys.subarray(0, g.count), g.on, g.ends)
  return contours.flatMap((contour) =>
    contour.flatMap((s) => {
      const n = Math.max(1, Math.ceil(Math.hypot(s.x2 - s.x0, s.y2 - s.y0) / 12))
      return Array.from({ length: n }, (_, i) => at(s, i / n))
    }),
  )
}
/**
 * The stroke that stands for a caron beside a letter keeps its distance in the heaviest cuts too. It only
 * moves sideways, so it stands equally high in every weight. The bar of t runs along under it.
 */
export function aside(g, room) {
  const list = pieces(g),
    left = list.map((c) => extent(c)[0]),
    last = left.indexOf(Math.max(...left)),
    mark = spots(list[last])
  let by = 0
  list.forEach((c, i) => {
    if (i === last) return
    const line = spots(c)
    line.forEach(([x, y], k) => {
      const [x2, y2] = line[(k + 1) % line.length]
      for (const [u, v] of mark) {
        // The place on this bit of the outline that is closest in height.
        const t = clamp((v - y) / (y2 - y || 1), 0, 1),
          up = v - y - (y2 - y) * t
        if (Math.abs(up) < room * 0.7)
          by = Math.max(by, Math.sqrt(room ** 2 - up ** 2) - u + x + (x2 - x) * t)
      }
    })
  })
  if (by < 0.5) return g
  return joined(
    list.map((c, i) => (i === last ? moved(c, by) : c)),
    { advance: g.advance + by, lack: g.lack, form: g.form },
  )
}
/** The stroke that stands for a caron beside l, moved to another form of l. */
function withCaron(a, name, s, shares) {
  const variant = 'l' + name.slice('lcaron'.length),
    g = a.glyph(a.id(variant), s, shares),
    own = a.drawn('lcaron', s, shares),
    list = pieces(own),
    left = list.map((c) => extent(c)[0]),
    mark = list[left.indexOf(Math.max(...left))],
    y = s.xh * 0.9
  return joined([g, moved(mark, strokeAt(g, y)[1] - strokeAt(own, y)[1])], {
    advance: g.advance + Math.max(0, own.advance - a.advance(a.id('l'), s, shares)),
  })
}
/** The letters that a derived one shows, in their order. */
const SHOWS = { tbar: ['t'], uni03BC: ['u'], 'f.longarm': ['f'] }
export const lettersOf = (name) => LIGATURES[name] ?? ACCENTED[name]?.slice(0, 1) ?? SHOWS[name]
