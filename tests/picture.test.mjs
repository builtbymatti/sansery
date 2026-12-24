/** Posters: every letter inside the margins, whatever the typeface and the words. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Resvg } from '@resvg/resvg-js'
import { engine } from '../engine/node.js'
import { layouts, mark, picture, shapes } from '../engine/picture.js'
import { controls, designs, initial, parseDesign } from '../engine/design.js'

const studio = await engine()
const all = (pick) => Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, pick(c)]))
const extremes = {
  start: initial,
  least: { ...initial, ...all((c) => c.min) },
  most: { ...initial, ...all((c) => c.max) },
  thin: { ...initial, weight: controls.weight.min, width: controls.width.min },
  black: {
    ...initial,
    weight: controls.weight.max,
    width: controls.width.max,
    spacing: controls.spacing.max,
  },
  tight: {
    ...initial,
    weight: controls.weight.max,
    spacing: controls.spacing.min,
    slant: controls.slant.max,
  },
  long: { ...initial, name: 'The Longest Name That Is Allowed For Fonts'.slice(0, 40).trim() },
  short: { ...initial, name: 'A' },
}
const texts = [
  'i',
  'Hi',
  'Signal',
  'LEDGER',
  'Fonts by your agent',
  'Donaudampfschifffahrtsgesellschaftskapitän',
  'The quick brown fox jumps over the lazy dog and runs into the forest behind it',
  '漢字',
  '...',
]
/** How far everything that is drawn stays away from each side, in pixels. */
function inked(svg) {
  const { pixels, width, height } = new Resvg(svg, { font: { loadSystemFonts: false } }).render()
  const at = (x, y) => pixels[(y * width + x) * 4] > 128
  // The two halves lie on top of each other or side by side, so the ground is known from one edge.
  const beside = at(0, 0) !== at(width - 1, 0)
  let [left, right, top, bottom] = [width, 0, height, 0]
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (at(x, y) !== (beside ? at(x, 0) : at(0, y))) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
  return { left, right: width - 1 - right, top, bottom: height - 1 - bottom, width }
}

test('nothing leaves the margins of a poster', () => {
  const list = Object.entries(extremes).map(([name, d]) => [name, parseDesign(d)])
  for (const { label, values } of designs) list.push([label, parseDesign({ ...initial, ...values })])
  let turn = 0
  for (const [name, d] of list)
    for (const layout of Object.keys(layouts))
      for (const shape of Object.keys(shapes)) {
        const text = texts[turn++ % texts.length]
        const svg = picture(studio, d, { text, layout, shape, width: 480 })
        const where = [name, layout, shape, text].join(', ')
        assert(!/NaN|Infinity|undefined|<text/.test(svg), where)
        const box = inked(svg),
          k = box.width / shapes[shape][0]
        // The last baseline lies on the margin, tails and the logo reach below it.
        for (const [side, least] of Object.entries({ left: 54, right: 54, top: 54, bottom: 34 }))
          assert(box[side] >= least * k - 1, `${where}: ${side} ${box[side] / k}`)
      }
})
test('the logo on a poster is the real one for small sizes', async () => {
  const logo = await readFile(new URL('../brand/mark-small.svg', import.meta.url), 'utf8')
  assert(logo.includes(mark))
})
test('wrong choices are named', () => {
  assert.throws(() => picture(studio, initial, { layout: 'grid' }), /Layouts are word, letter, compare/)
  assert.throws(() => picture(studio, initial, { shape: 'tall' }), /Shapes are wide, square/)
})
test('one letter comes with its other case, not twice', () => {
  const of = (text) => picture(studio, initial, { text, layout: 'letter' })
  assert.equal(of('R'), of('Rr'))
  assert.equal(of('g'), of('Gg'))
  // A figure and ß have none, so they stay alone.
  for (const alone of ['4', 'ß']) assert(!/NaN|Infinity/.test(of(alone)))
})
