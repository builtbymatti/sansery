/** What the controls are set to: for the whole family, or for the letter that is open. */
import { notify } from './dom'
import { begun, change, doc } from './model'
import {
  bearings,
  clamp,
  familyOnly,
  needs,
  reshare,
  skeletons,
  specs,
  withLocks,
  type Design,
  type Mixture,
} from './types'
import { stem } from '../engine/outline.js'

/** The letter that the cards edit, or null for the whole family. */
export const scope = { glyph: null as string | null }
export const own = () => (scope.glyph ? stem(scope.glyph) : null)
export const available = (key: string) => (own() ? !familyOnly.includes(key) : !(key in bearings))
export const locked = (key: string) => !own() && doc.design.locks.includes(key)
/** Value on the card: the family value plus the offset of the open letter. */
export function valueOf(key: string, d: Design = doc.design) {
  const letter = own(),
    offset = letter ? (d.glyphs[letter]?.[key] ?? 0) : 0
  const { min, max } = specs[key]
  return clamp((d[key] ?? 0) + offset, min, max)
}
/** Where a value goes back to: the family for a letter, the opened design for the family. */
export const homeOf = (key: string) =>
  own() ? (doc.design[key] ?? 0) : (doc.start[key] ?? specs[key].base)
/** Offsets for the open letter. Without a difference to the family, nothing stays. */
function setOffsets(letter: string, values: Record<string, number>, live: boolean | 'glide') {
  const edits = { ...doc.design.glyphs[letter] }
  for (const [key, value] of Object.entries(values)) {
    const offset = value - (doc.design[key] ?? 0)
    if (offset) edits[key] = offset
    else delete edits[key]
  }
  change({ glyphs: { ...doc.design.glyphs, [letter]: edits } }, live)
}
export function setValue(key: string, value: number, live = false) {
  const { min, max, label } = specs[key]
  const next = clamp(Math.round(value), min, max)
  if (skeletons.includes(key)) {
    // Shares depend on each other. Counting from the start of the gesture, sliding back restores them.
    if (!locked(key)) setMixture(reshare(mixtureOf(begun()), { [key]: next }), live)
    return
  }
  const letter = own()
  if (letter) return setOffsets(letter, { [key]: next }, live)
  if (doc.design.locks.includes(key)) return
  const patch: Record<string, number> = { [key]: next }
  const need = needs[key]
  if (need && next !== doc.design[key]) {
    const [other, value] = need
    if ((value ? doc.design[other] === 0 : doc.design[other] > 0) && !doc.design.locks.includes(other)) {
      patch[other] = value
      notify(
        value
          ? specs[other].label + ' turned on, ' + label.toLowerCase() + ' needs it'
          : specs[other].label + ' turned off, they share the same corners',
      )
    }
  }
  change(patch, live)
}
export function resetValue(key: string) {
  if (skeletons.includes(key) && own()) resetMixture()
  else setValue(key, homeOf(key))
}

/** The shares that the open letter or the family is drawn from, and the locks that count for it. */
export const mixtureOf = (d: Design = doc.design): Mixture => ({
  ...Object.fromEntries(skeletons.map((k) => [k, valueOf(k, d)])),
  locks: own() ? [] : d.locks,
})
export function setMixture(values: Record<string, number>, live: boolean | 'glide' = false) {
  const letter = own()
  if (letter) setOffsets(letter, values, live)
  else change(withLocks(doc.design, values), live)
}
export const resetMixture = () => setMixture(Object.fromEntries(skeletons.map((k) => [k, homeOf(k)])))
export const mixtureMoved = () => skeletons.some((k) => valueOf(k) !== homeOf(k))

/** Lock some controls, or give them back if all of them are locked. */
export function toggleLock(list: string[], label: string) {
  const locks = new Set(doc.design.locks),
    held = list.every((k) => locks.has(k))
  for (const k of list) held ? locks.delete(k) : locks.add(k)
  change({ locks: [...locks] })
  notify(label + (held ? ' is unlocked' : ' is locked. Presets and shuffle leave it alone.'))
}
