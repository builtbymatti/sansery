/** Letters from one typeface alone, with everything else as the design has it. */
import { sketch } from './live'
import { skeletons, type Design, type Glyph } from './types'

/** What is left of a design without its mixture, and one line that names it. */
const rest = new WeakMap<Design, { plain: Design; name: string }>()
function without(d: Design) {
  let found = rest.get(d)
  if (!found) {
    const glyphs = Object.fromEntries(
      Object.entries(d.glyphs).map(([g, edits]) => [
        g,
        Object.fromEntries(Object.entries(edits).filter(([k]) => !skeletons.includes(k))),
      ]),
    )
    // Points that were moved by hand belong to one drawing.
    const plain = { ...d, ...Object.fromEntries(skeletons.map((k) => [k, 0])), glyphs, points: {} }
    const { name: _, locks: __, pairs: ___, ...shape } = plain as Design
    rest.set(d, (found = { plain, name: JSON.stringify(shape) }))
  }
  return found
}
/** Changes when a letter from any pure typeface would change. */
export const outside = (d: Design) => without(d).name
/** The design in one typeface. The base is what is left when none of the others takes part. */
export const pure = (d: Design, key: string) =>
  (key === 'base' ? without(d).plain : { ...without(d).plain, [key]: 100 }) as Design

const kept = new Map<string, { of: string; ink: Glyph['contours'] }>()
/** The outline of a letter in one typeface. Dragging something else never draws it again. */
export function pureInk(d: Design, key: string, glyph: string) {
  const id = key + ' ' + glyph,
    of = outside(d)
  let found = kept.get(id)
  if (found?.of !== of) {
    if (kept.size > 200) kept.clear()
    kept.set(id, (found = { of, ink: sketch.flatten(glyph, pure(d, key)) }))
  }
  return found!.ink
}
