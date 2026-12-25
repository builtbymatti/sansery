// Every fault found in the drawn letters stays fixed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { designs, initial } from '../engine/design.js'
import { charmap } from '../engine/characters.js'
import { area, bounds } from '../engine/geometry.js'
import { build } from '../engine/node.js'
import { setLine } from '../engine/text.js'
import { box, flat, ink, moved, pieces, plain, rows, stripes, studio, tightest } from './measure.mjs'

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
test('accents, quotes and dots stay at their place when a letter leans', () => {
  // Every part of a drawing, measured as if it stood upright. Holes may move to keep strokes even.
  const parts = (name, design) => {
    const lean = Math.tan((design.slant * Math.PI) / 180),
      up = (c) =>
        c.map((s) => ({
          ...s,
          x0: s.x0 - lean * s.y0,
          x1: s.x1 - lean * s.y1,
          x2: s.x2 - lean * s.y2,
        }))
    return studio
      .flatten(name, design)
      .filter((c) => area(c) < 0)
      .map((c) => bounds([up(c)]))
      .map(([x0, , x1]) => (x0 + x1) / 2)
      .sort((p, q) => p - q)
  }
  const names =
    'odieresis i j Oacute Aacute acircumflex Lacute lcaron dcaron tcaron Lcaron uhorn Ohorn Eth Lslash quoteleft quoteright quotedblleft quotedblright quotesingle colon question percent'
  for (const mixture of [{}, { geometric: 60, quirky: 40 }, { classic: 100 }])
    for (const name of names.split(' '))
      // Up to 12 degrees the italic of the base is drawn. Beyond it and to the left, upright letters lean.
      for (const [slant, drawn] of [
        [-12, 0],
        [18, Object.keys(mixture).length ? 0 : 12],
      ]) {
        const [now, before] = [slant, drawn].map((slant) =>
          parts(name, { ...plain, ...mixture, slant }).map((x, _, all) => x - all[0]),
        )
        assert.equal(now.length, before.length, name)
        for (const [i, x] of now.entries())
          assert(
            Math.abs(x - before[i]) < 11,
            `${name} at ${slant} with ${JSON.stringify(mixture)}: ${x} instead of ${before[i]}`,
          )
      }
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
      assert(longer < 1.35, `${name} at ${weight}: ${longer.toFixed(2)}`)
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

test('thin strokes still print with much contrast and a light grade', () => {
  for (const weight of [200, 300, 400])
    for (const width of [75, 125])
      for (const name of ['f', 't', 'H', 'A', 'e']) {
        const patch = { weight, width, contrast: 100, grade: -40 }
        assert.equal(pieces(name, patch), pieces(name, { weight, width }), name + JSON.stringify(patch))
      }
  for (const name of ['f', 't'])
    for (const weight of [200, 400]) {
      const patch = { weight, contrast: 100, grade: -40 },
        [bar] = stripes(name, patch, box(name, patch)[0] + 12)
      assert(bar > 6, `the bar of ${name} at ${weight} is ${bar}`)
    }
})
test('round letters stand on their line, whatever the letters below it do', () => {
  for (const weight of [200, 535, 900])
    for (const descender of [-70, 110])
      for (const name of [...'oceudbs', 'a.ss05']) {
        const [now, before] = [{ weight, descender }, { weight }].map((patch) => box(name, patch))
        assert(Math.abs(now[1] - before[1]) < 0.5, `${name} ${weight} ${descender}`)
        assert(Math.abs(ink(flat(name, { weight, descender })) - ink(flat(name, { weight }))) < 60, name)
      }
})
test('f, sharp s and eth stay whole between short tops and tall small letters', () => {
  const parts = { f: '1 0', t: '1 0', germandbls: '1 0', eth: '1 1', y: '1 0', g: '1 1' }
  for (const weight of [300, 700, 900])
    for (const [xHeight, ascender, descender] of [
      [80, -70, -70],
      [80, 110, 110],
      [-80, -70, 110],
      [-80, 110, -70],
    ])
      for (const [name, whole] of Object.entries(parts))
        assert.equal(
          pieces(name, { weight, xHeight, ascender, descender }),
          whole,
          `${name} ${weight} ${xHeight} ${ascender} ${descender}`,
        )
})
test('the middle of 3 is no end that opens or closes', () => {
  for (const weight of [300, 535, 850])
    for (const patch of [{ aperture: 100 }, { aperture: -100 }, { terminal: 100 }, { roundness: 100 }]) {
      const middle = (more) => {
        const [, low, , high] = box('three', { weight }),
          [from] = rows('three', { ...plain, weight, ...more }).get(
            Math.round(((low + high) * 0.52) / 12),
          )
        return from
      }
      const moved = middle(patch) - middle({})
      assert(Math.abs(moved) < 6, `${moved.toFixed(0)} at ${weight} with ${JSON.stringify(patch)}`)
      assert.equal(pieces('three', { weight, ...patch }), '1 0')
    }
})
test('the eye of e stays open with round counters', () => {
  const eye = (patch) => Math.max(...flat('e', patch).map(area))
  for (const weight of [535, 800, 900])
    for (const width of [75, 100, 125]) {
      const kept = eye({ weight, width, inner: 100 }) / eye({ weight, width })
      assert(kept > 0.6, `${weight}/${width} keeps ${kept.toFixed(2)}`)
    }
})
test('the dot of a ligature is the dot of i', () => {
  const dot = (name, patch) => {
    const parts = flat(name, patch).map((c) => bounds([c]))
    return parts.sort((a, b) => b[1] - a[1])[0]
  }
  for (const weight of [300, 535, 850])
    for (const patch of [
      {},
      { contrast: 90 },
      { contrast: -80 },
      { grade: 40 },
      { grade: -40 },
      { dots: 80 },
      { xHeight: 60 },
    ]) {
      const i = dot('i', { weight, ...patch })
      for (const name of ['fi', 'f_f_i.liga', 't_i.liga']) {
        const own = dot(name, { weight, ...patch })
        for (const [low, high] of [
          [0, 2],
          [1, 3],
        ])
          assert(
            Math.abs(own[high] - own[low] - i[high] + i[low]) < 7,
            `${name} ${weight} ${JSON.stringify(patch)}: ${own.map(Math.round)}, i ${i.map(Math.round)}`,
          )
        // It stands above its stem, as the one of i does.
        const stem = bounds(flat(name, { weight, ...patch }).filter((c) => bounds([c])[1] < 5))[2]
        const [, , right] = bounds(flat('i', { weight, ...patch }).filter((c) => bounds([c])[1] < 5))
        const away = (own[0] + own[2]) / 2 - stem - ((i[0] + i[2]) / 2 - right)
        assert(
          Math.abs(away) < 5,
          `${name} ${weight} ${JSON.stringify(patch)} is off by ${away.toFixed(1)}`,
        )
      }
    }
})
test('bars inside a ligature reach the next stem in every cut', () => {
  const parts = {
    fi: '2 0',
    fl: '1 0',
    'f_f.liga': '2 0',
    'f_f_i.liga': '2 0',
    'fi.ss01': '2 0',
    'fl.ss03': '1 0',
    't_t.liga': '1 0',
  }
  for (const [name, whole] of Object.entries(parts))
    for (const weight of [200, 250, 400, 900])
      for (const width of [75, 87, 100, 125])
        for (const optical of [0, 100])
          for (const slant of [0, 12])
            assert.equal(
              pieces(name, { weight, width, optical, slant }),
              whole,
              `${name} ${weight}/${width}/${optical} ${slant}`,
            )
})
test('stencil cuts leave no crumbs', () => {
  for (const stencil of [20, 60, 100])
    for (const weight of [300, 535, 850])
      for (const name of [...'abegkprsRBKPQ', 'ampersand', 'eight', 'six', 'a.ss05', 'g.ss06'])
        for (const c of flat(name, { stencil, weight }))
          assert(area(c) > 0 || area(c) < -300, `${name} ${stencil} ${weight}: ${area(c).toFixed(0)}`)
})
test('slabs of narrow black letters are part of the letter', () => {
  for (const name of ['E', 'F', 'L'])
    for (const weight of [700, 849, 900])
      for (const serif of [20, 60, 100])
        assert.equal(pieces(name, { weight, width: 75, serif }), '1 0', `${name} ${weight} ${serif}`)
})
test('square and pointed curves keep their strokes together', () => {
  for (const squareness of [-60, 100])
    for (const weight of [200, 535, 900])
      for (const width of [75, 125])
        for (const name of [...'bdpqugn', 'eth', 'g.ss06', 'a.ss05', 'six'])
          assert.equal(
            pieces(name, { squareness, weight, width }),
            pieces(name, { weight, width }),
            `${name} ${weight}/${width} ${squareness}`,
          )
})
test('letters with three strokes stay open in a fixed width', () => {
  for (const [weight, width] of [
    [600, 75],
    [763, 75],
    [900, 75],
    [900, 100],
  ])
    for (const name of [...'mwMWN', 'ae', 'oe', 'at', 'ampersand', 'percent']) {
      const patch = { mono: 100, weight, width }
      // Counted after all edges moved, so a slit is no opening.
      assert.equal(moved(name, patch, 4), pieces(name, { weight: 500 }), name + JSON.stringify(patch))
    }
})
test('dots grow on every letter of a fixed width', () => {
  for (const weight of [250, 400])
    for (const name of ['period', 'colon', 'i', 'question']) {
      const least = (dots) => Math.min(...flat(name, { mono: 100, weight, dots }).map((c) => ink([c])))
      assert(least(150) > least(100) * 1.6, `${name} at ${weight}`)
    }
})
test('tails keep their weight with any x-height', () => {
  for (const weight of [300, 800])
    for (const name of ['g', 'j']) {
      const tail = (xHeight) => {
          const [left, , right] = box(name, { weight, xHeight })
          return stripes(name, { weight, xHeight }, name === 'j' ? left + 40 : (left + right) / 2)[0]
        },
        usual = tail(0)
      for (const xHeight of [-80, -40, 40, 80])
        assert(
          Math.abs(tail(xHeight) - usual) < 3,
          `${name} ${weight} ${xHeight}: ${tail(xHeight).toFixed(0)} instead of ${usual.toFixed(0)}`,
        )
    }
})
test('an ogonek stays under its letter with any spacing', () => {
  for (const name of ['Aogonek', 'Eogonek', 'aogonek', 'eogonek', 'uogonek'])
    for (const weight of [300, 700]) {
      const wide = (spacing) => {
        const [left, , right] = box(name, { weight, spacing })
        return right - left
      }
      for (const spacing of [-80, 80, 200])
        assert(Math.abs(wide(spacing) - wide(0)) < 0.5, `${name} ${weight} ${spacing}`)
    }
})
test('accents on a g with two storeys follow the x-height and do not touch its ear', () => {
  for (const name of ['gcircumflex.ss06', 'gbreve.ss06', 'gdotaccent.ss06']) {
    const above = (patch) => {
      const all = flat(name, patch).map((c) => bounds([c]))
      return Math.max(...all.map((b) => b[1])) - box('g.ss06', patch)[3]
    }
    for (const patch of [{ xHeight: 60 }, { xHeight: -60 }, { ascender: 100 }, { ascender: -60 }])
      assert(Math.abs(above(patch) - above({})) < 4, `${name} ${JSON.stringify(patch)}`)
    for (const width of [75, 125]) {
      const [strokes, holes] = pieces('g.ss06', { weight: 900, width }).split(' ')
      assert.equal(
        moved(name, { weight: 900, width }, 2),
        `${+strokes + 1} ${holes}`,
        `${name} ${width}`,
      )
    }
  }
})
test('the bar of a black G keeps its thickness when the letter opens', () => {
  for (const weight of [800, 900])
    for (const width of [100, 125]) {
      const [left, , right] = box('G', { weight, width }),
        x = left + (right - left) * 0.72,
        // From the bottom up: the bowl with the bar, the opening, the upper end.
        solid = (aperture) => {
          const all = stripes('G', { weight, width, aperture }, x)
          return all.slice(0, -2).reduce((a, b) => a + b, 0)
        }
      for (const aperture of [50, 100])
        assert(Math.abs(solid(aperture) - solid(0)) < 6, `${weight}/${width} ${aperture}`)
    }
})
test('the top of eth rises evenly with the x-height', () => {
  for (const weight of [200, 535, 900])
    for (const width of [75, 100]) {
      const tops = Array.from(
        { length: 17 },
        (_, i) => box('eth', { weight, width, xHeight: i * 10 - 80 })[3],
      )
      tops.slice(1).forEach((top, i) => {
        assert(top - tops[i] > -1 && top - tops[i] < 12, `${weight}/${width}: ${tops.map(Math.round)}`)
      })
      // The stroke across it needs room above the bowl.
      assert.equal(pieces('eth', { weight, width, xHeight: 80 }), pieces('eth', { weight, width }))
    }
})
