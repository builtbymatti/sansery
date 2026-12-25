/**
 * Reads a finished design the way a type designer would, says what is wrong and which changes help.
 * Letters are drawn into a small grid, where strokes and gaps can be measured whatever made them.
 * Every change it suggests was tried first: the finding has to go away and nothing new may appear.
 */
import { charmap } from './characters.js'
import { controls, initial, skeletons, withLocks } from './design.js'
import { area, at, bounds, intersect } from './geometry.js'
import { Studio, reshaped, stem } from './outline.js'
import { kerning } from './positions.js'
import { edges } from './spacing.js'

/** What a design is for, and how large it is set there. Sizes are the smallest ones that must work. */
export const uses = {
  headline: { size: 40, text: 'headlines' },
  text: { size: 16, text: 'running text' },
  interface: { size: 13, text: 'interfaces' },
}
const LETTERS = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&?!']
/** Letters with counters and openings. */
const OPEN = [...'abcdeghkmnopqrsuzABCDEGHKMOPQRS02345689&']
/** Frequent neighbors in English, German, French and Spanish, and the ones that collide first. */
const PAIRS = {
  small:
    'th he in er an re nd at on nt ha es st en ed to it ou ea hi is or ti as te et ng of al de se le sa si ar ve ra ld ur ri ro ic ne ch ll be ma om el co me di li la io ns rs ss us un em ec ct tr ho we wh wi ow ay ey ly ry ty fy ky my by vi ev ov av aw ew rt ft tt ff fi fl ki ke ok ck sk ex xt xi ze za uz gr gi ge gh ig ug ie ob ab pa po pr pl sp ap op qu eq ju oj',
  mixed:
    'Th Tr To Te Ty Wa We Wo Wi Va Ve Vo Ya Yo Ye Fa Fo Pa Po Ra Re La Le Ly Ku Ko Ky An Av Ay He In Ma Mo No Sa St So Be Br Co Ca De Do Ga Go Ja Jo Un Us',
  large:
    'TH HE IN ER AN RE ON AT EN ND TI ES OR TE OF ED IS IT AL AR ST TO NT AV VA LT AY TA LY WA AW YO RT CO OM MA BA BO GO OG KE EK SS XX XY EX UP PA FA LA LO LE CA AC DA UR UM NU HU JA KA VO OV',
}
for (const k in PAIRS) PAIRS[k] = PAIRS[k].split(' ')
const STEP = 5

/** Fills a letter into cells of 5 units. One row and column around it stay empty. */
function grid(contours, box) {
  const [x0, y0, x1, y1] = box,
    w = Math.ceil((x1 - x0) / STEP) + 2,
    h = Math.ceil((y1 - y0) / STEP) + 2
  const cells = new Uint8Array(w * h),
    hits = Array.from({ length: h }, () => [])
  const edge = (ax, ay, bx, by) => {
    if (ay === by) return
    const low = Math.min(ay, by),
      high = Math.max(ay, by)
    let row = Math.max(0, Math.ceil((low - y0) / STEP + 0.5))
    for (; row < h; row++) {
      const y = y0 + (row - 0.5) * STEP
      if (y >= high) break
      if (y >= low) hits[row].push(ax + ((bx - ax) * (y - ay)) / (by - ay))
    }
  }
  for (const c of contours)
    for (const s of c) {
      if (!s.q) {
        edge(s.x0, s.y0, s.x2, s.y2)
        continue
      }
      let x = s.x0,
        y = s.y0
      for (let k = 1; k <= 4; k++) {
        const t = k / 4,
          u = 1 - t
        const nx = u * u * s.x0 + 2 * u * t * s.x1 + t * t * s.x2,
          ny = u * u * s.y0 + 2 * u * t * s.y1 + t * t * s.y2
        edge(x, y, nx, ny)
        x = nx
        y = ny
      }
    }
  hits.forEach((list, row) => {
    list.sort((a, b) => a - b)
    for (let i = 0; i + 1 < list.length; i += 2) {
      const from = Math.max(0, Math.ceil((list[i] - x0) / STEP + 0.5)),
        to = Math.min(w - 1, Math.floor((list[i + 1] - x0) / STEP + 0.5))
      if (to >= from) cells.fill(1, row * w + from, row * w + to + 1)
    }
  })
  return { cells, w, h }
}
/** Distance of every cell with this value to the nearest cell without it, in units. */
function depth({ cells, w, h }, value) {
  const d = new Uint16Array(w * h),
    far = 60000
  for (let i = 0; i < d.length; i++) d[i] = cells[i] === value ? far : 0
  const relax = (i, j, cost) => {
    if (d[j] + cost < d[i]) d[i] = d[j] + cost
  }
  // The frame stays far away from everything, so white around the letter remains one area.
  for (let y = 1; y < h - 1; y++)
    for (let i = y * w + 1; i < y * w + w - 1; i++)
      if (d[i]) {
        relax(i, i - 1, 3)
        relax(i, i - w, 3)
        relax(i, i - w - 1, 4)
        relax(i, i - w + 1, 4)
      }
  for (let y = h - 2; y > 0; y--)
    for (let i = y * w + w - 2; i > y * w; i--)
      if (d[i]) {
        relax(i, i + 1, 3)
        relax(i, i + w, 3)
        relax(i, i + w + 1, 4)
        relax(i, i + w - 1, 4)
      }
  return d
}
/** Numbers the connected areas for which `inside` holds. Area 1 contains the first cell, if any. */
function areas({ w, h }, inside) {
  const label = new Uint16Array(w * h),
    parent = [0],
    root = (n) => {
      while (parent[n] !== n) n = parent[n]
      return n
    }
  for (let i = 0; i < label.length; i++) {
    if (!inside(i)) continue
    const left = i % w ? label[i - 1] : 0,
      above = i >= w ? label[i - w] : 0
    if (left && above && left !== above) {
      const [a, b] = [root(left), root(above)]
      parent[Math.max(a, b)] = Math.min(a, b)
    }
    label[i] = left || above || parent.push(parent.length) - 1
  }
  // Areas that met on the way down become one.
  const ids = [0],
    sizes = [0]
  for (let n = 1; n < parent.length; n++) ids[n] = parent[n] === n ? sizes.push(0) - 1 : ids[root(n)]
  for (let i = 0; i < label.length; i++) if (label[i]) sizes[(label[i] = ids[label[i]])]++
  return { label, sizes }
}

/** Crossings, lost shapes and spikes in one outline. `calm` is the same letter without reshaping. */
export function faults(contours, calm, serif = 0) {
  const out = []
  if (!contours.length) return ['empty']
  for (const c of contours)
    for (const s of c) if (!Number.isFinite(s.x0 + s.y0 + s.x1 + s.y1 + s.x2 + s.y2)) return ['nan']
  const segs = contours.flatMap((c, k) => c.map((s, i) => ({ s, k, i, n: c.length })))
  let folds = 0
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const a = segs[i],
        b = segs[j]
      const next = a.k === b.k && (b.i - a.i === 1 || (a.i === 0 && b.i === a.n - 1))
      for (const [t] of intersect(a.s, b.s)) {
        const [x, y] = at(a.s, t)
        const touching = [a.s, b.s].some(
          (q) => Math.hypot(q.x0 - x, q.y0 - y) < 0.6 || Math.hypot(q.x2 - x, q.y2 - y) < 0.6,
        )
        if (!(next && touching) && !touching) folds++
      }
    }
  if (folds) out.push('fold')
  const ink = weightOf(contours)
  if (ink < calm.ink * 0.3) out.push('lost')
  if (ink > calm.ink * 2.6) out.push('flood')
  const b = bounds(contours)
  if (b[3] > 1160 || b[1] < -520 || b[2] - b[0] > calm.w * 1.7 + 330 + serif * 3) out.push('spike')
  return out
}
/** Places where the outline turns back on itself within 60 units. Letters have few of them by nature. */
function needles(contours) {
  let n = 0
  for (const c of contours) {
    const points = c.flatMap((s) => {
      const steps = Math.max(1, Math.round(Math.hypot(s.x2 - s.x0, s.y2 - s.y0) / 6))
      return Array.from({ length: steps }, (_, i) => at(s, i / steps))
    })
    let inside = false
    points.forEach(([x, y], i) => {
      const [ax, ay] = points.at(i - 5),
        [bx, by] = points[(i + 5) % points.length]
      const turn = Math.atan2(y - ay, x - ax) - Math.atan2(by - y, bx - x)
      const sharp = Math.cos(turn) < -0.6
      if (sharp && !inside) n++
      inside = sharp
    })
  }
  return n
}
export const weightOf = (contours) => -contours.reduce((n, c) => n + area(c), 0)
/** The same weight and proportions without any reshaping. */
export function calmDesign(d) {
  const keep = [...skeletons, 'weight', 'width', 'optical', 'mono', 'dots', 'grade', 'spacing']
  return { ...initial, traps: 0, ...Object.fromEntries(keep.map((k) => [k, d[k]])) }
}

/** One design, measured on demand. */
class Reading {
  constructor(studio, d, use) {
    this.studio = studio
    this.d = d
    this.use = use
    /** One pixel at the size of the use, in units. */
    this.px = 1000 / uses[use].size
    this.names = charmap(studio.m, d.features)
    this.kern = kerning(studio, d)
    this.known = new Map()
  }
  id(ch) {
    return this.names.get(ch.codePointAt(0)) ?? 0
  }
  letter(ch) {
    let g = this.known.get(ch)
    if (g) return g
    const { studio, d } = this,
      name = studio.m.glyphs[this.id(ch)],
      contours = studio.flatten(name, d)
    g = { name, contours, advance: studio.draw(name, d).advance, box: bounds(contours) }
    this.known.set(ch, g)
    return g
  }
  /** Smallest white between two letters. */
  gap([a, b]) {
    const left = this.letter(a),
      right = this.letter(b)
    left.edges ??= edges(left.contours)
    right.edges ??= edges(right.contours)
    const move = left.advance + this.kern(this.id(a), this.id(b))
    let gap = Infinity
    for (let i = 0; i < left.edges.right.length; i++)
      gap = Math.min(gap, move + right.edges.left[i] - left.edges.right[i])
    return gap
  }
  cells(ch) {
    const g = this.letter(ch)
    if (!g.grid) {
      const [l, b, r, t] = g.box
      g.grid = grid(g.contours, [l - 5, b - 5, r + 5, t + 5])
    }
    return g.grid
  }
  /** Whether counters or openings of a letter disappear once gaps under this width fill up. */
  closes(ch, width) {
    const g = this.cells(ch),
      far = depth(g, 0),
      limit = (width * 1.5) / STEP
    const before = areas(g, (i) => !g.cells[i]),
      after = areas(g, (i) => !g.cells[i] && far[i] > limit)
    const origin = new Map()
    after.label.forEach((id, i) => id && origin.set(id, before.label[i]))
    const left = new Set(origin.values())
    for (let id = 2; id < before.sizes.length; id++)
      if (before.sizes[id] > 10 && !left.has(id)) return true
    // White that was open to the outside and is cut off now.
    return [...origin].some(([id, from]) => from === 1 && id !== 1 && after.sizes[id] > 24)
  }
  /** Whether a letter breaks up or loses a part once strokes under this width are gone. */
  breaks(ch, width) {
    const g = this.cells(ch),
      deep = depth(g, 1),
      limit = (width * 1.5) / STEP
    const count = ({ sizes }) => sizes.filter((size, id) => id && size > 8).length
    const stays = (i) => g.cells[i] === 1 && deep[i] > limit
    return (
      count(areas(g, stays)) !== count(areas(g, (i) => g.cells[i] === 1)) ||
      count(areas(g, (i) => !stays(i))) < count(areas(g, (i) => !g.cells[i]))
    )
  }
  /** How much of two letters covers the same place, from 0 to 1. */
  alike(a, b) {
    // A bar or a slash in the zero tells it from O at once.
    if (this.letter(a).contours.length !== this.letter(b).contours.length) return 0
    const [f, g] = [a, b].map((ch) => {
      const { contours, box } = this.letter(ch),
        middle = (box[0] + box[2]) / 2
      return grid(contours, [middle - 600, -60, middle + 600, 900]).cells
    })
    let both = 0,
      any = 0
    for (let i = 0; i < f.length; i++) {
      both += f[i] & g[i]
      any += f[i] | g[i]
    }
    return both / Math.max(1, any)
  }
}
const half = (d, keys) =>
  Object.fromEntries(keys.filter((k) => d[k]).map((k) => [k, Math.round(d[k] / 2)]))
const off = (d, keys) => Object.fromEntries(keys.filter((k) => d[k]).map((k) => [k, controls[k].base]))
const more = (d, k, ...steps) => steps.map((step) => ({ [k]: d[k] + step }))
/** Letter edits without some of the values. */
function without(d, letters, keys) {
  const glyphs = structuredClone(d.glyphs)
  for (const name of letters) {
    if (!glyphs[name]) continue
    for (const k of keys) delete glyphs[name][k]
    if (!Object.keys(glyphs[name]).length) delete glyphs[name]
  }
  return { glyphs }
}
/**
 * Every rule looks for one kind of fault. `find` returns what it saw with a score that falls as things
 * get better, `help` returns changes worth trying, the gentlest first.
 */
const rules = {
  outline: {
    find(r, { quick }) {
      const { studio, d } = r,
        calm = calmDesign(d),
        bad = [],
        kinds = new Set()
      for (const ch of quick ? 'aegkRSW28&' : LETTERS) {
        const { name, contours } = r.letter(ch)
        if (!contours.length || studio.draw(name, d).parts) continue
        const plain = r.calm.draw(name, calm).contours,
          b = bounds(plain)
        const found = faults(contours, { ink: weightOf(plain), w: b[2] - b[0] }, d.serif)
        const moved = reshaped(d.points, name)
        if (moved.length) {
          const points = Object.fromEntries(Object.entries(d.points).filter(([n]) => !moved.includes(n)))
          if (needles(contours) > needles(r.calm.draw(name, { ...d, points }).contours))
            found.push('fold')
        }
        if (studio.draw(name, d).intact === false) found.push('closed')
        for (const f of found) kinds.add(f)
        if (found.length) bad.push(ch)
      }
      if (!bad.length) return []
      return [
        {
          problem: kinds.has('fold')
            ? 'The outline folds over itself and leaves spikes or holes.'
            : kinds.has('closed')
              ? 'Strokes run into each other, so the letter closes up or falls apart.'
              : 'The letter lost its shape.',
          letters: bad,
          level: 'serious',
          score: bad.length,
        },
      ]
    },
    help: (d, { names }) => [
      ...(Object.keys(d.points).some((n) => names.includes(stem(n)))
        ? [
            {
              points: Object.fromEntries(
                Object.entries(d.points).filter(([n]) => !names.includes(stem(n))),
              ),
            },
          ]
        : []),
      ...(names.some((n) => d.glyphs[n])
        ? [{ glyphs: Object.fromEntries(Object.entries(d.glyphs).filter(([n]) => !names.includes(n))) }]
        : []),
      ...[
        'traps',
        'corner',
        'inner',
        'terminal',
        'aperture',
        'flare',
        'serif',
        'contrast',
        'stencil',
      ].flatMap((k) => (d[k] ? [half(d, [k])] : [])),
      half(d, ['traps', 'corner', 'inner', 'terminal', 'aperture', 'flare', 'contrast']),
    ],
  },
  touch: {
    find(r, { quick, strict }) {
      const pairs = quick ? PAIRS.small.slice(0, 90) : [...PAIRS.small, ...PAIRS.mixed, ...PAIRS.large]
      const gaps = pairs.map((p) => [p, r.gap(p)]).sort((a, b) => a[1] - b[1]),
        touching = gaps.filter(([, gap]) => gap <= 1),
        share = touching.length / pairs.length,
        // Tight headlines may touch everywhere. Single pairs that crash are a fault at any size.
        deep = gaps.filter(([, gap]) => gap < -8 && r.gap('nn') > 60)
      const found = (problem, hits, level) => [
        {
          problem,
          letters: hits.map(([p]) => p),
          level,
          score: hits.reduce((n, [, g]) => n + 9 - g, 0),
        },
      ]
      if (r.use === 'headline') {
        if (share > (strict ? 0.09 : 0.18))
          return found('Many letters run into each other.', touching, 'serious')
        return deep.length ? found('Some letters run into each other.', deep, 'serious') : []
      }
      if (touching.length)
        return found('Letters run into each other.', touching, touching.length > 3 ? 'serious' : 'minor')
      const near = gaps.filter(([, gap]) => gap < r.px * 0.25)
      return near.length / pairs.length > 0.1
        ? found(`Many letters nearly touch at ${uses[r.use].size} pixels.`, near, 'minor')
        : []
    },
    help: (d, { names }) => [
      ...(Object.keys(d.pairs).length ? [{ pairs: {} }] : []),
      ...(names.some((n) => d.glyphs[n]?.left || d.glyphs[n]?.right)
        ? [without(d, names, ['left', 'right'])]
        : []),
      ...(d.kerning > 100 ? [{ kerning: 100 }] : []),
      ...more(d, 'spacing', 6, 12, 18, 26, 36, 50, 70),
    ],
  },
  crowded: {
    find(r, { strict }) {
      if (r.d.mono > 50) return []
      const gap = r.gap('nn'),
        [l, , t] = r.letter('n').box,
        inside = t - l - 2 * r.studio.draw('n', r.d).metrics.stem
      if (gap > 140 && gap > inside * 0.95)
        return [
          {
            problem: 'Letters stand so far apart that words fall to pieces.',
            letters: ['nn'],
            level: 'minor',
            score: gap,
          },
        ]
      if (r.use === 'headline' || gap > (strict ? 66 : 60)) return []
      const px = Math.round((gap / r.px) * 10) / 10
      return [
        {
          problem: `Letters stand too close for ${uses[r.use].text}. Between two n there are ${px} pixels at ${uses[r.use].size} pixels.`,
          letters: ['nn'],
          level: gap < 40 ? 'serious' : 'minor',
          score: -gap,
        },
      ]
    },
    help: (d, { problem }) =>
      problem.includes('apart')
        ? more(d, 'spacing', -20, -40, -70, -110, -160)
        : more(d, 'spacing', 8, 16, 26, 38, 52, 70),
  },
  uneven: {
    find(r) {
      const { d } = r
      if (d.mono > 50) return []
      const found = []
      for (const [name, edit] of Object.entries(d.glyphs)) {
        const ch = [...LETTERS].find((c) => r.letter(c).name.split('.')[0] === name)
        for (const side of ['left', 'right']) {
          const by = edit[side] ?? 0
          if (!ch || Math.abs(by) < 30) continue
          found.push({
            problem: `The room ${side === 'left' ? 'before' : 'after'} this letter is ${Math.abs(by)} units ${by > 0 ? 'wider' : 'narrower'} than its shape asks for.`,
            letters: [ch],
            level: Math.abs(by) >= 60 ? 'serious' : 'minor',
            score: Math.abs(by),
            side,
            key: name + side,
          })
        }
      }
      const pairs = Object.entries(d.pairs).filter(([, by]) => Math.abs(by) >= 40)
      if (pairs.length)
        found.push({
          problem: 'Kerning by hand moves these pairs far away from the rhythm of the rest.',
          letters: pairs.map(([pair]) => pair),
          level: pairs.some(([, by]) => Math.abs(by) >= 80) ? 'serious' : 'minor',
          score: pairs.length,
          key: 'pairs',
        })
      if (d.kerning < 50 && r.use === 'headline')
        found.push({
          problem: 'Without kerning there are holes in pairs such as AV, To and We.',
          letters: ['AV', 'To', 'We'],
          level: 'minor',
          score: 100 - d.kerning,
          key: 'kerning',
        })
      return found
    },
    help: (d, { names, side, key }) =>
      side
        ? [without(d, names, [side])]
        : key === 'kerning'
          ? [{ kerning: 100 }]
          : [
              {
                pairs: Object.fromEntries(Object.entries(d.pairs).filter(([, by]) => Math.abs(by) < 40)),
              },
            ],
  },
  words: {
    find(r) {
      const { d } = r
      if (d.mono > 50) return []
      const letters = r.gap('nn'),
        words = letters + r.letter(' ').advance + d.wordSpace
      if (words > Math.max(70, letters * 2.2)) return []
      return [{ problem: 'Words run together.', letters: ['n n'], level: 'serious', score: -words }]
    },
    help: (d) => [...(d.wordSpace < 0 ? [{ wordSpace: 0 }] : []), ...more(d, 'wordSpace', 40, 80, 140)],
  },
  closed: {
    find(r, { quick }) {
      // Nobody misses a random design, so the quick look wants a little more white.
      const width = r.use === 'headline' ? (quick ? 20 : 12) : r.px * 0.42,
        letters = (quick ? [...'aegs8B'] : OPEN).filter((ch) => r.closes(ch, width))
      if (!letters.length) return []
      return [
        {
          problem: `Counters or openings fill up at ${uses[r.use].size} pixels.`,
          letters,
          level: letters.length > 2 || letters.some((ch) => 'aeos'.includes(ch)) ? 'serious' : 'minor',
          score: letters.length,
        },
      ]
    },
    help: (d) => [
      ...(d.grade > 0 ? [{ grade: 0 }] : []),
      ...(d.aperture < 0 ? [{ aperture: 0 }] : []),
      ...(d.contrast < 0 ? [half(d, ['contrast'])] : []),
      ...(d.inner ? [half(d, ['inner'])] : []),
      ...more(d, 'aperture', 20),
      ...more(d, 'weight', -50, -100, -170),
      ...more(d, 'width', 8, 16),
      { weight: d.weight - 100, width: d.width + 10, aperture: d.aperture + 20 },
      {
        weight: d.weight - 200,
        width: d.width + 15,
        grade: Math.min(0, d.grade),
        aperture: Math.max(0, d.aperture),
      },
    ],
  },
  thin: {
    find(r, { quick }) {
      const width = r.use === 'headline' ? 8 : r.px * (r.use === 'text' ? 0.32 : 0.3),
        letters = (quick ? [...'aenstRX'] : LETTERS).filter((ch) => r.breaks(ch, width))
      if (letters.length < (r.use === 'headline' ? 1 : 3)) return []
      return [
        {
          problem: `The thinnest strokes are under a third of a pixel at ${uses[r.use].size} pixels and break up.`,
          letters,
          level: letters.length > 5 ? 'serious' : 'minor',
          score: letters.length,
        },
      ]
    },
    help: (d) => [
      ...(d.traps > 30 ? [half(d, ['traps', 'trapWidth']), { traps: 0 }] : []),
      ...(d.contrast > 0 ? [half(d, ['contrast']), { contrast: Math.round(d.contrast / 4) }] : []),
      ...(d.grade < 0 ? [{ grade: 0 }] : []),
      ...(d.serif && d.serifWeight < 100 ? [{ serifWeight: 100 }] : []),
      ...more(d, 'weight', 50, 100, 160, 230),
      { ...half(d, ['traps', 'contrast']), weight: d.weight + 100 },
    ],
  },
  heights: {
    find(r) {
      const top = (ch) => r.letter(ch).box[3],
        x = top('x'),
        reach = Math.min(top('h'), top('H'))
      if (x < reach * 0.88) return []
      return [
        {
          problem:
            'Small letters are nearly as tall as h and H, so n reads as h and words lose their shape.',
          letters: ['n', 'h', 'x', 'H'],
          level: 'serious',
          score: x - reach,
        },
      ]
    },
    help: (d) => [
      ...(d.ascender < 0 || d.capHeight < 0
        ? [{ ascender: Math.max(0, d.ascender), capHeight: Math.max(0, d.capHeight) }]
        : []),
      ...more(d, 'xHeight', -20, -40, -70, -110),
      { ascender: 0, capHeight: 0, xHeight: Math.min(20, d.xHeight) },
    ],
  },
  dots: {
    find(r) {
      // Below this width the white between a dot and its letter is gone.
      const width = r.use === 'headline' ? 6 : r.px * 0.3
      const parts = (ch, width) => {
        const g = r.cells(ch),
          far = depth(g, 0)
        return areas(g, (i) => g.cells[i] || (far[i] * STEP) / 1.5 <= width).sizes.length - 1
      }
      const want = (ch) => ('äöü'.includes(ch) ? 3 : 2)
      const letters = [...'ijäöüé'].filter((ch) => parts(ch, width) < want(ch))
      if (!letters.length) return []
      return [
        {
          problem: 'Dots or accents run into the letter below or into each other.',
          letters,
          level:
            letters.length > 2 || letters.some((ch) => 'ij'.includes(ch) || parts(ch, 0) < want(ch))
              ? 'serious'
              : 'minor',
          score: letters.length,
        },
      ]
    },
    help: (d) => [
      ...(d.dots > 100 ? [{ dots: 120 }, { dots: 100 }] : []),
      ...(d.grade > 0 ? [{ grade: 0 }] : []),
      ...more(d, 'dots', -10, -20, -30),
      ...more(d, 'weight', -60, -120),
    ],
  },
  alike: {
    find(r) {
      if (r.use !== 'interface') return []
      const same = [
        ['I', 'l'],
        ['l', '1'],
        ['O', '0'],
      ].filter(([a, b]) => r.alike(a, b) > 0.8)
      return same.map(([a, b]) => ({
        problem: `${a} and ${b} look the same.`,
        letters: [a, b],
        level: 'serious',
        score: 1,
        key: a + b,
      }))
    },
    help: (d, { letters }) => {
      const use = (...names) => ({
        features: [...new Set([...d.features, ...names])]
          .filter((f) => !(names.includes('ss03') && f === 'ss04'))
          .sort(),
      })
      return letters.includes('O')
        ? [use('ss08', 'tnum')]
        : [use('ss03'), use('ss02'), use('ss02', 'ss03')]
    },
  },
}
/** Own places to draw in, so checking never throws away the letters somebody is looking at. */
const places = new WeakMap()
function place(studio) {
  if (!places.has(studio.m))
    places.set(studio.m, { own: new Studio(studio.m), calm: new Studio(studio.m) })
  return places.get(studio.m)
}
/** Without a hint, small optical sizes are for text, fixed widths for code, and the rest for headlines. */
export function guessUse(d) {
  if (d.mono > 50) return 'interface'
  return d.optical <= 25 && d.weight < 650 ? 'text' : 'headline'
}
function inspect(studio, d, use, names = Object.keys(rules), how = {}) {
  const { own, calm } = place(studio),
    r = new Reading(own, d, use)
  r.calm = calm
  return names.flatMap((rule) =>
    rules[rule].find(r, how).map((found) => ({
      rule,
      key: rule,
      ...found,
      names: [...new Set([...found.letters.join('')].map((ch) => r.letter(ch).name.split('.')[0]))],
    })),
  )
}
const serious = (found) => found.filter((f) => f.level === 'serious')
/** Quick look at a design that nobody has seen yet. True if nothing serious is wrong. */
export function sound(studio, d, use = 'headline') {
  const names = ['heights', 'closed', 'thin', 'dots', 'touch', 'outline']
  return names.every((name) => !serious(inspect(studio, d, use, [name], { quick: true })).length)
}
/** Findings in a design, the worst first, without looking for a cure. */
export function findings(studio, design, use = guessUse(design)) {
  const found = inspect(studio, design, use)
  return [...serious(found), ...found.filter((f) => f.level !== 'serious')]
}
function change(d, changes) {
  const next = { ...d }
  for (const [k, v] of Object.entries(withLocks(d, changes)))
    next[k] = controls[k] ? Math.max(controls[k].min, Math.min(controls[k].max, v)) : v
  return next
}
const differing = (a, b) =>
  Object.fromEntries(Object.entries(b).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(a[k])))
/** The gentlest changes that were seen to remove a finding, or at least a good part of it. */
function repair(studio, d, use, finding) {
  let best = null
  const others = (found) => serious(found).filter((f) => f.key !== finding.key).length,
    before = others(inspect(studio, d, use))
  for (const changes of rules[finding.rule].help(d, finding)) {
    const next = change(d, changes)
    if (!Object.keys(differing(d, next)).length) continue
    const left = inspect(studio, next, use, [finding.rule], { strict: true }).find(
      (f) => f.key === finding.key,
    )
    if (left && left.score > finding.score - Math.abs(finding.score) * 0.3) continue
    if (left && best && left.score >= best.score) continue
    // A cure that causes another serious fault is none.
    if (others(inspect(studio, next, use)) > before) continue
    best = { next, changes: differing(d, next), score: left?.score, partly: !!left }
    if (!left) break
  }
  return best
}
/**
 * Everything that is wrong with a design for its use. Each finding has `changes` that were tried and
 * helped, or null. `together` holds changes for all of them at once and names what they leave.
 */
export function check(studio, design, use = guessUse(design)) {
  let best = design
  const found = findings(studio, design, use).map((finding) => {
    const { rule, key, problem, letters, level } = finding,
      cure = repair(studio, design, use, finding)
    // Earlier changes may have settled this one already.
    const still = best !== design && inspect(studio, best, use, [rule]).find((x) => x.key === key)
    if (best === design) best = cure?.next ?? design
    else if (still) best = repair(studio, best, use, still)?.next ?? best
    return {
      rule,
      problem,
      letters: letters.slice(0, 12),
      level,
      changes: cure?.changes ?? null,
      ...(cure?.partly ? { note: 'These changes help, but some of it stays.' } : {}),
    }
  })
  const left = best === design ? null : findings(studio, best, use).map((f) => f.problem)
  return {
    use,
    size: uses[use].size,
    findings: found,
    together: left && { changes: differing(design, best), left },
  }
}
