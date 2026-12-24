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
} from './geometry.js'
import { scalars, instance, advanceOf } from './masters.js'
import { controls, defaults } from './design.js'

const RAD = Math.PI / 180
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const mix = (a, b, t) => a + (b - a) * t
const bell = (t) => t * t * (3 - 2 * t)
const TURN = Math.cos(13 * RAD)
const SHALLOW = Math.sin(24 * RAD)

// Letters whose curved ends open and close, and letters with a middle.
const OPENS = new Set([
  ...'CGSces',
  'two',
  'three',
  'five',
  'six',
  'nine',
  'a.ss05',
  'G.ss07',
  'uni0186',
  'schwa',
  'Euro',
  'cent',
])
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

export const stem = (name) => name.split('.')[0]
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
      const root = stem(name)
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
  }
  /** Blend weights and the measurements every operation scales with. */
  space(weight, width, optical, ital) {
    const key = weight + ',' + width + ',' + optical + ',' + ital
    let s = this.spaces.get(key)
    if (s) return s
    const { m } = this
    const w = scalars(m, { wght: weight, wdth: width, opsz: optical, ital })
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
    s = {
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
    if (this.spaces.size > 40) this.spaces.delete(this.spaces.keys().next().value)
    this.spaces.set(key, s)
    return s
  }
  /** A finished outline. Results are kept until a relevant setting changes. */
  draw(name, design) {
    const p = settingsFor(design, name)
    const key = signature(p) + JSON.stringify(design.points?.[name] ?? '')
    const old = this.drawn.get(name)
    // An assembled letter also depends on edits to the letters inside it.
    if (
      old?.key === key &&
      (!old.glyph.base || this.draw(old.glyph.base.name, design) === old.glyph.base)
    )
      return old.glyph
    let glyph = this.build(name, p, design)
    // Once an end grows into the letter, e and 6 close and look like others. Then this letter gets less.
    for (const [settings, by] of glyph.intact === false ? GENTLER : []) {
      const less = settings.map((k) => [k, k === 'aperture' && p[k] > 0 ? p[k] : p[k] * by])
      const next = this.build(name, { ...p, ...Object.fromEntries(less) }, design)
      if (!next.intact) continue
      glyph = next
      break
    }
    this.drawn.set(name, { key, glyph })
    return glyph
  }
  /** Strokes and counters of a letter as it was drawn. They are the same in every weight. */
  whole(name) {
    if (!this.shapes.has(name)) {
      const { w } = this.space(500, 100, 50, 0)
      let g = instance(this.m, this.m.ids.get(name), w)
      if (g.kind === 2) g = instance(this.m, g.parts[0].id, w)
      const raw = fromPoints(g.xs, g.ys, g.on, g.ends)
      this.shapes.set(name, pieces(unite(raw) ?? raw))
    }
    return this.shapes.get(name)
  }
  /** `slim` takes room for slabs out of a letter with a fixed width. */
  build(name, p, design, slim = 0) {
    const { m } = this,
      id = m.ids.get(name)
    const kind = this.kinds.get(name)
    const ital = clamp(p.slant, 0, 12) / 12,
      lean = Math.tan((p.slant - ital * 12) * RAD)
    let s = this.space(p.weight, p.width, p.optical, ital)
    // Fit the letter to one fixed width by moving through the drawn widths first.
    let squeeze = 1
    // The source lets tabular figures drift apart between its drawn sizes.
    const table = /\.tf/.test(name) ? advanceOf(m, m.ids.get('two.tf'), s.w) : 0
    const natural = advanceOf(m, id, s.w)
    const goal =
      natural > 60 && p.mono ? mix(table || natural, monoWidth(s), p.mono / 100) : table || natural
    const target = goal - slim
    if (natural > 60 && p.mono && target !== natural) {
      let lo = 75,
        hi = 125
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2
        if (advanceOf(m, id, this.space(p.weight, mid, p.optical, ital).w) < target) lo = mid
        else hi = mid
      }
      const drawnWidth = Math.round((lo + hi) / 2)
      s = this.space(p.weight, drawnWidth, p.optical, ital)
      squeeze = target / advanceOf(m, id, s.w)
    }
    let g = instance(m, id, s.w)
    // A rotated copy, such as 9 from 6, gets its own points and edits.
    if (g.kind === 2 && g.parts.length === 1 && g.parts[0].matrix[0] < 0 && g.parts[0].matrix[3] < 0) {
      const part = instance(m, g.parts[0].id, s.w)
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
    if (g.kind === 2) return this.compose(name, p, design, g, s, goal, lean)
    const upright = kind === 'lower' ? 'lower' : 'upper'
    const T = s.stem[upright],
      H = s.hair[upright]

    // Heights. One map for outline points and accent anchors alike.
    const top = kind === 'lower' ? s.xh : s.cap
    const rise = kind === 'lower' ? p.xHeight : kind === 'other' ? 0 : p.capHeight
    const stretch = (top + rise) / top
    const tall = kind === 'lower' ? p.ascender : 0,
      deep = kind === 'lower' ? p.descender : 0
    const hook = Math.min(H * 1.15, (s.asc - s.xh) * 0.7)
    const mapY = (y) => {
      if (y < 0) {
        if (!deep) return y
        const floor = s.desc + H * 1.15
        return y <= floor ? y - deep : y - (deep * y) / floor
      }
      if (y <= top || kind !== 'lower') return y * stretch
      const start = top + 14
      const lift = tall
      if (y <= start) return y + rise
      const knee = Math.max(start + 1, s.asc - hook)
      return (
        y +
        rise +
        lift * clamp((y - start) / (knee - start), 0, 1) -
        rise * clamp((y - start) / (knee - start), 0, 1)
      )
    }
    const tallness = top + rise,
      calm = H * 1.15,
      low = tallness * 0.4,
      high = tallness * 0.6
    // The white above and below the waist never gives more than half, or s and e would close.
    const slack = (low - calm) / 2
    const waist = WAIST.has(name) ? clamp(p.waist * (kind === 'lower' ? 0.55 : 0.8), -slack, slack) : 0
    const bar = waist && /^four/.test(name) ? crossbar(g, stretch) : null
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
    const shear = (x, y) => x + y * lean
    const mapX = (x) => (natural > 0 ? cx * wide + (x - cx) * wide + pad : x)

    const n = g.count,
      xs = g.xs,
      ys = g.ys
    if (name === 'A' && waist) liftBar(g, waist * 0.8, s.cap)
    for (let i = 0; i < xs.length; i++) {
      const y0 = ys[i],
        y = name === 'A' ? mapY(y0) : mapWaist(mapY(y0))
      ys[i] = y
      xs[i] = shear(mapX(xs[i]) + (ital ? (y - y0) * Math.tan(ital * 12 * RAD) : 0), y)
    }
    // Joins stay thick enough for everything that thins them later.
    if (p.squareness) square(g, p.squareness, Math.min(12, H * 0.5) + Math.max(0, -2 * lighter(p, T)))
    if (name === 'zero.tf.ss08' && p.squareness > 20)
      tiltBar(g, clamp((p.squareness - 20) / 25, 0, 1) * 20 * RAD)
    if (DOTS.test(name) && p.dots !== 100) scaleDots(g, p.dots / 100, T, s.xh)
    const moves = design.points?.[name]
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
      metrics: {
        stem: T,
        hair: H,
        xh: s.xh + p.xHeight,
        cap: s.cap + p.capHeight,
        asc: s.asc + p.ascender,
        desc: s.desc - p.descender,
      },
      top: { from: top, to: top + rise },
      contours: [],
    }
    if (!n) return glyph
    const raw = fromPoints(xs, ys, g.on, g.ends)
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
    const evenX = natural > 0 ? (T * (1 - wide)) / 2 : 0
    ink = this.weigh(ink, p, { T, H, evenX, evenY, kind, slope, name, bottom: 0, top: top + rise })

    const strokes = ink.map(toRuns)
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
      roots: [],
    }
    if (p.terminal || p.aperture || p.stemCut || p.roundness) recutEnds(strokes, ctx)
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
    glyph.intact =
      p.stencil || (kind === 'other' && !READ.test(name)) || pieces(done) === this.whole(name)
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
  compose(name, p, design, g, s, goal, lean) {
    const { m } = this
    const source = g.parts.map((part) => instance(m, part.id, s.w))
    const parts = g.parts.map((part, i) => ({
      name: m.glyphs[part.id],
      matrix: part.matrix,
      x: g.xs[i],
      y: g.ys[i],
    }))
    const base = parts[0],
      drawn = this.draw(base.name, design)
    const natural = g.advance
    const turned = base.matrix[0] < 0 || base.matrix[3] < 0
    let advance = natural
    const marks = parts.slice(1).every((_, i) => source[i + 1].advance <= 1)
    // Sides of the letter that already carry an accent. More accents go to the free side.
    const taken = new Set(parts.slice(1).map((part, i) => extent(source[i + 1])[1] + part.y > 0))
    if (natural > 0 && !turned && marks) {
      // The source spaces ö, š or Ú wider than the plain letters. Only strokes at the side need that.
      const extra = /^(Eth|[Ll]slash|uhorn)/.test(name) ? natural - source[0].advance : 0
      advance = drawn.advance + extra * (1 - p.mono / 100)
      const flat = extent(source[0])
      const middle = (flat[0] + flat[2]) / 2
      for (let i = 1; i < parts.length; i++) {
        const mark = extent(source[i]),
          low = mark[1] + parts[i].y,
          center = (mark[0] + mark[2]) / 2 + parts[i].x
        const above = low > flat[3] * 0.72 || low > s.xh * 0.86
        let lift = above ? this.lift(base.name, settingsFor(design, base.name), s, flat[3]) : 0
        const now = drawn.contours.length ? bounds(drawn.contours) : flat
        if (above && p.dots > 100 && DOTS.test(parts[i].name)) {
          // At least half of the white between a dot and its letter stays.
          const low = bounds(this.draw(parts[i].name, design).contours)[1] + parts[i].y + lift
          lift += Math.max(0, (mark[1] + parts[i].y - flat[3]) / 2 - (low - now[3]))
        }
        const factor = (now[2] - now[0]) / Math.max(1, flat[2] - flat[0])
        // The accent leans on its own, measured from where it was drawn.
        const tilt = lean * ((now[1] + now[3]) / 2 - parts[i].y)
        const target = (now[0] + now[2]) / 2 - tilt + (center - middle) * Math.min(1.15, factor)
        parts[i].x += target - center + lift * Math.tan(p.slant * RAD)
        parts[i].y += lift
      }
    } else if (natural > 0 && p.mono) {
      return this.pack(name, p, design, g, s, goal, parts)
    } else if (natural > 0) {
      // Fractions, turned quotes and similar assemblies keep their layout.
      const room = goal + p.spacing - natural
      advance = natural + room
      for (const part of parts) part.x += turned ? room / 2 + p.spacing / 2 : room / 2 - p.spacing / 2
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
  /** How far the top of a base letter moved. */
  lift(name, p, s, topEdge) {
    const kind = this.kinds.get(name)
    if (kind === 'upper' || kind === 'figure') return p.capHeight
    if (kind !== 'lower') return 0
    return topEdge > s.xh + 60 ? p.ascender : p.xHeight
  }
  /** Outline with every component resolved. */
  flatten(name, design, depth = 0) {
    const g = this.draw(name, design)
    if (!g.parts) return g.contours
    return g.parts.flatMap((part) =>
      place(depth > 4 ? [] : this.flatten(part.name, design, depth + 1), part),
    )
  }
  weigh(ink, p, { T, H, evenX, evenY, kind, slope, name, top }) {
    const mark = kind === 'other' && /comb|^uni03|^period|^colon|^semicolon|^ellipsis/.test(name)
    const c = mark ? 0 : (p.contrast / 100) * (p.contrast > 0 && SIGNS.test(name) ? 0.55 : 1)
    const grade = lighter(p, T)
    // Thin strokes stop at a printable hairline. Reverse contrast borrows from the counters.
    const a = (p.contrast ? p.stress : 0) * RAD,
      ux = -Math.sin(a),
      uy = Math.cos(a)
    const thinnest = c > 0 || grade < 0 ? slimmest(ink, ux, uy, H) : H
    // Heavy bars leave some white between them, or the openings of e, s and g would close.
    const room = c < 0 && (OPENS.has(name) || name === 'g') ? slimmest(ink, ux, uy, H * 2.4, true) : H
    const slim =
      c > 0
        ? -c * Math.max(0, thinnest - Math.max(9, H * 0.18)) * 0.5
        : -c * Math.min(H * 0.36, 34, room * 0.36)
    const relief = c < 0 ? c * T * 0.17 : 0
    const ex = grade + relief,
      ey = grade + slim
    if (!ex && !ey && Math.abs(evenX) < 0.2 && Math.abs(evenY) < 0.2) return ink
    const flat = Math.atan(slope)
    const nx0 = Math.cos(flat),
      ny0 = -Math.sin(flat)
    // With thin bars, the diagonal of z is what keeps it as dark as the letters around it.
    const zed = c > 0 && /^z(\.|$)/i.test(name)
    const grow = (nx, ny) => {
      const across = nx * ux + ny * uy,
        v = across * (zed && Math.abs(across) < 0.94 ? grade : ey),
        h = (nx * uy - ny * ux) * ex,
        side = (nx * nx0 + ny * ny0) * evenX
      return [v * ux + h * uy + side * nx0, v * uy - h * ux + side * ny0 + evenY * ny]
    }
    const before = bounds(ink)
    const even = (nx, ny) => [(grade + evenX) * nx, (grade + evenY) * ny]
    let out = ink.map((contour) =>
      offset(contour, contour.length < 14 && compact(contour, T) ? even : grow),
    )
    out = tidy(unite(out) ?? out)
    if (!out.length) return ink
    // Return the outer edges to the guide lines and side bearings.
    const dy = ey + evenY,
      dx = ex + evenX
    const y0 = 0,
      y1 = Math.min(before[3], top)
    const spread = Math.max(1, y1 - y0),
      spanX = Math.max(1, before[2] - before[0])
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
    return out
  }
}
/** Signs that people read like letters. */
const READ = /^(ampersand|at|question|exclam|percent)(\.|$)/
/** Strokes and counters, counted apart. Specks do not count. */
const pieces = (contours) =>
  contours.reduce((n, c) => {
    const a = area(c)
    return n + (a < -30 ? 1 : a > 30 ? 100 : 0)
  }, 0)
/** What to take back, and how much of it, until a letter is whole again. The first ones cost least. */
const GENTLER = [
  [['stemCut', 'terminal'], 0.5],
  [['contrast', 'aperture', 'waist'], 0.5],
  [['stemCut', 'terminal', 'contrast', 'aperture', 'waist', 'flare'], 0.4],
  [['stemCut', 'terminal', 'contrast', 'aperture', 'waist', 'flare', 'traps', 'inner', 'corner'], 0],
]
/** How far Grade moves every edge. */
const lighter = (p, T) => p.grade * 0.32 * clamp(T / 90, 0.35, 1.2)
/** Copies contours to where a component puts them. */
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
function compact(contour, T) {
  const b = bounds([contour]),
    w = b[2] - b[0],
    h = b[3] - b[1]
  return area(contour) < 0 && Math.max(w, h) < T * 2.2 + 20 && Math.max(w, h) < 1.5 * Math.min(w, h)
}
const thinStroke = (measureAt, n) => clamp(measureAt(n), 8, 240)
const signature = (p) => {
  let s = ''
  for (const k in controls) if (k !== 'kerning' && k !== 'wordSpace') s += p[k] + ','
  return s + (p.left ?? 0) + ',' + (p.right ?? 0)
}
export const monoWidth = (s) => Math.round(clamp(s.en * 1.03, 480, 720))
function extent(g) {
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
function slide(contours, dx) {
  if (!dx) return
  for (const c of contours)
    for (const q of c) {
      q.x0 += dx
      q.x1 += dx
      q.x2 += dx
    }
}
/** Bottom and top edge of the bar of 4. */
function crossbar(g, stretch) {
  const flat = []
  let start = 0
  for (const end of g.ends) {
    for (let i = start; i <= end; i++) {
      const j = i === end ? start : i + 1
      if (Math.abs(g.ys[i] - g.ys[j]) < 2 && Math.abs(g.xs[i] - g.xs[j]) > g.advance * 0.3)
        flat.push(g.ys[i] * stretch)
    }
    start = end + 1
  }
  const low = flat.filter((y) => y > 0).sort((a, b) => a - b)
  return low.length > 1 ? [low[0], low[1]] : null
}
/** In a square zero a level bar reads as a theta, so it rises to the right. */
function tiltBar(g, angle) {
  const rise = Math.tan(angle)
  let start = 0
  for (const end of g.ends) {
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
/**
 * Push the handles of quarter curves towards the corner of their tangents. Counters stop at a
 * distance from the edge behind them, or the arch of n would come off its stem.
 */
function square(g, amount, keep) {
  const { xs, ys, on, ends } = g,
    k = amount > 0 ? amount * 0.0036 : amount * 0.0044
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
/** Points on a curve between two corners, given by all of its handles. */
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
function scaleDots(g, k, T, xh) {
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
    const [a, b, c, d] = boxes[i]
    if (Math.max(c - a, d - b) >= T * 2 + 30 || Math.max(c - a, d - b) >= 1.7 * Math.min(c - a, d - b))
      return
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
  if (L > ctx.T * 2.1 + 14 || L < 6) return null
  const before = runs[(i + n - 1) % n],
    after = runs[(i + 1) % n]
  const a = turnBetween(before, run),
    b = turnBetween(run, after)
  if (a > -30 * RAD || b > -30 * RAD || a < -152 * RAD || b < -152 * RAD) return null
  // An end that was found before stays one, however much a flare has bent its sides.
  if (!s.end && Math.abs(a + b + Math.PI) > 34 * RAD) return null
  const la = measure(before),
    lb = measure(after)
  if (la + lb < L * 0.9) return null
  const [hx, hy] = heading(before[before.length - 1], 1),
    [gx, gy] = heading(after[0], 0)
  const w = Math.hypot(hx - gx, hy - gy) || 1,
    dir = [(hx - gx) / w, (hy - gy) / w]
  const curved = (path, back) => {
    let left = ctx.T * 1.1
    const list = back ? [...path].reverse() : path
    for (const q of list) {
      if (q.q) {
        const [x, y] = heading(q, 0),
          [x2, y2] = heading(q, 1)
        if (x * x2 + y * y2 < 0.985) return true
      }
      left -= Math.hypot(q.x2 - q.x0, q.y2 - q.y0)
      if (left < 0) break
    }
    return false
  }
  const bent = curved(before, true) || curved(after, false)
  const cut = heading(s, 0)
  return {
    i,
    L,
    la,
    lb,
    dir,
    cut,
    x: (s.x0 + s.x2) / 2,
    y: (s.y0 + s.y2) / 2,
    // A flared stem still counts as a stem.
    type: s.end
      ? s.end
      : bent
        ? 'curve'
        : Math.abs(dir[1]) > 0.93
          ? 'stem'
          : Math.abs(dir[0]) > 0.93
            ? 'arm'
            : 'diagonal',
  }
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
function recutEnds(strokes, ctx) {
  const { p, T, name, kind } = ctx
  const opens = OPENS.has(name)
  // The leg of R bends right up to its foot, which stands on the baseline and stays there.
  if (name === 'R') return
  for (const contour of strokes)
    for (const e of ends(contour, ctx)) {
      if (e.type === 'curve') {
        const open = opens ? p.aperture / 100 : 0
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
        cut = mix(cut, Math.PI / 2, bell(p.roundness / 100) * 0.9)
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
            let k = 1
            for (; k > 0.05; k -= 0.05)
              if (
                Math.min(steep(before, e.la - la * k - T * 0.3), steep(after, lb * k + T * 0.3)) >
                SHALLOW
              )
                break
            const a = pointAlong(before, e.la - la * k),
              b = pointAlong(after, lb * k)
            px = (a[0] + b[0]) / 2
            py = (a[1] + b[1]) / 2
          } else {
            const free = cast(ctx.ink, e.x, e.y, ...e.dir, 1200, 4)
            const go = Math.min(d, free * 0.33)
            const bend = curl(before, true) + curl(after, false)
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
          (e.type === 'curve' ? 0.4 : 1)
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
    curve = (p.bracket / 100) * reach * 0.95
  return strokes.map((contour) => {
    const feet = new Map()
    if (contour.round) return contour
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
          if (name === 't' || name === 'f' || name.startsWith('one') || name.startsWith('four')) continue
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
      // Counters above each other share one straight cut.
      const same = cuts.find((o) => Math.abs(o.cx - cx) < 24 + gap * 2)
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
    return unite([...group, ...boxes]) ?? group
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
      size = runs.map(measure)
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
        if (!fill) return null
        const d = fill * Math.tan(bend / 2)
        return {
          kind: 'round',
          a: Math.min(d, fill * 1.6),
          b: Math.min(d, fill * 1.6),
          x,
          y,
          bend,
          handle: 0.5,
        }
      }
      if (bend < 20 * RAD) return null
      const cap = caps.get(i) ?? caps.get(prev)
      const own = cap ? soft * cap.L * 0.5 : 0
      const r = Math.max(own, radius * Math.min(1.5, Math.tan(bend / 2)))
      if (r < 0.3) return null
      return { kind: 'round', a: r, b: r, x, y, bend, handle: own > radius ? 0.5 : handle }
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
