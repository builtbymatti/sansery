// Every fault found in the drawn letters stays fixed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { designs, initial } from '../engine/design.js'
import { charmap } from '../engine/font.js'
import { area, bounds } from '../engine/geometry.js'
import { build, engine } from '../engine/node.js'
import { setLine } from '../engine/text.js'

const studio = await engine()
const plain = { ...initial, traps: 0, spacing: 0 }
const flat = (name, patch) => studio.flatten(name, { ...plain, ...patch })
const box = (name, patch) => bounds(flat(name, patch))
const ink = (contours) => -contours.reduce((sum, c) => sum + area(c), 0)

/** Rows of a letter, 12 units apart: where its ink begins and ends. */
function rows(name, design) {
  const out = new Map()
  for (const c of studio.flatten(name, design))
    for (const s of c)
      for (let i = 0; i <= 40; i++) {
        const t = i / 40,
          u = 1 - t
        const x = u * u * s.x0 + 2 * u * t * s.x1 + t * t * s.x2,
          y = Math.round((u * u * s.y0 + 2 * u * t * s.y1 + t * t * s.y2) / 12)
        const row = out.get(y) ?? out.set(y, [Infinity, -Infinity]).get(y)
        row[0] = Math.min(row[0], x)
        row[1] = Math.max(row[1], x)
      }
  return out
}
/** Smallest white space between neighbors in a list of pairs. */
function tightest(design, pairs) {
  const known = new Map()
  const of = (name) => known.get(name) ?? known.set(name, rows(name, design)).get(name)
  let worst = [Infinity, '']
  for (const pair of pairs) {
    const [a, b] = setLine(studio, design, pair).glyphs,
      left = of(a.name)
    for (const [y, [from]] of of(b.name))
      if (left.has(y)) {
        const gap = b.x - a.x + from - left.get(y)[1]
        if (gap < worst[0]) worst = [gap, pair]
      }
  }
  return worst
}
const letters = [...'AEFKLRTVWXYZafgjkrstvwxyz']
const pairs = letters.flatMap((a) => letters.map((b) => a + b)).filter((p) => !/^[a-z][A-Z]/.test(p))

test('missing characters show an empty box, not a logo', () => {
  assert.equal(flat('.notdef').length, 2)
  const wide = (patch) => box('.notdef', patch)[2] - box('.notdef', patch)[0]
  assert(wide({ width: 75 }) < wide({ width: 125 }) - 100)
  assert(ink(flat('.notdef', { weight: 900 })) > ink(flat('.notdef', { weight: 200 })) * 1.8)
  assert(!studio.m.glyphs.includes('uniF8FF'))
  assert.equal(charmap(studio.m, []).get(0xf8ff), undefined)
})
test('serifs, flares and tall letters do not run into their neighbors', () => {
  const preset = (name) => ({ ...initial, ...designs.find((x) => x.label === name).values })
  for (const [label, design] of Object.entries({
    Slab: preset('Slab'),
    Saloon: preset('Saloon'),
    feet: { ...plain, serif: 60 },
    'long feet': { ...plain, serif: 100, weight: 700 },
    flare: { ...plain, flare: 100 },
    tall: { ...plain, xHeight: 60, width: 80, weight: 800, optical: 100 },
    backslant: { ...plain, slant: -12 },
  })) {
    const [gap, pair] = tightest(design, pairs)
    assert(gap > 3, `${label}: ${pair} is ${gap.toFixed(1)} apart`)
  }
})
test('wider spacing and pairs by hand count in full, also between slabs', () => {
  const width = (patch) => setLine(studio, { ...plain, serif: 60, ...patch }, 'kx').width
  assert(Math.abs(width({ spacing: 40 }) - width({}) - 80) < 0.5)
  assert(Math.abs(width({ pairs: { 'k x': -30 } }) - width({}) + 30) < 0.5)
})
test('tight spacing takes nothing from pairs that have nothing to give', () => {
  const close = 'Ti Fi Yi Tj rt ry ky kx xx fy ff tt ft vy KA XX rf 5. e. t. k. r,'.split(' ')
  for (const patch of [
    {},
    { weight: 850 },
    { weight: 850, optical: 100 },
    { weight: 300 },
    { slant: 12 },
  ]) {
    const [gap, pair] = tightest({ ...initial, ...patch }, close)
    assert(gap > 7, `${pair} ${gap} ${JSON.stringify(patch)}`)
  }
  // Far below that, letters may overlap. Somebody asked for it.
  assert(tightest({ ...initial, spacing: -80 }, ['rt'])[0] < 0)
  // Pairs with room get exactly the spacing that was set.
  const nn = (spacing) => setLine(studio, { ...plain, spacing }, 'nn').width
  assert(Math.abs(nn(0) - nn(-20) - 40) < 0.01)
})
test('accented letters are as wide as the plain ones', () => {
  for (const patch of [{ weight: 400, optical: 100 }, { weight: 900, optical: 100 }, { width: 125 }])
    for (const pair of [
      'o odieresis',
      's scaron',
      'z zcaron',
      'U Uacute',
      'w wcircumflex',
      'e eacute',
    ]) {
      const [a, b] = pair.split(' ').map((n) => studio.draw(n, { ...plain, ...patch }).advance)
      assert(Math.abs(a - b) < 0.01, pair)
    }
})
test('accented letters follow the letter they are built from', () => {
  studio.draw('aacute', plain)
  const heavy = { ...plain, glyphs: { a: { left: 40 } } }
  assert.equal(studio.draw('aacute', heavy).advance, studio.draw('a', heavy).advance)
})
test('accents stay above their letter at any slant', () => {
  const offset = (name, slant) => {
    const { parts } = studio.draw(name, { ...plain, slant })
    const [a, b] = parts.map((p) => {
      const c = studio.flatten(p.name, { ...plain, slant }),
        [x0, y0, x1, y1] = bounds(c)
      const lean = Math.tan((slant * Math.PI) / 180)
      return (x0 + x1) / 2 + p.x - ((y0 + y1) / 2 + p.y) * lean
    })
    return b - a
  }
  // Up to 12 degrees the italic is drawn. Beyond it and to the left, the upright letters lean.
  for (const name of ['odieresis', 'i', 'Oacute', 'Aacute'])
    for (const [slant, drawn] of [
      [-12, 0],
      [18, 12],
    ])
      assert(Math.abs(offset(name, slant) - offset(name, drawn)) < 11, name + ' at ' + slant)
})
test('tabular figures share one width, with and without slabs', () => {
  for (const patch of [{}, { weight: 900 }, { serif: 60 }, { width: 75, optical: 100 }]) {
    const design = { ...plain, ...patch, features: ['tnum'] }
    const widths = [...'0123456789'].map((ch) => setLine(studio, design, ch).width.toFixed(1))
    assert.equal(new Set(widths).size, 1, widths.join(' '))
  }
})
test('slabs stay inside a fixed width', () => {
  for (const name of ['m', 'W', 'M', 'w', 'x']) {
    const design = { ...plain, mono: 100, serif: 60, weight: 700 },
      [left, , right] = bounds(studio.flatten(name, design))
    assert(left >= -1 && right <= studio.draw(name, design).advance + 1, name)
  }
})
test('ink traps leave the feet alone', () => {
  const feet = flat('I', { serif: 60 })
  assert(Math.abs(ink(flat('I', { serif: 60, traps: 100 })) - ink(feet)) < 1)
})
test('low ink traps only cut tight joins, so T, H and e stay clean by default', () => {
  const cut = (name, traps, more) =>
    Math.abs(ink(flat(name, { ...more, traps })) - ink(flat(name, { ...more, traps: 0 })))
  for (const more of [{}, { weight: 850 }, { width: 75 }, { slant: 12 }, { squareness: 80 }]) {
    for (const name of ['T', 'H', 'E', 'e', 't']) {
      // 36 is the headline of the website.
      for (const traps of [initial.traps, 36])
        assert(cut(name, traps, more) < 5, `${name} has barbs at ${traps} with ${JSON.stringify(more)}`)
      assert(cut(name, 40, more) > 40, name + ' never gets its cuts')
    }
    for (const name of ['n', 'd', 'a'])
      assert(cut(name, initial.traps, more) > 15, name + ' lost its cuts')
  }
})
test('v, w and y have feet on both sides, and points have none', () => {
  const width = (name, serif) => box(name, { serif })[2] - box(name, { serif })[0]
  for (const name of 'vwy') assert(width(name, 60) - width(name, 0) > 100, name)
  for (const patch of [{}, { width: 75, weight: 300 }, { width: 75, weight: 900 }])
    for (const name of ['v', 'w', 'V', 'W']) {
      const low = (serif) => {
        const xs = flat(name, { ...patch, serif })
          .flat()
          .filter((s) => s.y0 < 2)
          .map((s) => s.x0)
        return Math.max(...xs) - Math.min(...xs)
      }
      assert(Math.abs(low(60) - low(0)) < 2, name + ' has feet at the bottom')
    }
})
test('the leg of R stands on the baseline', () => {
  for (const patch of [
    { terminal: 100 },
    { terminal: -80 },
    { contrast: 90 },
    { terminal: 100, weight: 900 },
  ])
    assert(Math.abs(box('R', patch)[1]) < 1.5, JSON.stringify(patch))
})
test('dashes survive high contrast', () => {
  for (const name of ['hyphen', 'endash', 'plus', 'equal'])
    assert(ink(flat(name, { contrast: 100 })) > ink(flat(name)) * 0.4, name)
})
test('openings survive reversed contrast', () => {
  for (const weight of [500, 900])
    for (const name of ['e', 'g', 's']) {
      const count = (patch) => flat(name, { weight, ...patch }).length
      assert.equal(count({ contrast: -100 }), count({}), name)
    }
})
test('stencil cuts divide a letter once and leave small parts whole', () => {
  const solids = (name, patch) => flat(name, patch).filter((c) => area(c) < 0).length
  assert.equal(solids('o', { stencil: 40 }), 2)
  assert.equal(solids('eight', { stencil: 40 }), 2)
  assert.equal(solids('l', { stencil: 40 }), 1)
})
test('large dots hit neither their stem nor the next dot', () => {
  for (const weight of [300, 535, 800, 900])
    for (const width of [75, 100, 125]) {
      const design = { ...plain, weight, width, dots: 150 }
      for (const name of ['i', 'j', 'exclam', 'question', 'colon'])
        assert.equal(pieces(name, design), '2 0', `${name} ${weight} ${width}`)
      const [gap, pair] = tightest(design, ['ii', 'ij', 'ji'])
      assert(gap > 4, `${pair} ${gap} ${weight} ${width}`)
    }
})
/** How many strokes and counters a letter has. */
const pieces = (name, patch) => {
  const areas = flat(name, patch).map(area)
  return [areas.filter((a) => a < -30).length, areas.filter((a) => a > 30).length].join(' ')
}
test('large dots leave white above i, j and letters with an umlaut', () => {
  for (const weight of [300, 535, 800, 900])
    for (const more of [{}, { width: 75 }, { slant: 12 }, { xHeight: 60 }]) {
      const white = (name, dots) => {
        const boxes = flat(name, { ...more, weight, dots }).map((c) => bounds([c]))
        const top = Math.max(...boxes.map((b) => b[3]))
        const [above, below] = [
          boxes.filter((b) => b[3] > top - 40),
          boxes.filter((b) => b[3] <= top - 40),
        ]
        return Math.min(...above.map((b) => b[1])) - Math.max(...below.map((b) => b[3]))
      }
      for (const name of ['i', 'j', 'adieresis', 'udieresis', 'Odieresis']) {
        const kept = white(name, 160) / white(name, 100)
        assert(kept > 0.45, `${name} at ${weight} ${JSON.stringify(more)} keeps ${kept.toFixed(2)}`)
      }
    }
})
test('square letters keep their arches on the stem, in every weight and grade', () => {
  for (const weight of [200, 400, 535, 700])
    for (const grade of [-40, -20, 0])
      for (const squareness of [60, 100])
        for (const name of 'nhmubdpqa')
          assert.equal(
            pieces(name, { weight, grade, squareness }),
            /[nhmu]/.test(name) ? '1 0' : '1 1',
            `${name} ${weight} ${grade} ${squareness}`,
          )
})
test('letters with an opening never close, however their ends are cut', () => {
  for (const patch of [
    { weight: 880, width: 125, optical: 40, xHeight: 26, waist: -98, contrast: 64, roundness: 100 },
    { weight: 836, width: 118, slant: 15, optical: 8, waist: 40, aperture: -74, terminal: 46 },
    { grade: 36, waist: 32, contrast: -74, stemCut: 17, roundness: 98, corner: 87, serif: 47 },
    { width: 94, slant: 8, xHeight: -78, contrast: -92, terminal: 72, flare: -53 },
  ])
    for (const name of ['e', 'g', 's', 'six', 'nine'])
      assert.equal(pieces(name, patch), name === 's' ? '1 0' : '1 1', name + JSON.stringify(patch))
})
test('the round leg of R has no sharp corner, with any contrast', () => {
  for (const contrast of [-60, 0, 20, 40, 60, 80])
    for (const weight of [400, 700, 880]) {
      const patch = { weight, contrast, roundness: 100, corner: 80, inner: 46 },
        [, , right] = box('R', patch)
      const floor = flat('R', patch)
        .flat()
        .filter((s) => s.y0 < 1)
        .map((s) => s.x0)
      assert(right - Math.max(...floor) > 12, `${weight} ${contrast}`)
    }
})
test('ligatures are one outline without overlaps', () => {
  for (const patch of [
    { weight: 410, width: 112, optical: 77, terminal: 39 },
    { weight: 739, width: 84, optical: 28, contrast: 80 },
    { weight: 389, width: 107, corner: 99 },
    { weight: 218, width: 83, optical: 70, squareness: 58 },
    { weight: 600, width: 90, contrast: -63 },
  ])
    for (const [name, parts] of Object.entries({ fi: '2 0', fl: '1 0' }))
      assert.equal(pieces(name, patch), parts, name + JSON.stringify(patch))
})
test('two dots stay two dots', () => {
  for (const name of ['uni0308', 'colon'])
    assert.equal(flat(name, { dots: 160, weight: 900 }).length, 2, name)
})
test('contrast leaves the diagonal of z dark', () => {
  for (const name of ['z', 'Z'])
    for (const weight of [300, 500, 850])
      for (const patch of [
        { contrast: 60 },
        { contrast: 90, stress: 14 },
        { contrast: 60, slant: 12 },
      ]) {
        const middle = (more) => {
          const design = { ...plain, weight, ...patch, ...more },
            [, y0, , y1] = bounds(studio.flatten(name, design)),
            [from, to] = rows(name, design).get(Math.round((y0 + y1) / 24))
          return to - from
        }
        assert(middle() > middle({ contrast: 0 }) * 0.9, name + weight + JSON.stringify(patch))
      }
})
test('square dots stay rectangles, also when they are taller than wide', () => {
  for (const weight of [200, 330, 535, 900])
    for (const patch of [{ flare: 60 }, { flare: -50 }, { stemCut: 30, terminal: 60 }, { serif: 80 }])
      for (const width of [75, 125])
        for (const name of ['uni0307.ss01', 'uni0308.ss01', 'period.ss01'])
          for (const dot of flat(name, { weight, width, ...patch })) {
            const [x0, y0, x1, y1] = bounds([dot])
            const full = ink([dot]) / ((x1 - x0) * (y1 - y0))
            assert(full > 0.99, name + JSON.stringify({ weight, width, ...patch }))
          }
})
test('a kit covers every weight, so browsers add no fake bold', async () => {
  const { data } = await build({ ...initial, name: 'Harbor Test', weight: 535 }, 'kit')
  assert.match(strFromU8(unzipSync(data)['font.css']), /font-weight: 100 900;/)
})

/** White and black along an upright line through a letter, from the bottom up. */
function stripes(name, patch, x) {
  const cuts = []
  for (const c of flat(name, patch))
    for (const s of c)
      for (let i = 0; i < 60; i++) {
        const at = (t, a, b, c) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c
        const [t, u] = [i / 60, (i + 1) / 60],
          a = at(t, s.x0, s.x1, s.x2) - x,
          b = at(u, s.x0, s.x1, s.x2) - x
        if (a < 0 !== b < 0) cuts.push(at(t + ((u - t) * a) / (a - b), s.y0, s.y1, s.y2))
      }
  cuts.sort((a, b) => a - b)
  return cuts.slice(1).map((y, i) => y - cuts[i])
}
test('the waist moves the bar of 4 and does not bend it', () => {
  const calm = flat('four', {})
  const left = bounds(calm)[0]
  const bar = (waist, weight) => stripes('four', { waist, weight }, left + 60)[0]
  for (const weight of [300, 535, 850])
    for (const waist of [-100, 100]) {
      const change = bar(waist, weight) / bar(0, weight)
      assert(change > 0.9 && change < 1.1, `bar ${change.toFixed(2)} at ${weight}, waist ${waist}`)
    }
})
test('heavy letters with three bars keep white between them', () => {
  for (const name of ['e', 's', 'a.ss05'])
    for (const patch of [{ waist: -100 }, { waist: 100 }, { xHeight: -80 }]) {
      const at = (more) => {
        const design = { weight: 850, ...more },
          [x0, , x1] = box(name, design)
        const [, low, , high] = stripes(name, design, (x0 + x1) / 2)
        return Math.min(low, high)
      }
      const left = at(patch) / at({})
      assert(left > 0.65, `${name} ${JSON.stringify(patch)} keeps ${left.toFixed(2)}`)
    }
})
test('open letters do not end in long thin tips', () => {
  // The end is a level cut. The flatter it meets the stroke, the longer it gets.
  const cut = (name, design) => {
    const level = flat(name, design)
      .flat()
      .filter((s) => Math.abs(s.y2 - s.y0) < 1 && Math.abs(s.y1 - s.y0) < 1)
    return Math.max(...level.map((s) => Math.abs(s.x2 - s.x0)))
  }
  for (const name of ['c', 's', 'C', 'S', 'three', 'six'])
    for (const weight of [300, 535, 850]) {
      const longer = cut(name, { weight, aperture: 100 }) / cut(name, { weight })
      assert(longer < 1.3, `${name} at ${weight}: ${longer.toFixed(2)}`)
    }
})
test('flares fit the stroke, also in thin letters', () => {
  const foot = (weight, flare) => {
    const [from, to] = rows('l', { ...plain, weight, flare }).get(0)
    return to - from
  }
  for (const weight of [200, 300, 535]) assert(foot(weight, 100) < foot(weight, 0) * 1.75)
  assert(foot(535, 100) > foot(535, 0) * 1.3)
})
test('the bar of a square zero tilts, so it is no theta', () => {
  const bar = (squareness) => {
    const design = { squareness, features: ['tnum', 'ss08'] },
      [x0, , x1] = box('zero.tf.ss08', design)
    const [a, b] = [0.4, 0.6].map((k) => stripes('zero.tf.ss08', design, x0 + (x1 - x0) * k))
    return Math.abs(b[0] + b[1] - a[0] - a[1])
  }
  assert(bar(0) < 1)
  assert(bar(20) < 1)
  assert(bar(80) > 25)
})
test('bars and stems are level between the masters', () => {
  for (const patch of [{}, { weight: 310 }, { weight: 640, width: 88 }, { weight: 760, width: 112 }])
    for (const name of ['e', 'd', 'H', 'E', 'M', 't', 'four', 'trademark']) {
      const lines = studio.draw(name, { ...initial, traps: 0, ...patch }).contours.flat()
      for (const s of lines.filter((s) => !s.q)) {
        const [short, long] = [Math.abs(s.x2 - s.x0), Math.abs(s.y2 - s.y0)].sort((a, b) => a - b)
        assert(long < 61 || short < 0.01 || short > 1.5, `${name} is off by ${short}`)
      }
    }
})
