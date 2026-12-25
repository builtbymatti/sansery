import test from 'node:test'
import assert from 'node:assert/strict'
import { brief, newer, readDesign, toLine } from '../engine/link.js'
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
    'geometric=0 deco=0 classic=0 humanist=0 soft=0 gothic=0 grotesque=0 quirky=0 highway=0 square=0 poster=0 wide=0 weight=535 width=101 grade=0 slant=0 optical=60 xHeight=0 capHeight=0 ascender=0 descender=0 waist=0 squareness=0 aperture=0 contrast=0 stress=0 terminal=0 stemCut=0 roundness=0 flare=0 traps=26 trapWidth=35 trapShape=0 inner=0 corner=0 cornerShape=50 serif=0 serifWeight=60 bracket=0 dots=100 stencil=0 spacing=-20 kerning=100 wordSpace=0 mono=0'.split(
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
/** Text, what is left of it, and what is missing. */
const partly = [
  // From a newer version.
  ['name=X&weight=700&shape=4', 'name=X&weight=700', ['shape']],
  [
    'name=X&features=ss05,ss42&locks=weight,shape',
    'name=X&features=ss05&locks=weight',
    ['ss42', 'shape'],
  ],
  ['name=X&a:shape=4&a:weight=30', 'name=X&a:weight=30', ['shape of a']],
  ['name=X&weight=1200&width=80', 'name=X&weight=900&width=80', ['weight']],
  ['name=Z%C3%BCrich+Sans&weight=700', 'name=Zurich+Sans&weight=700', ['name']],
  ['{"name":"X","weight":700,"axis":{"a":1}}', 'name=X&weight=700', ['axis']],
  // Cut off or damaged on the way.
  ['name=X&width=80&weight', 'name=X&width=80', ['weight']],
  ['name=X&width=80&weight=heavy', 'name=X&width=80', ['weight']],
  ['name=X&a@1=4&a@2=3,4', 'name=X&a@2=3,4', ['point 1 of a']],
  ['name=X&A+V=-9000&A+T=-20', 'name=X&A+T=-20', ['A V']],
  ['name=%E0%A4%A&weight=700', 'name=Untitled+Sans&weight=700', ['name']],
  ['name=' + 'x'.repeat(41), 'name=' + 'x'.repeat(40), ['name']],
  ['name=X&__proto__:weight=4', 'name=X', ['weight of __proto__']],
  ['name=X&__proto__@1=4,4', 'name=X', ['point 1 of __proto__']],
]
test('what a version cannot read is named, and the rest opens', () => {
  for (const [text, rest, missing] of partly) {
    const left = []
    assert.equal(toLine(readDesign(text, left)), rest, text)
    assert.deepEqual(left, missing, text)
    // Nobody loses a part without hearing about it.
    assert.throws(() => readDesign(text), Error, text)
  }
  assert.equal({}.weight, undefined)
  const left = []
  assert.deepEqual(readDesign('http://localhost:7267/#' + line, left), canal)
  assert.deepEqual(left, [])
  assert.throws(() => readDesign('name=X&shape=4'), new RegExp('shape.*' + newer))
})
test('text without a design is refused', () => {
  for (const text of [
    '',
    'Hello',
    '{"weight":',
    '{"weight":700}',
    '{"name":"my-app","version":"1.0.0","dependencies":{}}',
    '{"a":1}',
    'null {}',
    '#design=%7B%22na',
    '#design=%E0%A4%A',
  ])
    for (const left of [undefined, []]) assert.throws(() => readDesign(text, left), undefined, text)
})
