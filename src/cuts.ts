/**
 * The picture on every control card: a close-up of the detail that the control
 * changes, cut from the outlines of the current design.
 */
import { bounds, cast } from '../engine/geometry.js'
import { kerning } from '../engine/positions.js'
import { pathData } from '../engine/text.js'
import { studio, sketch, glyphName, type Engine } from './live'
import { pureInk } from './pure'
import { needs, skeletons, type Design, type Glyph } from './types'

const W = 200,
  H = 116
type Cap = Glyph['caps'][number]
type Shape = { name: string; g: Glyph; ink: Glyph['contours']; x: number; box: number[] }
type Scene = {
  shapes: Shape[]
  /** Font units at the center of the card, and pixels per unit. */
  at: [number, number]
  zoom: number
  marks?: (m: Marks) => string
  empty?: string
}
class Marks {
  constructor(
    private at: [number, number],
    private zoom: number,
  ) {}
  X = (x: number) => W / 2 + (x - this.at[0]) * this.zoom
  Y = (y: number) => H / 2 - (y - this.at[1]) * this.zoom
  line(x1: number, y1: number, x2: number, y2: number, dash = false) {
    const [a, b, c, d] = [this.X(x1), this.Y(y1), this.X(x2), this.Y(y2)].map(
      (v) => Math.round(v * 10) / 10,
    )
    return `<path${dash ? ' class="construction"' : ''} d="M${a} ${b}L${c} ${d}"/>`
  }
  /** Endless guides. */
  level = (y: number) => `<path class="construction" d="M-36 ${this.Y(y).toFixed(1)}H${W + 36}"/>`
  plumb = (x: number) => `<path class="construction" d="M${this.X(x).toFixed(1)} -24V${H + 24}"/>`
  dot(x: number, y: number) {
    return `<rect class="anchor" x="${(this.X(x) - 2.4).toFixed(1)}" y="${(this.Y(y) - 2.4).toFixed(1)}" width="4.8" height="4.8"/>`
  }
  across(x1: number, x2: number, y: number) {
    const t = 6 / this.zoom
    return this.line(x1, y, x2, y) + this.line(x1, y - t, x1, y + t) + this.line(x2, y - t, x2, y + t)
  }
  upright(x: number, y1: number, y2: number) {
    const t = 6 / this.zoom
    return this.line(x, y1, x, y2) + this.line(x - t, y1, x + t, y1) + this.line(x - t, y2, x + t, y2)
  }
  trace(ink: Glyph['contours'], x = 0) {
    return `<path d="${pathData(ink, this.X(x), this.Y(0), this.zoom)}"/>`
  }
  ring(x: number, y: number, r: number) {
    return `<circle class="construction" cx="${this.X(x).toFixed(1)}" cy="${this.Y(y).toFixed(1)}" r="${(r * this.zoom).toFixed(1)}"/>`
  }
}
const RAD = Math.PI / 180
const byX = (a: Cap, b: Cap) => a.x - b.x
const midX = (s: Shape) => (s.box[0] + s.box[2]) / 2
const midY = (s: Shape) => (s.box[1] + s.box[3]) / 2
/** First stroke met from the left at one height: its two edges. */
function wall(ink: Glyph['contours'], y: number): [number, number] | null {
  const a = -600 + cast(ink, -600, y, 1, 0, 4000)
  const b = a + 1 + cast(ink, a + 1, y, 1, 0, 3000, 1)
  return b - a < 1600 ? [a, b] : null
}
function floor(ink: Glyph['contours'], x: number, y: number, dir: 1 | -1): [number, number] {
  const a = y + dir * cast(ink, x, y, 0, dir, 3000)
  return [a, a + dir * (1 + cast(ink, x, a + dir, 0, dir, 3000, 1))]
}

type Tool = {
  d: Design
  engine: Engine
  /** The letter in focus. In the letter view that is always the open letter. */
  shape: (name: string, x?: number) => Shape
  single: boolean
}
const nothing = (s: Shape, empty: string): Scene => ({
  shapes: [s],
  at: [midX(s), midY(s)],
  zoom: Math.min(0.17, 96 / Math.max(1, s.box[3] - s.box[1])),
  empty,
})
const whole = (s: Shape, zoom = 0.2) => {
  const h = Math.max(1, s.box[3] - s.box[1]),
    w = Math.max(1, s.box[2] - s.box[0])
  return {
    shapes: [s],
    at: [midX(s), midY(s)] as [number, number],
    zoom: Math.min(zoom, 100 / h, 168 / w),
  }
}
const foot = (s: Shape) =>
  [...s.g.caps]
    .filter((c) => c.type !== 'curve' && c.dir[1] < -0.4)
    .sort((a, b) => a.y - b.y || a.x - b.x)[0]
const rest = (s: Shape) => {
  // The foot of a stem once serifs are on: the lowest left edge.
  const y = Math.max(0, s.box[1])
  return wall(s.ink, y + 2)
}

/** The letter that shows best what makes a typeface different. */
const telling: Record<string, string> = {
  geometric: 'G',
  deco: 'e',
  classic: 'Q',
  humanist: 't',
  soft: 'E',
  gothic: 'C',
  grotesque: 'R',
  quirky: 'y',
  highway: 'k',
  square: 'a',
  poster: 'S',
  wide: 'O',
}
/** The letter as it is, and over it the line it would take in that typeface alone. */
function toward(t: Tool, key: string): Scene {
  const s = t.shape(telling[key]),
    goal = pureInk(t.d, key, s.name),
    b = goal.length ? bounds(goal) : s.box,
    shift = midX(s) - (b[0] + b[2]) / 2,
    low = Math.min(s.box[1], b[1]),
    high = Math.max(s.box[3], b[3]),
    wide = Math.max(s.box[2] - s.box[0], b[2] - b[0], 1)
  return {
    shapes: [s],
    at: [midX(s), (low + high) / 2],
    zoom: Math.min(0.135, 98 / Math.max(1, high - low), 172 / wide),
    marks: (m) => m.trace(goal, shift),
  }
}
const scenes: Record<string, (t: Tool) => Scene> = {
  ...Object.fromEntries(skeletons.map((k) => [k, (t: Tool) => toward(t, k)])),
  weight: (t) => {
    const s = t.shape('n'),
      top = s.box[3],
      y = t.single ? midY(s) * 0.9 : top - 64 / 0.29
    const edges = wall(s.ink, y)
    return {
      shapes: [s],
      at: [midX(s), t.single ? midY(s) : top - 40 / 0.29],
      zoom: t.single ? whole(s, 0.29).zoom : 0.29,
      marks: (m) =>
        m.level(y) + (edges ? m.across(...edges, y) + m.dot(edges[0], y) + m.dot(edges[1], y) : ''),
    }
  },
  width: (t) => {
    const s = t.shape('O'),
      y = midY(s)
    return {
      ...whole(s, 0.18),
      zoom: t.single ? whole(s).zoom : 0.18,
      marks: (m) =>
        m.plumb(s.box[0]) +
        m.plumb(s.box[2]) +
        m.line(s.box[0], y, s.box[2], y) +
        m.dot(s.box[0], y) +
        m.dot(s.box[2], y),
    }
  },
  grade: (t) => {
    const s = t.shape('n')
    return {
      ...whole(s, 0.17),
      at: [s.g.advance / 2, midY(s)],
      marks: (m) => m.plumb(0) + m.plumb(s.g.advance) + m.dot(0, 0) + m.dot(s.g.advance, 0) + m.level(0),
    }
  },
  slant: (t) => {
    const s = t.shape('H'),
      lean = Math.tan(t.d.slant * RAD),
      x = s.box[0] - Math.min(0, lean * s.box[3])
    const top = s.box[3]
    return {
      ...whole(s, 0.145),
      marks: (m) =>
        m.level(0) +
        m.line(x, 0, x, top * 1.4, true) +
        m.line(x, 0, x + lean * top * 1.4, top * 1.4) +
        m.dot(x, 0) +
        m.dot(x + lean * top, top),
    }
  },
  optical: (t) => {
    const s = t.shape('e'),
      cap = [...s.g.caps].sort((a, b) => b.x - a.x)[0]
    if (t.single) return { ...whole(s, 0.2) }
    const x = cap ? cap.x - 6 : midX(s)
    const gap = cap ? cap.y + cap.L / 2 + 14 : 0
    const up = gap + cast(s.ink, x, gap, 0, 1, 900, 1)
    return {
      shapes: [s],
      at: [s.box[2] - 190, midY(s) - 20],
      zoom: 0.36,
      marks: (m) => (cap ? m.upright(s.box[2] + 36, cap.y + cap.L / 2, up) : ''),
    }
  },
  xHeight: (t) =>
    pair(t, 'H', 'x', (m, a, b) => {
      const { xh, cap } = b.g.metrics
      return (
        m.level(0) +
        m.level(cap) +
        m.level(xh) +
        m.upright(b.x + b.box[2] + 60, 0, xh) +
        m.dot(a.box[2] + 30, xh)
      )
    }),
  capHeight: (t) =>
    pair(t, 'H', 'x', (m, a) => {
      const { cap, xh } = a.g.metrics
      return (
        m.level(0) + m.level(xh) + m.level(cap) + m.upright(a.box[0] - 60, 0, cap) + m.dot(a.box[2], cap)
      )
    }),
  ascender: (t) =>
    pair(t, 'x', 'h', (m, a, b) => {
      const { xh } = b.g.metrics,
        top = b.box[3]
      return m.level(0) + m.level(xh) + m.level(top) + m.upright(a.box[0] + 200, xh, top)
    }),
  descender: (t) =>
    pair(t, 'x', 'p', (m, a, b) => {
      const low = b.box[1],
        { xh } = b.g.metrics
      return m.level(0) + m.level(xh) + m.level(low) + m.upright(a.box[0] + 200, 0, low)
    }),
  waist: (t) => {
    const s = t.shape('R')
    const list = s.g.joins.filter((j) => j.y > s.box[3] * 0.18 && j.y < s.box[3] * 0.82)
    if (!list.length && t.single) return nothing(s, 'No crossbar here')
    const y = list.length ? list.reduce((n, j) => n + j.y, 0) / list.length : midY(s)
    return {
      ...whole(s, 0.145),
      marks: (m) => m.level(0) + m.level(s.box[3]) + m.level(y) + m.dot(s.box[0], y),
    }
  },
  squareness: (t) => {
    const s = t.shape('o'),
      [, , r, top] = s.box
    const reach = cast(s.ink, r, top, -Math.SQRT1_2, -Math.SQRT1_2, 900) * Math.SQRT1_2
    return {
      shapes: [s],
      at: t.single ? [midX(s), midY(s)] : [r - 150, top - 118],
      zoom: t.single ? whole(s).zoom : 0.36,
      marks: (m) =>
        m.level(top) +
        m.plumb(r) +
        m.line(r, top, r - reach, top - reach) +
        m.dot(r - reach, top - reach),
    }
  },
  aperture: (t) => {
    const s = t.shape('c'),
      caps = s.g.caps.filter((c) => c.type === 'curve').sort((a, b) => a.y - b.y)
    if (!caps.length) return nothing(s, 'No open curve here')
    const low = caps[0],
      high = caps[caps.length - 1]
    const x = Math.max(low.x, high.x) + 24
    return {
      ...whole(s, 0.19),
      marks: (m) =>
        caps.length > 1
          ? m.line(low.x, low.y + low.L / 2, x + 40, low.y + low.L / 2, true) +
            m.line(high.x, high.y - high.L / 2, x + 40, high.y - high.L / 2, true) +
            m.upright(x, low.y + low.L / 2, high.y - high.L / 2)
          : m.dot(low.x, low.y),
    }
  },
  contrast: (t) => {
    const s = t.shape('o'),
      x = midX(s),
      y = midY(s)
    const top = floor(s.ink, x, s.box[3] + 5, -1),
      side = wall(s.ink, y)
    return {
      ...whole(s, 0.19),
      marks: (m) => m.upright(x, top[0], top[1]) + (side ? m.across(side[0], side[1], y) : ''),
    }
  },
  stress: (t) => {
    const s = t.shape('o'),
      x = midX(s),
      y = midY(s),
      a = t.d.stress * RAD
    const ux = -Math.sin(a),
      uy = Math.cos(a),
      reach = 420
    const r1 = cast(s.ink, x, y, ux, uy, 900),
      r2 = cast(s.ink, x, y, -ux, -uy, 900)
    return {
      ...whole(s, 0.19),
      marks: (m) =>
        m.line(x - ux * reach, y - uy * reach, x + ux * reach, y + uy * reach, true) +
        m.dot(x + ux * r1, y + uy * r1) +
        m.dot(x - ux * r2, y - uy * r2),
    }
  },
  terminal: (t) => {
    const s = t.shape('c'),
      caps = s.g.caps.filter((c) => c.type === 'curve').sort((a, b) => b.y - a.y)
    const c = caps[0]
    if (!c) return nothing(s, 'No curved end here')
    const cut = edge(s, c)
    return {
      shapes: [s],
      at: [c.x - 40, c.y + 10],
      zoom: 0.4,
      marks: (m) => {
        const [x1, y1, x2, y2] = cut
        const dx = (x2 - x1) * 0.9,
          dy = (y2 - y1) * 0.9
        return m.line(x1 - dx, y1 - dy, x2 + dx, y2 + dy, true) + m.dot(x1, y1) + m.dot(x2, y2)
      },
    }
  },
  stemCut: (t) => {
    const s = t.shape('n')
    const c = s.g.caps.filter((q) => q.dir[1] > 0.5 && q.y > s.g.metrics.xh * 0.8).sort(byX)[0]
    if (!c && t.d.serif === 0) return nothing(s, 'No upright top here')
    const top = Math.max(s.g.metrics.xh, c && c.y > s.g.metrics.xh + 60 ? s.box[3] : 0),
      x = c ? c.x : s.box[0] + 60
    const cut = c ? edge(s, c) : null
    return {
      shapes: [s],
      at: [x + 90, top - 76],
      zoom: 0.4,
      marks: (m) => m.level(top) + (cut ? m.dot(cut[0], cut[1]) + m.dot(cut[2], cut[3]) : ''),
    }
  },
  roundness: (t) => {
    const s = t.shape('n')
    const caps = [...s.g.caps].sort((a, b) => a.y - b.y || a.x - b.x)
    const any = s.g.caps.length || t.d.roundness || t.d.corner
    if (!any) return nothing(s, 'No stroke end here')
    if (t.single) return { ...whole(s, 0.2), marks: (m) => caps.map((c) => m.dot(c.x, c.y)).join('') }
    const edges = wall(s.ink, 130) ?? [0, 100],
      r = ((edges[1] - edges[0]) / 2) * (t.d.roundness / 100)
    return {
      shapes: [s],
      at: [midX(s), 122],
      zoom: 0.33,
      marks: (m) =>
        m.level(0) +
        (r > 6
          ? m.ring(edges[0] + r, r, r) + m.ring(edges[1] - r, r, r)
          : m.dot(edges[0], 0) + m.dot(edges[1], 0)),
    }
  },
  flare: (t) => {
    const s = t.shape('T')
    if (t.single) {
      if (!s.g.caps.length) return nothing(s, 'No stroke end here')
      return { ...whole(s, 0.2), marks: (m) => s.g.caps.map((c) => m.dot(c.x, c.y)).join('') }
    }
    const mid = wall(s.ink, s.box[3] * 0.52),
      base = wall(s.ink, 6)
    return {
      shapes: [s],
      at: [midX(s), 150],
      zoom: 0.31,
      marks: (m) =>
        (mid ? m.plumb(mid[0]) + m.plumb(mid[1]) : '') + (base ? m.across(base[0], base[1], -34) : ''),
    }
  },
  traps: (t) => {
    const s = t.shape('n'),
      j = [...s.g.joins].sort((a, b) => b.bend - a.bend)[0]
    if (!j) return nothing(s, 'No strokes meet here')
    return {
      shapes: [s],
      at: [j.x + 34, j.y - 10],
      zoom: 0.46,
      marks: (m) =>
        m.line(j.x - j.dx * 150, j.y - j.dy * 150, j.x + j.dx * 170, j.y + j.dy * 170, true) +
        m.dot(j.x, j.y),
    }
  },
  trapWidth: (t) => {
    const s = t.shape('M')
    const j = [...s.g.joins].sort((a, b) => Math.abs(a.x - midX(s)) - Math.abs(b.x - midX(s)))[0]
    if (!j) return nothing(s, 'No strokes meet here')
    return {
      shapes: [s],
      at: [j.x, j.y - Math.sign(j.dy || 1) * 20],
      zoom: 0.36,
      marks: (m) =>
        m.across(j.x - 20 - t.d.trapWidth * 0.5, j.x + 20 + t.d.trapWidth * 0.5, j.y - j.dy * 40) +
        m.dot(j.x, j.y),
    }
  },
  trapShape: (t) => {
    // Low traps cut tight joins only. H gets its cuts later.
    const tight = t.d.traps < 40,
      s = t.shape(tight ? 'M' : 'H'),
      j = [...s.g.joins].sort(
        tight
          ? (a, b) => Math.abs(a.x - midX(s)) - Math.abs(b.x - midX(s))
          : (a, b) => a.x - b.x || b.y - a.y,
      )[0]
    if (!j) return nothing(s, 'No strokes meet here')
    return {
      shapes: [s],
      at: tight ? [j.x, j.y] : [j.x + 30, j.y - 20],
      zoom: tight ? 0.9 : 0.62,
      marks: (m) => m.dot(j.x, j.y),
    }
  },
  inner: (t) => {
    const s = t.shape('L'),
      j = s.g.joins[0]
    if (!j) return nothing(s, 'No strokes meet here')
    const r = (t.d.inner / 100) * s.g.metrics.stem * 0.55
    return {
      shapes: [s],
      at: [j.x + 30, j.y + 10],
      zoom: 0.42,
      marks: (m) => (r > 4 ? m.ring(j.x + r, j.y + r, r) : m.dot(j.x, j.y)),
    }
  },
  corner: (t) => corner(t, 'L', 0.36),
  cornerShape: (t) => corner(t, 'I', 0.52),
  serif: (t) =>
    slab(t, (m, s, e, tip) =>
      tip ? m.across(tip[0], e[0], -30) + m.level(0) : m.level(0) + m.dot(e[0], 0),
    ),
  serifWeight: (t) =>
    slab(t, (m, s, _e, tip) => {
      if (!tip) return ''
      const x = tip[0] + 8,
        up = floor(s.ink, x, -20, 1)
      return m.level(up[0]) + m.level(up[1]) + m.upright(tip[0] - 30, up[0], up[1])
    }),
  bracket: (t) =>
    slab(
      t,
      (m, s, e, tip) => {
        if (!tip) return ''
        const up = floor(s.ink, tip[0] + 8, -20, 1)[1]
        const r = (t.d.bracket / 100) * (e[0] - tip[0])
        return r > 5 ? m.ring(e[0] - r, up + r, r) : m.dot(e[0], up)
      },
      0.5,
    ),
  dots: (t) => {
    const s = t.shape('i')
    const small = [...s.ink]
      .map((c) => bounds([c]))
      .filter((b) => b[2] - b[0] < s.g.metrics.stem * 2.6 && b[3] - b[1] < s.g.metrics.stem * 2.6)
    const b = small.sort((p, q) => q[3] - p[3])[0]
    if (!b) return nothing(s, 'No dot here')
    const y = (b[1] + b[3]) / 2
    return {
      shapes: [s],
      at: [(b[0] + b[2]) / 2, y - 50],
      zoom: 0.36,
      marks: (m) => m.plumb(b[0]) + m.plumb(b[2]) + m.across(b[0], b[2], y),
    }
  },
  stencil: (t) => {
    const s = t.shape('o')
    const closed = s.g.counters.length > 0 || t.d.stencil > 0
    if (!closed) return nothing(s, 'No closed shape here')
    const x = midX(s),
      half = ((t.d.stencil / 100) * (s.g.metrics.stem * 0.7 + 26)) / 2
    return {
      ...whole(s, 0.19),
      marks: (m) =>
        m.plumb(x - half) + m.plumb(x + half) + m.dot(x - half, midY(s)) + m.dot(x + half, midY(s)),
    }
  },
  spacing: (t) => {
    const a = t.shape('n'),
      b = t.shape('n', a.g.advance)
    return {
      shapes: [a, b],
      at: [a.g.advance, midY(a)],
      zoom: 0.18,
      marks: (m) =>
        m.plumb(a.box[2]) + m.plumb(b.x + b.box[0]) + m.across(a.box[2], b.x + b.box[0], midY(a) * 0.5),
    }
  },
  kerning: (t) => {
    const a = t.shape('A'),
      { ids } = t.engine.m
    const k = (kerning as any)(t.engine, t.d)(ids.get('A'), ids.get('V'))
    const b = t.shape('V', a.g.advance + k)
    return {
      shapes: [a, b],
      at: [(a.box[0] + b.x + b.box[2]) / 2, midY(a)],
      zoom: 0.125,
      marks: (m) => m.plumb(a.g.advance) + m.plumb(b.x) + m.across(b.x, a.g.advance, midY(a)),
    }
  },
  wordSpace: (t) => {
    const a = t.shape('n'),
      gap = t.engine.draw('space', t.d).advance + t.d.wordSpace
    const b = t.shape('n', a.g.advance + gap)
    return {
      shapes: [a, b],
      at: [(a.box[0] + b.x + b.box[2]) / 2, midY(a)],
      zoom: Math.min(0.14, 176 / (b.x + b.box[2])),
      marks: (m) =>
        m.plumb(a.box[2]) + m.plumb(b.x + b.box[0]) + m.across(a.box[2], b.x + b.box[0], midY(a) * 0.5),
    }
  },
  mono: (t) => {
    const a = t.shape('i'),
      b = t.shape('m', a.g.advance)
    return {
      shapes: [a, b],
      at: [b.x + b.g.advance / 2 - a.g.advance / 2, midY(a) * 0.95],
      zoom: 0.12,
      marks: (m) =>
        m.plumb(0) +
        m.plumb(a.g.advance) +
        m.plumb(b.x + b.g.advance) +
        m.across(0, a.g.advance, -90) +
        m.across(b.x, b.x + b.g.advance, -90),
    }
  },
  left: (t) => bearing(t, 'left'),
  right: (t) => bearing(t, 'right'),
}
function pair(
  t: Tool,
  first: string,
  second: string,
  marks: (m: Marks, a: Shape, b: Shape) => string,
): Scene {
  const a = t.shape(first)
  if (t.single) return { ...whole(a, 0.13), marks: (m) => marks(m, a, a) }
  const b = t.shape(second, a.g.advance)
  const low = Math.min(0, a.box[1], b.box[1]),
    high = Math.max(a.box[3], b.box[3])
  return {
    shapes: [a, b],
    at: [(a.box[0] + b.x + b.box[2]) / 2, (low + high) / 2],
    zoom: Math.min(0.125, 98 / (high - low)),
    marks: (m) => marks(m, a, { ...b, box: [b.box[0], b.box[1], b.box[2], b.box[3]] }),
  }
}
/** The straight segment that closes a stroke, found next to its middle. */
function edge(s: Shape, c: Cap): [number, number, number, number] {
  let best: [number, number, number, number] = [c.x, c.y, c.x, c.y],
    near = Infinity
  for (const contour of s.ink)
    for (const q of contour) {
      const d = Math.hypot((q.x0 + q.x2) / 2 - c.x, (q.y0 + q.y2) / 2 - c.y)
      if (d < near) {
        near = d
        best = [q.x0, q.y0, q.x2, q.y2]
      }
    }
  return best
}
function corner(t: Tool, name: string, zoom: number): Scene {
  const s = t.shape(name)
  const r = Math.max(0, (t.d.corner / 100) * s.g.metrics.stem * 0.5)
  if (t.single) return whole(s, 0.2)
  const [x0, , x1] = s.box,
    top = name === 'L' ? s.g.metrics.hair : s.box[3],
    slant = Math.tan(t.d.slant * RAD) * top
  const y = name === 'L' ? 60 : top - 80
  const x = name === 'L' ? x1 - 130 : (x0 + x1) / 2 + slant / 2
  return {
    shapes: [s],
    at: [x, y],
    zoom,
    marks: (m) => {
      const right = name === 'L' ? x1 : x1
      const at: [number, number] = name === 'L' ? [right - r, r] : [right - r, s.box[3] - r]
      return (
        (name === 'L' ? m.level(0) : m.level(s.box[3])) +
        m.plumb(right) +
        (r > 4 ? m.ring(at[0], at[1], r) : m.dot(right, name === 'L' ? 0 : s.box[3]))
      )
    },
  }
}
function slab(
  t: Tool,
  marks: (m: Marks, s: Shape, stem: [number, number], tip: [number, number] | null) => string,
  zoom = 0.32,
): Scene {
  const s = t.shape('I')
  if (t.single) {
    if (!s.g.caps.length && !foot(s)) return nothing(s, 'No straight end here')
    return whole(s, 0.2)
  }
  const stem = wall(s.ink, s.box[3] * 0.45) ?? [0, 100],
    tip = rest(s)
  const wide = tip && stem[0] - tip[0] > 6 ? tip : null
  return {
    shapes: [s],
    at: zoom > 0.4 ? [stem[0] - 10, 80] : [(stem[0] + stem[1]) / 2, 120],
    zoom,
    marks: (m) => marks(m, s, stem, wide),
  }
}
function bearing(t: Tool, side: 'left' | 'right'): Scene {
  const s = t.shape('n')
  const other = t.engine.draw('n', t.d),
    ink = other.contours,
    gap = other.advance
  const twin = (x: number): Shape => ({ name: 'n', g: other, ink, x, box: bounds(ink) })
  const n = side === 'left' ? twin(-gap) : twin(s.g.advance)
  const edgeX = side === 'left' ? 0 : s.g.advance,
    from = side === 'left' ? n.x + n.box[2] : s.box[2],
    to = side === 'left' ? s.box[0] : n.x + n.box[0]
  return {
    shapes: [s, n],
    at: [edgeX, 260],
    zoom: 0.18,
    marks: (m) => m.plumb(edgeX) + m.across(from, to, 130),
  }
}

/** Fill the drawing of one card. Returns a note when a letter lacks the detail. */
export function paintCut(node: Element, key: string, design: Design, letter: string | null) {
  const need = needs[key],
    idle = Boolean(need && (need[1] ? design[need[0]] === 0 : design[need[0]] > 0))
  // A control that waits for another one shows what it would do, as an outline.
  const d = idle ? ({ ...design, [need[0]]: need[1] } as Design) : design
  const engine = idle ? sketch : studio
  const tool: Tool = {
    d,
    engine,
    single: letter !== null,
    shape(name, x = 0) {
      const own = letter ?? glyphName(d, name) ?? name
      const g = engine.draw(own, d),
        ink = engine.flatten(own, d)
      return {
        name: own,
        g: g.caps.length || !g.parts ? g : borrow(engine, g, d),
        ink,
        x,
        box: ink.length ? bounds(ink) : [0, 0, g.advance, 500],
      }
    },
  }
  const scene = scenes[key](tool)
  const marks = new Marks(scene.at, scene.zoom)
  const path = scene.shapes.map((s) => pathData(s.ink, marks.X(s.x), marks.Y(0), scene.zoom)).join('')
  node.innerHTML = `<path class="ink" d="${path}"/><g class="measures">${scene.marks?.(marks) ?? ''}</g>`
  node.classList.toggle('waiting', idle)
  return { idle, empty: scene.empty ?? '' }
}
/** Accented letters show the details of their base letter. */
function borrow(engine: Engine, g: Glyph, d: Design): Glyph {
  const base = engine.draw(g.parts![0].name, d)
  return { ...g, caps: base.caps, joins: base.joins, counters: base.counters, metrics: base.metrics }
}
