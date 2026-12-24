/** Random designs: sound, different from one another, and calm about feet and gaps. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { sound } from '../engine/check.js'
import { designs, initial, parseDesign } from '../engine/design.js'
import { engine } from '../engine/node.js'
import { apart, relatives, surprise } from '../engine/random.js'

const studio = await engine()
const seeded = (seed) => {
  // Neighboring seeds have to start far apart.
  let state = seed * 7919 + 17
  return () => (state = (state * 48271) % 2147483647) / 2147483647
}
const preset = (label) => parseDesign({ ...initial, ...designs.find((d) => d.label === label).values })
const starts = [initial, ...['Text', 'Display', 'Pill', 'Slab', 'Crate'].map(preset)]

test('a set has sound designs that look different from the start and from each other', () => {
  for (const [i, start] of starts.entries())
    for (const amount of [0.45, 1]) {
      const set = [...relatives(studio, start, amount, 9, seeded(i + 7))]
      assert.equal(set.length, 9)
      for (const [j, d] of set.entries()) {
        assert.deepEqual(parseDesign(d), d)
        assert(sound(studio, d), JSON.stringify(d))
        for (const other of [start, ...set.slice(0, j)])
          assert(apart(other, d) > 0.8, 'too alike: ' + JSON.stringify([other, d]))
      }
    }
})
test('small steps stay near', () => {
  const set = [...relatives(studio, initial, 0.05, 9, seeded(3))]
  assert(set.every((d) => apart(initial, d) > 0))
  const mean = (list) => list.reduce((sum, d) => sum + apart(initial, d), 0) / list.length
  assert(mean(set) * 2 < mean([...relatives(studio, initial, 1, 9, seeded(3))]))
})
test('feet and gaps only appear where the design has them', () => {
  for (const d of [
    ...relatives(studio, initial, 1, 20, seeded(5)),
    ...Array.from({ length: 30 }, (_, i) => surprise(studio, initial, seeded(i + 1))),
  ])
    assert.deepEqual([d.serif, d.stencil], [0, 0])
  const slab = [...relatives(studio, preset('Slab'), 0.45, 9, seeded(5))]
  assert(slab.filter((d) => d.serif).length > 5, 'the slab lost its feet')
})
test('a shuffle is sound, new and different every time', () => {
  const list = Array.from({ length: 30 }, (_, i) => surprise(studio, initial, seeded(i + 1)))
  for (const d of list) {
    assert.deepEqual(parseDesign(d), d)
    assert(sound(studio, d), JSON.stringify(d))
    assert(apart(initial, d) > 1)
  }
  const twins = list.filter((d, i) => list.slice(0, i).some((other) => apart(other, d) < 1))
  assert(twins.length < 4, twins.length + ' of 30 look like another one')
})
test('the same seed gives the same designs, and locked values stay', () => {
  const locked = { ...preset('Text'), locks: ['weight', 'contrast', 'xHeight'] }
  const make = () => [
    ...relatives(studio, locked, 0.7, 6, seeded(11)),
    ...[1, 2, 3, 4].map((i) => surprise(studio, locked, seeded(i))),
  ]
  const set = make()
  assert.deepEqual(make(), set)
  for (const d of set) for (const k of locked.locks) assert.equal(d[k], locked[k])
})
