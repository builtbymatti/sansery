import test from 'node:test'
import assert from 'node:assert/strict'
import { brief, readDesign, toLine } from '../engine/link.js'
import { controls, designs, initial, parseDesign } from '../engine/design.js'
import { vary } from '../engine/random.js'

const canal = parseDesign({
  ...initial,
  name: 'Canal Sans',
  weight: 700,
  features: ['ss05', 'ss06'],
  locks: ['weight'],
  glyphs: { a: { weight: 30, left: -10 } },
  points: { a: { 12: [4, -10] } },
  pairs: { 'A V': -20 },
})
const line =
  'name=Canal+Sans&weight=700&features=ss05,ss06&locks=weight&a:weight=30&a:left=-10&a@12=4,-10&A+V=-20'

test('a link holds what differs from the defaults, and nothing gets lost', () => {
  assert.equal(toLine(canal), line)
  assert.deepEqual(readDesign(line), canal)
  assert.deepEqual(readDesign(brief(canal)), canal)
  assert.deepEqual(Object.keys(brief(canal)), [
    'name',
    'weight',
    'features',
    'locks',
    'glyphs',
    'points',
    'pairs',
  ])
  let x = 7
  const random = () => (x = (x * 16807) % 2147483647) / 2147483647
  for (const { label, values } of designs)
    for (let i = 0; i < 20; i++) {
      const design = parseDesign(vary(parseDesign({ ...initial, ...values, name: label }), 0.9, random))
      assert.deepEqual(readDesign('http://localhost:7267/#' + toLine(design)), design)
    }
})
test('the defaults behind every link that is out there stay the same', () => {
  const now = Object.keys(controls).map((k) => k + '=' + initial[k])
  assert.deepEqual(
    now,
    'weight=535 width=101 grade=0 slant=0 optical=60 xHeight=0 capHeight=0 ascender=0 descender=0 waist=0 squareness=0 aperture=0 contrast=0 stress=0 terminal=0 stemCut=0 roundness=0 flare=0 traps=26 trapWidth=35 trapShape=0 inner=0 corner=0 cornerShape=50 serif=0 serifWeight=60 bracket=0 dots=100 stencil=0 spacing=-20 kerning=100 wordSpace=0 mono=0'.split(
      ' ',
    ),
  )
})
test('a link is found in any text', () => {
  const url = 'http://localhost:7267/#' + line
  for (const text of [
    url,
    `Open ${url}.`,
    `[Canal Sans](${url})`,
    `<${url}>`,
    `<a href="${url.replaceAll('&', '&amp;')}">Canal</a>`,
    `npx -y sansery-mcp build "${url}" --format family`,
    `Take this:\n\n${JSON.stringify(canal)}\n\nThanks`,
    'https://sansery.com/editor/#design=' + encodeURIComponent(JSON.stringify(canal)),
  ])
    assert.deepEqual(readDesign(text), canal, text)
})
test('damaged links are refused', () => {
  for (const text of [
    '',
    'Hello',
    '{"weight":',
    'name=X&weight=heavy',
    'name=X&weight',
    'name=X&weight=99999',
    'name=X&shape=4',
    'name=X&__proto__:weight=4',
    'name=X&__proto__@1=4,4',
    'name=X&a@1=4',
    'name=%E0%A4%A',
    'name=' + 'x'.repeat(41),
  ])
    assert.throws(() => readDesign(text), undefined, text)
  assert.equal({}.weight, undefined)
})
