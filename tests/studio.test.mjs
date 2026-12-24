import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDesign, initial, designs, withLocks, blend, controls } from '../engine/design.js'
import { vary } from '../engine/random.js'
import { build, engine } from '../engine/node.js'
import { writeFont } from '../engine/font.js'
import { settingsFor } from '../engine/outline.js'
import { bounds } from '../engine/geometry.js'
import { setLine } from '../engine/text.js'
import { unzipSync, strFromU8 } from 'fflate'
test('keep untrusted recipes declarative', () => {
  for (const patch of [
    { slant: 19 },
    { glyphs: { a: { kerning: 10 } } },
    { glyphs: { a: { weight: 9000 } } },
    { glyphs: { '../a': { weight: 1 } } },
    { points: { a: { 3: [1] } } },
    { points: { a: { 3: [1, Infinity] } } },
    { pairs: { AV: -20 } },
    { pairs: { 'A V': -900 } },
    { locks: ['constructor'] },
    { name: 'Mona Sans' },
    { name: '../test' },
    { features: ['ss03', 'ss04'] },
    { features: ['invalid'] },
    { weight: 1.9 },
    { weight: NaN },
    { payload: {} },
  ])
    assert.throws(() => parseDesign({ ...initial, ...patch }))
  assert.deepEqual(parseDesign({ ...initial, features: ['ss08'] }).features, ['ss08', 'tnum'])
})
test('old design files open, and only real edits are kept', () => {
  const old = {
    name: 'Old',
    weight: 600,
    width: 100,
    traps: 0,
    slant: 0,
    xHeight: 0,
    optical: 60,
    spacing: 0,
    features: [],
  }
  assert.equal(parseDesign(old).aperture, 0)
  const d = parseDesign({
    ...initial,
    glyphs: { a: { weight: 0 }, n: { weight: 5 } },
    points: { a: { 1: [0, 0] } },
    pairs: { 'A V': 0 },
  })
  assert.deepEqual([d.glyphs, d.points, d.pairs], [{ n: { weight: 5 } }, {}, {}])
})
test('locks hold and letter edits follow the family', () => {
  const locked = withLocks({ ...initial, locks: ['weight'] }, { weight: 900, width: 75 })
  assert.deepEqual([locked.weight, locked.width], [initial.weight, 75])
  const d = { ...initial, weight: 880, glyphs: { a: { weight: 60, aperture: 20 } } }
  assert.equal(settingsFor(d, 'a.ss05').weight, 900)
  assert.equal(settingsFor(d, 'a').aperture, 20)
  assert.equal(settingsFor(d, 'b').weight, 880)
  assert.equal(blend(designs[0].values, designs[1].values, 0.5).width, 88)
})
test('every control changes the drawing', async () => {
  const studio = await engine()
  const words = 'Raging Hamburgefonstiv AV coil 0258'
  const draw = (patch) => {
    const d = parseDesign({ ...initial, ...patch })
    const line = setLine(studio, d, words)
    return JSON.stringify([
      Math.round(line.width),
      line.glyphs.map((g) =>
        studio.flatten(g.name, d).map((c) => c.map((s) => [Math.round(s.x2), Math.round(s.y2)])),
      ),
    ])
  }
  const base = { corner: 40, serif: 40, contrast: 40, traps: 50, stress: 0 }
  const before = draw(base),
    open = draw({ ...base, traps: 0 })
  assert(draw({ ...base, traps: 0, inner: 100 }) !== open, 'inner does nothing')
  for (const [key, c] of Object.entries(controls)) {
    if (key === 'inner') continue
    const now = base[key] ?? c.base
    assert(draw({ ...base, [key]: now === c.max ? c.min : c.max }) !== before, key + ' does nothing')
  }
  assert(draw(base) === before, 'drawing depends on history')
})
test('pairs, letters and points reach the exported font', async () => {
  const studio = await engine()
  const size = (patch) => writeFont(studio, parseDesign({ ...initial, ...patch }))
  const plain = Buffer.from(size({}))
  for (const patch of [
    { pairs: { 'A V': -40 } },
    { glyphs: { a: { left: 20 } } },
    { points: { n: { 2: [20, 0] } } },
  ])
    assert(!plain.equals(Buffer.from(size(patch))), JSON.stringify(patch))
  assert(plain.equals(Buffer.from(size({}))), 'exports are not reproducible')
})
test('a family has one file per style', async () => {
  const { data, filename } = await build({ ...initial, name: 'Harbor Test' }, 'family', {
    styles: [300, 700],
    italics: true,
  })
  assert.equal(filename, 'HarborTest-family.zip')
  const files = unzipSync(data)
  for (const s of ['Light', 'LightItalic', 'Bold', 'BoldItalic'])
    assert(files['ttf/HarborTest-' + s + '.ttf'] && files['web/HarborTest-' + s + '.woff2'], s)
  assert.equal(strFromU8(files['web/font.css']).match(/@font-face/g).length, 4)
})
test('every preset builds static TrueType outlines and valid whole-font checksums', async () => {
  for (const preset of designs) {
    const res = await build({ name: 'Proof', ...preset.values }, 'ttf')
    const font = res.data,
      view = new DataView(font.buffer, font.byteOffset, font.byteLength)
    assert.equal(view.getUint32(0), 65536)
    const tags = Array.from({ length: view.getUint16(4) }, (_, i) =>
      strFromU8(font.slice(12 + i * 16, 16 + i * 16)),
    )
    assert(!tags.includes('fvar'))
    for (const name of ['GPOS', 'name', 'glyf', 'cmap', 'hmtx']) assert(tags.includes(name))
    let checksum = 0
    for (let i = 0; i < font.byteLength; i += 4) checksum = (checksum + view.getUint32(i)) >>> 0
    assert.equal(checksum, 0xb1b0afba)
  }
})
test('flare is even at both ends and never removes serifs', async () => {
  const studio = await engine()
  const wide = (name, patch) => {
    const [left, , right] = bounds(studio.draw(name, { ...initial, traps: 0, ...patch }).contours)
    return right - left
  }
  for (const flare of [-100, -40, 30, 70, 100]) {
    const [side] = studio.draw('dotlessi', { ...initial, traps: 0, flare }).contours
    const [, low, , high] = bounds([side])
    const at = (y) => {
      const xs = side.filter((s) => Math.abs(s.y0 - y) < 1).map((s) => s.x0)
      return Math.max(...xs) - Math.min(...xs)
    }
    assert(Math.abs(at(low) - at(high)) < 1, 'uneven at ' + flare)
    for (const name of ['I', 'n', 'dotlessi'])
      assert(wide(name, { flare, serif: 80 }) > wide(name, { flare }) + 100, name + ' lost its serifs')
  }
})
test('every variation is a valid design and respects locks', () => {
  for (let i = 0; i < 400; i++) {
    const base = parseDesign({
      ...initial,
      ...designs[i % designs.length].values,
      locks: ['weight', 'terminal'],
    })
    const one = vary(base, 0.05 + (i % 20) / 20)
    assert.deepEqual(parseDesign(one), one)
    assert.equal(one.weight, base.weight)
    assert.equal(one.terminal, base.terminal)
  }
})
