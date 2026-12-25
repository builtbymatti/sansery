// How the tests look at drawn letters.
import { initial } from '../engine/design.js'
import { area, bounds, offset, unite } from '../engine/geometry.js'
import { engine } from '../engine/node.js'
import { setLine } from '../engine/text.js'

export const studio = await engine()
export const plain = { ...initial, traps: 0, spacing: 0 }
export const flat = (name, patch) => studio.flatten(name, { ...plain, ...patch })
export const box = (name, patch) => bounds(flat(name, patch))
export const ink = (contours) => -contours.reduce((sum, c) => sum + area(c), 0)

/** Rows of a letter, 12 units apart: where its ink begins and ends. */
export function rows(name, design) {
  const out = new Map()
  for (const c of studio.flatten(name, design))
    for (const s of c)
      for (let i = 0; i <= 40; i++) {
        const t = i / 40,
          u = 1 - t
        const x = u * u * s.x0 + 2 * u * t * s.x1 + t * t * s.x2,
          y = Math.round((u * u * s.y0 + 2 * u * t * s.y1 + t * t * s.y2) / 12)
        const row = out.get(y) ?? out.set(y, [Infinity, -Infinity]).get(y)
        row[0] = Math.min(row[0], x)
        row[1] = Math.max(row[1], x)
      }
  return out
}
/** Smallest white space between neighbors in a list of pairs. */
export function tightest(design, pairs) {
  const known = new Map()
  const of = (name) => known.get(name) ?? known.set(name, rows(name, design)).get(name)
  let worst = [Infinity, '']
  for (const pair of pairs) {
    const [a, b] = setLine(studio, design, pair).glyphs
    // A ligature joins two letters on purpose.
    if (!b) continue
    const left = of(a.name)
    for (const [y, [from]] of of(b.name))
      if (left.has(y)) {
        const gap = b.x - a.x + from - left.get(y)[1]
        if (gap < worst[0]) worst = [gap, pair]
      }
  }
  return worst
}
/** How many strokes and counters a letter has. */
export const pieces = (name, patch) => {
  const areas = flat(name, patch).map(area)
  return [areas.filter((a) => a < -30).length, areas.filter((a) => a > 30).length].join(' ')
}
/** The same after every edge moved. Thin joints break when it is less than 0, narrow openings close above. */
export const moved = (name, patch, by) => {
  const contours = flat(name, patch).map((c) => offset(c, (x, y) => [x * by, y * by])),
    areas = (unite(contours) ?? contours).map(area)
  return [areas.filter((a) => a < -30).length, areas.filter((a) => a > 30).length].join(' ')
}
/** White and black along an upright line through a letter, from the bottom up. */
export function stripes(name, patch, x) {
  const cuts = []
  for (const c of flat(name, patch))
    for (const s of c)
      for (let i = 0; i < 60; i++) {
        const at = (t, a, b, c) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c
        const [t, u] = [i / 60, (i + 1) / 60],
          a = at(t, s.x0, s.x1, s.x2) - x,
          b = at(u, s.x0, s.x1, s.x2) - x
        if (a < 0 !== b < 0) cuts.push(at(t + ((u - t) * a) / (a - b), s.y0, s.y1, s.y2))
      }
  cuts.sort((a, b) => a - b)
  return cuts.slice(1).map((y, i) => y - cuts[i])
}
