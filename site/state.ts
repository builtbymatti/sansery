/** The one design this page is set in. The hero changes it, every headline follows. */
import { headline } from './fonts.js'
import { stem } from '../engine/outline.js'
import { calm } from '../src/dom'
import { glyphName, sketch } from '../src/live'
import { initial, mix, normalizeName, parse, type Design } from '../src/types'

type Listener = (d: Design) => void
export const firstWords = 'Fonts by your agent'
export const start = parse({ ...initial, ...headline, name: 'My Sans' })
export const doc = { design: start, shown: start, words: firstWords, own: false }
const painters: Listener[] = [],
  settlers: Listener[] = []
/** Called for every frame in which letters change. */
export const onPaint = (fn: Listener) => painters.push(fn)
/** Called once a change is over. */
export const onSettle = (fn: Listener) => settlers.push(fn)
let raf = 0,
  queued = 0

export function repaint() {
  queued ||= requestAnimationFrame(() => {
    queued = 0
    for (const fn of painters) fn(doc.shown)
  })
}
export const settle = () => settlers.forEach((fn) => fn(doc.design))
export function set(partial: Partial<Design>) {
  cancelAnimationFrame(raf)
  doc.design = parse({ ...doc.design, ...partial })
  doc.shown = doc.design
  repaint()
}
export const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
/** For answers to a click: most of the way at once, then a soft stop. */
export const quick = (t: number) => 1 - (1 - t) ** 4
/** Share of the way to go in a frame, the same speed on every display. */
export const toward = (dt: number, pace: number) => 1 - Math.exp(-dt / pace)
/** What single letters do differently comes and goes along with everything else. */
function between(from: Design['glyphs'], to: Design['glyphs'], t: number) {
  const out: Design['glyphs'] = {}
  for (const [side, share] of [
    [from, 1 - t],
    [to, t],
  ] as const)
    for (const [letter, edits] of Object.entries(side))
      for (const [k, v] of Object.entries(edits)) {
        const own = (out[letter] ??= {}) as Record<string, number>
        own[k] = (own[k] ?? 0) + v * share
      }
  return out
}
/** Letters that change their form halfway, with the difference between the two widths. */
function swaps(from: Design, to: Design) {
  const out: [string, number][] = [],
    half = { ...to, ...mix(from, to, 0.5, false) } as Design,
    [a, b] = [from, to].map(({ features }) => ({ ...half, features }))
  if (a.features.join() !== b.features.join())
    for (const ch of new Set(doc.words)) {
      const [one, other] = [glyphName(a, ch), glyphName(b, ch)]
      if (one && other && one !== other)
        out.push([stem(one), sketch.draw(other, b).advance - sketch.draw(one, a).advance])
    }
  return out
}
/** Letters travel to another design. */
export function glide(to: Design, length = 1100, curve = ease) {
  cancelAnimationFrame(raf)
  const from = doc.shown
  doc.design = to
  if (calm.matches || document.hidden) {
    doc.shown = to
    repaint()
    return settle()
  }
  const swapped = swaps(from, to)
  let begin = 0
  const step = (now: number) => {
    begin ||= now
    const t = Math.min(1, (now - begin) / length)
    if (t < 1) {
      const way = curve(t),
        glyphs = between(from.glyphs, to.glyphs, way)
      // The space of such a letter changes all the way, so its neighbours do not jump.
      for (const [letter, more] of swapped) {
        const own = (glyphs[letter] ??= {}),
          side = (more * (way < 0.5 ? way : way - 1)) / 2
        own.left = (own.left ?? 0) + side
        own.right = (own.right ?? 0) + side
      }
      doc.shown = { ...to, ...mix(from, to, way, false), glyphs } as Design
    } else doc.shown = to
    for (const fn of painters) fn(doc.shown)
    if (t < 1) raf = requestAnimationFrame(step)
    else settle()
  }
  raf = requestAnimationFrame(step)
}
export function familyName(words = doc.words) {
  if (words === firstWords) return 'My Sans'
  try {
    return normalizeName(
      words
        .normalize('NFD')
        .replace(/[^a-zA-Z0-9 -]/g, '')
        .trim()
        .slice(0, 34) + ' Sans',
    )
  } catch {
    return 'My Sans'
  }
}
