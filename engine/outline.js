/**
 * Turns a design into outlines. Nothing here refers to point numbers in the
 * source font. Stroke ends and joins are found by their shape, so every
 * control reaches every letter, figure and symbol that has the feature.
 *
 * 1. Blend the masters and move points (heights, waistline, squareness).
 * 2. Merge overlapping strokes.
 * 3. Offset edges (contrast, grade), recut the stroke ends, add serifs.
 * 4. Finish the corners (ink traps, radii).
 */
import {
  at,
  heading,
  line,
  quad,
  measure,
  trim,
  pointAlong,
  fromPoints,
  area,
  bounds,
  reverse,
  polygon,
  unite,
  tidy,
  offset,
  cast,
  intersect,
  split,
} from './geometry.js'
import { scalars, instance, advanceOf } from './masters.js'
import { Alphabet } from './alphabet.js'
import { extent } from './derive.js'
import { controls, defaults, skeletons } from './design.js'
import { EDGE, STOP, smoothen } from './match.js'
import { squared } from './square.js'
import { open } from './tips.js'

const RAD = Math.PI / 180
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const mix = (a, b, t) => a + (b - a) * t
const bell = (t) => t * t * (3 - 2 * t)
const TURN = Math.cos(13 * RAD)
const SHALLOW = Math.sin(24 * RAD)

/** The height that stays where it is when the drawn italic of the base leans. */
const MIDDLE = 268

/**
 * Letters whose curved ends open and close. Most of them have no other free ends. Where they do, the
 * height tells them apart, from 0 at the bottom of the letter to 1 at its top, and the way they point:
 * up and on, both from -1 to 1.
 */
const OPENS = {
  ...Object.fromEntries(
    [...'CScse', 'six', 'nine', 'uni0186', 'schwa', 'cent'].map((name) => [name, () => true]),
  ),
  'a.ss05': (y) => y > 0.4,
  // The bar of G points back into the letter.
  G: (y, up, on) => y > 0.5 && up < 0.3 && on > 0,
  'G.ss07': (y, up, on) => y > 0.5 && up < 0.3 && on > 0,
  two: (y) => y > 0.3,
  // The upper end of 3 can be the end of a bar. Then its sides tell.
  three: (y) => y < 0.44,
  five: (y) => y < 0.5,
  Euro: (y, up) => y < 0.35 || y > 0.65 || Math.abs(up) > 0.5,
}
// Letters with a middle.
/** Small letters with a middle bar or spine. */
const STACKED = /^(a\.ss05|e|s|schwa|ae|oe|g\.ss06)$/
const WAIST = new Set([
  ...'ABEFGHKPRSXYesk',
  'two',
  'three',
  'four',
  'five',
  'six',
  'eight',
  'nine',
  'a.ss05',
  'G.ss07',
  'Euro',
  'sterling',
])
const BEAKS = new Set([...'EFLTZz', 'two'])
const NO_SERIF = new Set([
  ...'eCGSOQc',
  'Q.ss09',
  'zero',
  'three',
  'six',
  'nine',
  'five',
  'G.ss07',
  'l.ss04',
  'l.ss03',
  'I.ss02',
])
// Narrow letters that fill a fixed width with slabs, as code fonts do.
const FILLS = { dotlessi: 1, l: 1, I: 1, r: 0.8, uni0237: 0.9, one: 0.8 }
const DOTS =
  /^(period|colon|semicolon|exclam|question|exclamdown|questiondown|ellipsis|periodcentered|uni0307|uni0308|dotbelowcomb|uni0323|dieresis|dotaccent)/
/** Ligatures that end in an i keep its dot. */
const JOINED = /^(fi|f_f_i|t_i)(\.|$)/
/** Marks that are part of their letter: the horn and the strokes through it. */
const ATTACHED = /^uni03(1B|3[5-8])/
// Flat signs that would fade to a hairline while the letters around them stay dark.
const SIGNS =
  /^(hyphen|endash|emdash|underscore|minus|plus|equal|notequal|plusminus|multiply|divide|less|greater|lessequal|greaterequal|logicalnot|asciitilde|approxequal|asciicircum|arrow|asterisk)/
const LETTER = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
}

/** What a letter with settings of its own still takes from its family. */
const FAMILY = ['weight', 'width', 'optical', 'slant', ...skeletons]

export const stem = (name) => name.split('.')[0]
/** The drawings of a letter that have points moved by hand. */
export const reshaped = (points, name) =>
  Object.keys(points ?? {}).filter((k) => k === name || k.startsWith(name + '..'))
/** Family values with the edits for one letter added. */
export function settingsFor(design, name) {
  const own = design.glyphs?.[stem(name)]
  if (!own) return design
  const p = { ...design }
  for (const k in own)
    p[k] = controls[k] ? clamp(design[k] + own[k], controls[k].min, controls[k].max) : own[k]
  return p
}

export class Studio {
  constructor(masters) {
    this.m = masters
    this.kinds = new Map()
    const chars = new Map()
    for (const [cp, id] of Object.entries(masters.cmap))
      if (!chars.has(id)) chars.set(id, String.fromCodePoint(+cp))
    masters.glyphs.forEach((name, id) => {
      // A ligature belongs to the kind of its letters.
      const root = stem(name).split('_')[0]
      const ch = chars.get(id) ?? chars.get(masters.ids.get(root)) ?? ''
      this.kinds.set(
        name,
        root === 'dotlessi' || root === 'uni0237' || /\p{Ll}/u.test(ch)
          ? 'lower'
          : /\p{Lu}/u.test(ch)
            ? 'upper'
            : LETTER[root] || /\p{Nd}/u.test(ch)
              ? 'figure'
              : 'other',
      )
    })
    this.spaces = new Map()
    this.drawn = new Map()
    this.shapes = new Map()
    this.clear = new Set()
    this.alphabet = masters.skeletons && new Alphabet(this)
  }
  /** A second place to draw at, so letters of one weight don't push out the ones of another. */
  desk() {
    return Object.create(this, { drawn: { value: new Map() } })
  }
  /** What a design draws from: the mixture of the family and that of one letter. Null is the base. */
  shares(design, p = design) {
    const { alphabet } = this
    if (!alphabet) return [null, null]
    const family = alphabet.mixture(design),
      own = p === design ? family : alphabet.mixture(p)
    return family || own ? [family ?? alphabet.base, own ?? alphabet.base] : [null, null]
  }
  /** What the letters of a design are before it changes them, and how far they still have to lean. */
  source(design) {
    const [family] = this.shares(design),
      // Only the base has a drawn italic. Mixtures lean, and their strokes are corrected afterwards.
      ital = family ? 0 : clamp(design.slant, 0, 12) / 12,
      lean = Math.tan((design.slant - ital * 12) * RAD)
    return { s: this.space(design.weight, design.width, design.optical, ital, family), lean, family }
  }
  /** How much of each drawing of the base goes into an upright cut. */
  scale(weight, width, optical, ital = 0) {
    return scalars(this.m, { wght: weight, wdth: width, opsz: optical, ital })
  }
  /** A letter as it was drawn, before the design changes it. */
  glyph(id, s, shares) {
    return s.kin ? this.alphabet.glyph(id, s, shares) : instance(this.m, id, s.w)
  }
  advance(id, s, shares) {
    return s.kin ? this.alphabet.advance(id, s, shares) : advanceOf(this.m, id, s.w)
  }
  /**
   * Blend weights and the measurements every operation scales with. With `shares`, the letters come
   * from a mixture of typefaces.
   */
  space(weight, width, optical, ital, shares = null) {
    const key = [weight, width, optical, ital, shares].join()
    let s = this.spaces.get(key)
    if (s) return s
    s = shares
      ? this.alphabet.space(weight, width, optical, shares)
      : this.measured(width, this.scale(weight, width, optical, ital), ital)
    if (this.spaces.size > 160) this.spaces.delete(this.spaces.keys().next().value)
    this.spaces.set(key, s)
    return s
  }
  measured(width, w, ital) {
    const { m } = this
    const shape = (n) => {
      const g = instance(m, m.ids.get(n), w)
      return fromPoints(g.xs, g.ys, g.on, g.ends)
    }
    const box = (n) => bounds(shape(n))
    const thin = (n) => {
      const c = shape(n),
        b = bounds(c),
        x = (b[0] + b[2]) / 2
      const edge = cast(c, x, b[1] - 5, 0, 1, 2000)
      return cast(c, x, b[1] - 5, 0, 1, 2000, edge + 3) - edge
    }
    // The left and right walls lean in the italic, so measure across the middle.
    const wall = (n) => {
      const c = shape(n),
        y = 250
      const a = cast(c, -400, y, 1, 0, 3000)
      return cast(c, -400 + a + 1, y, 1, 0, 3000, 2) + 1
    }
    return {
      w,
      ital,
      width,
      stem: { lower: wall('dotlessi'), upper: wall('I') },
      hair: { lower: thinStroke(thin, 'o'), upper: thinStroke(thin, 'O') },
      xh: box('x')[3],
      cap: box('H')[3],
      asc: box('l')[3],
      desc: box('p')[1],
      figure: advanceOf(m, m.ids.get('zero'), w),
      en: advanceOf(m, m.ids.get('n'), w),
    }
  }
  /** A finished outline. Results are kept until a relevant setting changes. */
  draw(name, design) {
    const p = settingsFor(design, name),
      points = design.points ?? {}
    // A letter with settings of its own still has the height and weight of its family, and all tails
    // end where the longest one can.
    const key =
      signature(p) +
      (p === design ? '' : FAMILY.map((k) => design[k])) +
      (p.descender < 0 && design.features?.includes('ss06') ? 'g' : '') +
      reshaped(points, name).map((k) => k + JSON.stringify(points[k]))
    const old = this.drawn.get(name)
    // An assembled letter also depends on edits to the letters inside it.
    if (
      old?.key === key &&
      (!old.glyph.base || this.draw(old.glyph.base.name, design) === old.glyph.base)
    )
      return old.glyph
    let glyph = this.build(name, p, design)
    // Once an end grows into the letter, e and 6 close and look like others. Then this letter gets less.
    const ways =
      glyph.intact === false
        ? [
            ...(this.shares(design, p)[0] ? LEANER : p.mono ? [...CLEARER, ...LEANER] : CLEARER),
            ...(p.grade ? EVENER : []),
            ...(p.squareness ? ROUNDER : []),
            ...GENTLER,
            ...(p.serif ? LIGHTER : []),
            ...THINNER,
            ...PLAIN,
          ]
        : []
    for (const [settings, by] of ways) {
      const less = settings.map((k) => [k, k === 'aperture' && p[k] > 0 ? p[k] : (p[k] ?? 1) * by])
      const next = this.build(name, { ...p, ...Object.fromEntries(less) }, design)
      if (!next.intact) continue
      glyph = next
      break
    }
    this.drawn.set(name, { key, glyph })
    return glyph
  }
  /** Strokes and counters of a letter as it was drawn. They are the same in every weight. */
  whole(name, form, family, own) {
    const key = (form === undefined ? name : name + '..' + form) + (family ? '+' : '')
    if (!this.shapes.has(key)) {
      const s = this.space(500, 100, 50, 0, family)
      let g = this.glyph(this.m.ids.get(name), s, own)
      if (g.kind === 2) g = this.glyph(g.parts[0].id, s, own)
      const raw = fromPoints(g.xs, g.ys, g.on, g.ends),
        ink = unite(raw) ?? raw,
        sum = (list) => list.reduce((all, c) => all + area(c), 0)
      this.shapes.set(key, pieces(ink, family ? SLIT : 200))
      if (Math.abs(sum(ink) - sum(raw)) < 50) this.clear.add(key)
    }
    return this.shapes.get(key)
  }
  /** Whether no stroke of a letter lies on another one as it was drawn. */
  apart(name, form, family, own) {
    this.whole(name, form, family, own)
    return this.clear.has((form === undefined ? name : name + '..' + form) + (family ? '+' : ''))
  }
  /** `slim` takes room for slabs out of a letter with a fixed width. */
  build(name, p, design, slim = 0) {
    if (p.thin) p = { ...p, grade: p.grade - p.thin, thin: 0 }
    const { m } = this,
      id = m.ids.get(name)
    // An assembled letter follows the skeleton of the letter inside it.
    const inner = this.alphabet?.root(name) ?? name,
      kind = this.kinds.get(name),
      [family, own] = this.shares(design, inner === name ? p : settingsFor(design, inner))
    // Only the base has a drawn italic. Mixtures lean, and their strokes are corrected afterwards.
    const ital = family ? 0 : clamp(p.slant, 0, 12) / 12,
      lean = Math.tan((p.slant - ital * 12) * RAD)
    const cut = (width) => this.space(p.weight, width, p.optical, ital, family)
    let s = cut(p.width)
    // Fit the letter to one fixed width by moving through the drawn widths first.
    let squeeze = 1
    // The source lets tabular figures drift apart between its drawn sizes.
    const table = /\.tf/.test(name) ? this.advance(m.ids.get('two.tf'), s) : 0
    const natural = this.advance(id, s, own)
    const goal =
      natural > 60 && p.mono ? mix(table || natural, monoWidth(s), p.mono / 100) : table || natural
    const target = goal - slim
    if (natural > 60 && p.mono && target !== natural) {
      let lo = 75,
        hi = 125
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2
        if (this.advance(id, cut(mid), own) < target) lo = mid
        else hi = mid
      }
      s = cut(Math.round((lo + hi) / 2))
      squeeze = target / this.advance(id, s, own)
    }
    // A mixture has lighter and darker drawings of its letters. Only the base has to move edges for them.
    const pen =
      family && p.grade && this.alphabet.penned(name)
        ? this.alphabet.graded(s, lighter(p, s.stem.lower), lighter(p, s.stem.upper))
        : null
    let g = this.glyph(id, pen ?? s, own)
    // A rotated copy, such as 9 from 6, gets its own points and edits.
    if (g.kind === 2 && g.parts.length === 1 && g.parts[0].matrix[0] < 0 && g.parts[0].matrix[3] < 0) {
      const from = g.parts[0].id,
        part = this.glyph(from, pen ?? s, own)
      if (part.kind === 1) {
        const [x, y] = [g.xs[0], g.ys[0]]
        g = {
          ...part,
          advance: g.advance,
          xs: part.xs.map((v) => x - v),
          ys: part.ys.map((v) => y - v),
          hooks: [],
        }
      }
    }
    if (g.kind === 2)
      return this.compose(name, p, design, pen ? this.glyph(id, s, own) : g, s, goal, lean, own)
    const grade = pen ? 0 : p.grade
    const upright = kind === 'lower' ? 'lower' : 'upper'
    const T = s.stem[upright],
      H = s.hair[upright]

    // Heights. One map for outline points and accent anchors alike.
    const top = kind === 'lower' ? s.xh : s.cap
    const rise = kind === 'lower' ? p.xHeight : kind === 'other' ? 0 : p.capHeight
    const stretch = (top + rise) / top
    const n = g.count,
      xs = g.xs,
      ys = g.ys
    if (g.made) open(g.made.form, g.made.tips, g, (Math.max(p.corner, p.roundness) / 100) * T * 0.5)
    // Only what stands out above or hangs below the small letters gets longer or shorter.
    const small = kind === 'lower',
      reach = this.reach(p, design),
      tail = small && (p.descender || family) ? tailOf(g, name, s, H) : null,
      crown = small && (rise || p.ascender) ? crownOf(g, name, s, H) : null,
      deep = tail ? Math.max(reach.down, tail.least) : 0,
      tall = crown ? Math.max(reach.up, rise + crown.least) : 0
    const mapY = (y, i) => {
      if (y < 0) return y
      const low = y <= top || !small ? y * stretch : y + rise
      return crown ? mix(low, y + tall, crown.shares[i]) : low
    }
    const tallness = top + rise,
      calm = H * 1.15,
      low = tallness * 0.4,
      high = tallness * 0.6
    // The white above and below the waist never gives more than half, or s and e would close.
    const slack = (low - calm) / 2
    const waist = WAIST.has(name) ? clamp(p.waist * (kind === 'lower' ? 0.55 : 0.8), -slack, slack) : 0
    const bar = waist && /^four/.test(name) ? crossbar(g, stretch, H) : null
    const mapWaist = (y) => {
      if (bar) {
        // The bar of 4 hangs low. It moves in one piece, and what is above and below stays straight.
        const [from, to] = bar,
          by = clamp(waist, -from / 2, (tallness - to) / 2)
        return y + by * clamp(y < from ? y / from : (tallness - y) / (tallness - to), 0, 1)
      }
      if (!waist || y <= calm || y >= tallness - calm) return y
      const near = y < low ? (y - calm) / (low - calm) : (tallness - calm - y) / (low - calm)
      return y + waist * (y < low || y > high ? bell(near) : 1)
    }
    const cx = g.advance / 2
    const fills = FILLS[name] ?? 0
    const wide = squeeze > 1.1 ? 1 + (squeeze - 1.1) * (fills ? 0.06 : 0.25) : squeeze
    const pad = natural > 0 ? p.spacing / 2 + (goal - g.advance * wide) / 2 : 0
    // A drawn italic turns around the middle of its small letters. Mixtures do the same.
    const turn = family ? MIDDLE : 0,
      shear = (x, y) => x + (y - turn) * lean
    const mapX = (x) => (natural > 0 ? cx * wide + (x - cx) * wide + pad : x)

    if (name === 'A' && waist) (g.flags ? slideBar : liftBar)(g, waist * 0.8, s.cap)
    // The tail of y goes on in the direction of its long stroke, also when that gets steeper.
    const run = tail?.run ? tail.run - Math.tan(ital * 12 * RAD) : 0,
      steep = family ? stretch : 1
    const settled = waist && g.flags && name !== 'A' ? settle(g, mapY, mapWaist, tallness) : null
    for (let i = 0; i < xs.length; i++) {
      const y0 = ys[i],
        y =
          (name === 'A' ? mapY(y0) : (settled?.[i] ?? mapWaist(mapY(y0, i)))) -
          (deep ? deep * tail.shares[i] : 0),
        along = y0 < 0 ? run * (y / steep - y0) : 0
      ys[i] = y
      xs[i] = shear(mapX(xs[i] + along) + (ital ? (y - y0) * Math.tan(ital * 12 * RAD) : 0), y)
    }
    // Joins stay thick enough for everything that thins them later.
    if (p.squareness)
      (g.flags ? squared : square)(
        g,
        p.squareness,
        Math.min(12, H * 0.5) + Math.max(0, -2 * lighter({ grade }, T)),
        lean,
      )
    if (g.flags && (settled || p.squareness))
      g.ends.forEach((end, i) => smoothen(xs, ys, g.flags, i ? g.ends[i - 1] + 1 : 0, end + 1))
    if (name === 'zero.tf.ss08' && p.squareness > 20)
      tiltBar(g, clamp((p.squareness - 20) / 25, 0, 1) * 20 * RAD)
    if (p.dots !== 100 && (DOTS.test(name) || JOINED.test(name)))
      scaleDots(g, p.dots / 100, wide, {
        // Next to a stroke, only what is small enough is a dot. In a ligature, only what stands above it.
        most: /^(semicolon|exclam|question)/.test(name) ? T * 2 + 30 : 1e4,
        floor: JOINED.test(name) ? top + rise + 5 : -Infinity,
        xh: small ? top + rise : s.xh,
      })
    // Points moved by hand belong to one form of a letter.
    const places = g.form === undefined ? name : name + '..' + g.form,
      moves = design.points?.[places]
    if (moves)
      for (const [i, [dx, dy]] of Object.entries(moves))
        if (+i < n) {
          xs[i] += dx
          ys[i] += dy
        }
    const hooks = g.hooks.map((h, i) => ({ ...h, x: xs[n + i], y: ys[n + i] }))
    const points = { xs: xs.slice(0, n), ys: ys.slice(0, n), on: g.on, ends: g.ends }
    let advance = natural > 0 ? goal + p.spacing : g.advance
    const glyph = {
      name,
      kind,
      advance,
      points,
      hooks,
      caps: [],
      joins: [],
      counters: [],
      places,
      metrics: {
        stem: T,
        hair: H,
        xh: s.xh + p.xHeight,
        cap: s.cap + p.capHeight,
        asc: s.asc + reach.up,
        desc: s.desc - reach.down,
      },
      top: { from: top, to: top + rise },
      contours: [],
    }
    if (!n) return glyph
    let raw = fromPoints(xs, ys, g.on, g.ends)
    if (family) raw = tidy(raw.map((contour) => contour.map(unbent))).map((contour) => level(contour, T))
    const clears = (family || p.clear) && (kind !== 'other' || READ.test(name)) && !/caron/.test(name)
    if (clears && this.apart(name, g.form, family, own))
      raw = freeEnds(raw, { T, name, top: top + rise, box: bounds(raw), places: true })
    let ink = tidy(unite(raw) ?? raw)

    // Even out strokes after scaling, then apply contrast and grade.
    const slope = Math.tan(p.slant * RAD)
    let evenY = kind === 'other' ? 0 : -(H * (stretch - 1)) / 2
    if (rise < 0 && STACKED.test(name)) {
      // Three bars above each other. In a low, heavy letter they get thinner before the white is gone.
      const white = (top - 3 * H) / 2,
        left = (top + rise - 3 * H) / 2
      evenY -= Math.max(0, white * 0.72 - left) / 3
    }
    let evenX =
      natural > 0
        ? ((T * Math.max(0, 1 - wide) + (g.lack ?? 0)) * (p.refill ?? 1) + T * Math.min(0, 1 - wide)) / 2
        : 0
    if (natural > 0 && wide < 1) {
      // Three or four heavy strokes in a fixed width. They get thinner before the white between them goes.
      const [stroke, white, counter] = across(ink),
        // The ring of @ comes closest to its letter in a few places only.
        part = name === 'at' ? 0.6 : 0.35,
        room =
          Math.min((white - stroke * part) / (2 + 2 * part), (counter - stroke * 0.25) / 2.5) -
          Math.max(0, pen ? 0 : lighter({ grade }, T)),
        thin = Math.max(Math.min(evenX, room), Math.min(evenX, (-T * (1 - wide)) / 2))
      evenY -= (evenX - thin) * 0.3
      evenX = thin
    }
    const dots = JOINED.test(name)
        ? ink.filter((c) => compact(c, T) && bounds([c])[1] > top + rise)
        : [],
      drawn = ink.filter((c) => !dots.includes(c))
    ink = this.weigh(drawn, pen ? { ...p, grade } : p, {
      T,
      H,
      evenX,
      evenY,
      kind,
      slope,
      name,
      top: top + rise,
      mixed: !!family,
      lean,
    })
    if (dots.length) {
      // The dot of a ligature does what the one of i does: it gets darker or lighter, and nothing else.
      const by = lighter({ grade }, s.stem.upper),
        y = (top + rise) * 0.4,
        shift = lastStem(ink, y) - lastStem(drawn, y)
      for (const c of dots) {
        const dot = offset(family && lean && isRound(c, dots, T) ? upended(c, lean) : c, (nx, ny) => [
          nx * by,
          ny * by,
        ])
        slide([dot], shift)
        ink.push(dot)
      }
    }

    const strokes = ink.map((contour) =>
      family ? gather(toRuns(level(contour, T)), T) : toRuns(contour),
    )
    const ctx = {
      name,
      kind,
      p,
      T,
      H,
      ink,
      slope,
      box: bounds(ink),
      glyph,
      s,
      top: top + rise,
      mixed: !!family,
      // The upright end of a black G is no curve, and only looks like one.
      places: !!family || /^G(\.|$)/.test(name),
      roots: [],
    }
    if (p.terminal || p.aperture || p.stemCut || p.roundness) recutEnds(strokes, ctx)
    if (clears) clearEnds(strokes, ctx)
    if (p.flare) flareEnds(strokes, ctx)
    let grown = strokes
    ctx.fill = p.mono && natural > 0 && fills ? (p.mono / 100) * fills * goal : 0
    if (p.serif || ctx.fill) {
      // Free space is measured on the ends as they are now.
      if (p.flare) ctx.ink = strokes.map((c) => c.runs.flat())
      grown = addSerifs(strokes, ctx)
    }
    let shape = grown.map((c) => c.runs.flat())
    if (p.stencil || p.serif || ctx.fill || p.aperture || p.terminal || p.flare) {
      shape = tidy(unite(shape) ?? shape)
      if (p.stencil) shape = tidy(bridges(shape, ctx))
    }
    ctx.ink = shape
    let done = finishCorners(shape, ctx)
    done = tidy(unite(done) ?? done)
    done = done.filter((c) => Math.abs(area(c)) > (family ? 120 : 30))
    // The strokes of a ligature may meet in one weight and stand apart in another. Its counters count.
    const parts = name.includes('_') ? 100 : 1,
      count = (n) => Math.floor(n / parts),
      free = p.stencil || (kind === 'other' && !READ.test(name))
    glyph.intact =
      free || count(pieces(done, family ? SLIT : 200)) === count(this.whole(name, g.form, family, own))
    // White that is left over where two strokes run into each other is no counter.
    if (glyph.intact && !free) done = done.filter((c) => area(c) < 0 || area(c) >= (family ? SLIT : 200))
    if (p.mono && !slim && natural > 60 && (p.serif || p.flare > 0) && done.length) {
      // Slabs and flares have to fit into the fixed width, or they run into the next letter.
      const [l1, , r1] = bounds(done),
        over = r1 - l1 - Math.max(ctx.box[2] - ctx.box[0], goal - 24)
      if (over > 2) return this.build(name, p, design, (over * p.mono) / 100)
    }
    if (p.serif && !table) {
      const [l0, , r0] = ctx.box,
        [l1, , r1] = bounds(done)
      const left = Math.max(0, l0 - l1) * 0.86,
        right = Math.max(0, r1 - r0) * 0.86
      if (natural > 0 && !p.mono) {
        slide(done, left)
        for (const h of hooks) h.x += left
        for (const c of [...glyph.caps, ...glyph.joins]) c.x += left
        for (let i = 0; i < n; i++) points.xs[i] += left
        glyph.advance += left + right
        glyph.shift = left
      }
    }
    const l = p.left ?? 0,
      r = p.right ?? 0
    if (l || r) {
      slide(done, l)
      for (const h of hooks) h.x += l
      for (const c of [...glyph.caps, ...glyph.joins]) c.x += l
      for (let i = 0; i < n; i++) points.xs[i] += l
      glyph.advance = Math.max(0, glyph.advance + l + r)
      glyph.shift = (glyph.shift ?? 0) + l
    }
    glyph.contours = done
    glyph.mapX = (x, y) => shear(mapX(x), y) + (glyph.shift ?? 0)
    for (const c of done)
      if (area(c) > 0) {
        const b = bounds([c])
        glyph.counters.push({
          x: (b[0] + b[2]) / 2,
          y: (b[1] + b[3]) / 2,
          w: b[2] - b[0],
          h: b[3] - b[1],
        })
      }
    return glyph
  }
  /** Accented and assembled letters keep referring to the edited parts. */
  compose(name, p, design, g, s, goal, lean, own) {
    const { m } = this
    const source = g.parts.map((part) => this.glyph(part.id, s))
    const parts = g.parts.map((part, i) => ({
      name: m.glyphs[part.id],
      matrix: part.matrix,
      x: g.xs[i],
      y: g.ys[i],
    }))
    const base = parts[0],
      drawn = this.draw(base.name, design)
    const natural = g.advance
    let advance = natural
    const turned = base.matrix[0] < 0 || base.matrix[3] < 0,
      turn = s.kin ? MIDDLE : 0
    // The ogonek of E is the sign by itself, which has a width.
    const marks = parts.slice(1).every((part, i) => part.name === 'ogonek' || source[i + 1].advance <= 1)
    // Sides of the letter that already carry an accent. More accents go to the free side.
    const taken = new Set(parts.slice(1).map((part, i) => extent(source[i + 1])[1] + part.y > 0))
    if (natural > 0 && !turned && marks) {
      // The source spaces ö, š or Ú wider than the plain letters. Only strokes at the side need that.
      const extra = /^(Eth|[Ll]slash|uhorn)/.test(name) ? natural - source[0].advance : 0
      advance = drawn.advance + extra * (1 - p.mono / 100)
      let flat = extent(source[0]),
        { contours } = drawn
      if (s.kin) {
        // An accent sits on the letter itself, whatever that letter carries already.
        let letter = drawn
        while (letter.base) letter = letter.base
        flat = extent(this.glyph(m.ids.get(letter.name), s, own))
        contours = letter.contours
      }
      // Measured as if the letter stood upright, because leaning makes the space it takes wider.
      if (lean) contours = contours.map((c) => upended(c, lean, turn))
      const now = contours.length ? bounds(contours) : flat
      const middle = (flat[0] + flat[2]) / 2
      for (let i = 1; i < parts.length; i++) {
        const mark = extent(source[i]),
          low = mark[1] + parts[i].y,
          center = (mark[0] + mark[2]) / 2 + parts[i].x
        const above = low > flat[3] * 0.72 || low > (s.near ?? s).xh * 0.86
        let lift = above
          ? this.lift(base.name, design, s, flat[3], parts[i].name, (mark[1] + mark[3]) / 2 + parts[i].y)
          : 0
        if (above && p.dots > 100 && DOTS.test(parts[i].name)) {
          // At least half of the white between a dot and its letter stays.
          const low = bounds(this.draw(parts[i].name, design).contours)[1] + parts[i].y + lift
          lift += Math.max(0, (mark[1] + parts[i].y - flat[3]) / 2 - (low - now[3]))
        }
        const factor = (now[2] - now[0]) / Math.max(1, flat[2] - flat[0])
        const target = (now[0] + now[2]) / 2 + (center - middle) * Math.min(1.15, factor)
        // The accent leans on its own. What it still needs is the way it was raised.
        parts[i].x += target - center + lean * parts[i].y + lift * Math.tan(p.slant * RAD)
        parts[i].y += lift
        if (above && !ATTACHED.test(parts[i].name)) {
          // It never touches what stands up below it, such as the ear of g or a horn.
          const [letter, sign] = [base, parts[i]].map((part) => this.flatten(part.name, design)),
            more = tight(letter, place(sign, { matrix: [1, 0, 0, 1], ...parts[i] }), 16)
          parts[i].x += more * Math.tan(p.slant * RAD)
          parts[i].y += more
        }
      }
      // An apostrophe is a raised comma, and leans along.
      base.x += lean * base.y
    } else {
      // A drawn italic knows where its parts stand. Beyond it, a raised part leans along.
      for (const part of parts) part.x += lean * (part.y - (part.matrix[0] < 0 ? 2 * turn : 0))
      if (natural > 0 && p.mono) return this.pack(name, p, design, g, s, goal, parts)
      if (natural > 0) {
        // Fractions, turned quotes and similar assemblies keep their layout.
        const room = goal + p.spacing - natural
        advance = natural + room
        for (const part of parts) part.x += turned ? room / 2 + p.spacing / 2 : room / 2 - p.spacing / 2
      }
    }
    return {
      name,
      kind: this.kinds.get(name),
      advance: Math.max(0, advance),
      parts,
      base: drawn,
      contours: [],
      hooks: marks ? drawn.hooks.filter((h) => !h.mark && !taken.has(h.y > 0)) : [],
      caps: [],
      joins: [],
      counters: [],
      points: null,
      metrics: drawn.metrics,
    }
  }
  /** Fractions and quotes in a fixed width: draw the parts as usual, then fit the whole. */
  pack(name, p, design, g, s, goal, parts) {
    const free = { ...design, ...p, mono: 0, spacing: 0, width: s.width, glyphs: {} }
    const expand = (list, depth) =>
      list.flatMap((part) => {
        const drawn = this.build(part.name, free, design)
        return place(drawn.parts && depth < 4 ? expand(drawn.parts, depth + 1) : drawn.contours, part)
      })
    const contours = expand(parts, 0)
    if (contours.length) {
      const b = bounds(contours),
        k = Math.min(1, (goal * 0.96) / Math.max(1, b[2] - b[0])),
        dx = goal / 2 - (k * (b[0] + b[2])) / 2
      for (const c of contours)
        for (const q of c) {
          q.x0 = q.x0 * k + dx
          q.x1 = q.x1 * k + dx
          q.x2 = q.x2 * k + dx
        }
      slide(contours, p.spacing / 2)
    }
    return {
      name,
      kind: this.kinds.get(name),
      advance: goal + p.spacing,
      points: null,
      hooks: [],
      caps: [],
      joins: [],
      counters: [],
      contours,
      metrics: {
        stem: s.stem.upper,
        hair: s.hair.upper,
        xh: s.xh,
        cap: s.cap,
        asc: s.asc,
        desc: s.desc,
      },
    }
  }
  /**
   * How far the tops and the tails of the small letters move. All of them share one line, and it stops
   * where f, g or y would lose the white inside.
   */
  reach(p, design) {
    const { s, family } = this.source(design),
      up = Math.max(p.ascender, p.xHeight - Math.max(0, s.asc - s.xh - s.hair.lower) * GIVES)
    if (p.descender >= 0) return { up, down: p.descender }
    s.tails ??= new Map()
    const least = (name) => {
      if (!s.tails.has(name))
        s.tails.set(
          name,
          tailOf(this.glyph(this.m.ids.get(name), s, family), name, s, s.hair.lower)?.least ?? -Infinity,
        )
      return s.tails.get(name)
    }
    const own = design.features?.includes('ss06') ? least('g.ss06') : -Infinity
    return { up, down: Math.max(p.descender, least('g'), least('y'), own) }
  }
  /** How far a mark above a letter moves with it. `y` is where the middle of the mark was drawn. */
  lift(name, design, s, topEdge, mark, y) {
    const kind = this.kinds.get(name),
      p = settingsFor(design, name)
    if (kind === 'upper' || kind === 'figure') return p.capHeight
    if (kind !== 'lower') return 0
    if (topEdge <= s.xh + 60 || name === 'g.ss06') return p.xHeight
    const { up } = this.reach(p, design)
    // The bar of ħ and đ keeps its place between the two heights.
    return /^uni0335/.test(mark) ? mix(p.xHeight, up, clamp((y - s.xh) / (s.asc - s.xh), 0, 1)) : up
  }
  /** Outline with every component resolved. */
  flatten(name, design, depth = 0) {
    const g = this.draw(name, design)
    if (!g.parts) return g.contours
    return g.parts.flatMap((part) =>
      place(depth > 4 ? [] : this.flatten(part.name, design, depth + 1), part),
    )
  }
  weigh(ink, p, { T, H, evenX, evenY, kind, slope, name, top, mixed, lean }) {
    const mark = kind === 'other' && /comb|^uni03|^period|^colon|^semicolon|^ellipsis/.test(name)
    const c = mark ? 0 : (p.contrast / 100) * (p.contrast > 0 && SIGNS.test(name) ? 0.55 : 1)
    const grade = lighter(p, T)
    // Thin strokes stop at a printable hairline. Reverse contrast borrows from the counters.
    const a = (p.contrast ? p.stress : 0) * RAD,
      ux = -Math.sin(a),
      uy = Math.cos(a)
    const least = mixed ? sparest : slimmest,
      thinnest = c > 0 ? least(ink, ux, uy, H) : H,
      hairline = Math.max(9, H * 0.18)
    // Heavy bars leave some white between them, or the openings of e, s and g would close.
    const room = c < 0 && (name in OPENS || name === 'g') ? least(ink, ux, uy, H * 2.4, true) : H
    // One thin join does not keep the whole letter of a mixture dark.
    const give = mixed
      ? Math.min(Math.max(thinnest, H * 0.65) - hairline, thinnest - 8)
      : thinnest - hairline
    const slim = c > 0 ? -c * Math.max(0, give) * 0.5 : -c * Math.min(H * 0.36, 34, room * 0.36)
    const relief = c < 0 ? c * T * 0.17 : 0,
      // A light grade takes from every stroke, but the thinnest ones still print.
      print = hairline * 0.9
    let ex = grade + relief,
      ey = grade + slim
    if (c > 0) ey = Math.max(ey, -Math.max(0, thinnest - (mixed ? 8 : print)) / 2)
    const leans = mixed && Math.abs(lean) > 1e-3
    // A round dot stays round, whichever way the stroke below it leans.
    if (leans) ink = ink.map((contour) => (isRound(contour, ink, T) ? upended(contour, lean) : contour))
    if (!ex && !ey && Math.abs(evenX) < 0.2 && Math.abs(evenY) < 0.2 && !leans) return ink
    const flat = Math.atan(slope)
    const nx0 = Math.cos(flat),
      ny0 = -Math.sin(flat)
    // With thin bars, the diagonal of z is what keeps it as dark as the letters around it.
    const zed = c > 0 && /^z(\.|$)/i.test(name)
    // Leaning a drawing thickens the strokes that lean with it and thins the others. A drawn italic does not.
    const upright = 1 / Math.hypot(1, lean)
    const steady = (nx, ny) => {
      const long = Math.hypot(nx, ny) || 1,
        x = nx / long,
        y = ny / long + lean * x,
        now = Math.hypot(x, y) || 1,
        stem = (x / now) ** 2
      return ((T * stem + H * (1 - stem)) * (1 - (1 - upright) * stem - now)) / 2
    }
    const grow = (nx, ny, x, y) => {
      const across = nx * ux + ny * uy,
        v = across * (zed && Math.abs(across) < 0.94 ? grade : ey),
        h = (nx * uy - ny * ux) * ex,
        side = (nx * nx0 + ny * ny0) * evenX,
        by = leans ? steady(nx, ny) : 0,
        // What hangs below the bowl was not made lower or taller, so the upper edge of a tail stays.
        still =
          evenY && y < H * 0.35 && ny > 0.5
            ? 2 * clamp((ny - 0.5) / 0.3, 0, 1) * clamp((H * 0.35 - y) / (H * 0.15), 0, 1)
            : 0
      return [
        v * ux + h * uy + side * nx0 + by * nx,
        v * uy - h * ux + side * ny0 + (evenY * (1 - still) + by) * ny,
      ]
    }
    // Several settings can thin the same stroke. Then each one gives a part back.
    if (2 * (Math.abs(ex) + Math.abs(ey) + Math.abs(evenX) + Math.abs(evenY)) > H * 0.4 - print) {
      const share = bearable(ink, grow, H, print)
      if (share < 1) [ex, ey, evenX, evenY] = [ex, ey, evenX, evenY].map((v) => v * share)
    }
    const before = bounds(ink)
    const even = (nx, ny) => [(grade + evenX) * nx, (grade + evenY) * ny]
    // Dots and accents are told apart by their upright shape, so none of them changes at some slant.
    const dot = (contour) => contour.length < 14 && compact(leans ? upended(contour, lean) : contour, T)
    let out = ink.map((contour) => offset(contour, dot(contour) ? even : grow, mixed))
    out = tidy(unite(out) ?? out)
    if (!out.length) return ink
    // One side of a V gets thicker and the other one thinner. It still stands in the middle of its room.
    if (leans) slide(out, -drift(ink, out, lean))
    // Return the outer edges to the guide lines and side bearings.
    const y0 = 0,
      y1 = Math.min(before[3], top)
    const spread = Math.max(1, y1 - y0),
      spanX = Math.max(1, before[2] - before[0])
    // A letter that is a single stem has no white inside to change. It grows outwards, as its dot does.
    const keep = clamp((spanX / T - 1.25) / 0.9, 0, 1)
    const dy = ey + evenY,
      dx = ex * keep + evenX * (mixed ? keep : 1)
    const flatten = before[3] - before[1] < H * 2.4
    const fix = (x, y) => {
      const ty = clamp((y - y0 + dy) / (spread + 2 * dy), 0, 1),
        tx = clamp((x - y * slope - before[0] + before[1] * slope) / spanX, 0, 1)
      return [x + dx * (1 - 2 * tx), flatten ? y : y + dy * (1 - 2 * ty)]
    }
    for (const contour of out)
      for (const q of contour) {
        ;[q.x0, q.y0] = fix(q.x0, q.y0)
        ;[q.x1, q.y1] = fix(q.x1, q.y1)
        ;[q.x2, q.y2] = fix(q.x2, q.y2)
      }
    // Pointed letters of a mixture get sharper when their strokes grow. The points keep their height.
    // Dots, accents and signs just grow.
    return mixed && kind !== 'other' ? tidy(blunt(blunt(out, before[3] + 1, 1), before[1] - 1, -1)) : out
  }
}
/** Signs that people read like letters. */
const READ = /^(ampersand|at|question|exclam|percent)(\.|$)/
/** An opening of a mixture has at least this area. The base was drawn to stay open. */
const SLIT = 700
/** Strokes and counters, counted apart. Specks do not count. */
const pieces = (contours, least) =>
  contours.reduce((n, c) => {
    const a = area(c)
    return n + (a < -30 ? 1 : a > least ? 100 : 0)
  }, 0)
/** What to take back, and how much of it, until a letter is whole again. The first ones cost least. */
const GENTLER = [
  [['stemCut', 'terminal'], 0.5],
  [['contrast', 'aperture', 'waist'], 0.5],
  [['stemCut', 'terminal', 'contrast', 'aperture', 'waist', 'flare'], 0.4],
]
/** Leaning brings the arm and the bowl of a black & together. Then the letter is drawn a little lighter. */
const THINNER = [
  [['thin'], 14],
  [['thin'], 28],
]
/** The last way out: the letter as its typefaces draw it. */
const PLAIN = [
  [
    'stemCut terminal contrast aperture waist flare traps inner corner grade squareness serif'.split(
      ' ',
    ),
    0,
  ],
]
/** Slabs need room that a black and narrow letter does not have. */
const LIGHTER = [
  [['serif'], 0.6],
  [['serif'], 0.3],
]
/** A lighter or darker grade moves every edge of the letter, so it is the first to give way. */
const EVENER = [
  [['grade'], 0.6],
  [['grade'], 0.2],
]
/** Curves that turn square or pointed move away from the strokes they hold on to. */
const ROUNDER = [
  [['squareness'], 0.6],
  [['squareness'], 0.3],
  [['squareness'], 0],
]
/** Ends of the base only stop before another stroke when the letter would close. */
const CLEARER = [[['clear'], 1]]
/** In the heaviest narrow cuts of a mixture, a letter first gives back the weight that its drawing lacked. */
const LEANER = [
  [['refill'], 0.5],
  [['refill'], 0],
]
/** How far Grade moves every edge. */
const lighter = ({ grade }, T) => grade * 0.32 * clamp(T / 90, 0.35, 1.2)
/** Copies contours to where a component puts them. */
/** How much white is missing between a letter and a mark above it, where one stands over the other. */
function tight(letter, mark, room) {
  if (!letter.length || !mark.length) return 0
  const [a, b] = [letter, mark].map(bounds),
    [from, to] = [Math.max(a[0], b[0]), Math.min(a[2], b[2])]
  let least = b[1] - a[3]
  if (least >= room || from >= to) return 0
  least = room
  for (let i = 0.5; i < 48; i++) {
    const x = from + ((to - from) * i) / 48,
      high = a[3] + 5 - cast(letter, x, a[3] + 5, 0, -1, 4000),
      low = b[1] - 5 + cast(mark, x, b[1] - 5, 0, 1, 4000)
    least = Math.min(least, low - high)
  }
  return room - least
}
function place(contours, { matrix: [a, b, c, d], x, y }) {
  const f = (px, py) => [a * px + c * py + x, b * px + d * py + y]
  return contours.map((contour) => {
    const out = contour.map((q) => {
      const [x0, y0] = f(q.x0, q.y0),
        [x1, y1] = f(q.x1, q.y1),
        [x2, y2] = f(q.x2, q.y2)
      return { x0, y0, x1, y1, x2, y2, q: q.q }
    })
    return a * d - b * c < 0 ? reverse(out) : out
  })
}
/**
 * How wide the strokes of a letter are across, and the white between two of them, on average. Then the
 * width of its narrowest counter.
 */
function across(contours) {
  const [, low, , high] = bounds(contours),
    step = Math.max(1, high - low) / 36,
    rows = Array.from({ length: 36 }, () => [])
  const add = (x0, y0, x1, y1) => {
    const [from, to, turn] = y0 < y1 ? [y0, y1, 1] : [y1, y0, -1]
    for (let i = Math.max(0, Math.ceil((from - low) / step - 0.5)); i < 36; i++) {
      const y = low + (i + 0.5) * step
      if (y >= to) break
      if (y >= from) rows[i].push([x0 + ((x1 - x0) * (y - y0)) / (y1 - y0), turn])
    }
  }
  for (const contour of contours)
    for (const s of contour) {
      let [x, y] = [s.x0, s.y0]
      if (s.q)
        for (const t of [0.25, 0.5, 0.75]) {
          const [u, v] = at(s, t)
          add(x, y, u, v)
          ;[x, y] = [u, v]
        }
      add(x, y, s.x2, s.y2)
    }
  let ink = 0,
    white = 0,
    strokes = 0,
    gaps = 0
  for (const row of rows) {
    row.sort((a, b) => a[0] - b[0])
    let depth = 0
    const edges = []
    for (const [x, turn] of row) {
      const before = depth
      depth += turn
      if (!before !== !depth) edges.push(x)
    }
    if (edges.length < 4) continue
    for (let i = 1; i < edges.length; i++) {
      const wide = edges[i] - edges[i - 1]
      if (i % 2) ink += wide
      else white += wide
    }
    strokes += edges.length >> 1
    gaps += (edges.length >> 1) - 1
  }
  const counters = contours
    .filter((c) => area(c) > SLIT)
    .map((c) => {
      const b = bounds([c])
      return area(c) / (b[3] - b[1])
    })
  return gaps ? [ink / strokes, white / gaps, Math.min(...counters)] : [0, Infinity, Infinity]
}
/** Thinnest stroke whose edges face a direction, measured across the ink, or across the white. */
function slimmest(ink, ux, uy, H, white = false) {
  let best = H
  const side = white ? -1 : 1
  for (const contour of ink)
    for (const s of contour) {
      if (Math.hypot(s.x2 - s.x0, s.y2 - s.y0) < 8) continue
      const [dx, dy] = heading(s, 0.5)
      if (Math.abs(dy * ux - dx * uy) < 0.8) continue
      const [x, y] = at(s, 0.5)
      const nx = dy * side,
        ny = -dx * side
      best = Math.min(best, cast(ink, x + nx * 0.2, y + ny * 0.2, nx, ny, H * 1.5, 3))
    }
  return best
}
/**
 * The same for a mixture. Its letters end in wedges and cut corners that measure next to nothing, so
 * only a stroke counts: two edges that run along each other for a while.
 */
function sparest(ink, ux, uy, H, white = false) {
  const side = white ? -1 : 1,
    spots = []
  for (const contour of ink)
    for (const s of contour) {
      const long = Math.hypot(s.x2 - s.x0, s.y2 - s.y0)
      if (long < 3) continue
      const [dx, dy] = heading(s, 0.5)
      if (Math.abs(dy * ux - dx * uy) < 0.8) continue
      const [x, y] = at(s, 0.5),
        nx = dy * side,
        ny = -dx * side,
        [far, back] = facing(ink, x + nx * 0.2, y + ny * 0.2, nx, ny, H * 1.5)
      if (back && dx * back[0] + dy * back[1] < -0.94) spots.push([far, long])
    }
  spots.sort((a, b) => a[0] - b[0])
  let run = 0
  for (const [far, long] of spots) if ((run += long) >= H * 0.7) return Math.min(H, far)
  return H
}
/** How much of a change every stroke of a letter survives with `least` units left. All of it is 1. */
function bearable(ink, push, H, least) {
  const spots = []
  for (const contour of ink)
    for (const s of contour) {
      const long = Math.hypot(s.x2 - s.x0, s.y2 - s.y0)
      if (long < 3) continue
      const [dx, dy] = heading(s, 0.5),
        [px, py] = push(-dy, dx),
        loss = 2 * (px * dy - py * dx)
      if (loss <= 0) continue
      const [x, y] = at(s, 0.5),
        [far, back] = facing(ink, x + dy * 0.2, y - dx * 0.2, dy, -dx, loss + least)
      if (back && dx * back[0] + dy * back[1] < -0.94) spots.push([(far - least) / loss, long])
    }
  spots.sort((a, b) => a[0] - b[0])
  let run = 0
  for (const [share, long] of spots) if ((run += long) >= H * 0.7) return clamp(share, 0, 1)
  return 1
}
/** How far it is to the other side of a stroke, and which way that side runs. */
function facing(ink, x, y, dx, dy, reach) {
  const ray = line(x, y, x + dx * reach, y + dy * reach)
  let far = reach,
    back = null
  for (const contour of ink)
    for (const s of contour)
      for (const [t, u] of intersect(ray, s))
        if (t * reach > 3 && t * reach < far) {
          far = t * reach
          back = heading(s, u)
        }
  return [far, back]
}
function compact(contour, T) {
  const b = bounds([contour]),
    w = b[2] - b[0],
    h = b[3] - b[1]
  return area(contour) < 0 && Math.max(w, h) < T * 2.2 + 20 && Math.max(w, h) < 1.5 * Math.min(w, h)
}
/** Cuts off what stands out above a height, or below it with `up` at -1. */
function blunt(contours, limit, up) {
  const out = (y) => (y - limit) * up > 0
  return contours.map((contour) => {
    if (!contour.some((s) => out(s.y0) || (s.q && out(s.y1)))) return contour
    const kept = []
    for (const s of contour) {
      const cuts = intersect(line(-9e3, limit, 9e3, limit), s)
          .map(([, u]) => u)
          .filter((u) => u > 1e-4 && u < 1 - 1e-4)
          .sort((a, b) => a - b),
        parts = []
      let rest = s,
        done = 0
      for (const u of cuts) {
        const [a, b] = split(rest, (u - done) / (1 - done))
        parts.push(a)
        rest = b
        done = u
      }
      for (const part of [...parts, rest]) if (!out(at(part, 0.5)[1])) kept.push(part)
    }
    if (!kept.length) return contour
    // What is left is joined along the cut.
    return kept.flatMap((s, i) => {
      const next = kept[(i + 1) % kept.length]
      return Math.hypot(next.x0 - s.x2, next.y0 - s.y2) < 0.01
        ? [s]
        : [s, line(s.x2, s.y2, next.x0, next.y0)]
    })
  })
}
/** A round dot: small, curved all the way round, and with nothing inside. */
function isRound(contour, ink, T) {
  if (!compact(contour, T) || contour.some((s) => !s.q)) return false
  const [x0, y0, x1, y1] = bounds([contour])
  return ink.every((other) => {
    if (other === contour) return true
    const { x0: x, y0: y } = other[0]
    return x < x0 || x > x1 || y < y0 || y > y1
  })
}
/**
 * How far a leaning drawing moved sideways as a whole. Its sides tell, and so do the edges at every
 * height. Only what both agree on counts: an X has sides at its feet alone, and an s has open edges.
 */
function drift(before, after, lean) {
  const [, low, , high] = bounds(before),
    middle = (contours) => {
      const [x0, , x1] = bounds(contours.map((contour) => upended(contour, lean, 0)))
      return (x0 + x1) / 2
    },
    across = (contours, y) => {
      const row = line(-9e3, y, 9e3, y)
      let [from, to] = [Infinity, -Infinity]
      for (const contour of contours)
        for (const s of contour)
          for (const [t] of intersect(row, s)) {
            from = Math.min(from, t)
            to = Math.max(to, t)
          }
      return ((from + to) / 2 - 0.5) * 18e3
    }
  const sides = middle(after) - middle(before),
    moves = Array.from({ length: 11 }, (_, i) => low + ((i + 0.5) / 11) * (high - low))
      .map((y) => across(after, y) - across(before, y))
      .filter(Number.isFinite),
    edges = moves.reduce((sum, v) => sum + v, 0) / (moves.length || 1)
  return sides * edges > 0 ? Math.sign(sides) * Math.min(Math.abs(sides), Math.abs(edges)) : 0
}
/** Where the middle of the last stem of a letter is, at a height. */
function lastStem(ink, y) {
  const right = 9e3 - cast(ink, 9e3, y, -1, 0, 2e4)
  return right - cast(ink, right + 1, y, -1, 0, 2e4, 3) / 2 + 0.5
}
/** A contour that leaned, standing straight again. `middle` is the height that stays where it is. */
function upended(contour, lean, middle) {
  if (middle === undefined) {
    const [, y0, , y1] = bounds([contour])
    middle = (y0 + y1) / 2
  }
  return contour.map((s) => ({
    ...s,
    x0: s.x0 - (s.y0 - middle) * lean,
    x1: s.x1 - (s.y1 - middle) * lean,
    x2: s.x2 - (s.y2 - middle) * lean,
  }))
}
const thinStroke = (measureAt, n) => clamp(measureAt(n), 8, 240)
const signature = (p) => {
  let s = ''
  for (const k in controls) if (k !== 'kerning' && k !== 'wordSpace') s += p[k] + ','
  return s + (p.left ?? 0) + ',' + (p.right ?? 0)
}
export const monoWidth = (s) => Math.round(clamp(s.en * 1.03, 480, 720))
function slide(contours, dx) {
  if (!dx) return
  for (const c of contours)
    for (const q of c) {
      q.x0 += dx
      q.x1 += dx
      q.x2 += dx
    }
}
/** How much of a white space inside a letter may go when its top or its tail comes closer. */
const GIVES = 0.6
/**
 * What stands above the small letters: how much of the ascender's way each point goes, and how much
 * closer it can come. Null for a letter that ends near the x-height. The ear of g belongs to the bowl.
 */
function crownOf({ xs, ys, on, ends, count }, name, s, H) {
  if (/^g(\.|$)/.test(name) || Math.max(...ys.slice(0, count)) < s.xh + 60) return null
  const start = s.xh + 14,
    knee = Math.max(start + 1, s.asc - Math.min(H * 1.15, (s.asc - s.xh) * 0.7)),
    ramp = (y, from, to) => clamp((y - from) / Math.max(1, to - from), 0, 1),
    crown = { shares: ys.map((y) => ramp(y, start, knee)), least: -Infinity }
  if (!/^eth/.test(name)) {
    ends.forEach((end, k) => {
      const from = k ? ends[k - 1] + 1 : 0,
        own = ys.slice(from, end + 1)
      // The dot of a ligature stays with its i.
      if (JOINED.test(name) && Math.min(...own) > start) crown.shares.fill(0, from, end + 1)
      // The curves of ß run through both heights, so they change little by little. Its crossbar does not.
      else if (/^germandbls/.test(name) && Math.max(...own) > start)
        for (let i = from; i <= end; i++) crown.shares[i] = bell(ramp(ys[i], s.xh * 0.25, s.asc - H))
    })
    return crown
  }
  // The bar of ð and all above it moves in one piece. The white between bar and bowl takes the change.
  const raw = fromPoints(xs, ys, on, ends),
    shape = unite(raw) ?? raw,
    [left, bottom, right] = bounds(shape),
    holes = shape.filter((c) => area(c) > 0).map((c) => bounds([c])),
    gaps = []
  for (let x = left; x < right; x += 8) {
    const inside = holes.reduce((n, b) => n + (x > b[0] && x < b[2] ? 2 : 0), 2),
      edges = []
    for (let y = bottom - 10, way; edges.length <= inside; edges.push(y)) {
      way = cast(shape, x, y, 0, 1, 2000, edges.length ? 2 : 0)
      if (way >= 2000) break
      y += way
    }
    const [low, high] = edges.slice(inside - 1),
      last = gaps.at(-1)
    // Behind its narrow end follows another white, between the stem and the other side of the bar.
    if (last && (!(low < last.high) || !(high < last.high + 40))) break
    if (high) gaps.push({ x, low, high })
  }
  // From the narrow end of the white, the stem goes up until it meets the bar.
  let join = gaps.length - 1
  while (join > 0 && gaps[join - 1].high > gaps[join].high) join--
  if (join < 1) return crown
  const bar = gaps[join],
    narrow = gaps.at(-1),
    near = (x) => gaps[clamp(Math.round((x - gaps[0].x) / 8), 0, gaps.length - 1)]
  const shares = ys.map((y, i) => {
    const x = xs[i],
      { low, high } = near(x),
      above = y > (low + high) / 2
    // The outer edge of the stem is one long curve down to the bowl.
    if (cast(shape, x + 1, y, 1, 0, 3000) >= 3000) return bell(ramp(y, s.xh * 0.35, bar.high))
    if (x <= bar.x) return above ? 1 : 0
    return above || x > narrow.x ? ramp(y, narrow.low, bar.high) : 0
  })
  return { shares, least: -GIVES * Math.min(...gaps.slice(0, join + 1).map((g) => g.high - g.low)) }
}
/** A stem that goes down next to a bowl. The bowl ends a little below the baseline, and stays there. */
const STEMMED = /^(p|q|thorn|uni03BC)(\.|$)/
/**
 * What hangs below the baseline: how much of the Descender each point gets, how much shorter it can
 * become, and which way it runs. Null for a letter that only ends a little below the baseline.
 */
function tailOf({ xs, ys, on, ends, count }, name, s, H) {
  if (Math.min(...ys.slice(0, count)) > -60 || /ogonek/.test(name)) return null
  const ramp = (y, from, to) => clamp((from - y) / Math.max(1, from - to), 0, 1),
    tail = { shares: ys.map((y) => ramp(y, 0, s.desc + H * 1.15)), least: -Infinity, run: 0 }
  if (STEMMED.test(name)) return { ...tail, shares: ys.map((y) => ramp(y, -25, -60)) }
  if (!/^(g|y|uni0237|eng)(\.|$)/.test(name)) return tail
  const raw = fromPoints(xs, ys, on, ends),
    shape = unite(raw) ?? raw,
    [left, bottom, right] = bounds(shape),
    middle = (left + right) / 2
  const edge = (y) => right + 10 - cast(shape, right + 10, y, -1, 0),
    inside = (y) => edge(y) - 1 - cast(shape, edge(y) - 1, y, -1, 0)
  // The height where a straight side starts to bend, seen from the middle of the letter.
  const bend = (side) => {
    const [high, low] = [s.xh * 0.6, s.xh * 0.5],
      lean = (side(high) - side(low)) / (high - low)
    let before = 0
    for (let y = low - 8; y > bottom; y -= 8) {
      const off = Math.abs(side(y) - side(low) - (y - low) * lean)
      if (off > 1) return y + (8 * (off - 1)) / (off - before)
      before = off
    }
    return bottom
  }
  /** The next edge above a height, seen from below. */
  const up = (x, near) => bottom - 10 + cast(shape, x, bottom - 10, 0, 1, 2000, near + 12 - bottom)
  if (name[0] === 'y') {
    // The end of the tail stays below the place where the short stroke meets the long one.
    let [inner, crotch, end] = [-Infinity, 0, Infinity]
    for (let y = s.xh * 0.4; y > bottom + 4; y -= 6) {
      const x = left - 10 + cast(shape, left - 10, y, 1, 0)
      if (x > inner + 1) [inner, crotch, end] = [x, y, x]
      else end = Math.min(end, x)
    }
    const x = mix(end, inner, 0.4),
      high = up(x, up(x, bottom - 11))
    return {
      ...tail,
      least: -GIVES * Math.max(0, Math.min(crotch, up(x, high)) - high),
      run: (edge(s.xh * 0.85) - edge(s.xh * 0.3)) / (s.xh * 0.55),
    }
  }
  if (name[0] !== 'g') {
    // The straight stem of j takes the change, and its hook moves in one piece.
    const from = s.xh * 0.6,
      to = Math.min(from - 40, Math.max(bend(edge), bend(inside))),
      stem = inside(from) - 5
    return { ...tail, shares: ys.map((y, i) => (y < 0 || xs[i] > stem ? ramp(y, from, to) : 0)) }
  }
  // The tail or loop of g moves in one piece. The white above it takes the change, and stays open.
  const inner = up(middle, up(middle, bottom - 11)),
    bowl = up(middle, inner)
  if (bowl - inner < 5 || bowl > s.xh * 0.6) return tail
  const shares = ys.map((y) => ramp(y, bowl, inner)),
    least = (inner - bowl) * GIVES
  if (/ss06/.test(name)) return { ...tail, shares, least }
  // The outer edge of a tail bends in one long curve, so that one changes over its whole height.
  const from = Math.max(bowl, bend(edge))
  ends.forEach((end, k) => {
    const start = k ? ends[k - 1] + 1 : 0,
      size = end - start + 1
    const other = (i, step) => {
      for (let j = i, n = size; n > 0; n--) {
        j = start + ((j - start + step + size) % size)
        if (Math.abs(xs[j] - xs[i]) + Math.abs(ys[j] - ys[i]) > 0.5) return j
      }
      return i
    }
    for (let i = start; i <= end; i++) {
      const [a, b] = [other(i, -1), other(i, 1)],
        dx = xs[b] - xs[a],
        dy = ys[b] - ys[a]
      if (xs[i] > middle && dx + dy < 0) shares[i] = ramp(ys[i], from, bottom)
    }
  })
  return { ...tail, shares, least }
}
/** Bottom and top edge of the bar of 4. In a heavy drawing, the top edge is two short pieces beside the stem. */
function crossbar(g, stretch, H) {
  const flat = []
  let start = 0
  for (const end of g.ends) {
    for (let i = start; i <= end; i++) {
      const j = i === end ? start : i + 1,
        long = Math.abs(g.xs[i] - g.xs[j]) / g.advance
      if (Math.abs(g.ys[i] - g.ys[j]) < 2 && long > 0.05 && g.ys[i] > 0)
        flat.push([g.ys[i] * stretch, long])
    }
    start = end + 1
  }
  flat.sort((a, b) => a[0] - b[0])
  const [low, high] = flat.filter(([, long]) => long > 0.3).map(([y]) => y)
  if (high - low < H * 1.8) return [low, high]
  const tops = flat.map(([y]) => y).filter((y) => y > low + H * 0.3 && y < low + H * 1.8)
  return tops.length ? [low, Math.max(...tops)] : null
}
/** In a square zero a level bar reads as a theta, so it rises to the right. */
function tiltBar(g, angle) {
  const rise = Math.tan(angle)
  let start = 0
  for (const end of g.ends) {
    // The rings of a zero with straight sides have long level edges too. The bar is the piece of four points.
    if (g.flags && end - start > 3) {
      start = end + 1
      continue
    }
    for (let i = start; i <= end; i++) {
      const j = i === end ? start : i + 1,
        dx = g.xs[j] - g.xs[i]
      if (Math.abs(g.ys[i] - g.ys[j]) > 2 || Math.abs(dx) < g.advance * 0.3) continue
      g.ys[i] -= (dx * rise) / 2
      g.ys[j] += (dx * rise) / 2
    }
    start = end + 1
  }
}
/** The bar of A slides between the legs, so its ends follow their slope. */
function liftBar(g, dy, cap) {
  const n = g.ends.length
  for (let c = 0; c < n; c++) {
    const from = c ? g.ends[c - 1] + 1 : 0,
      to = g.ends[c]
    if (to - from !== 3) continue
    let mid = 0
    for (let i = from; i <= to; i++) mid += g.xs[i] / 4
    for (let i = from; i <= to; i++) {
      g.xs[i] -= Math.sign(g.xs[i] - mid) * dy * 0.36
      g.ys[i] += clamp(dy, -120, cap * 0.2)
    }
  }
}
/** The same for an A whose bar is one piece with the legs: its four corners slide along them. */
function slideBar(g, dy, cap) {
  const { xs, ys, on, ends } = g,
    corners = []
  let start = 0,
    low = Infinity,
    high = 0
  for (const end of ends) {
    const n = end - start + 1,
      place = (i) => start + ((i + n) % n)
    for (let k = 0; k < n; k++) {
      const [i, j] = [place(k), place(k + 1)]
      if (!on[i] || !on[j] || Math.abs(ys[i] - ys[j]) > 2 || Math.abs(xs[i] - xs[j]) < g.advance * 0.1)
        continue
      if (ys[i] < cap * 0.06 || ys[i] > cap * 0.75) continue
      low = Math.min(low, ys[i])
      high = Math.max(high, ys[i])
      corners.push([i, place(k - 1)], [j, place(k + 2)])
    }
    start = end + 1
  }
  if (corners.length !== 4) return
  // The white above the bar keeps more than half of its height.
  const top = Math.min(...corners.filter(([i]) => ys[i] > (low + high) / 2).map(([, o]) => ys[o]))
  dy = clamp(dy, -Math.max(0, low - cap * 0.07), Math.max(0, (top - high) * 0.45))
  for (const [i, to] of corners) {
    const rise = ys[to] - ys[i]
    if (Math.abs(rise) > 1) xs[i] += ((xs[to] - xs[i]) / rise) * dy
  }
  for (const [i] of corners) ys[i] += dy
}
/**
 * Heights of a mixture with its waist moved. Corners and the outermost places of a curve go by their
 * height. Whatever lies between two of them keeps its share of the way, so a curve with many points
 * stays as round as one with few.
 */
function settle({ count, xs, ys, flags, ends }, stretch, waist, tallness) {
  const from = Array.from({ length: count }, (_, i) => stretch(ys[i], i)),
    to = from.map(waist),
    middle = tallness / 2
  let start = 0
  for (const end of ends) {
    const n = end - start + 1,
      first = start,
      fixed = []
    for (let i = start; i <= end; i++) if (flags[i] === EDGE || flags[i] === STOP) fixed.push(i)
    start = end + 1
    fixed.forEach((a, k) => {
      const b = fixed[(k + 1) % fixed.length],
        between = (b - a + n - 1) % n
      if (!between) return
      const way = Array.from({ length: between }, (_, j) => first + ((a - first + j + 1) % n)),
        far = from[b] - from[a],
        [atA, atB] = [to[a] - from[a], to[b] - from[b]],
        chord = Math.hypot(xs[b] - xs[a], far) || 1,
        bent = way.some(
          (i) => Math.abs((xs[b] - xs[a]) * (from[i] - from[a]) - far * (xs[i] - xs[a])) > chord,
        )
      // A curve that passes through the waist, like the long one of an s, bends with it.
      const across = (middle - from[a]) / (far || 1),
        reach = Math.min(middle - Math.min(from[a], from[b]), Math.max(from[a], from[b]) - middle),
        more =
          bent && reach > 0
            ? ((waist(middle) - middle - atA - (atB - atA) * across) / (across * (1 - across))) *
              Math.min(1, reach / (tallness * 0.1))
            : 0
      way.forEach((i, j) => {
        const t = Math.abs(far) > 1 ? clamp((from[i] - from[a]) / far, 0, 1) : (j + 1) / (between + 1)
        to[i] = from[i] + atA + (atB - atA) * t + more * t * (1 - t)
      })
    })
  }
  return to
}
/**
 * Push the handles of quarter curves towards the corner of their tangents. Counters stop at a
 * distance from the edge behind them, or the arch of n would come off its stem.
 */
function square({ xs, ys, on, ends }, amount, keep) {
  const k = amount > 0 ? amount * 0.0036 : amount * 0.0044
  const counters = [],
    rim = []
  let start = 0
  for (const end of ends) {
    const n = end - start + 1,
      base = start
    start = end + 1
    const first = on.slice(base, end + 1).indexOf(1)
    if (first < 0) continue
    const old = Array.from({ length: n }, (_, i) => [xs[base + i], ys[base + i]])
    for (let i = 0; i < n;) {
      const a = (first + i) % n
      let count = 0
      while (!on[base + ((a + count + 1) % n)]) count++
      i += count + 1
      rim.push(old[a])
      if (!count) continue
      const b = (a + count + 1) % n
      const A = old[a],
        B = old[b],
        c0 = old[(a + 1) % n],
        c1 = old[(a + count) % n]
      const ax = c0[0] - A[0],
        ay = c0[1] - A[1],
        bx = c1[0] - B[0],
        by = c1[1] - B[1]
      const turn = Math.acos(
        clamp(-(ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1), -1, 1),
      )
      if (turn < 38 * RAD || turn > 142 * RAD) continue
      const det = ax * by - ay * bx
      const u = ((B[0] - A[0]) * by - (B[1] - A[1]) * bx) / det,
        v = ((B[0] - A[0]) * ay - (B[1] - A[1]) * ax) / det
      if (!(u > 0 && v > 0)) continue
      const P = [A[0] + ax * u, A[1] + ay * u]
      const push = (k) => {
        const curve = [A]
        for (let j = 1; j <= count; j++) {
          const t = (j - 0.5) / count,
            f = 3 * t * (1 - t) * k * (count === 1 ? 0 : 1),
            at0 = j === count && count > 1 ? 0 : 1 - t,
            at1 = j === 1 && count > 1 ? 0 : t
          const q = (a + j) % n
          xs[base + q] = old[q][0] + f * (at0 * (P[0] - A[0]) + at1 * (P[0] - B[0]))
          ys[base + q] = old[q][1] + f * (at0 * (P[1] - A[1]) + at1 * (P[1] - B[1]))
          curve.push([xs[base + q], ys[base + q]])
        }
        return along([...curve, B])
      }
      const points = push(k)
      // Ink lies to the right. A corner on that side means that the curve moves into the ink.
      const into = (B[0] - A[0]) * (P[1] - A[1]) - (B[1] - A[1]) * (P[0] - A[0]) < 0
      if (into && k > 0 && count > 1) counters.push({ push, points, corner: P })
      else rim.push(...points)
    }
  }
  for (const { push, points, corner } of counters) {
    const thin = (curve) =>
      curve.some(([x, y]) =>
        rim.some(
          ([px, py]) =>
            Math.hypot(px - x, py - y) < keep &&
            (px - x) * (corner[0] - x) + (py - y) * (corner[1] - y) > 0,
        ),
      )
    if (!thin(points)) continue
    let low = 0,
      high = k
    for (let step = 0; step < 6; step++) {
      const middle = (low + high) / 2
      if (thin(push(middle))) high = middle
      else low = middle
    }
    push(low)
  }
}
function along(handles) {
  const out = []
  for (let i = 1; i < handles.length - 1; i++) {
    const [a, c, b] = [handles[i - 1], handles[i], handles[i + 1]]
    const from = i === 1 ? a : [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2],
      to = i === handles.length - 2 ? b : [(c[0] + b[0]) / 2, (c[1] + b[1]) / 2]
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      const u = 1 - t
      out.push([0, 1].map((k) => u * u * from[k] + 2 * u * t * c[k] + t * t * to[k]))
    }
  }
  return out
}
function scaleDots(g, k, wide, { xh, most, floor }) {
  // Two dots side by side move apart as they grow.
  const all = extent({ count: g.count, xs: g.xs, ys: g.ys }),
    axis = (all[0] + all[2]) / 2,
    pair = k > 1 && g.ends.length === 2 && all[2] - all[0] > 1.7 * (all[3] - all[1])
  const boxes = g.ends.map((end, i) => {
    const from = i ? g.ends[i - 1] + 1 : 0
    return extent({
      count: end + 1 - from,
      xs: g.xs.slice(from, end + 1),
      ys: g.ys.slice(from, end + 1),
    })
  })
  g.ends.forEach((end, i) => {
    const [a, b, c, d] = boxes[i],
      // A fixed width stretches a dot. It is still one.
      w = (c - a) / wide,
      h = d - b
    if (b < floor || Math.max(w, h) >= most || Math.max(w, h) >= 1.7 * Math.min(w, h)) return
    const low = Math.abs(b) < 25,
      cx = (a + c) / 2,
      cy = low ? b : (b + d) / 2,
      away = pair ? Math.sign(cx - axis) * (c - a) * (k - 1) * 0.35 : 0
    // At least half of the white between a dot and its stem stays.
    const others = boxes.filter((_, j) => j !== i)
    let up = 0,
      size = k
    if (low) {
      const free = Math.min(...others.map((box) => box[1] - d).filter((gap) => gap > 0))
      size = Math.min(k, Math.max(1, 1 + free / 2 / (d - b)))
    } else {
      const free = Math.min(
        ...[xh, ...others.map((box) => box[3])].map((y) => b - y).filter((gap) => gap > 0),
      )
      up = Math.max(0, (cy - b) * (k - 1) - free / 2)
    }
    for (let j = i ? g.ends[i - 1] + 1 : 0; j <= end; j++) {
      g.xs[j] = cx + away + (g.xs[j] - cx) * size
      g.ys[j] = cy + up + (g.ys[j] - cy) * size
    }
  })
}

/** Group segments between hard corners. A round contour has no corners. */
function toRuns(contour) {
  const n = contour.length,
    hard = []
  for (let i = 0; i < n; i++) {
    const [ax, ay] = heading(contour[(i + n - 1) % n], 1),
      [bx, by] = heading(contour[i], 0)
    if (ax * bx + ay * by < TURN) hard.push(i)
  }
  if (!hard.length) return { runs: [contour], round: true }
  const runs = hard.map((from, k) => {
    const to = hard[(k + 1) % hard.length]
    const count = (to - from + n) % n || n
    return Array.from({ length: count }, (_, i) => contour[(from + i) % n])
  })
  return { runs, round: false }
}
const turnBetween = (a, b) => {
  const [ax, ay] = heading(a[a.length - 1], 1),
    [bx, by] = heading(b[0], 0)
  return Math.atan2(ax * by - ay * bx, ax * bx + ay * by)
}
/** A curve without a bend is a line. Mixtures have some wherever one of their typefaces bends an edge. */
const unbent = (s) => {
  const [dx, dy] = [s.x2 - s.x0, s.y2 - s.y0],
    long = Math.hypot(dx, dy)
  return s.q && long > 8 && Math.abs((s.x1 - s.x0) * dy - (s.y1 - s.y0) * dx) < 0.02 * long
    ? line(s.x0, s.y0, s.x2, s.y2)
    : s
}
/** An edge between two others that is shorter than this points anywhere. */
const NARROW = 5
/** Goes around a contour. `join` says what comes between two sides with only pieces below `size` there. */
function between(outline, size, join) {
  const n = outline.length,
    small = outline.map((s) => Math.hypot(s.x2 - s.x0, s.y2 - s.y0) < size)
  if (!small.includes(true) || !small.includes(false)) return outline
  const contour = outline.map((s) => ({ ...s })),
    out = [],
    first = small.indexOf(false)
  for (let k = 0; k < n;) {
    const from = first + k + 1
    let crumbs = 0
    while (small[(from + crumbs) % n]) crumbs++
    const side = contour[(from - 1) % n]
    out.push(side)
    k += crumbs + 1
    if (!crumbs) continue
    const rest = Array.from({ length: crumbs }, (_, j) => contour[(from + j) % n])
    out.push(...join(side, contour[(from + crumbs) % n], rest))
  }
  return out
}
/** Two sides with crumbs between them: how far each would go on until they meet, and how they turn. */
function meeting(side, other, rest) {
  const [ax, ay] = heading(side, 1),
    [bx, by] = heading(other, 0),
    [{ x0, y0 }, { x2, y2 }] = [rest[0], rest.at(-1)],
    facing = ax * by - ay * bx
  return {
    turn: Math.atan2(facing, ax * bx + ay * by) / RAD,
    on: ((x2 - x0) * by - (y2 - y0) * bx) / facing,
    back: ((y2 - y0) * ax - (x2 - x0) * ay) / facing,
    // How far the first side ends behind the other one.
    late: ((x2 - x0) * (ax - bx) + (y2 - y0) * (ay - by)) / (1 - ax * bx - ay * by),
    along: (on) => [x0 + ax * on, y0 + ay * on],
    against: (back) => [x2 - bx * back, y2 - by * back],
  }
}
/**
 * A corner that is spread over a few crumbs becomes one point. An outer one would count as round, and a
 * notch would bend the strokes next to it as soon as they get thicker. Both sides of a notch keep their
 * direction: they go on until they meet, or they end in one flat edge if that is too far.
 */
function crisp(outline, T) {
  const joined = (side, other, rest, { on, back, late, along, against }, reach) => {
    const near = Math.max(Math.abs(on), Math.abs(back)) < reach,
      [x, y] = along(near ? on : late / 2),
      [x2, y2] = near ? [x, y] : against(-late / 2)
    Object.assign(side, side.q ? { x2: x, y2: y } : line(side.x0, side.y0, x, y))
    Object.assign(other, other.q ? { x0: x2, y0: y2 } : line(x2, y2, other.x2, other.y2))
    return near ? [] : [line(x, y, x2, y2)]
  }
  // The heavier the letter, the more is a crumb where two strokes meet. In a light one, a deeper notch
  // would cut the strokes apart.
  const [most, reach] = [clamp(T * 0.07, NARROW, 16), clamp(T * 0.08, NARROW, 16)]
  const notched = between(outline, 8, (side, other, rest) => {
    const corner = meeting(side, other, rest)
    return corner.turn > 90 && measure(rest) < most && side !== other
      ? joined(side, other, rest, corner, reach)
      : rest
  })
  return between(notched, 5, (side, other, rest) => {
    const corner = meeting(side, other, rest),
      { turn, on, back } = corner,
      far = Math.max(Math.abs(on), Math.abs(back)),
      past = turn < -30 && turn > -125 && far < 8 && Math.min(on, back) < -1.5
    if (measure(rest) < NARROW && side !== other && (turn > 30 || past))
      return joined(side, other, rest, corner, turn > 0 ? Math.min(reach, 8) : 8)
    if (
      // The blunt tip of a v is narrow by design, and so is the one of an M.
      turn > -30 ||
      turn < -125 ||
      measure(rest) > 10 ||
      Math.max(on, back) > (turn < -105 ? 4 : 8) ||
      Math.min(on, back) < -1.5
    )
      return rest
    const [{ x0, y0 }, { x2, y2 }] = [rest[0], rest.at(-1)],
      [x, y] = corner.along(on)
    return Math.min(on, back) < 0.5 ? [line(x0, y0, x2, y2)] : [line(x0, y0, x, y), line(x, y, x2, y2)]
  })
}
/**
 * An end of a stroke that is as good as straight becomes one line. In a mixture it comes in several pieces
 * if another of its typefaces bends it, and then nothing would find it.
 */
function level(outline, T) {
  const contour = crisp(outline, T),
    { runs, round } = toRuns(contour),
    n = runs.length
  if (round) return contour
  return runs.flatMap((run, i) => {
    const [{ x0, y0 }, { x2, y2 }] = [run[0], run.at(-1)],
      long = Math.hypot(x2 - x0, y2 - y0)
    if ((run.length === 1 && !run[0].q) || long < 6 || long > T * 2.6 + 14) return run
    if (turnBetween(runs[(i + n - 1) % n], run) > 0 || turnBetween(run, runs[(i + 1) % n]) > 0)
      return run
    const off = (x, y) => Math.abs((x - x0) * (y2 - y0) - (y - y0) * (x2 - x0)) / long
    return run.every((s) => off(s.x2, s.y2) < 0.7 && (!s.q || off(s.x1, s.y1) < 1))
      ? [line(x0, y0, x2, y2)]
      : run
  })
}
/**
 * A side of an end goes on over a slight corner close to the tip, which some typefaces draw there and
 * merging leaves behind. Taken as a side of its own, that last piece would be all that the end can move.
 */
function gather({ runs, round }, T) {
  if (round) return { runs, round }
  const sides = [...runs],
    slight = (a, b) => Math.abs(turnBetween(a, b)) < 40 * RAD,
    short = (run) => measure(run) < T * 0.4 + 12
  for (const run of runs) {
    if (run.length !== 1 || run[0].q || measure(run) < 6 || measure(run) > T * 2.6 + 14) continue
    for (const way of [-1, 1]) {
      const n = sides.length,
        i = sides.indexOf(run),
        [near, next] = [(i + way + n) % n, (i + 2 * way + n) % n],
        [side, more] = [sides[near], sides[next]]
      if (n < 5 || !short(side)) continue
      const [a, b, corner] =
        way > 0 ? [side, more, turnBetween(run, side)] : [more, side, turnBetween(side, run)]
      if (corner > -45 * RAD || !slight(a, b)) continue
      sides[near] = [...a, ...b]
      sides.splice(next, 1)
    }
  }
  return { runs: sides, round }
}
/** One side of an end without the crumbs at its corner. They point anywhere. */
function cleared(path, back) {
  let k = 0,
    left = 8
  for (; k < path.length - 1; k++) {
    const s = back ? path[path.length - 1 - k] : path[k],
      long = Math.hypot(s.x2 - s.x0, s.y2 - s.y0)
    if (long > 3 || (left -= long) < 0) break
  }
  return k ? (back ? path.slice(0, -k) : path.slice(k)) : path
}
/**
 * A stroke end is a straight edge about as long as a stem, with both sides
 * running back in parallel. Clockwise ink makes convex corners turn right.
 */
function findEnd(runs, i, ctx) {
  const n = runs.length,
    run = runs[i]
  if (n < 3 || run.length !== 1 || run[0].q) return null
  const s = run[0],
    L = Math.hypot(s.x2 - s.x0, s.y2 - s.y0)
  if (L > ctx.T * 2.6 + 14 || L < 6) return null
  const before = runs[(i + n - 1) % n],
    after = runs[(i + 1) % n],
    [from, to] = [cleared(before, true), cleared(after, false)],
    [hx, hy] = heading(from.at(-1), 1),
    [gx, gy] = heading(to[0], 0),
    w = Math.hypot(hx - gx, hy - gy) || 1,
    dir = [(hx - gx) / w, (hy - gy) / w],
    // Where a curve has to end, the cut may be steep and leave a point, as in a c that ends upright.
    open = ctx.places && opensAt(s, dir, ctx),
    [long, blunt, sharp, askew] = open ? [2.6, 14, 166, 62] : [2.1, 30, 152, 34]
  if (L > ctx.T * long + 14) return null
  const a = turnBetween(from, run),
    b = turnBetween(run, to)
  if (Math.max(a, b) > -blunt * RAD || Math.min(a, b) < -sharp * RAD) return null
  // An end that was found before stays one, however much a flare has bent its sides.
  if (!s.end && Math.abs(a + b + Math.PI) > askew * RAD) return null
  const la = measure(before),
    lb = measure(after)
  if (la + lb < L * 0.9) return null
  const cut = heading(s, 0),
    curve = open
      ? 1
      : ctx.places
        ? curving(before, after, s, dir, ctx)
        : +(bends(before, true, ctx.T * 1.1) || bends(after, false, ctx.T * 1.1))
  return {
    i,
    L,
    la,
    lb,
    dir,
    cut,
    x: (s.x0 + s.x2) / 2,
    y: (s.y0 + s.y2) / 2,
    curve,
    // A flared stem still counts as a stem.
    type: s.end
      ? s.end
      : curve > 0.5
        ? 'curve'
        : Math.abs(dir[1]) > 0.93
          ? 'stem'
          : Math.abs(dir[0]) > 0.93
            ? 'arm'
            : 'diagonal',
  }
}
/** Whether a side of a stroke bends close to its end. In the base every curve does, up to the last point. */
function bends(side, back, reach) {
  let left = reach
  for (const s of back ? [...side].reverse() : side) {
    if (s.q) {
      const [x, y] = heading(s, 0),
        [x2, y2] = heading(s, 1)
      if (x * x2 + y * y2 < 0.985) return true
    }
    left -= Math.hypot(s.x2 - s.x0, s.y2 - s.y0)
    if (left < 0) break
  }
  return false
}
/** How far a side of a stroke bends on its whole way to the next corner, and how far it goes before that. */
function bending(side, back) {
  const path = back ? [...side].reverse() : side,
    turn = ([ax, ay], [bx, by]) => Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)),
    way = back ? [1, 0] : [0, 1]
  let all = 0,
    along = 0,
    straight = Infinity
  path.forEach((s, i) => {
    if (i) all += turn(heading(path[i - 1], way[1]), heading(s, way[0]))
    const own = s.q ? turn(heading(s, 0), heading(s, 1)) : 0,
      long = measure([s]),
      left = 12 * RAD - all
    if (straight === Infinity && all + own > 12 * RAD) straight = along + long * clamp(left / own, 0, 1)
    all += own
    along += long
  })
  return { all: all / RAD, straight }
}
/** Whether a flat end stands on a line of its letter, as stems and legs do. */
const stands = (s, { top, box }) =>
  Math.abs(s.y2 - s.y0) < Math.abs(s.x2 - s.x0) * 0.05 &&
  [0, top, box?.[1], box?.[3]].some((y) => Math.abs(s.y0 - y) < 3)
/** Whether a letter opens at an end that lies here and points this way. */
const opensAt = (s, [on, up], ctx) =>
  !!OPENS[ctx.name]?.(((s.y0 + s.y2) / 2 - ctx.box[1]) / (ctx.box[3] - ctx.box[1]), up, on) &&
  !stands(s, ctx)
/**
 * How much an end belongs to a curve, from 0 to 1. The whole way of both sides counts, and nothing
 * changes at once: how straight a curve ends depends on the typeface and on the weight.
 */
function curving(before, after, s, dir, ctx) {
  // The bars of a letter that opens elsewhere are straight.
  const middle = (s.y0 + s.y2) / 2 < mix(ctx.box[1], ctx.box[3], 0.6)
  if (stands(s, ctx) || (ctx.name in OPENS && (ctx.name !== 'three' || middle))) return 0
  const [a, b] = [bending(before, true), bending(after, false)],
    share = clamp((Math.min(a.all, b.all) - 15) / 30, 0, 1)
  if (!share) return 0
  // An upright stroke that stays straight for longer than it is wide is a stem, also with a slanted top.
  const upright = clamp((Math.abs(dir[1]) - 0.85) / 0.1, 0, 1),
    long = clamp((Math.min(a.straight, b.straight) / ctx.T - 0.6) / 0.5, 0, 1)
  return share * (1 - upright * long)
}
const isDot = (contour, { T, name }) => {
  const b = bounds([contour.runs.flat()]),
    long = Math.max(b[2] - b[0], b[3] - b[1]),
    short = Math.min(b[2] - b[0], b[3] - b[1])
  // Thin square dots are much taller than wide and still have no stroke ends.
  const square = contour.runs.length === 4 && contour.runs.every((r) => r.length === 1 && !r[0].q)
  if (square && DOTS.test(name)) return long < 300
  return long < T * 2.2 + 20 && long < 1.5 * short
}
function ends(contour, ctx) {
  if (contour.round || isDot(contour, ctx)) return []
  const out = []
  for (let i = 0; i < contour.runs.length; i++) {
    const e = findEnd(contour.runs, i, ctx)
    if (e) out.push(e)
  }
  return out
}

/** Walk one side of a stroke to a cutting line, or extend it to reach. */
function meet(path, atEnd, px, py, ux, uy, outX, outY, reach) {
  const side = (x, y) => (x - px) * outX + (y - py) * outY
  const list = atEnd ? [...path].reverse() : path
  const tip = atEnd ? [list[0].x2, list[0].y2] : [list[0].x0, list[0].y0]
  if (side(...tip) >= 0) {
    // Trim. Step along the path until it passes behind the line.
    let used = 0
    const total = measure(path)
    const room = Math.min(total * 0.72, reach)
    const steps = 22
    let prev = 0
    for (let k = 1; k <= steps; k++) {
      const d = (room * k) / steps
      const [x, y] = pointAlong(path, atEnd ? total - d : d)
      if (side(x, y) < 0) {
        let lo = prev,
          hi = d
        for (let j = 0; j < 14; j++) {
          const mid = (lo + hi) / 2,
            [mx, my] = pointAlong(path, atEnd ? total - mid : mid)
          if (side(mx, my) < 0) hi = mid
          else lo = mid
        }
        used = hi
        break
      }
      prev = d
    }
    if (!used) return side(...tip) < 0.5 ? path : null
    return atEnd ? trim(path, 0, used) : trim(path, used, 0)
  }
  // Extend along a circle that continues the current curvature.
  const s = list[0]
  let [tx, ty] = heading(s, atEnd ? 1 : 0)
  if (!atEnd) {
    tx = -tx
    ty = -ty
  }
  let k = 0
  if (s.q) {
    const [ax, ay] = heading(s, 0),
      [bx, by] = heading(s, 1)
    const len = Math.hypot(s.x2 - s.x0, s.y2 - s.y0) || 1
    k = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) / len
    if (!atEnd) k = -k
    k = clamp(k, -0.012, 0.012)
  }
  const walk = (d) => {
    const a = k * d
    const along = Math.abs(a) < 1e-4 ? d : Math.sin(a) / k,
      across = Math.abs(a) < 1e-4 ? 0 : (1 - Math.cos(a)) / k
    return [tip[0] + tx * along - ty * across, tip[1] + ty * along + tx * across]
  }
  let hit = 0
  for (let j = 1; j <= 30; j++) {
    const d = (reach * j) / 30
    if (side(...walk(d)) >= 0) {
      let lo = (reach * (j - 1)) / 30,
        hi = d
      for (let q = 0; q < 14; q++) {
        const mid = (lo + hi) / 2
        if (side(...walk(mid)) >= 0) hi = mid
        else lo = mid
      }
      hit = hi
      break
    }
  }
  if (!hit) return null
  const [ex, ey] = walk(hit)
  const h = Math.abs(k) < 1e-4 ? hit / 2 : Math.tan((k * hit) / 2) / k
  const cx = tip[0] + tx * h,
    cy = tip[1] + ty * h
  if (atEnd) return [...path, Math.abs(k) < 1e-4 ? line(...tip, ex, ey) : quad(...tip, cx, cy, ex, ey)]
  return [Math.abs(k) < 1e-4 ? line(ex, ey, ...tip) : quad(ex, ey, cx, cy, ...tip), ...path]
}
function recut(contour, end, px, py, ux, uy, reach) {
  const { runs } = contour,
    n = runs.length,
    i = end.i
  // Orient the cut like the edge it replaces, then face outwards.
  if (ux * end.cut[0] + uy * end.cut[1] < 0) {
    ux = -ux
    uy = -uy
  }
  const outX = -uy,
    outY = ux
  const before = meet(runs[(i + n - 1) % n], true, px, py, ux, uy, outX, outY, reach),
    after = meet(runs[(i + 1) % n], false, px, py, ux, uy, outX, outY, reach)
  if (!before || !after) return false
  const a = before[before.length - 1],
    b = after[0]
  if ((b.x0 - a.x2) * ux + (b.y0 - a.y2) * uy < 3) return false
  runs[(i + n - 1) % n] = before
  runs[(i + 1) % n] = after
  runs[i] = [line(a.x2, a.y2, b.x0, b.y0)]
  return true
}
const angleOf = (x, y) => Math.atan2(y, x)
const half = (a) => {
  // Undirected angle in (-90°, 90°].
  while (a <= -Math.PI / 2) a += Math.PI
  while (a > Math.PI / 2) a -= Math.PI
  return a
}
/** Where two strokes meet in a point, as in the middle of 3, the sides part from each other. That is no end. */
function forks(runs, { i, la, lb, dir }, T) {
  const n = runs.length,
    [before, after] = [runs[(i + n - 1) % n], runs[(i + 1) % n]],
    turn = ([x, y], k) => k * Math.atan2(dir[0] * y - dir[1] * x, dir[0] * x + dir[1] * y)
  return [T, T + 60, T + 120, T + 180].some((far) => {
    const [ax, ay] = directionAt(before, Math.max(la * 0.1, la - far)),
      [bx, by] = directionAt(after, Math.min(lb * 0.9, far))
    return turn([ax, ay], -1) > 36 * RAD && turn([-bx, -by], 1) > 36 * RAD
  })
}
function recutEnds(strokes, ctx) {
  const { p, T, name, kind } = ctx
  const opens = name in OPENS
  // The leg of R bends right up to its foot, which stands on the baseline and stays there.
  if (name === 'R') return
  for (const contour of strokes)
    // Which ends are none is settled first. A new cut makes the sides of the next end shorter.
    for (const e of ends(contour, ctx).filter((e) => !e.curve || !forks(contour.runs, e, T))) {
      if (e.curve) {
        const open = opens ? (p.aperture / 100) * e.curve : 0
        if (!open && !p.terminal && !p.roundness) continue
        const travel = angleOf(...e.dir)
        // Angles relative to the stroke. A square cut sits at 90 degrees.
        const rel = (a) => {
          let r = a - travel
          while (r <= 0) r += Math.PI
          while (r > Math.PI) r -= Math.PI
          return r
        }
        const own = rel(angleOf(...e.cut))
        const flat = Math.abs(half(angleOf(...e.cut))) < Math.PI / 4
        let far = rel(flat ? Math.PI / 2 : 0)
        // Cross the square cut on the way to the other axis.
        if ((own - Math.PI / 2) * (far - Math.PI / 2) > 0) far = Math.PI - own
        // Only diagonal strokes can lean past the square cut.
        const slanted = clamp((Math.abs(Math.sin(2 * travel)) - 0.25) * 1.8, 0, 1)
        far = mix(Math.PI / 2, clamp(far, 47 * RAD, 133 * RAD), slanted)
        const t = p.terminal / 50
        let cut = t <= 1 ? mix(own, Math.PI / 2, t) : mix(Math.PI / 2, far, t - 1)
        cut = mix(own, mix(cut, Math.PI / 2, bell(p.roundness / 100) * 0.9), e.curve)
        // Move the cut along the stroke for the aperture.
        const runs = contour.runs,
          n = runs.length
        const before = runs[(e.i + n - 1) % n],
          after = runs[(e.i + 1) % n]
        let px = e.x,
          py = e.y,
          swing = 0
        if (open < 0 || open > 0) {
          const d = Math.abs(open) * (T * 0.5 + 62)
          if (open > 0) {
            const la = Math.min(d, e.la * 0.5),
              lb = Math.min(d * (e.lb / Math.max(e.la, 1)) ** 0.35, e.lb * 0.5)
            // The end stops where the cut would run along an edge and leave a long thin tip.
            const steep = (path, d) =>
              Math.abs(
                Math.sin(travel + cut - angleOf(...directionAt(path, clamp(d, 0, measure(path))))),
              )
            // Another end may have shortened this side at its other end.
            const long = ctx.mixed ? measure(before) : e.la,
              fits = (k) =>
                Math.min(steep(before, long - la * k - T * 0.3), steep(after, lb * k + T * 0.3)) >
                SHALLOW,
              // A notch behind the end needs its ink, or a 5 would lose its bowl.
              notches = runs.flatMap((run, i) =>
                turnBetween(runs[(i + n - 1) % n], run) > 20 * RAD ? [[run[0].x0, run[0].y0]] : [],
              ),
              ink = (k) => {
                const [ax, ay] = pointAlong(before, long - la * k),
                  [bx, by] = pointAlong(after, lb * k),
                  [dx, dy] = [bx - ax, by - ay]
                return Math.min(
                  ...notches.map(([x, y]) => {
                    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1)
                    return Math.hypot(ax + dx * t - x, ay + dy * t - y)
                  }),
                )
              },
              least = Math.min(T * 0.75, ink(0) * 0.8)
            let k = 1
            if (ctx.mixed) {
              // On from the tip, because behind such an edge the cut would fit again.
              k = 0
              while (k < 0.99 && fits(k + 0.05) && ink(k + 0.05) > least) k += 0.05
            } else while (k > 0.05 && !fits(k)) k -= 0.05
            const a = pointAlong(before, long - la * k),
              b = pointAlong(after, lb * k)
            px = (a[0] + b[0]) / 2
            py = (a[1] + b[1]) / 2
          } else {
            const free = cast(ctx.ink, e.x, e.y, ...e.dir, 1200, 4)
            const bend = curl(before, true) + curl(after, false)
            let go = Math.min(d, free * 0.33)
            // Some typefaces of a mixture end their curves straight. Those grow no wider than the letter.
            while (ctx.mixed && go > 1 && strays(e, travel, bend / 2, go, ctx)) go *= 0.85
            swing = clamp((bend / 2) * go, -0.9, 0.9)
            const m = travel + swing / 2
            px += Math.cos(m) * go
            py += Math.sin(m) * go
          }
        }
        let angle = travel + cut
        const heads = travel + swing
        let r = angle - heads
        while (r <= 0) r += Math.PI
        while (r > Math.PI) r -= Math.PI
        r = clamp(r, 36 * RAD, 144 * RAD)
        angle = heads + r
        // Retreat towards the original cut when the geometry runs out.
        for (const k of [1, 0.6, 0.3]) {
          const a = travel + mix(own, angle - travel, k)
          if (
            recut(contour, e, mix(e.x, px, k), mix(e.y, py, k), Math.cos(a), Math.sin(a), T * 1.5 + 130)
          )
            break
        }
      } else if (p.stemCut && kind === 'lower' && e.dir[1] > 0.55 && !p.serif) {
        // Keep the right corner on the guide line and lower the left one.
        const s = contour.runs[e.i][0]
        const [x, y] = s.x2 > s.x0 ? [s.x2, s.y2] : [s.x0, s.y0]
        const a = angleOf(...e.cut) + p.stemCut * RAD
        recut(contour, e, x, y, Math.cos(a), Math.sin(a), T * 1.4 + 40)
      }
    }
}
/** All strokes in straight pieces, and how far along its contour each of them starts. */
const linesOf = (strokes) =>
  new Map(
    strokes.map((contour) => {
      const pieces = [],
        starts = []
      let whole = 0
      for (const run of contour.runs) {
        starts.push(whole)
        for (const s of run)
          for (let k = 0, n = s.q ? 6 : 1; k < n; k++) {
            const [x0, y0] = at(s, k / n),
              [x1, y1] = at(s, (k + 1) / n),
              long = Math.hypot(x1 - x0, y1 - y0)
            if (long < 1e-6) continue
            pieces.push({ x0, y0, ex: (x1 - x0) / long, ey: (y1 - y0) / long, long, start: whole })
            whole += long
          }
      }
      return [contour, { pieces, starts, whole }]
    }),
  )
/**
 * In a low or narrow cut, an end can run into the stroke ahead of it, as in a heavy s. Then it stops
 * before that stroke. Only for letters whose strokes do not overlap by themselves.
 */
function freeEnds(raw, ctx) {
  const strokes = raw.map((contour) => gather(toRuns(contour), ctx.T)),
    least = clamp(ctx.T * 0.1, 8, 18),
    lines = linesOf(strokes)
  let moved = false
  for (const contour of strokes)
    for (const e of ends(contour, ctx)) {
      const s = contour.runs[e.i][0],
        [dx, dy] = e.dir,
        own = lines.get(contour),
        back = Math.min(90, ctx.T * 0.6 + 30, Math.min(e.la, e.lb) * 0.7)
      let far = Infinity
      for (const t of [0.04, 0.25, 0.5, 0.75, 0.96]) {
        // From inside the stroke towards its end, and on to the first edge that leads into ink.
        const x = mix(s.x0, s.x2, t) - dx * back,
          y = mix(s.y0, s.y2, t) - dy * back
        let near = far,
          depth = 0,
          twice = 0
        for (const line of lines.values())
          for (const { x0, y0, ex, ey, long, start } of line.pieces) {
            const facing = ey * dx - ex * dy
            if (Math.abs(facing) < 1e-9) continue
            const way = ((x0 - x) * ey - (y0 - y) * ex) / facing,
              along = ((x0 - x) * dy - (y0 - y) * dx) / facing
            if (way < 0 || along < 0 || along >= long) continue
            depth -= Math.sign(facing)
            if (way > back - 0.5) twice -= Math.sign(facing)
            if (facing < 0.2 || way - back >= near) continue
            if (line === own) {
              const d = Math.abs(own.starts[e.i] + e.L * t - start - along)
              if (Math.min(d, own.whole - d) < back + e.L) continue
            }
            near = way - back
          }
        // Where two strokes part behind the end, as in v, the way starts in the white. An end that ran
        // into another stroke lies on ink twice.
        if (depth > 0 && (near >= 0 || twice > 1)) far = near
      }
      if (far > least - 0.2) continue
      const by = Math.min(least - far, Math.min(e.la, e.lb) * 0.6)
      if (recut(contour, e, e.x - dx * by, e.y - dy * by, ...e.cut, ctx.T * 1.5 + 130)) moved = true
    }
  return moved ? strokes.map((c) => c.runs.flat()) : raw
}
/** The white ahead of an end, and how much of the way there an earlier end gains. */
function ahead(contour, e, lines) {
  const s = contour.runs[e.i][0],
    n = contour.runs.length,
    before = heading(contour.runs[(e.i + n - 1) % n].at(-1), 1),
    after = heading(contour.runs[(e.i + 1) % n][0], 0),
    own = lines.get(contour),
    from = own.starts[e.i]
  let best = { far: Infinity, cos: 1 }
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const [x, y] = [mix(s.x0, s.x2, t), mix(s.y0, s.y2, t)],
      edges = t === 0 ? [before, e.cut] : t === 1 ? [e.cut, after] : [e.cut],
      // A corner goes back along its side, the rest of the cut along the stroke.
      [gx, gy] = t === 0 ? before : t === 1 ? [-after[0], -after[1]] : e.dir
    for (const line of lines.values())
      for (const { x0, y0, ex, ey, long, start } of line.pieces) {
        const along = clamp((x - x0) * ex + (y - y0) * ey, 0, long),
          [dx, dy] = [x0 + ex * along - x, y0 + ey * along - y],
          far = Math.hypot(dx, dy)
        if (far >= best.far || far < 0.05) continue
        const [ux, uy] = [dx / far, dy / far],
          cos = ux * gx + uy * gy
        // Through the white, and against an edge that faces the end. White lies to the left of an edge.
        if (cos < 0.12 || ey * ux - ex * uy < 0.35) continue
        if (!edges.some(([hx, hy]) => hx * uy - hy * ux > 0)) continue
        if (line === own) {
          const way = Math.abs(from + e.L * t - start - along)
          if (Math.min(way, own.whole - way) < far * 3 + e.L) continue
        }
        best = { far, cos }
      }
  }
  return best
}
/** Ends of a mixture stop earlier when they come too close to another stroke, as in its blackest e and s. */
function clearEnds(strokes, ctx) {
  const { T } = ctx,
    least = clamp(T * 0.1, 8, 18)
  for (let round = 0; round < 4; round++) {
    const lines = linesOf(strokes)
    let calm = true
    for (const contour of strokes)
      for (const e of ends(contour, ctx)) {
        // A stem keeps standing on its line.
        if (Math.abs(e.cut[1]) < 0.05 && [0, ctx.box[1], ctx.box[3]].some((y) => Math.abs(e.y - y) < 3))
          continue
        const { far, cos } = ahead(contour, e, lines)
        if (far > least - 0.2) continue
        const by = Math.min((least - far) / Math.max(cos, 0.35), Math.min(e.la, e.lb) * 0.3, T * 0.5)
        if (recut(contour, e, e.x - e.dir[0] * by, e.y - e.dir[1] * by, ...e.cut, T * 1.5 + 130))
          calm = false
      }
    if (calm) return
  }
}
/** Whether an end that goes on along its bend leaves the width of its letter. */
function strays({ x, L, cut }, travel, bend, go, { box, T, slope }) {
  const wide = (Math.abs(cut[0]) * L) / 2 + Math.abs(slope) * T
  for (const k of [0.5, 1]) {
    const by = Math.cos(travel + (bend * go * k) / 2) * go * k
    if (x + by + wide > box[2] + T * 0.15 || x + by - wide < box[0] - T * 0.15) return true
  }
  return false
}
/** Signed curvature near one end of a side. */
function curl(path, atEnd) {
  const s = atEnd ? path[path.length - 1] : path[0]
  if (!s.q) return 0
  const [ax, ay] = heading(s, 0),
    [bx, by] = heading(s, 1)
  const k =
    Math.atan2(ax * by - ay * bx, ax * bx + ay * by) / (Math.hypot(s.x2 - s.x0, s.y2 - s.y0) || 1)
  return clamp(atEnd ? k : -k, -0.012, 0.012)
}
/** Bend both sides outwards before the cut, like a chisel leaving the stone. */
function flareEnds(strokes, ctx) {
  const { p, T } = ctx
  for (const contour of strokes)
    for (const e of ends(contour, ctx)) {
      const { runs } = contour,
        n = runs.length,
        s = runs[e.i][0]
      const k = p.flare / 100,
        // Thin strokes get a smaller swelling, or their ends would weigh more than the letter.
        amount =
          (k > 0 ? k * (e.L * 0.13 + Math.min(11, e.L * 0.2)) : k * e.L * 0.33) *
          (s.end ? (e.type === 'curve' ? 0.4 : 1) : mix(1, 0.4, e.curve))
      const wing = (path, atEnd, sign) => {
        const total = measure(path)
        // A stem gives each of its ends one half, so both flares match.
        const near = atEnd ? path[path.length - 1] : path[0]
        const side = near.q ? 0 : Math.hypot(near.x2 - near.x0, near.y2 - near.y0)
        const full = path.length === 1 ? total / 2 : total * 0.62
        const L = Math.min(Math.abs(side - full) < T ? Math.min(full, side) : full, T * 1.4 + 150)
        let grow = amount * clamp(L / (T * 0.7 + 60), 0, 1)
        // Horizontal arms keep their outer edge on the guide line.
        if (e.type === 'arm' || (e.type === 'curve' && Math.abs(e.cut[1]) > 0.7)) {
          const y = atEnd ? s.y0 : s.y2
          const outward = e.cut[1] * sign > 0 ? ctx.box[3] - y : y - ctx.box[1]
          if (outward < T * 0.2) grow = 0
        }
        if (Math.abs(grow) < 0.4) return path
        if (side < L) {
          // Shift every point of a bent side a little less than the last.
          const marks = []
          let d = 0
          const list = atEnd ? [...path].reverse() : path
          for (const q of list) {
            const len = Math.hypot(q.x2 - q.x0, q.y2 - q.y0)
            marks.push([d, d + len / 2, d + len])
            d += len
          }
          const pull = (at) => (at < L ? (1 - at / L) ** 2 * grow * sign : 0)
          const next = list.map((q, i) => {
            const [m0, m1, m2] = (atEnd ? [marks[i][2], marks[i][1], marks[i][0]] : marks[i]).map(pull)
            const [cx, cy] = e.cut
            return {
              ...q,
              x0: q.x0 + cx * m0,
              y0: q.y0 + cy * m0,
              x1: q.x1 + cx * m1,
              y1: q.y1 + cy * m1,
              x2: q.x2 + cx * m2,
              y2: q.y2 + cy * m2,
            }
          })
          return atEnd ? next.reverse() : next
        }
        const kept = atEnd ? trim(path, 0, L) : trim(path, L, 0)
        const root = atEnd ? kept[kept.length - 1] : kept[0]
        const [rx, ry] = atEnd ? [root.x2, root.y2] : [root.x0, root.y0]
        const [tx, ty] = atEnd ? [s.x0, s.y0] : [s.x2, s.y2]
        const cx = tx + e.cut[0] * sign * grow,
          cy = ty + e.cut[1] * sign * grow
        // The handle stays on the old side so the stem leaves smoothly.
        const [mx, my] = pointAlong(path, atEnd ? total - L * 0.34 : L * 0.34)
        return atEnd ? [...kept, quad(rx, ry, mx, my, cx, cy)] : [quad(cx, cy, mx, my, rx, ry), ...kept]
      }
      const a = wing(runs[(e.i + n - 1) % n], true, -1),
        b = wing(runs[(e.i + 1) % n], false, 1)
      runs[(e.i + n - 1) % n] = a
      runs[(e.i + 1) % n] = b
      const q = a[a.length - 1],
        r = b[0]
      runs[e.i] = [{ ...line(q.x2, q.y2, r.x0, r.y0), end: e.type }]
    }
}
function addSerifs(strokes, ctx) {
  const { p, T, H, name, kind, box, fill } = ctx
  if (kind === 'other' || NO_SERIF.has(name)) return strokes
  const thick = fill && !p.serif ? H : Math.max(12, mix(H, T, 0.3) * (p.serifWeight / 100))
  const reach = Math.max((p.serif / 100) * (T * 0.55 + 62), (fill * 0.78 - T) / 2),
    curve = (p.bracket / 100) * reach * 0.95,
    left = (contour) => bounds([contour.runs.flat()])[0],
    // The stroke that stands for a caron beside a letter is a mark, not a stem.
    mark = /^[dtlL]caron/.test(name) && strokes.reduce((a, b) => (left(b) > left(a) ? b : a))
  return strokes.map((contour) => {
    const feet = new Map()
    if (contour.round || contour === mark) return contour
    for (let i = 0; i < contour.runs.length; i++) {
      const e = findEnd(contour.runs, i, ctx) ?? wedge(contour.runs, i, ctx)
      if (!e || e.type === 'curve') continue
      const flat = Math.abs(e.cut[1]) < 0.3,
        up = e.dir[1] > 0
      let sides
      if (e.type === 'arm') {
        if (!BEAKS.has(name) || flat) continue
        sides = [1, 1]
      } else {
        if (!flat) continue
        // Only ends that sit on a guide line get a foot.
        const near = up ? box[3] - e.y : Math.min(Math.abs(e.y), Math.abs(e.y - box[1]))
        const body = up && kind === 'lower' ? Math.abs(e.y - ctx.top) : near
        if (Math.min(near, body) > T * 0.25 + 12) continue
        sides = [1, 1]
        // Two strokes that meet in a point are not a stem, however steep they are.
        if (up ? name === 'A' : /^[VWvw]$/.test(name)) continue
        if (up) {
          if (/^([tf](_|$)|one|four)/.test(name)) continue
          // Upright stems get a flag to the left, the slanted strokes of v, w and y a full foot.
          if (kind === 'lower' && e.type === 'stem' && !/^[vwy]$/.test(name)) sides = [1, 0]
        }
      }
      const s = contour.runs[i][0]
      // A stem cut turns the slab on top of small letters into a flag.
      const tilt =
          p.stemCut && up && kind === 'lower' && e.type === 'stem' ? Math.tan(p.stemCut * RAD * 0.8) : 0,
        right = Math.max(s.x0, s.x2),
        drop = (x) => tilt * Math.max(0, right - x)
      const inX = e.type === 'arm' ? -Math.sign(e.dir[0]) : 0,
        inY = e.type === 'arm' ? 0 : -Math.sign(e.dir[1])
      // For clockwise ink the start of a top edge is on the left.
      const plan = (path, atEnd, x, y, ex, ey, allowed) => {
        if (!allowed) return null
        // In a black and narrow E, F or L, the foot is as wide as the letter. Its far side ends the arm.
        const next = contour.runs.indexOf(path)
        if (e.type !== 'arm' && findEnd(contour.runs, next, ctx)?.type === 'arm') return null
        if (e.wedge && !e.wedge.includes(atEnd)) return null
        if (e.type === 'arm') {
          const edge = ey > 0 ? box[3] - y : y - box[1]
          if (edge < thick * 0.9) return null
        }
        const side = measure(path)
        const [hx, hy] = atEnd ? heading(path[path.length - 1], 1) : heading(path[0], 0)
        const lean = atEnd ? -(hx * inX + hy * inY) : hx * inX + hy * inY
        if (lean < 0.5) return null
        // Look for neighbouring strokes from the side of the stem, which may be slanted.
        const [fx, fy] = pointAlong(path, atEnd ? side - thick / 2 / lean : thick / 2 / lean)
        const free = cast(ctx.ink, fx + ex, fy + ey, ex, ey, 1200, 1.5)
        const len = Math.min(
          e.type === 'arm' ? reach * 0.8 : reach,
          free * (name === 'm' || name === 'M' || name === 'W' || name === 'w' ? 0.33 : 0.4),
        )
        if (len < 7 || free < T * 0.62) return null
        const down = (thick + drop(x)) / lean
        const br = Math.min(curve, len * 0.94, Math.max(0, side * 0.45 - down))
        if (side < down + 4) return null
        const root = pointAlong(path, atEnd ? side - down : down)
        ctx.roots.push(root)
        const high = pointAlong(path, atEnd ? side - down - br : down + br)
        return { len, down, br, root, high, x, y, ex, ey, drop, tilt }
      }
      const [cx, cy] = e.type === 'arm' ? [0, Math.sign(e.cut[1])] : [Math.sign(e.cut[0]), 0]
      const n = contour.runs.length
      const leftFirst = s.x0 < s.x2
      const a = plan(
          contour.runs[(i + n - 1) % n],
          true,
          s.x0,
          s.y0,
          -cx,
          -cy,
          leftFirst ? sides[0] : sides[1],
        ),
        b = plan(contour.runs[(i + 1) % n], false, s.x2, s.y2, cx, cy, leftFirst ? sides[1] : sides[0])
      if (a || b) feet.set(i, { a, b, inX, inY, s })
    }
    if (!feet.size) return contour
    const n = contour.runs.length,
      runs = contour.runs.map((r) => r)
    for (const [i, { a, b }] of feet) {
      if (a) runs[(i + n - 1) % n] = trim(runs[(i + n - 1) % n], 0, a.down + a.br)
      if (b) runs[(i + 1) % n] = trim(runs[(i + 1) % n], b.down + b.br, 0)
    }
    const out = []
    for (let i = 0; i < n; i++) {
      const f = feet.get(i)
      if (!f) {
        out.push(runs[i])
        continue
      }
      const { a, b, inX, inY, s } = f
      const path = []
      const foot = (q) => {
        const tipX = q.x + q.ex * q.len,
          tipY = q.y + q.ey * q.len - q.drop(q.x + q.ex * q.len)
        const inner = [tipX + inX * thick, tipY + inY * thick]
        const soft = [q.root[0] + q.ex * q.br, q.root[1] + q.ey * q.br - q.tilt * q.br]
        return { tip: [tipX, tipY], inner, soft }
      }
      if (a) {
        const f1 = foot(a)
        if (a.br > 1) path.push([quad(...a.high, ...a.root, ...f1.soft)])
        const from = a.br > 1 ? f1.soft : a.root
        path.push([line(...from, ...f1.inner)], [line(...f1.inner, ...f1.tip)])
        path.push([line(...f1.tip, ...(b ? foot(b).tip : [s.x2, s.y2]))])
      } else path.push([line(s.x0, s.y0, ...foot(b).tip)])
      if (b) {
        const f2 = foot(b)
        path.push([line(...f2.tip, ...f2.inner)])
        path.push([line(...f2.inner, ...(b.br > 1 ? f2.soft : b.root))])
        if (b.br > 1) path.push([quad(...f2.soft, ...b.root, ...b.high)])
      }
      out.push(...path)
    }
    return { runs: out, round: false }
  })
}
/** Flat vertices such as the upper left of N, where only one side is upright. */
function wedge(runs, i, ctx) {
  const n = runs.length,
    run = runs[i]
  if (n < 4 || run.length !== 1 || run[0].q || ctx.kind !== 'upper') return null
  const s = run[0],
    L = Math.hypot(s.x2 - s.x0, s.y2 - s.y0)
  if (L > ctx.T * 2.4 + 20 || L < 8 || Math.abs(s.y2 - s.y0) > 2) return null
  const before = runs[(i + n - 1) % n],
    after = runs[(i + 1) % n]
  if (turnBetween(before, run) > -0.4 || turnBetween(run, after) > -0.4) return null
  const lean = Math.sin(Math.atan(ctx.slope))
  const upright = (path, atEnd) =>
    Math.abs(Math.abs(heading(path[atEnd ? path.length - 1 : 0], atEnd ? 1 : 0)[0]) - Math.abs(lean)) <
      0.05 && measure(path) > ctx.T
  const sides = []
  if (upright(before, true)) sides.push(true)
  if (upright(after, false)) sides.push(false)
  if (!sides.length) return null
  return {
    i,
    L,
    cut: heading(s, 0),
    dir: [0, s.x2 > s.x0 ? 1 : -1],
    type: 'stem',
    wedge: sides,
    x: (s.x0 + s.x2) / 2,
    y: s.y0,
  }
}
/**
 * Gaps through every counter. Each one cuts the stroke around its counter, so the tail of g, the
 * slash of % and the figure in a circle stay whole.
 */
function bridges(shape, { p, T, slope }) {
  const boxOf = new Map(shape.map((c) => [c, bounds([c])]))
  const solids = shape.filter((c) => area(c) <= 0),
    holes = new Map(solids.map((c) => [c, []]))
  for (const c of shape) {
    if (area(c) <= 0) continue
    const [l, b, r, t] = boxOf.get(c)
    const around = solids
      .filter((o) => {
        const q = boxOf.get(o)
        return q[0] <= l && q[1] <= b && q[2] >= r && q[3] >= t
      })
      .sort((a, b) => area(b) - area(a))[0]
    if (around) holes.get(around).push(c)
  }
  return solids.flatMap((solid) => {
    const mine = holes.get(solid),
      group = [solid, ...mine],
      all = boxOf.get(solid)
    const cuts = []
    for (const c of mine) {
      const b = boxOf.get(c),
        w = b[2] - b[0]
      if (w < 12 || b[3] - b[1] < 12) continue
      const cx = (b[0] + b[2]) / 2,
        gap = Math.min((p.stencil / 100) * (T * 0.7 + 26), w * 0.82) / 2
      // Counters above each other share one straight cut. Two that are close would leave a needle.
      const same = cuts.find((o) => {
        const far = Math.abs(o.cx - cx),
          half = Math.min(w, o.b[2] - o.b[0]) / 2
        return far < 24 + gap * 2 || (far < T * 0.6 + gap * 2 && far / 2 < half - gap)
      })
      if (!same) cuts.push({ cx, b, gap })
      else if (Math.abs(same.cx - cx) >= 24) same.cx = (same.cx + cx) / 2
    }
    if (!cuts.length) return group
    // Where the stroke beyond the edge of a counter ends.
    const beyond = (cx, y, dy) => {
      const from = y - dy * 2,
        near = cast(group, cx, from, 0, dy, 2000)
      return from + dy * (cast(group, cx, from, 0, dy, 2000, near + 1) + 12)
    }
    const boxes = cuts.map(({ cx, b, gap }) => {
      const mid = (b[1] + b[3]) / 2,
        tail = all[1] < -60 && b[1] > -20
      const y0 = Math.max(all[1] - 20, cuts.length > 1 || tail ? beyond(cx, b[1], -1) : -Infinity),
        y1 = Math.min(all[3] + 20, cuts.length > 1 ? beyond(cx, b[3], 1) : Infinity)
      const x = (y, d) => cx + (y - mid) * slope + d
      return polygon([
        [x(y0, -gap), y0],
        [x(y0, gap), y0],
        [x(y1, gap), y1],
        [x(y1, -gap), y1],
      ])
    })
    // A cut close to the edge of a stroke leaves crumbs behind.
    const least = Math.max(7, T * 0.09)
    return (
      unite([...group, ...boxes])?.filter((c) => area(c) > 0 || -2 * area(c) > least * measure(c)) ??
      group
    )
  })
}

/** Radii on convex corners, notches or fillets where strokes meet. */
function finishCorners(shape, ctx) {
  const { p, T, H, glyph } = ctx
  const soft = p.roundness / 100,
    radius = (p.corner / 100) * T * 0.5,
    fill = (p.inner / 100) * T * 0.55
  const deep = (p.traps / 100) * (Math.min(T, H * 1.25) * 0.5 + 5)
  const handle = p.cornerShape / 100
  const traps = []
  const planned = shape.map((contour) => {
    const c = toRuns(contour)
    if (c.round) return null
    const caps = new Map(ends(c, ctx).map((e) => [e.i, e]))
    for (const e of caps.values()) glyph.caps.push({ x: e.x, y: e.y, type: e.type, dir: e.dir, L: e.L })
    let runs = c.runs
    // A join often ends in a tiny floor. Treat it as one corner.
    const lengths = runs.map(measure)
    const skip = new Set()
    if (deep || fill)
      for (let i = 0; i < runs.length && runs.length - skip.size > 3; i++) {
        const n = runs.length
        if (lengths[i] > T * 0.2 + 2) continue
        const a = turnBetween(runs[(i + n - 1) % n], runs[i]),
          b = turnBetween(runs[i], runs[(i + 1) % n])
        if (a > 0.2 && b > 0.2) skip.add(i)
      }
    if (skip.size) {
      const n = runs.length,
        next = runs.map((r) => r)
      for (const i of skip) {
        const s = runs[i],
          x = (s[0].x0 + s[s.length - 1].x2) / 2,
          y = (s[0].y0 + s[s.length - 1].y2) / 2
        const prev = (i + n - 1) % n,
          foll = (i + 1) % n
        next[prev] = weld(next[prev], true, x, y)
        next[foll] = weld(next[foll], false, x, y)
      }
      const capAt = new Map()
      runs = []
      next.forEach((r, i) => {
        if (skip.has(i)) return
        if (caps.has(i)) capAt.set(runs.length, caps.get(i))
        runs.push(r)
      })
      caps.clear()
      for (const [k, v] of capAt) caps.set(k, v)
    }
    const n = runs.length,
      size = runs.map(measure),
      tips = ctx.mixed ? pointed(runs, caps, T) : new Map(),
      // Inside a counter, rounding stops at the largest circle that fits, or the eye of e would close.
      fillet = Math.min(fill, area(contour) > 0 ? inscribed(contour) * 0.9 : Infinity)
    const plans = runs.map((run, i) => {
      const prev = (i + n - 1) % n
      const turn = turnBetween(runs[prev], run),
        bend = Math.abs(turn)
      const x = run[0].x0,
        y = run[0].y0
      if (turn > 0) {
        if (bend < 24 * RAD) return null
        const [ax, ay] = heading(runs[prev][runs[prev].length - 1], 1),
          [bx, by] = heading(run[0], 0)
        // Into the ink, along the bisector of the crotch.
        let ix = ax - bx,
          iy = ay - by
        const w = Math.hypot(ix, iy)
        if (w < 1e-3) return null
        ix /= w
        iy /= w
        glyph.joins.push({ x, y, dx: ix, dy: iy, bend })
        const opening = Math.PI - bend
        // Tight crotches clog first. A shallow notch in an open join, such as those of T and e, looks
        // like a slip of the pen, so these only get theirs once the cuts are large enough to look meant.
        const wide = clamp((opening / RAD - 57) / 6, 0, 1),
          share = 1 - wide * (1 - clamp((p.traps - 36) / 4, 0, 1))
        // A foot is open to both sides, so a notch would only tear it off.
        if (deep && share && !ctx.roots.some((q) => Math.hypot(q[0] - x, q[1] - y) < 4)) {
          const room = cast(ctx.ink, x + ix * 0.5, y + iy * 0.5, ix, iy, 1500, 2)
          const d = Math.min(share * deep * mix(1.2, 0.5, clamp(opening / 2, 0, 1)), room * 0.34)
          return {
            kind: 'trap',
            a: 0,
            b: 0,
            ratio: mix(0.22, 1.15, p.trapWidth / 100),
            x,
            y,
            ix,
            iy,
            d,
            blunt: p.trapShape / 100,
          }
        }
        if (!fillet) return null
        const d = fillet * Math.min(1.6, Math.tan(bend / 2))
        return {
          kind: 'round',
          a: d,
          b: d,
          x,
          y,
          bend,
          handle: 0.5,
        }
      }
      if (bend < 20 * RAD) return null
      const at = caps.has(i) || (tips.has(i) && !caps.has(prev)) ? i : prev,
        end = soft * (caps.get(at)?.L ?? 0) * 0.5,
        tip = tips.get(at),
        circle = tip ? Math.min(tip.room, soft * T * 0.5) : 0,
        own = tip ? mix(end, circle * Math.tan(bend / 2), tip.share) : end
      const r = Math.max(own, radius * Math.min(1.5, Math.tan(bend / 2)))
      if (r < 0.3) return null
      return {
        kind: 'round',
        a: r,
        b: r,
        x,
        y,
        bend,
        handle: Math.max(end, circle) > radius ? 0.5 : handle,
      }
    })
    const cutsHere = plans.filter((q) => q?.kind === 'trap')
    traps.push(...cutsHere)
    return { runs, plans, size }
  })
  // Opposite notches share the ink between them.
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < traps.length; i++)
      for (let j = i + 1; j < traps.length; j++) {
        const a = traps[i],
          b = traps[j],
          dx = b.x - a.x,
          dy = b.y - a.y,
          gap = Math.hypot(dx, dy)
        if (gap < 1 || gap > T * 2.4) continue
        const reach =
          Math.max(0, (a.ix * dx + a.iy * dy) / gap) * a.d +
          Math.max(0, -(b.ix * dx + b.iy * dy) / gap) * b.d
        const most = gap * 0.52
        if (reach > most) {
          a.d *= most / reach
          b.d *= most / reach
        }
      }
  for (const q of traps) q.a = q.b = q.d * q.ratio
  return planned.map((item, index) => {
    if (!item) return shape[index]
    const { runs, plans, size } = item,
      n = runs.length
    for (let i = 0; i < n; i++) {
      const from = plans[i]?.b ?? 0,
        to = plans[(i + 1) % n]?.a ?? 0,
        room = size[i]
      if (from + to > room) {
        const k = room / (from + to)
        if (plans[i]) plans[i].b *= k
        if (plans[(i + 1) % n]) plans[(i + 1) % n].a *= k
      }
    }
    const out = []
    const bodies = runs.map((r, i) => {
      const d0 = plans[i]?.b ?? 0,
        d1 = plans[(i + 1) % n]?.a ?? 0
      if (d0 + d1 > size[i] - 0.05) {
        const [x, y] = pointAlong(r, d0)
        return { from: [x, y], to: [x, y], segs: [], in: directionAt(r, d0), out: directionAt(r, d0) }
      }
      const segs = d0 || d1 ? trim(r, d0, d1) : r
      const a = segs[0],
        b = segs[segs.length - 1]
      return { from: [a.x0, a.y0], to: [b.x2, b.y2], segs, in: heading(a, 0), out: heading(b, 1) }
    })
    for (let i = 0; i < n; i++) {
      const plan = plans[i],
        body = bodies[i]
      const prev = bodies[(i + n - 1) % n]
      if (plan) {
        const [ax, ay] = prev.to,
          [bx, by] = body.from
        if (plan.kind === 'trap') {
          const { x, y, ix, iy, d, blunt } = plan
          const px = x + ix * d,
            py = y + iy * d
          const half = blunt * 0.3 * Math.hypot(bx - ax, by - ay)
          if (half > 1) {
            const w = Math.hypot(bx - ax, by - ay) || 1,
              ux = (bx - ax) / w,
              uy = (by - ay) / w
            out.push(
              line(ax, ay, px - ux * half, py - uy * half),
              line(px - ux * half, py - uy * half, px + ux * half, py + uy * half),
              line(px + ux * half, py + uy * half, bx, by),
            )
          } else out.push(line(ax, ay, px, py), line(px, py, bx, by))
        } else out.push(...bend(ax, ay, prev.out, bx, by, body.in, plan))
      }
      out.push(...body.segs)
    }
    return out
  })
}
/**
 * Tips that point up or down, such as the top of an A and the foot of a v, round off together with the ends
 * of strokes. `room` is the radius of the circle that fits into their level edge, and `share` how much of a
 * tip it is. Steep sides make it more and more the end of a stroke.
 */
function pointed(runs, caps, T) {
  const n = runs.length,
    found = new Map(),
    ramp = (v, from, to) => clamp((v - from) / (to - from), 0, 1)
  runs.forEach((run, i) => {
    if (n < 3 || run.length !== 1 || run[0].q) return
    const [{ x0, y0, x2, y2 }] = run,
      long = measure(run),
      [before, after] = [runs[(i + n - 1) % n], runs[(i + 1) % n]],
      turns = [turnBetween(before, run), turnBetween(run, after)],
      open = 180 + (turns[0] + turns[1]) / RAD,
      [up, down] = [heading(before.at(-1), 1)[1], heading(after[0], 0)[1]]
    if (Math.max(...turns) > -20 * RAD || up * down > 0) return
    const share =
      ramp(open, ...(caps.has(i) ? [20, 34] : [12, 16])) *
      ramp(long / T, 2.4, 2) *
      ramp(Math.abs(y2 - y0) / (Math.abs(x2 - x0) + 1e-9), 0.15, 0.1) *
      ramp(Math.min(Math.abs(up), Math.abs(down)), 0.5, 0.6) *
      ramp(Math.min(measure(before), measure(after)) / T, 0.6, 0.9)
    if (share)
      found.set(i, { room: long / turns.reduce((sum, turn) => sum + Math.tan(-turn / 2), 0), share })
  })
  return found
}
/** About the radius of the largest circle inside a contour. */
function inscribed(contour) {
  const [l, b, r, t] = bounds([contour])
  return Math.min(
    (r - l) / 2,
    (t - b) / 2,
    (2 * Math.abs(area(contour))) / Math.max(1, measure(contour)),
  )
}
function directionAt(path, d) {
  let left = d
  for (const s of path) {
    const len = Math.hypot(s.x2 - s.x0, s.y2 - s.y0)
    if (left <= len) return heading(s, len ? left / len : 0)
    left -= len
  }
  return heading(path[path.length - 1], 1)
}
function weld(path, atEnd, x, y) {
  const out = path.map((s) => ({ ...s })),
    s = atEnd ? out[out.length - 1] : out[0]
  if (atEnd) {
    s.x2 = x
    s.y2 = y
  } else {
    s.x0 = x
    s.y0 = y
  }
  if (!s.q) {
    s.x1 = (s.x0 + s.x2) / 2
    s.y1 = (s.y0 + s.y2) / 2
  }
  return out
}
/** A corner drawn as two quadratics, from a slice through a circle to a square. */
function bend(ax, ay, [ux, uy], bx, by, [vx, vy], { handle }) {
  const gap = Math.hypot(bx - ax, by - ay)
  if (gap < 0.4) return gap > 1e-3 ? [line(ax, ay, bx, by)] : []
  if (handle < 0.02) return [line(ax, ay, bx, by)]
  const det = ux * vy - uy * vx
  let da = gap / 2,
    db = gap / 2
  if (Math.abs(det) > 0.08) {
    const s = ((bx - ax) * vy - (by - ay) * vx) / det,
      t = ((bx - ax) * uy - (by - ay) * ux) / det
    if (s > 0 && t < 0 && s < gap * 3 && -t < gap * 3) {
      da = s
      db = -t
    }
  }
  const phi = Math.acos(clamp(ux * vx + uy * vy, -1, 1))
  const circle = phi > 0.05 ? ((4 / 3) * Math.tan(phi / 4)) / Math.tan(Math.min(phi, 3.05) / 2) : 0.66
  const f = handle <= 0.5 ? circle * (handle / 0.5) : mix(circle, 0.94, (handle - 0.5) / 0.5)
  const c0x = ax + ux * da * f,
    c0y = ay + uy * da * f,
    c1x = bx - vx * db * f,
    c1y = by - vy * db * f
  // Halve the cubic, then approximate each half by one quadratic.
  const mx = (ax + 3 * c0x + 3 * c1x + bx) / 8,
    my = (ay + 3 * c0y + 3 * c1y + by) / 8
  const p = [
      (3 * ((ax + c0x) / 2 + (ax + 2 * c0x + c1x) / 4) - ax - mx) / 4,
      (3 * ((ay + c0y) / 2 + (ay + 2 * c0y + c1y) / 4) - ay - my) / 4,
    ],
    q = [
      (3 * ((c0x + 2 * c1x + bx) / 4 + (c1x + bx) / 2) - mx - bx) / 4,
      (3 * ((c0y + 2 * c1y + by) / 4 + (c1y + by) / 2) - my - by) / 4,
    ]
  return [quad(ax, ay, ...p, mx, my), quad(mx, my, ...q, bx, by)]
}
export { at, defaults }
