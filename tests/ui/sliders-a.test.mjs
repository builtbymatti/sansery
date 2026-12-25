import assert from 'node:assert/strict'
import { controls, needs, opening } from '../../engine/design.js'
import { ui } from './browser.mjs'

const every = Object.entries(controls),
  half = Math.ceil(every.length / 2)
const check = (list) => async (t) => {
  const { page } = t
  // The map stands in for the shares of the typefaces. Their own sliders come out on request.
  await page.click('#shares')
  // Letters and marks that any control touches.
  await page.fill('#sample', 'AV dHcj.e To')
  const image = async () => {
    await t.rest()
    return (await page.locator('#crop').screenshot()).toString('base64')
  }
  for (const [key, spec] of list) {
    const before = await image()
    const goal = spec.base === spec.max ? spec.min : spec.max
    await t.number(key, key === 'optical' ? 0 : goal)
    assert.equal(await t.value(key), key === 'optical' ? 0 : goal)
    const after = await image()
    assert(before !== after, key + ' has no visible effect')
    await page.click('#undo')
    await t.rest()
    if (needs[key]) assert.equal((await t.saved())[needs[key][0]], opening[needs[key][0]])
  }
}
ui('sliders change the letters on the canvas, first half', check(every.slice(0, half)))
