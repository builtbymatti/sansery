/** The open document: current design, undo history and the morph between two designs. */
import { calm, read, store } from './dom'
import { initial, mix, opening, parse, readDesign, same, type Design } from './types'

type Listener = (design: Design) => void
const past: Design[] = [],
  future: Design[] = []
const listeners: Listener[] = [],
  saved: (() => void)[] = []
let before: Design | null = null,
  frame = 0,
  morph = 0

export const doc = {
  /** What the document is. */
  design: opening,
  /** What is on screen. Differs from `design` while letters morph. */
  shown: opening,
  /** Where this session of changes began, for comparing. */
  start: opening,
  sample: 'Signal',
  phrase: 'Sphinx of black quartz, judge my vow. 0123456789',
}
export const onPaint = (fn: Listener) => listeners.push(fn)
export const onSave = (fn: () => void) => saved.push(fn)
export const canUndo = () => past.length > 0
export const canRedo = () => future.length > 0

export function repaint() {
  frame ||= requestAnimationFrame(() => {
    frame = 0
    for (const fn of listeners) fn(doc.shown)
  })
}
/** The design this tab saved last. */
let mine: Design | null = null
export function save() {
  // Every link opens a tab of its own, and all tabs save in one place. What another one left there
  // since then moves to the recent typefaces.
  const there = read<{ design?: Design }>('project', {}).design
  if (there && mine && !same(there, mine)) keep(there, doc.design)
  mine = doc.design
  store('project', { design: doc.design, start: doc.start, sample: doc.sample, phrase: doc.phrase })
  for (const fn of saved) fn()
}
type Edits = Design['glyphs']
/** Edits to single letters on the way from one design to another. */
function between(a: Edits, b: Edits, t: number) {
  if (a === b || same(a, b)) return b
  const out: Edits = {}
  for (const g of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const [from, to] = [a[g] ?? {}, b[g] ?? {}],
      edits: Record<string, number> = (out[g] = {})
    for (const k of new Set([...Object.keys(from), ...Object.keys(to)]))
      edits[k] = (from[k] ?? 0) * (1 - t) + (to[k] ?? 0) * t
  }
  return out
}
/** Letters travel to the new design instead of jumping. */
function glide(to: Design) {
  cancelAnimationFrame(morph)
  const from = doc.shown
  if (calm.matches || document.hidden || same(from, to)) {
    doc.shown = to
    return repaint()
  }
  const begin = performance.now(),
    length = 420
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - begin) / length)),
      eased = 1 - (1 - t) ** 3
    doc.shown =
      t < 1
        ? ({
            ...to,
            ...mix(from, to, eased, false),
            glyphs: between(from.glyphs, to.glyphs, eased),
          } as Design)
        : to
    for (const fn of listeners) fn(doc.shown)
    if (t < 1) morph = requestAnimationFrame(step)
  }
  morph = requestAnimationFrame(step)
}
/** Close the current gesture and remember it as one undo step. */
export function commit() {
  if (before && !same(before, doc.design)) {
    past.push(before)
    if (past.length > 200) past.shift()
    future.length = 0
    before = null
    save()
  }
  before = null
}
/** The design at the start of the open gesture. */
export const begun = () => before ?? doc.design
/**
 * Apply a change. Live changes belong to a gesture that ends with commit(). The first one may glide,
 * as after a press on a spot far away.
 */
export function change(partial: Partial<Design>, live: boolean | 'glide' = false) {
  if (!live) commit()
  before ??= doc.design
  doc.design = parse({ ...doc.design, ...partial })
  if (live === 'glide') glide(doc.design)
  else if (live) {
    cancelAnimationFrame(morph)
    doc.shown = doc.design
    repaint()
  } else {
    commit()
    glide(doc.design)
  }
}
export function step(redo = false) {
  commit()
  const from = redo ? future : past
  if (!from.length) return
  ;(redo ? past : future).push(doc.design)
  doc.design = from.pop()!
  glide(doc.design)
  save()
}
/** Typefaces that were open before. The last six stay within reach. */
export type Kept = { design: Design; at: number }
export const recent = () => read<Kept[]>('recent', []).filter((r) => r?.design?.name)
function keep(old: Design, next: Design) {
  const list = recent().filter((r) => !same(r.design, old) && !same(r.design, next))
  if (!same(old, next) && !same(old, initial) && !same(old, opening))
    list.unshift({ design: old, at: Date.now() })
  // An agent sends many versions of one name. The last three leave room for other typefaces.
  const seen: Record<string, number> = {}
  store(
    'recent',
    list.filter(({ design: { name } }) => (seen[name] = (seen[name] ?? 0) + 1) <= 3).slice(0, 6),
  )
}
/** Open another design as the new starting point. */
export function open(design: Design) {
  commit()
  keep(doc.design, design)
  change(design)
  doc.start = doc.design
  save()
}
/** Returns what this version of the editor could not read. */
export function restore() {
  const missing: string[] = []
  const old = read<any>('project', {})
  if (old.design) doc.design = readDesign(old.design, missing)
  doc.start = old.start ? readDesign(old.start, []) : doc.design
  if (typeof old.sample === 'string' && old.sample.trim()) doc.sample = old.sample.slice(0, 125)
  if (typeof old.phrase === 'string' && old.phrase) doc.phrase = old.phrase.slice(0, 400)
  doc.shown = doc.design
  mine = doc.design
  return missing
}
