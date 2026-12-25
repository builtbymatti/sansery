/**
 * Completes a mixture of typefaces to a whole alphabet. engine/skeleton.js draws the letters that all
 * typefaces share. Here they get their width, their kerning, their accents and their attachment points.
 * engine/derive.js builds what is missing from them, and the base draws the rest in the same weight.
 */
import { aside, clearance, extent, joined, lettersOf, recipes, strokeAt, topAt } from './derive.js'
import { advanceOf, instance } from './masters.js'
import { beside, family, letter, measured, same } from './skeleton.js'
import { trace } from './strokes.js'

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
/** Dashes and quotes that sit in the middle of small letters. */
const MIDDLE = /^(hyphen|endash|emdash|guil(lemot|singl)(left|right)|periodcentered)(\.|$)/

/** The optical size that each typeface is spaced for. Most of them are made for running text. */
const READING = { base: 50, wide: 36, poster: 72, quirky: 20 },
  TEXT = 14

/** Signs that some typefaces draw as dark as their letters. */
const SIGNS = /^(ampersand|at|numbersign|percent|section|question|Euro|dollar|cent|sterling|yen)$/
/** Letters whose strokes stand side by side over their whole height. */
const CROWDED = /^(M|N|Eng|W|w)$/
/** Letters whose level strokes lie close above each other. */
const STACKED = /^(g\.ss06|eth|yen|section)$/
/** Letters whose caron is a stroke beside them. */
const BESIDE = /^[dtlL]caron$/

/**
 * How much ink a drawing with points has, how much white lies between its strokes, how thick they are on
 * average, and how wide the white between two of them is. Stems that lack weight get it later, on the
 * side of the white. Strokes may overlap. The measure changes as evenly as the drawing does, or letters
 * would flicker while a slider moves.
 */
function density(g) {
  // Edges from low to high: heights, places, the direction they are drawn in and their length.
  const edges = [],
    { lack = 0 } = g
  let way = 0,
    steep = 0
  trace(g, (x0, y0, x1, y1) => {
    const l = Math.hypot(x1 - x0, y1 - y0)
    if (y0 < y1) edges.push([y0, y1, x0, x1, 1, l])
    else if (y0 > y1) edges.push([y1, y0, x1, x0, -1, l])
    else way += l
  })
  // Between two heights where an edge begins or ends, all edges are straight.
  const heights = Float64Array.from(edges.flatMap(([low, high]) => [low, high])).sort(),
    rows = Array.from({ length: Math.max(0, heights.length - 1) }, () => [])
  for (const edge of edges) {
    const [low, high] = edge
    let i = 0
    for (let last = rows.length; i < last;) {
      const mid = (i + last) >> 1
      if (heights[mid] < low) i = mid + 1
      else last = mid
    }
    for (; i < rows.length && heights[i] < high; i++) if (heights[i + 1] > heights[i]) rows[i].push(edge)
  }
  let ink = 0,
    all = 0,
    gaps = 0
  rows.forEach((row, i) => {
    if (row.length < 2) return
    const tall = heights[i + 1] - heights[i],
      middle = (heights[i] + heights[i + 1]) / 2,
      places = row
        .map((edge) => [
          edge[2] + ((edge[3] - edge[2]) * (middle - edge[0])) / (edge[1] - edge[0]),
          edge,
        ])
        .sort((p, q) => p[0] - q[0])
    let depth = 0,
      from = 0
    for (const [x, [low, high, , , turn, l]] of places) {
      const before = depth
      depth += turn
      if (before && depth) continue
      // The edge of the letter itself, not of a stroke that ends inside another one.
      const part = tall / (high - low)
      way += l * part
      steep += ((high - low) ** 2 / l) * part
      if (before) {
        ink += (x - from) * tall
        gaps += tall
      } else from = x
    }
    all += (places.at(-1)[0] - places[0][0]) * tall
    gaps -= tall
  })
  ink += (steep * lack) / 2
  const white = Math.max(1, all - ink)
  return [ink, white, (2 * ink) / way, white / Math.max(1, gaps)]
}

/**
 * Where an accent holds on to a letter when that is not its middle: the height of a stroke, from the
 * x-height or the height of the capitals, and whether to look for it from the right.
 */
const STEMS = {
  dotlessi: [0.5],
  uni0237: [0.5, true],
  l: [1.15],
  'l.ss03': [1.15],
  // Below its flag.
  'l.ss04': [0.5],
  h: [1.15],
  d: [1.15, true],
  r: [0.4],
  t: [0.5],
  J: [0.6, true],
  'J.ss10': [0.6, true],
  D: [0.5],
  L: [0.5],
}
/** Strokes through a stem. */
const BAR = /^uni0335|^uni0337/
/** Marks that stand under a letter without touching it. */
const BELOW = /^(dotbelowcomb|uni0326)/
/** Marks that hang from a letter, and the letters that have a straight stroke there in some typefaces. */
const HANGING = /^(uni0327|uni0328|ogonek)$/,
  HANGERS = /^[EtT]$/
/** A turned copy that stands on the x-height, and signs that leave it for the height of the capitals. */
const STANDS = /^(exclamdown|questiondown)(\.ss01)?$|^guil/,
  LEAVES = /^(exclamdown|questiondown).*\.case$/

export class Alphabet {
  constructor(studio) {
    this.studio = studio
    this.m = studio.m
    this.data = studio.m.skeletons
    /** The base alone, for a single letter that gets another skeleton. */
    this.base = this.data.sources.map((_, s) => +!s)
    this.keys = new Map()
  }
  id(name) {
    return this.m.ids.get(name)
  }
  /** Shares of all typefaces in a design, or null when it is the base alone. */
  mixture(p) {
    let sum = 0
    const shares = this.data.sources.map((key, s) => {
      const v = s ? Math.max(0, p[key] ?? 0) : 0
      sum += v
      return v
    })
    if (!sum) return null
    const whole = Math.max(100, sum)
    shares[0] = whole - sum
    return shares.map((v) => v / whole)
  }
  /** Measurements of a mixture, named like those of the base. */
  space(weight, width, optical, shares) {
    const { studio } = this,
      full = studio.space(weight, 100, 50, 0),
      cut = studio.space(weight, width, 50, 0),
      sides = ['lower', 'upper']
    const stems = sides.map((k) => full.stem[k]),
      wide = family(this.data, shares, stems, { stem: [1, 1], hair: [1, 1] })
    // A family that is narrow by nature has less white to give away.
    const ease =
        width < 100 ? clamp((wide.en - 2 * wide.stem[0]) / (full.en - 2 * stems[0]), 0.35, 1) : 1,
      ratios = (key) => sides.map((k) => 1 + (cut[key][k] / full[key][k] - 1) * ease),
      kin = family(this.data, shares, stems, { stem: ratios('stem'), hair: ratios('hair') })
    const both = ([lower, upper]) => ({ lower, upper }),
      once = (find) => {
        let value
        return () => (value ??= find())
      },
      near = once(() => this.near(kin.stem[1], s.en, optical)),
      table = once(() => this.table(s)),
      kern = once(() => this.kerningGrid(s))
    const s = {
      kin,
      // The same family in its normal width, and how much of a narrower width it takes.
      wide,
      ease,
      ital: 0,
      width,
      optical,
      full,
      cut,
      // The room between letters: in this size, and in the one that the typefaces are spaced for.
      sized: studio.space(weight, width, optical, 0),
      read: studio.space(weight, width, this.reading(shares), 0),
      stem: both(kin.stem),
      hair: both(kin.hair),
      xh: kin.xh,
      cap: full.cap,
      asc: kin.asc,
      desc: kin.desc,
      // The base as close as it gets. It draws what the mixture does not have.
      get near() {
        return near()
      },
      get w() {
        return near().w
      },
      /** The one width of tabular figures. */
      get table() {
        return table()
      },
      get kern() {
        return kern()
      },
      widths: new Map(),
      advances: new Map(),
      dark: new Map(),
      pens: new Map(),
    }
    const n = this.id('n')
    // A family that stands close together already gives less.
    s.loose = clamp(
      (beside(this.data, kin) *
        (1 + (advanceOf(this.m, n, cut.w) / advanceOf(this.m, n, full.w) - 1) * ease)) /
        extent(instance(this.m, n, s.read.w))[0],
      0.5,
      1.3,
    )
    s.en = this.advance(this.id('n'), s)
    s.figure = this.advance(this.id('zero'), s)
    return s
  }
  /**
   * The same family with a lighter or darker pen: small letters and capitals gain so much on every edge.
   * Widths and heights stay, and the letters are read from drawings of that weight. So an arch still
   * runs into its stem the way it was drawn, where moving the edges would cut it off or fill it up.
   */
  graded(s, lower, upper) {
    const key = lower + ' ' + upper
    let out = s.pens.get(key)
    if (out) return out
    const [stem, hair] = [s.kin.stem, s.kin.hair].map(([a, b]) => [a + 2 * lower, b + 2 * upper]),
      both = ([lower, upper]) => ({ lower, upper })
    let near
    out = Object.create(s, {
      calm: { value: s },
      kin: { value: { ...s.kin, stem, hair } },
      stem: { value: both(stem) },
      hair: { value: both(hair) },
      near: { get: () => (near ??= this.near(stem[1], s.en, s.optical)) },
      w: { get: () => out.near.w },
    })
    if (s.pens.size > 12) s.pens.delete(s.pens.keys().next().value)
    s.pens.set(key, out)
    return out
  }
  /** Whether a grade reaches a letter through its drawing. The other signs of the base have none. */
  penned(name) {
    return this.data.letters.has(name) || recipes.has(name) || this.studio.kinds.get(name) !== 'other'
  }
  /** The optical size at which a mixture has its natural spacing. */
  reading(shares) {
    const { sources } = this.data
    return Math.round(shares.reduce((all, share, s) => all + share * (READING[sources[s]] ?? TEXT), 0))
  }
  /** The weight and width of the base with this stem and this advance of n. */
  near(stem, en, optical) {
    const { m, studio } = this,
      [I, n] = ['I', 'n'].map((c) => m.ids.get(c))
    /** Where a value that rises reaches its goal. The last step is a straight line, so nothing jumps. */
    const search = (low, high, steps, goal, value) => {
      let [a, b] = [value(low), value(high)]
      if (goal <= a) return low
      if (goal >= b) return high
      for (let i = 0; i < steps; i++) {
        const mid = (low + high) / 2,
          v = value(mid)
        if (v < goal) [low, a] = [mid, v]
        else [high, b] = [mid, v]
      }
      return low + ((high - low) * (goal - a)) / Math.max(1e-9, b - a)
    }
    const heavy = (width) =>
      search(200, 900, 6, stem, (weight) => {
        const [l, , r] = extent(instance(m, I, studio.scale(weight, width, optical)))
        return r - l
      })
    const width = search(75, 125, 5, en, (w) => advanceOf(m, n, studio.scale(heavy(w), w, optical)))
    return studio.space(heavy(width), width, optical, 0)
  }
  /** Tabular figures are as wide as the others on average, with the same surplus as in the base. */
  table(s) {
    s = s.calm ?? s
    const figures = 'zero two three four five six seven eight nine'
        .split(' ')
        .map((name) => this.id(name)),
      sum = (width) => figures.reduce((all, id) => all + width(id), 0)
    return (
      (sum((id) => this.advance(id, s)) * advanceOf(this.m, this.id('two.tf'), s.w)) /
      sum((id) => advanceOf(this.m, id, s.w))
    )
  }
  /** How a letter changes in another width, and its room in another optical size, as the base does it. */
  spread(id, s) {
    let out = s.widths.get(id)
    if (!out) {
      const [full, cut] = [s.full, s.cut].map((t) => advanceOf(this.m, id, t.w)),
        [read, sized] = [s.read, s.sized].map((t) => this.room(id, t))
      out = { ratio: full > 60 ? 1 + (cut / full - 1) * s.ease : 1, extra: (sized - read) * s.loose }
      if (s.width > 100) out.ratio = Math.max(1, out.ratio)
      s.widths.set(id, out)
    }
    return out
  }
  /** The room at both sides of a letter of the base. */
  room(id, t) {
    const g = instance(this.m, id, t.w)
    if (g.kind === 2) return this.room(g.parts[0].id, t)
    const [left, , right] = extent(g)
    return g.advance - (right - left)
  }
  small(name) {
    return this.studio.kinds.get(name) === 'lower'
  }
  sizeOf(name) {
    const kind = this.studio.kinds.get(name)
    return kind === 'lower' ? 'small' : kind === 'figure' ? 'figure' : 'capital'
  }
  /**
   * How much of its width a letter keeps in another cut. Where strokes stand side by side, as in N and M,
   * a black and narrow cut leaves no white between them. Such a letter stays a little wider.
   */
  kept(name, s, shares) {
    s = s.calm ?? s
    const { ratio } = this.spread(this.id(name), s),
      least = clamp(s.stem.upper * 0.2, 10, 30)
    if (ratio > 0.99 || s.stem.upper < 90 || !CROWDED.test(name)) return ratio
    const key = 'wide ' + name + ' ' + shares.join()
    let v = s.dark.get(key)
    if (v === undefined) {
      const { width } = measured(this.data, name, s.kin, this.small(name) ? 0 : 1, shares),
        white = (ratio) =>
          density(
            letter(this.data, name, s.kin, shares, { size: this.sizeOf(name), width: width * ratio }),
          )[3],
        now = white(ratio)
      v = ratio
      if (now < least) {
        const more = Math.max(1, white(ratio * 1.1) - now)
        v = Math.min(1, ratio * (1 + Math.min(0.18, (0.1 * (least - now)) / more)))
      }
      s.dark.set(key, v)
    }
    return v
  }
  /** The advance width of a letter from the mixture `shares`, or from that of the whole family. */
  advance(id, s, shares = s.kin.shares) {
    s = s.calm ?? s
    const own = !same(shares, s.kin.shares)
    let v = own ? undefined : s.advances.get(id)
    if (v !== undefined) return v
    const name = this.m.glyphs[id]
    if (this.data.letters.has(name)) {
      const { extra } = this.spread(id, s),
        { width, left, right } = measured(this.data, name, s.kin, this.small(name) ? 0 : 1, shares)
      v = (width - left - right) * this.kept(name, s, shares) + extra
    } else
      v =
        recipes.has(name) || this.old(name, s).kind === 2
          ? this.glyph(id, s, shares).advance
          : advanceOf(this.m, id, s.w)
    if (!own) s.advances.set(id, v)
    return v
  }
  /** A letter of the base in the weight and width of the mixture. */
  old(name, s) {
    return instance(this.m, this.id(name), s.w)
  }
  /** A letter like the ones engine/masters.js gives, drawn from the mixture `shares`. */
  glyph(id, s, shares = s.kin.shares) {
    const name = this.m.glyphs[id],
      make = recipes.get(name)
    if (make) return make(this, name, s, shares)
    if (this.data.letters.has(name)) return this.drawn(name, s, shares)
    const g = this.old(name, s)
    return g.kind === 2 ? this.assembled(name, s, shares) : this.borrowed(g, name, s)
  }
  /** The same as one drawing, with all parts in their place. */
  whole(id, s, shares) {
    const g = this.glyph(id, s, shares)
    if (g.kind !== 2) return g
    const parts = g.parts.map(({ id, matrix: [a, b, c, d] }, i) => {
      const part = this.whole(id, s, shares),
        [xs, ys] = [new Float64Array(part.count), new Float64Array(part.count)]
      for (let k = 0; k < part.count; k++) {
        xs[k] = a * part.xs[k] + c * part.ys[k] + g.xs[i]
        ys[k] = b * part.xs[k] + d * part.ys[k] + g.ys[i]
      }
      return { ...part, xs, ys }
    })
    return joined(parts, { advance: g.advance })
  }
  /** A letter of the base with its own points, also when it is a turned copy of another one. */
  plain(id, w) {
    const g = instance(this.m, id, w)
    return g.kind === 2 ? this.plain(g.parts[0].id, w) : g
  }
  /**
   * The outline of a letter. In another width, its ink and the white between its strokes change as they
   * do in the base. In a light letter the ink counts more, in a heavy one the white.
   */
  shape(name, s, shares, by, more) {
    const { data } = this,
      calm = s.calm ?? s,
      id = this.id(name),
      ratio = this.kept(name, s, shares),
      small = this.small(name),
      size = this.sizeOf(name),
      { width, left, right } = measured(data, name, s.kin, small ? 0 : 1, shares),
      wide = ratio * by,
      // Figures that are lower than capitals would look darker with the same strokes.
      low = size === 'figure' ? clamp((s.kin.fig / s.cap) ** 0.7, 0.88, 1) : 1,
      side = small ? 0 : 1,
      light = SIGNS.test(name) ? this.light(name, calm, shares, width * ratio) : 1,
      pen = ({ stem, hair }) => {
        const [upright, level] = [stem[side] * light, hair[side] * light]
        return {
          ...(light < 1 && { stem: upright, hair: level }),
          // White that has to stay between them.
          ...(STACKED.test(name) && {
            least:
              name === 'yen'
                ? level * 0.3
                : // The white under the bar of ð ends in a point anyway.
                  clamp(upright * 0.12, 8, 22) * (name === 'eth' ? 0.5 : 1),
            bars: name === 'yen',
          }),
        }
      },
      draw = (dark) => {
        const how = { size, width: width * wide, dark: dark * low, ...pen(s.kin), ...more },
          g = letter(data, name, s.kin, shares, how)
        if (left || right) {
          for (let i = 0; i < g.count; i++) g.xs[i] -= left * wide
          g.advance -= (left + right) * wide
        }
        return g
      }
    if (Math.abs(ratio - 1) < 0.01) return draw(1)
    const key = name + shares.join()
    let dark = s.dark.get(key)
    if (dark === undefined) {
      const [now, before] = [s.cut, s.full].map((t) => density(this.plain(id, t.w))),
        full = density(letter(data, name, s.wide, shares, { size, width, ...pen(s.wide) })),
        [ink, white] = density(
          letter(data, name, calm.kin, shares, { size, width: width * ratio, ...pen(calm.kin) }),
        ),
        [much, room] = full.map((v, i) => v * (1 + (now[i] / before[i] - 1) * s.ease)),
        best = (much / much ** 2 + (ink + white - room) / room ** 2) / (1 / much ** 2 + 1 / room ** 2)
      dark = clamp(best / ink, 0.7, 1.1)
      s.dark.set(key, dark)
    }
    return draw(dark)
  }
  /** How much thinner a sign has to be, so that it is not much darker beside its letters than in the base. */
  light(name, s, shares, width) {
    const key = name + ' ' + shares.join()
    let v = s.dark.get(key)
    if (v === undefined) {
      const { near, kin } = s,
        usual = density(this.plain(this.id(name), near.w))[2] / near.stem.upper,
        own = density(letter(this.data, name, kin, shares, { size: 'capital', width }))[2] / kin.stem[1]
      v = clamp((1.1 * usual) / own, 0.78, 1)
      // This sign has no room for the heavier strokes of a wide cut. It keeps those of the normal one.
      if (name === 'section') v *= Math.min(1, s.wide.stem[1] / kin.stem[1])
      s.dark.set(key, v)
    }
    return v
  }
  /** A letter of the mixture itself. `by` makes it wider or narrower than its family wants it. */
  drawn(name, s, shares, by = 1, more = {}) {
    const { extra } = this.spread(this.id(name), s),
      g = this.shape(name, s, shares, by, more)
    // More room between the letters in small sizes, less in large ones.
    for (let i = 0; i < g.count; i++) g.xs[i] += extra / 2
    const own = { ...g, kind: 1, parts: [], advance: g.advance + extra, hooks: [] }
    // The weight that stems still lack comes out of the room between them.
    const room = 6 + s.stem.lower * 0.1 + Math.max(0, g.lack)
    return this.hooked(BESIDE.test(name) ? aside(own, room) : own, name, s)
  }
  /** Attachment points move with the edges of the letter. */
  hooked(g, name, s) {
    const old = this.old(name, s)
    if (old.kind !== 1 || !old.hooks.length) return g
    const a = extent(old),
      b = extent(g),
      n = g.count,
      xs = new Float64Array(n + old.hooks.length),
      ys = new Float64Array(n + old.hooks.length)
    xs.set(g.xs)
    ys.set(g.ys)
    old.hooks.forEach((_, i) => {
      const x = old.xs[old.count + i],
        y = old.ys[old.count + i]
      xs[n + i] = b[0] + ((x - a[0]) / Math.max(1, a[2] - a[0])) * (b[2] - b[0])
      ys[n + i] = y + (y > s.near.xh / 2 ? b[3] - a[3] : y < -40 ? b[1] - a[1] : 0)
    })
    return { ...g, xs, ys, hooks: old.hooks }
  }
  /** Drawn by the base in the weight and width of the mixture, at the height of its letters. */
  borrowed(g, name, s) {
    if (g.kind !== 1) return g
    const { near } = s
    if (this.small(name))
      for (let i = 0; i < g.ys.length; i++) {
        const y = g.ys[i]
        if (y < 0) g.ys[i] = (y / near.desc) * s.desc
        else if (y <= near.xh) g.ys[i] = (y / near.xh) * s.xh
        else g.ys[i] = s.xh + ((y - near.xh) / (near.asc - near.xh)) * (s.asc - s.xh)
      }
    else if (MIDDLE.test(name)) for (let i = 0; i < g.ys.length; i++) g.ys[i] += (s.xh - near.xh) / 2
    else if (name === 'fraction') for (let i = 0; i < g.ys.length; i++) g.ys[i] *= s.kin.fig / near.cap
    return g
  }
  /** The first letter inside an assembled one. */
  root(name) {
    const own = this.data.letters.has(name),
      letters = own ? null : lettersOf(name)
    if (letters) return this.root(letters[0])
    const g = own
      ? null
      : instance(
          this.m,
          this.id(name),
          this.m.regions.map(() => 0),
        )
    return g?.kind === 2 && !recipes.has(name) ? this.root(this.m.glyphs[g.parts[0].id]) : name
  }
  /**
   * An assembled letter. Accents follow the letter they sit on, letters side by side make room for each
   * other. `letters` puts one together that the base has drawn in one piece.
   */
  assembled(name, s, shares, letters) {
    const { m } = this,
      { near } = s,
      rise = s.xh - near.xh,
      g = letters ? this.attached(name, s, letters) : this.old(name, s),
      parts = g.parts.map((part) => m.glyphs[part.id]),
      grown = (part) => this.advance(this.id(part), s, shares) - this.old(part, s).advance,
      first = parts[0]
    if (parts.length === 1) {
      const gain = grown(first)
      g.advance += gain
      if (g.parts[0].matrix[0] < 0) g.xs[0] += gain
      if (STANDS.test(name)) g.ys[0] += rise
      else if (LEAVES.test(name)) g.ys[0] -= rise
      else if (/\.case$/.test(name) && MIDDLE.test(first)) g.ys[0] -= rise / 2
      else if (/\.numr$|^uni(207|00B)/.test(name)) g.ys[0] *= s.kin.fig / near.cap
      return g
    }
    const spaced = (part) => part !== 'ogonek' && this.old(part, s).advance > 1
    if (/^[Ll]dot/.test(name) || parts.slice(1).some(spaced)) {
      let shift = 0
      parts.forEach((part, i) => {
        g.xs[i] += shift
        if (spaced(part)) shift += grown(part)
      })
      // I and J keep white between them in black, narrow cuts.
      if (/^(IJ|ij)(\.|$)/.test(name)) {
        const [left, right] = parts.map((part) => this.whole(this.id(part), s, shares)),
          // The weight that their drawings still lack will take some of it.
          lack = parts.map((part) => this.glyph(this.id(this.root(part)), s, shares).lack ?? 0),
          room = 28 + Math.max(0, lack[0] + lack[1]) / 2,
          more = Math.max(0, room - clearance(left, right, g.xs[1] - g.xs[0]))
        g.xs[1] += more
        shift += more
      }
      g.advance += shift
      if (/^(semi)?colon/.test(name)) g.ys[1] += rise
      return g
    }
    g.advance += grown(first)
    const root = this.root(first),
      old = this.old(root, s),
      own = this.glyph(this.id(root), s, shares),
      [a, b] = [old, own].map(extent),
      small = this.small(root),
      middle = (box) => (box[0] + box[2]) / 2,
      heights = small ? [near.xh, s.xh] : [near.cap, s.cap]
    /** How far a stroke or an edge of the letter moved. */
    const edge = (y0, y1, right) => strokeAt(own, y1, right)[1] - strokeAt(old, y0, right)[1],
      stroke = ([y, right]) => {
        const [p, q] = [old, own].map((g, i) => strokeAt(g, heights[i] * y, right))
        return middle([q[0], 0, q[1]]) - middle([p[0], 0, p[1]])
      }
    /** How far the left end of a horn stands out of its letter. */
    const outside = (horn, x, y) => {
      const left = extent(horn)[0]
      let high = -Infinity
      for (let k = 0; k < horn.count; k++)
        if (horn.on[k] && horn.xs[k] < left + 2) high = Math.max(high, horn.ys[k])
      return Math.max(0, y + high - topAt(own, x + left + 1))
    }
    /** How far a mark that hangs from a stroke has to go so that its upper end stays inside of it. */
    const under = (mark, x, hook) => {
      const [from, to] = strokeAt(own, 8, !small)
      let [left, right] = [Infinity, -Infinity]
      for (let k = 0; k < mark.count; k++)
        if (mark.on[k] && mark.ys[k] > -1) {
          left = Math.min(left, x + mark.xs[k])
          right = Math.max(right, x + mark.xs[k])
        }
      // A cedilla hangs from the middle of a stem.
      return right - left > to - from || (!hook && to - from < s.kin.stem[small ? 0 : 1] * 1.3)
        ? (from + to - left - right) / 2
        : Math.max(0, from - left) + Math.min(0, to - right)
    }
    /** How far a dot beside a tail has to go so that white stays between them. */
    const beside = ([left, low, , high], x, y) => {
      const room = 24 + near.stem.lower * 0.06,
        tail = [0.1, 0.3, 0.5, 0.7, 0.9].map((k) => strokeAt(own, y + low + (high - low) * k, true)[1])
      return Math.max(0, Math.max(...tail) + room - x - left)
    }
    parts.forEach((mark, i) => {
      if (!i) return
      const box = extent(this.old(mark, s)),
        low = box[1] + g.ys[i],
        above = low > a[3] * 0.72 || low > near.xh * 0.86,
        off = middle(box) + g.xs[i] - middle(a),
        wide = Math.min(1.15, (b[2] - b[0]) / Math.max(1, a[2] - a[0])),
        // A stroke through the whole letter is as long as this letter needs it.
        made = recipes.has(mark) ? extent(this.glyph(this.id(mark), s, shares)) : box
      if (/^uni0338/.test(mark))
        g.ys[i] += (b[1] + b[3] - a[1] - a[3] + box[1] + box[3] - made[1] - made[3]) / 2
      else if (BAR.test(mark)) g.ys[i] += small ? (s.asc - near.asc + rise) / 2 : 0
      // The ear of a two-storey g stands higher than what is below its accent.
      else if (above) g.ys[i] += root === 'g.ss06' ? rise : b[3] - a[3]
      else if (mark === 'uni031B') g.ys[i] += small ? rise : 0
      // Under a letter that reaches lower than the one of the base.
      else if (BELOW.test(mark) && a[1] > near.desc / 3) g.ys[i] += Math.min(0, b[1] - a[1])
      if (/^(uni0328|ogonek)$/.test(mark)) g.xs[i] += edge(3, 3, true)
      else if (mark === 'uni031B') g.xs[i] += edge(low + 12, low + 12 + (small ? rise : 0), true)
      else if (STEMS[root] && (BAR.test(mark) || !/^[DLr]$/.test(root) || (root === 'r' && !above)))
        g.xs[i] += stroke(STEMS[root])
      else g.xs[i] += middle(b) - middle(a) + off * (wide - 1) + middle(box) - middle(made)
      if (BELOW.test(mark) && a[1] < near.desc / 3) g.xs[i] += beside(box, g.xs[i], g.ys[i])
      if (mark === 'uni031B') g.ys[i] -= outside(this.old(mark, s), g.xs[i], g.ys[i])
      if (HANGING.test(mark) && HANGERS.test(root))
        g.xs[i] += under(this.whole(this.id(mark), s), g.xs[i], mark !== 'uni0327')
    })
    return g
  }
  /** A letter with an accent, put together at the attachment points of the base. */
  attached(name, s, letters) {
    const [letter, mark] = letters.map((part) => this.old(part, s)),
      [a, b] = [letter, mark].map(extent)
    let x = (a[0] + a[2] - b[0] - b[2]) / 2
    letter.hooks.forEach((hook, i) => {
      const j = mark.hooks.findIndex((h) => h.mark && h.cls === hook.cls)
      if (j >= 0) x = letter.xs[letter.count + i] - mark.xs[mark.count + j]
    })
    return {
      kind: 2,
      count: 2,
      parts: letters.map((part) => ({ id: this.id(part), matrix: [1, 0, 0, 1] })),
      ends: [],
      on: [],
      hooks: [],
      xs: Float64Array.of(0, x),
      ys: Float64Array.of(0, 0),
      advance: letter.advance,
    }
  }
  /** Which row or column of the kerning a letter belongs to: its last letter to the left of another. */
  key(id, last) {
    const { keys } = this.data.kern,
      at = id * 2 + +last
    let key = this.keys.get(at)
    if (key === undefined) {
      const find = (name) => {
        if (/\.(tf|numr|dnom)/.test(name) || /^uni20[78]/.test(name)) return -1
        if (keys.has(name)) return keys.get(name)
        const letters = lettersOf(name)
        if (letters) return find(letters[last ? letters.length - 1 : 0])
        const g = instance(
          this.m,
          this.id(name),
          this.m.regions.map(() => 0),
        )
        if (g.kind === 2 && g.parts[0].matrix[0] > 0) {
          const parts = g.parts.filter(
            (part, i) =>
              !i ||
              instance(
                this.m,
                part.id,
                this.m.regions.map(() => 0),
              ).advance > 1,
          )
          return find(this.m.glyphs[parts[last ? parts.length - 1 : 0].id])
        }
        return keys.get(name.split('.')[0]) ?? -1
      }
      key = find(this.m.glyphs[id])
      this.keys.set(at, key)
    }
    return key
  }
  /** Kerning between all kinds of letters, in thousandths of the font size. */
  kerningGrid({ kin, en }) {
    const { keys, values } = this.data.kern,
      n = keys.size ** 2,
      signed = new Int8Array(values.buffer, values.byteOffset, values.length),
      out = new Float64Array(n),
      level = (kin.level[0] + kin.level[1]) / 2,
      [side, by] = level < 1 ? [1, 1 - level] : [2, level - 1],
      { length } = kin.shares
    kin.shares.forEach((share, i) => {
      if (!share) return
      const regular = i * n,
        other = (side * length + i) * n,
        k = (share * en) / kin.en
      for (let j = 0; j < n; j++) out[j] += k * (2 * signed[regular + j] + 4 * by * signed[other + j])
    })
    return out
  }
  /** Kerning between two glyphs of a mixture. */
  kerning(s) {
    const { size } = this.data.kern.keys
    return (a, b) => {
      const i = this.key(a, true),
        j = this.key(b, false)
      return i < 0 || j < 0 ? 0 : s.kern[i * size + j]
    }
  }
}
