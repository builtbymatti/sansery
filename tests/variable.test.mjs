// Variable fonts: the points of a letter travel with the weight, and the file says what the drawings say.
import test from 'node:test'
import assert from 'node:assert/strict'
import { weights } from '../engine/design.js'
import { writeFont } from '../engine/font.js'
import { follow, pace } from '../engine/follow.js'
import { at, length } from '../engine/geometry.js'
import { writeVariable } from '../engine/variable.js'
import { plain, studio } from './measure.mjs'

const HOME = 400,
  STOPS = [200, 300, 500, 700, 900]
const designs = {
  neutral: { ...plain, traps: 26 },
  classic: { ...plain, classic: 100 },
  poster: { ...plain, poster: 60, grotesque: 40, width: 80 },
  slab: { ...plain, geometric: 65, grotesque: 35, serif: 60 },
  round: { ...plain, soft: 100, corner: 80, stemCut: 12 },
}
const drawing = (name, design) => (weight) => ({
  contours: studio.flatten(name, { ...design, weight }),
  advance: studio.draw(name, { ...design, weight }).advance,
})

/** The furthest that a place of one outline is away from another outline. */
function away(from, to) {
  const lines = to.flatMap((c) =>
    c.flatMap((s) => {
      const n = s.q ? 10 : 1,
        spots = Array.from({ length: n + 1 }, (_, i) => at(s, i / n))
      return spots.slice(1).map(([x, y], i) => [...spots[i], x - spots[i][0], y - spots[i][1]])
    }),
  )
  let most = 0
  for (const s of from.flat())
    for (const t of [0, 0.25, 0.5, 0.75]) {
      const [x, y] = at(s, t)
      let near = Infinity
      for (const [x0, y0, dx, dy] of lines) {
        const u = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)))
        near = Math.min(near, Math.hypot(x - x0 - u * dx, y - y0 - u * dy))
        if (near < most) break
      }
      most = Math.max(most, near)
    }
  return most
}
const apart = (a, b) => Math.max(away(a, b), away(b, a))
/** What a chain shows at a weight between two of its own. */
function between({ weights, tracks }, weight) {
  const [low, high] = [
      weights.filter((w) => w <= weight).sort((a, b) => b - a)[0],
      weights.filter((w) => w >= weight).sort((a, b) => a - b)[0],
    ],
    t = high === low ? 0 : (weight - low) / (high - low),
    mix = (a, b) => a + (b - a) * t
  return tracks
    .map((rings) => {
      const [a, b] = [low, high].map((w) => rings[weights.indexOf(w)])
      return a.map((s, i) => ({
        ...Object.fromEntries(['x0', 'y0', 'x1', 'y1', 'x2', 'y2'].map((k) => [k, mix(s[k], b[i][k])])),
        q: s.q || b[i].q,
      }))
    })
    .filter((ring) => ring.some((s) => length(s) > 1))
}

test('a letter has the same points in every weight, and they show every weight', () => {
  for (const [label, design] of Object.entries(designs))
    for (const name of [...'aegkmrsyBGMRSW', 'g.ss06', 'germandbls', 'ampersand', 'percent', 'Euro']) {
      const draw = drawing(name, design),
        chains = follow(draw, HOME, STOPS),
        known = chains.flatMap((c) => c.weights)
      for (const w of [HOME, ...STOPS]) assert(known.includes(w), `${name} of ${label} misses ${w}`)
      assert.equal(new Set(known).size, known.length)
      for (const { weights, tracks } of chains)
        for (const rings of tracks)
          assert.deepEqual(
            rings.map((ring) => ring.length),
            weights.map(() => rings[0].length),
            `${name} of ${label}`,
          )
      // A weight in between looks like it was drawn by itself. Letters may change once, but not here.
      for (const weight of [200, 250, 400, 450, 600, 800, 900]) {
        const chain = chains.find(
          (c) => Math.min(...c.weights) <= weight && Math.max(...c.weights) >= weight,
        )
        if (!chain) continue
        const far = apart(between(chain, weight), draw(weight).contours),
          // Two edges that lie nearly in line become one in the file, so a drawn weight can be a hair off too.
          most = chain.weights.includes(weight) ? 1.2 : 3
        assert(far < most, `${name} of ${label} is ${far.toFixed(1)} off at ${weight}`)
      }
    }
})
test('a letter only switches where its drawings differ', () => {
  // Without slabs every weight of a letter is one shape that grows.
  for (const name of [...'aegknrsyBGRSW'])
    assert.equal(follow(drawing(name, designs.poster), HOME, STOPS).length, 1, name)
  // A stroke that appears at one weight can't grow out of nothing.
  const box = (x, y, w, h) => {
    const spots = [
      [x, y],
      [x, y + h],
      [x + w, y + h],
      [x + w, y],
    ]
    return spots.map(([x0, y0], i) => {
      const [x2, y2] = spots[(i + 1) % 4]
      return { x0, y0, x1: x0, y1: y0, x2, y2, q: false }
    })
  }
  const chains = follow(
    (w) => ({
      contours: [box(0, 0, w / 4, 700), ...(w > 640 ? [box(400, 0, 90, 700)] : [])],
      advance: 600,
    }),
    HOME,
    STOPS,
  )
  assert.equal(chains.length, 2)
  assert.deepEqual([chains[0].tracks.length, chains[1].tracks.length], [1, 2])
  const [last, first] = [Math.max(...chains[0].weights), Math.min(...chains[1].weights)]
  assert(last <= 640 && first > 640 && first - last <= 10, `${last} and ${first}`)
  // Numbers that bend get a stop at the bend.
  const bent = pace((w) => [Math.max(w, 600)], HOME, STOPS)
  assert.equal(bent.length, 1)
  assert(bent[0].weights.some((w) => Math.abs(w - 600) < 30))
})

const tablesOf = (font) => {
  const v = new DataView(font.buffer, font.byteOffset, font.byteLength)
  return Object.fromEntries(
    Array.from({ length: v.getUint16(4) }, (_, i) => {
      const spot = 12 + i * 16
      return [
        String.fromCharCode(...font.subarray(spot, spot + 4)),
        new DataView(font.buffer, font.byteOffset + v.getUint32(spot + 8), v.getUint32(spot + 12)),
      ]
    }),
  )
}
/** All texts of the name table that Windows reads, by their number. */
function namesOf(v) {
  const from = v.getUint16(4),
    out = {}
  for (let i = 0; i < v.getUint16(2); i++) {
    const row = 6 + i * 12
    if (v.getUint16(row) !== 3) continue
    const [size, spot] = [v.getUint16(row + 8), from + v.getUint16(row + 10)]
    out[v.getUint16(row + 6)] = Array.from({ length: size / 2 }, (_, k) =>
      String.fromCharCode(v.getUint16(spot + k * 2)),
    ).join('')
  }
  return out
}
test('a variable font lists its weights and starts as the regular one', () => {
  const design = { ...plain, name: 'Harbor Test', humanist: 70, gothic: 30, weight: 640 },
    font = writeVariable(studio, design),
    tables = tablesOf(font),
    names = namesOf(tables.name)
  const v = new DataView(font.buffer, font.byteOffset, font.byteLength)
  let sum = 0
  for (let i = 0; i < font.length; i += 4) sum = (sum + v.getUint32(i)) >>> 0
  assert.equal(sum, 0xb1b0afba)

  const { fvar, gvar, HVAR, STAT } = tables,
    fixed = (view, spot) => view.getInt32(spot) / 0x10000
  assert.equal(fvar.getUint16(8), 1, 'one axis')
  assert.equal(String.fromCharCode(...[16, 17, 18, 19].map((i) => fvar.getUint8(i))), 'wght')
  assert.deepEqual(
    [20, 24, 28].map((spot) => fixed(fvar, spot)),
    [200, 400, 900],
  )
  const [count, size] = [fvar.getUint16(12), fvar.getUint16(14)],
    menu = Array.from({ length: count }, (_, i) => {
      const spot = 36 + i * size
      return [fixed(fvar, spot + 4), names[fvar.getUint16(spot)], names[fvar.getUint16(spot + 8)]]
    })
  assert.deepEqual(
    menu,
    Object.entries(weights).map(([w, label]) => [
      +w,
      label,
      'HarborTestVariable-' + label.replace(/ /g, ''),
    ]),
  )
  assert.equal(gvar.getUint16(12), tables.maxp.getUint16(4), 'every glyph has its moves')
  assert(HVAR.byteLength > 1000 && STAT.byteLength > 100)
  assert.equal(names[1], 'Harbor Test Variable')
  assert.equal(names[25], 'HarborTestVariable')

  // By itself the file shows the same letters as the regular weight. Its lines have room for every weight.
  const regular = tablesOf(writeFont(studio, { ...design, weight: 400 })),
    os2 = tables['OS/2']
  assert.equal(os2.getUint16(4), 400)
  for (const spot of [86, 88])
    assert.equal(os2.getInt16(spot), regular['OS/2'].getInt16(spot), 'x-height and cap height')
  assert(tables.hhea.getInt16(4) >= regular.hhea.getInt16(4), 'room above')
  assert(tables.hhea.getInt16(6) <= regular.hhea.getInt16(6), 'room below')
  for (let i = 0; i < tables.maxp.getUint16(4); i++)
    assert.equal(tables.hmtx.getUint16(i * 4), regular.hmtx.getUint16(i * 4), studio.m.glyphs[i])
})
