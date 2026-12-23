/** The typefaces of the headline, picked by hand. It moves through them, and Shuffle deals from them. */
import { start } from './state'
import { parse, initial, type Design } from '../src/types'

const look = (values: object) => parse({ ...initial, traps: 0, ...values, name: start.name })
export const kinds = {
  // Stretched.
  wide: look({ weight: 720, width: 125, optical: 85, xHeight: 10, spacing: 0, features: ['ss05'] }),
  // Round and bubbly.
  round: look({
    weight: 880,
    width: 104,
    optical: 40,
    roundness: 100,
    corner: 80,
    inner: 46,
    xHeight: 26,
    aperture: -10,
    dots: 104,
    spacing: -4,
    features: ['ss03'],
  }),
  // With a blade on some letters.
  technical: look({
    weight: 560,
    width: 108,
    squareness: 64,
    xHeight: 16,
    spacing: -4,
    features: ['ss01', 'ss07'],
    glyphs: Object.fromEntries([...'bdhiklmnprtu'].map((letter) => [letter, { stemCut: 30 }])),
  }),
  // Light and open.
  light: look({ weight: 290, width: 102, optical: 100, spacing: -2, features: ['ss05'] }),
  // Condensed, for posters.
  narrow: look({ weight: 800, width: 75, optical: 100, xHeight: 26, spacing: 4, features: ['ss05'] }),
  // A plain grotesque.
  plain: look({
    weight: 600,
    width: 100,
    optical: 100,
    xHeight: 10,
    aperture: -16,
    spacing: 4,
    features: ['ss05'],
  }),
  // Italic.
  italic: look({
    weight: 740,
    width: 104,
    slant: 12,
    optical: 90,
    spacing: 4,
    features: ['ss05'],
    glyphs: { y: { left: 10 }, Y: { left: 14 } },
  }),
}
export const looks: Design[] = [...Object.values(kinds), start]
let deck: Design[] = []
/** Another one in random order. Each comes up once before any returns, and never the one on show. */
export function deal(shown: Design) {
  const same = (a: Design) => JSON.stringify(a) === JSON.stringify({ ...shown, name: a.name })
  if (!deck.some((d) => !same(d)))
    deck = looks
      .map((d) => ({ d, at: Math.random() }))
      .sort((a, b) => a.at - b.at)
      .map(({ d }) => d)
  const [next] = deck.splice(
    deck.findIndex((d) => !same(d)),
    1,
  )
  return next
}
