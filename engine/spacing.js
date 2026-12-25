/**
 * Keeps letters apart. The kerning of the source only knows the shapes of the source. Serifs, flares,
 * a taller x-height or a tilt change where two letters come close. So every pair is measured again and
 * gets back the room it had before, up to a limit. Tight spacing takes its share from pairs that have
 * room, not from those that would touch. Pairs that still have their room stay as they are, and edits
 * by hand always count on top.
 */
import { fromPoints } from './geometry.js'
import { instance } from './masters.js'

const STEP = 16,
  LOW = -340,
  BANDS = 96
/** Room that a pair can ask back. Beyond it, letters are far enough apart either way. */
const PLENTY = 40
/** The least white between two letters, and beside a point or comma, as a share of the white in nn. */
const SLIVER = 0.2,
  POINT = 0.45
/** Below this, tighter spacing closes every pair, for people who want their letters to touch. */
const TIGHTEST = -28
/** Differences nobody sees. Leaving them out keeps the kerning table small. */
const TRIFLE = 2
/** Strokes above each other need less room the further apart they are. */
const FADE = [0, 0, 64, 128]

/** Ink of a letter in horizontal bands: how far it reaches to the left and to the right. */
export function edges(contours) {
  const left = new Float64Array(BANDS).fill(Infinity),
    right = new Float64Array(BANDS).fill(-Infinity)
  const put = (i, x) => {
    if (i < 0 || i >= BANDS) return
    if (x < left[i]) left[i] = x
    if (x > right[i]) right[i] = x
  }
  const stroke = (x0, y0, x1, y1) => {
    if (y0 > y1) [x0, y0, x1, y1] = [x1, y1, x0, y0]
    const from = Math.floor((y0 - LOW) / STEP),
      to = Math.floor((y1 - LOW) / STEP)
    put(from, x0)
    put(to, x1)
    for (let i = from + 1; i <= to; i++) {
      const x = x0 + ((x1 - x0) * (LOW + i * STEP - y0)) / (y1 - y0)
      put(i - 1, x)
      put(i, x)
    }
  }
  for (const c of contours)
    for (const s of c) {
      if (!s.q) {
        stroke(s.x0, s.y0, s.x2, s.y2)
        continue
      }
      let x = s.x0,
        y = s.y0
      for (let k = 1; k <= 5; k++) {
        const t = k / 5,
          u = 1 - t
        const nx = u * u * s.x0 + 2 * u * t * s.x1 + t * t * s.x2,
          ny = u * u * s.y0 + 2 * u * t * s.y1 + t * t * s.y2
        stroke(x, y, nx, ny)
        x = nx
        y = ny
      }
    }
  return { left, right }
}
/** White before and after a letter, without what the person added to it. */
function sides(contours, advance, before = 0, after = 0) {
  const { left, right } = edges(contours)
  const out = {
    before: left,
    after: new Float64Array(BANDS).fill(Infinity),
    least: Infinity,
    tight: Infinity,
    low: BANDS,
    high: -1,
  }
  for (let i = 0; i < BANDS; i++) {
    let reach = -Infinity
    for (let j = Math.max(0, i - 3); j < Math.min(BANDS, i + 4); j++)
      reach = Math.max(reach, right[j] - FADE[Math.abs(i - j)])
    if (reach === -Infinity) continue
    out.low = Math.min(out.low, i)
    out.high = i
    out.after[i] = advance - after - reach
    left[i] -= before
    out.least = Math.min(out.least, left[i])
    out.tight = Math.min(out.tight, out.after[i])
  }
  return out
}
function meet(a, b) {
  const high = Math.min(a.high, b.high),
    { after } = a,
    { before } = b
  let gap = Infinity
  for (let i = Math.max(a.low, b.low); i <= high; i++) {
    const g = after[i] + before[i]
    if (g < gap) gap = g
  }
  return gap
}
/** A letter as the source draws it, at the weight and width of the design. */
function source(studio, id, s, lean, root) {
  const { m } = studio,
    { w } = s
  const draw = (id, depth) => {
    const g = instance(m, id, w)
    if (g.kind !== 2) return g.count ? fromPoints(g.xs, g.ys, g.on, g.ends) : []
    if (depth > 4) return []
    return g.parts.flatMap(({ id, matrix: [a, b, c, d] }, i) => {
      const move = (s, k) => [
        a * s['x' + k] + c * s['y' + k] + g.xs[i],
        b * s['x' + k] + d * s['y' + k] + g.ys[i],
      ]
      return draw(id, depth + 1).map((contour) =>
        contour.map((s) => {
          const [[x0, y0], [x1, y1], [x2, y2]] = [move(s, 0), move(s, 1), move(s, 2)]
          return { x0, y0, x1, y1, x2, y2, q: s.q }
        }),
      )
    })
  }
  const whole = s.kin && studio.alphabet.whole(id, s),
    contours = whole ? fromPoints(whole.xs, whole.ys, whole.on, whole.ends) : draw(id, 0)
  if (lean)
    for (const c of contours)
      for (const s of c) {
        s.x0 += s.y0 * lean
        s.x1 += s.y1 * lean
        s.x2 += s.y2 * lean
      }
  return sides(contours, studio.advance(root, s))
}

/** Signs that stand right next to letters. Letters and figures are always measured. */
const NEAR =
  /^(period|comma|colon|semicolon|exclam|question|quote|guil|hyphen|endash|emdash|paren|brace|bracket|slash|ampersand|at$|f_|t_)/
const SKIP = /\.(tf|numr|dnom)|^fraction$/

/**
 * Extra room for pairs of glyph ids in thousandths of the font size, for one design. `kern` gives the
 * kerning of the source for a pair. An accented letter gets the room of the plain letter, its `root`,
 * and `room` adds something only where the accent itself would hit a plain neighbor.
 */
export function spacer(studio, d, kern) {
  const { m } = studio
  if (d.mono === 100) return { near: () => false, dotted: () => false, room: () => 0 }
  const { s, lean, family } = studio.source(d),
    mixed = !!s.kin
  const place = [d.weight, d.width, d.optical, d.slant, family].join()
  if (studio.place !== place) {
    studio.place = place
    studio.before = []
  }
  const share = 1 - d.mono / 100,
    half = d.spacing / 2,
    before = studio.before,
    now = [],
    roots = []
  studio.sides ??= new WeakMap()
  const measure = (id) => {
    const name = m.glyphs[id],
      other = studio.kinds.get(name) === 'other'
    if (SKIP.test(name) || (other && !NEAR.test(name))) return null
    const glyph = studio.draw(name, d)
    let s = studio.sides.get(glyph)
    if (!s) {
      const own = d.glyphs?.[name.split('.')[0]] ?? {}
      s = sides(studio.flatten(name, d), glyph.advance, half + (own.left ?? 0), half + (own.right ?? 0))
      s.other = other
      s.opens = /^(paren|bracket|brace)left/.test(name)
      s.shuts = /^(paren|bracket|brace)right/.test(name)
      s.point = other && /^(period|comma|colon|semicolon)(\.|$)/.test(name)
      s.drawn = mixed && m.skeletons.letters.has(name)
      studio.sides.set(glyph, s)
    }
    return s
  }
  const seen = (id) => (now[id] === undefined ? (now[id] = measure(id)) : now[id])
  const was = (id) => (before[id] ??= source(studio, id, s, lean, root(id)))
  const root = (id) => {
    if (roots[id] !== undefined) return roots[id]
    const { parts, base, advance } = studio.draw(m.glyphs[id], d)
    // A semicolon is put together from signs as well, but it is no comma with an accent.
    const accented =
      parts?.length > 1 &&
      studio.kinds.get(parts[0].name) !== 'other' &&
      base.advance === advance &&
      parts.slice(1).every((part) => studio.kinds.get(part.name) === 'other')
    return (roots[id] = accented ? root(m.ids.get(parts[0].name)) : id)
  }
  const n = m.ids.get('n'),
    rhythm = meet(was(n), was(n)),
    tighter = Math.max(TIGHTEST, Math.min(0, d.spacing))
  const floor = (part) => Math.max(12, part * (rhythm + tighter)) - tighter
  // Feet that point at each other need more air than two strokes that pass.
  const least = Math.max(10 + Math.min(d.serif, 60) * 0.3, floor(SLIVER)),
    beside = Math.max(least, floor(POINT)),
    plenty = Math.max(PLENTY, beside)
  const plain = (a, b) => {
    const left = seen(a),
      right = seen(b)
    if (!left || !right || left.tight + right.least >= plenty + 200) return 0
    // Two signs are left alone, unless they are empty brackets that would close to a box. The base knows
    // its own signs, but not those that a mixture draws.
    const empty = left.opens && right.shuts
    if (left.other && right.other && !empty && !left.drawn && !right.drawn) return 0
    const k = kern(a, b),
      gap = meet(left, right) + k
    if (gap >= plenty) return 0
    // A few heavy or slanted pairs touch in the source already. They get the least room too.
    const room = Math.max(
      left.point || right.point || empty ? beside : least,
      Math.min(PLENTY, meet(was(a), was(b)) + k),
    )
    return Math.max(0, room - gap - TRIFLE) * share
  }
  /** The dots of i and j are accents as well, but they meet a neighbor all the time, as in the word îi. */
  const dotted = (id) => /^[ij](\.|$)/.test(m.glyphs[id]) && root(id) !== id
  const room = (a, b, add = plain(root(a), root(b))) => {
    const dots = dotted(a) || dotted(b)
    if ((root(a) === a) === (root(b) === b) && !(mixed ? dots : dotted(a) && dotted(b))) return add
    const left = seen(a),
      right = seen(b)
    if (!left || !right || left.tight + right.least >= least + 200) return add
    const k = kern(a, b),
      gap = meet(left, right) + k + add
    if (gap >= least) return add
    // Other accents keep the room that the base gave them, whatever the spacing. A mixture has only
    // corrections for plain letters, so its accents get the least room of all pairs.
    const goal = dots || mixed ? least : Math.min(least, meet(was(a), was(b)) + k - tighter)
    return add + Math.max(0, goal - gap - TRIFLE) * share
  }
  return { near: (id) => !!seen(id), root, dotted, plain, room }
}
