/** From text to drawings: characters with the chosen alternates, and letters that join their neighbor. */
import { alternates } from './design.js'

const maps = new WeakMap()
/** Character code to glyph number with alternates applied. Shared, so do not change the result. */
export function charmap(m, features) {
  if (!maps.has(m)) maps.set(m, new Map())
  const kept = maps.get(m),
    key = [...features].sort().join()
  if (!kept.has(key)) {
    if (kept.size > 60) kept.clear()
    kept.set(key, buildMap(m, features))
  }
  return kept.get(key)
}
function buildMap(m, features) {
  const map = new Map(Object.entries(m.cmap).map(([cp, id]) => [+cp, id]))
  const order = ['tnum', ...Object.keys(alternates).filter((f) => f !== 'tnum')]
  for (const tag of order)
    if (features.includes(tag) && m.features[tag])
      for (const [cp, id] of map) map.set(cp, m.features[tag][id] ?? id)
  return map
}

/** Letters that join, longest first, and the drawing of them together. */
const JOINS = Object.entries({
  ffi: 'f_f_i.liga',
  ff: 'f_f.liga',
  fi: 'fi',
  fl: 'fl',
  tt: 't_t.liga',
  ti: 't_i.liga',
})
/** Outside this spacing, joined letters would look tighter or wider than the ones around them. */
const NEAREST = -45,
  FURTHEST = 25
/** A dot larger than this would run into the letter in front of the i. */
const LARGEST = 130
/**
 * The ligatures of a design as glyph numbers: `from` the letters, `to` the drawing for them. Letters that
 * somebody changed by hand stay by themselves, because the drawing for both would not show the change.
 */
export function joins(m, d) {
  if (!d.features.includes('liga') || d.mono || d.spacing < NEAREST || d.spacing > FURTHEST) return []
  const map = charmap(m, d.features),
    edited = new Set(
      [...Object.keys(d.glyphs ?? {}), ...Object.keys(d.points ?? {})].map((name) => name.split('.')[0]),
    )
  return JOINS.flatMap(([text, name]) => {
    if (d.dots > LARGEST && text.endsWith('i')) return []
    const from = [...text].map((ch) => map.get(ch.codePointAt(0))),
      names = from.map((id) => m.glyphs[id]),
      // A letter with another ending, such as the i with a square dot, needs a drawing with the same one.
      ending = names.at(-1).slice(1),
      to = m.ids.get(name + ending)
    const apart = names.slice(1).some((name, i) => d.pairs?.[names[i] + ' ' + name])
    return to === undefined || apart || names.some((n) => edited.has(n[0])) ? [] : [{ text, from, to }]
  })
}
/** The drawings of a text in order, each with the characters that it stands for. */
export function spell(m, d, text) {
  const map = charmap(m, d.features),
    rules = joins(m, d),
    list = Array.from(text, (ch) => ({ ch, id: map.get(ch.codePointAt(0)) ?? 0 }))
  if (!rules.length) return list
  const out = []
  for (let i = 0; i < list.length;) {
    const rule = rules.find(({ from }) => from.every((id, k) => list[i + k]?.id === id))
    out.push(rule ? { ch: rule.text, id: rule.to } : list[i])
    i += rule ? rule.from.length : 1
  }
  return out
}
