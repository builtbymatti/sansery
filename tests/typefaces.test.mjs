// Mixtures of typefaces: letters of their own, sound in every cut, on a base that never changes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { designs, initial, mixtureFor, remix, reshare, shares, skeletons } from '../engine/design.js'
import { area, bounds, unite } from '../engine/geometry.js'
import { engine } from '../engine/node.js'
import { licenseOf } from '../engine/sources.js'
import { box, flat, ink, moved, pieces, plain, studio, tightest } from './measure.mjs'

const faces = Object.fromEntries(skeletons.map((name) => [name, { [name]: 100 }])),
  mixed = Object.fromEntries(
    designs.map(({ label, values }) => [
      label,
      Object.fromEntries(skeletons.map((name) => [name, values[name] ?? 0])),
    ]),
  ),
  cuts = [
    { weight: 200, width: 75 },
    { weight: 900, width: 75 },
    { weight: 900, width: 125 },
    { weight: 535, width: 100 },
  ]
const about = (...parts) => parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ')

test('the neutral typeface draws what it drew before there were others', () => {
  // Ink in tens of square units and width of a letter, from version 0.3.0.
  const names = [...'HRSaegnsty', 'odieresis', 'eight', 'ampersand', 'a.ss05'],
    before = [
      [
        {},
        '21884/726 23749/663 21061/606 16324/570 15528/541 21258/568 14178/560 13564/475 10823/331 14290/504 16961/559 22113/574 23788/723 15362/520',
      ],
      [
        { weight: 200, width: 75, optical: 100 },
        '5168/342 5471/320 4661/287 4103/279 4011/274 5221/291 3613/283 3288/228 2677/164 3522/225 4063/276 5844/340 6655/428 3737/255',
      ],
      [
        { weight: 900, width: 125, optical: 0 },
        '39013/860 41055/799 36699/737 29407/722 27435/696 35625/700 26575/714 24401/628 20630/463 25480/665 32530/694 37922/702 38524/793 26222/645',
      ],
      [
        { weight: 600, serif: 70, contrast: 30 },
        '28063/891 25087/747 20209/608 17391/653 15174/544 21364/571 17989/722 13013/479 11009/337 17207/669 17292/560 21758/576 23794/721 15300/523',
      ],
    ]
  for (const [patch, all] of before)
    for (const [i, was] of all.split(' ').entries()) {
      const design = { ...initial, ...patch },
        [black, wide] = was.split('/').map(Number),
        now = ink(studio.flatten(names[i], design)) / 10
      assert(Math.abs(now / black - 1) < 0.003, about(names[i], patch, `${now} instead of ${black}`))
      assert(Math.abs(studio.draw(names[i], design).advance - wide) < 1, about(names[i], patch))
    }
})
test('every typeface has a look of its own', () => {
  const names = [...'aegnortsyRGSKM'],
    all = [{}, ...Object.values(faces)].map((face) =>
      names.map((name) => {
        const contours = flat(name, { ...face, weight: 450 }),
          [left, , right] = bounds(contours),
          x = (left + right) / 2
        return contours.map((c) => c.map((s) => ({ ...s, x0: s.x0 - x, x1: s.x1 - x, x2: s.x2 - x })))
      }),
    )
  // The ink that two letters on top of each other do not share.
  const apart = (a, b) =>
    names.reduce((sum, _, i) => {
      const one = ink(a[i]) + ink(b[i])
      return sum + (2 * ink(unite([...a[i], ...b[i]])) - one) / (one / 2)
    }, 0) / names.length
  const titles = ['base', ...skeletons]
  all.forEach((a, i) =>
    all.slice(0, i).forEach((b, j) => {
      const share = apart(a, b)
      assert(share > 0.15, `${titles[i]} and ${titles[j]} differ by ${(share * 100).toFixed(0)} percent`)
    }),
  )
})
test('letters of every typeface are whole in every cut', () => {
  const names = [
    ...'abdegkmswyABGKMNQRSW',
    'a.ss05',
    'g.ss06',
    'eth',
    'germandbls',
    'two',
    'at',
    'percent',
  ]
  // No joint is thinner than 4 units and no opening narrower than 6.
  const check = (label, face, some, steps) => {
    for (const name of names) {
      const whole = pieces(name, { ...face, weight: 450 })
      for (const cut of some)
        for (const by of steps)
          assert.equal(moved(name, { ...face, ...cut }, by), whole, about(name, label, cut, by))
    }
  }
  for (const [label, face] of Object.entries(faces)) check(label, face, cuts, [-2, 3])
  for (const [label, face] of Object.entries(mixed)) check(label, face, [cuts[1]], [3])
})
test('no control breaks a letter of a typeface', () => {
  const names = [...'aegkmnrstyBKMRSW', 'a.ss05', 'g.ss06', 'eth', 'three', 'ampersand'],
    extremes = [
      { grade: 40 },
      { grade: -40 },
      { contrast: 100 },
      { contrast: -100 },
      { contrast: 100, grade: -40 },
      { waist: 100 },
      { waist: -100 },
      { aperture: 100 },
      { aperture: -100 },
      { terminal: 90 },
      { xHeight: 80 },
      { xHeight: -80 },
      { squareness: 100 },
      { squareness: -60 },
      { corner: 100 },
      { inner: 100 },
      { stemCut: 35 },
      { flare: 100 },
      { flare: -60 },
      { slant: 18 },
      { slant: -12 },
      { capHeight: 70, ascender: 110, descender: 110 },
      { capHeight: -70, ascender: -70, descender: -70 },
      { mono: 100 },
      { optical: 0 },
      { optical: 100 },
    ],
    labels = Object.keys(faces)
  const known = new Map(),
    whole = (name, label) => {
      const key = name + label
      return known.get(key) ?? known.set(key, pieces(name, { ...faces[label], weight: 450 })).get(key)
    }
  // Every control meets two typefaces, and every typeface four or five controls.
  for (const [i, extreme] of extremes.entries())
    for (const j of [0, 4]) {
      const label = labels[(i + j) % labels.length],
        cut = cuts[(i + j / 4) % cuts.length]
      for (const name of names) {
        const patch = { ...faces[label], ...cut, ...extreme }
        assert.equal(pieces(name, patch), whole(name, label), about(name, label, cut, extreme))
      }
    }
})
test('accents of every typeface keep to their letter', () => {
  // Strokes and counters once overlapping parts are one: a tilde stands free, a horn holds on.
  const whole = {
    Aring: '2 2',
    Eogonek: '1 0',
    Hbar: '1 1',
    Ohorn: '1 1',
    Oslash: '1 2',
    uni0162: '1 0',
    ccedilla: '1 0',
    dcroat: '1 1',
    lslash: '1 0',
    oslash: '1 2',
    uhorn: '1 0',
    uni0163: '1 0',
    uni1EA9: '3 1',
    uni1EE1: '2 1',
    uni1EF5: '2 0',
  }
  for (const [label, face] of Object.entries(faces))
    for (const cut of cuts) {
      const patch = { ...face, ...cut }
      for (const [name, parts] of Object.entries(whole))
        assert.equal(moved(name, patch, 2), parts, about(name, label, cut))
      // The lower bowl of a g with two storeys is open in some typefaces.
      const [strokes, holes] = pieces('g.ss06', patch).split(' ')
      for (const name of ['gcircumflex.ss06', 'gdotaccent.ss06'])
        assert.equal(moved(name, patch, 2), `${+strokes + 1} ${holes}`, about(name, label, cut))
      // An accent stands on the middle of a letter, and a bar sticks out as far on both sides.
      for (const [name, letter] of [
        ['Ocircumflex', 'O'],
        ['odieresis', 'o'],
        ['Hbar', 'H'],
        ['Oslash', 'O'],
        ['oslash', 'o'],
      ]) {
        const { parts } = studio.draw(name, { ...plain, ...patch }),
          [mark, own] = [box(parts[1].name, patch), box(letter, patch)],
          off = parts[1].x + (mark[0] + mark[2] - own[0] - own[2]) / 2
        assert(Math.abs(off) < 14, about(name, label, cut, `is ${off.toFixed(1)} off`))
      }
    }
})
test('letters and signs of a typeface do not run into each other', () => {
  const letters = 'To Tö Té öT Vä Wö Yé éY Fä AV LT LY rt ty ky îi iî ľú ťa ďa øT øW',
    signs = '.. -- ’’ ““ :: ?? L’ ’s d’ f) (f f? T. y, r-',
    pairs = `${letters} ${signs}`.split(' ')
  const check = (label, face, some) => {
    for (const cut of some) {
      const [gap, pair] = tightest({ ...plain, ...face, ...cut }, pairs)
      assert(gap > 7, about(pair, label, cut, `${gap.toFixed(1)} apart`))
    }
  }
  for (const [label, face] of Object.entries(faces)) check(label, face, cuts.slice(1))
  // IJ is one character, with or without serifs.
  for (const [label, face] of Object.entries(faces))
    for (const [name, parts] of Object.entries({ IJ: '2 0', 'IJ.ss02': '2 0', ij: '4 0' }))
      assert.equal(moved(name, { ...face, ...cuts[1] }, 7), parts, about(name, label))
  for (const [label, face] of Object.entries(mixed)) check(label, face, [cuts[1]])
})
test('a grade changes the ink of a mixture and not its width', () => {
  for (const [label, face] of Object.entries(faces))
    for (const name of [...'aenRS', 'eight']) {
      const [light, dark] = [-30, 30].map((grade) => ({ ...plain, ...face, weight: 500, grade }))
      const [a, b] = [light, dark].map((d) => studio.draw(name, d).advance)
      assert(Math.abs(a - b) < 0.01, about(name, label, a, b))
      const more = ink(studio.flatten(name, dark)) / ink(studio.flatten(name, light))
      assert(more > 1.1 && more < 1.75, about(name, label, `${more.toFixed(2)} times the ink`))
    }
})
test('a drawing does not depend on what was drawn before', async () => {
  const fresh = await engine(),
    list = [
      { geometric: 60, quirky: 40, weight: 300 },
      { geometric: 60, quirky: 40, weight: 300, grade: 30 },
      { geometric: 60, quirky: 40, weight: 300, optical: 0 },
      { wide: 100, weight: 900, mono: 60 },
      {},
    ],
    look = (one, patch) =>
      ['a', 'n', 'ohorn', 'f_f_i.liga'].map((name) => ink(one.flatten(name, { ...plain, ...patch })))
  const first = list.map((patch) => look(studio, patch))
  for (const i of [4, 2, 0, 3, 1]) assert.deepEqual(look(fresh, list[i]), first[i], about(list[i]))
})
test('shares add up to 100, and a locked one stays', () => {
  const sum = (d) => skeletons.reduce((all, name) => all + d[name], 0)
  const start = { ...plain, ...remix(plain, { geometric: 60, quirky: 40 }) }
  assert.deepEqual([start.geometric, start.quirky, sum(start)], [60, 40, 100])
  const more = { ...start, ...reshare(start, { quirky: 70 }) }
  assert.deepEqual([more.geometric, more.quirky, sum(more)], [30, 70, 100])
  const less = { ...start, ...reshare(start, { quirky: 10 }) }
  assert.deepEqual([less.geometric, less.quirky], [90, 10])
  const held = { ...start, locks: ['quirky'] }
  assert.equal(remix(held, { deco: 100 }).quirky, 40)
  assert.equal(remix(held, { deco: 100 }).deco, 60)
  assert.equal(reshare(held, { quirky: 0 }).quirky, 40)
  // What is missing to 100 is the base, and more than 100 is scaled down.
  assert.deepEqual(shares({ ...plain, deco: 30 })[0], 0.7)
  assert(Math.abs(shares({ ...plain, deco: 100, wide: 100 })[0]) < 1e-9)
})
test('a name always gets the same mixture, and names get different ones', () => {
  const names =
    'Lantern Orbit Halden Mirabel Tessera Quill Harbor Nimbus Fable Corvid Juno Pallas'.split(' ')
  for (const name of names) assert.deepEqual(mixtureFor(name), mixtureFor(name.toUpperCase()))
  assert(new Set(names.map((name) => JSON.stringify(mixtureFor(name)))).size > 8)
})
test('the license names everybody whose letters are in a font', () => {
  const text = 'Copyright of the file\n\nThis Font Software is licensed under …',
    of = (patch) => licenseOf({ ...plain, ...patch }, text)
  assert.equal(of({}).match(/^Copyright/gm).length, 1)
  const both = of({ deco: 40, glyphs: { a: { wide: 100 } } })
  for (const name of ['Mona Sans', 'Josefin Sans', 'TikTok'])
    assert(both.includes(name), `${name} is missing in ${both}`)
  assert(!both.includes('Jost'))
  assert(both.endsWith('This Font Software is licensed under …'))
})
