import assert from 'node:assert/strict'
import { ui } from './browser.mjs'
import { opening } from '../../engine/design.js'

const enter = async (t, ch) => {
  await t.page.click('[data-view="letter"]')
  if (ch) await t.page.fill('#any', ch)
  await t.rest()
}
/** Middle of the nth square point, in page pixels. */
const knot = async (t, n) => {
  const b = await t.page.locator('#canvas .knot').nth(n).boundingBox()
  return [b.x + b.width / 2, b.y + b.height / 2]
}

ui('points can be dragged, nudged, typed and reset', async (t) => {
  const { page } = t
  await enter(t, 'n')
  assert.equal(await page.getAttribute('[data-letter="n"]', 'aria-pressed'), 'true')
  const [x, y] = await knot(t, 0)
  await t.drag(x, y, 34, -21, 'Alt')
  const moved = (await t.saved()).points
  // In a mixture, moves belong to one way of drawing the letter.
  assert.deepEqual(Object.keys(moved), ['n..0'])
  await t.shot('points')
  assert(await page.locator('#clear-letter').isVisible())
  // The selected point can be read, typed and nudged.
  const px = Number(await page.inputValue('#point-x'))
  await page.fill('#point-x', String(px + 25))
  await page.press('#point-x', 'Enter')
  await t.frames()
  assert.equal(Number(await page.inputValue('#point-x')), px + 25)
  await page.focus('#canvas')
  await page.keyboard.press('Shift+ArrowUp')
  await page.keyboard.press('ArrowRight')
  await t.frames()
  assert.equal(Number(await page.inputValue('#point-x')), px + 26)
  await page.click('#point-reset')
  await t.rest()
  assert.deepEqual((await t.saved()).points, {})
  // One drag is one undo step.
  const [a, b] = await knot(t, 2)
  await t.drag(a, b, -20, 10)
  assert.equal(Object.keys((await t.saved()).points).length, 1)
  await page.click('#undo')
  assert.deepEqual((await t.saved()).points, {})
  // The word view uses the edited letter.
  await page.click('#redo')
  await page.click('[data-view="editor"]')
  await t.shot('edited-word')
})

ui('several points move together and handles stay smooth', async (t) => {
  const { page } = t
  await enter(t, 'o')
  const stage = await page.locator('#canvas').boundingBox()
  const middle = await page.locator('#canvas .glass-ink').boundingBox()
  // Marquee around the right half.
  await page.mouse.move(middle.x + middle.width / 2 + 9, stage.y + 6)
  await page.mouse.down()
  await page.mouse.move(middle.x + middle.width + 30, middle.y + middle.height + 20, { steps: 6 })
  await t.shot('marquee')
  await page.mouse.up()
  await t.frames()
  const picked = await page.locator('#canvas .picked > *').count()
  assert(picked > 5, String(picked))
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  await page.waitForTimeout(560)
  const moves = Object.values((await t.saved()).points['o..0'])
  assert(moves.length >= picked && moves.every(([dx, dy]) => dx === 20 && dy === 0))
  await page.keyboard.press('Escape')
  await t.frames()
  assert.equal(await page.locator('#canvas .picked > *').count(), 0)
  // Pull one handle: its partner turns with it.
  await page.click('#clear-letter')
  await t.rest()
  const h = await page.locator('#canvas .arm').first().boundingBox()
  await t.drag(h.x + h.width / 2, h.y + h.height / 2, 12, 26, 'Alt')
  assert(Object.keys((await t.saved()).points['o..0']).length >= 2)
  await t.shot('handles')
})

ui('sliders and side spaces belong to one letter', async (t) => {
  const { page } = t
  await enter(t, 'a')
  assert(await page.locator('.axis[data-key="left"]').isVisible())
  assert(await page.locator('.axis[data-key="kerning"]').isHidden())
  await t.number('weight', 700)
  await t.rest()
  assert.deepEqual((await t.saved()).glyphs, { a: { weight: 700 - opening.weight } })
  assert(await page.locator('.axis[data-key="weight"].edited').count())
  // Drag the right edge.
  const flag = await page.locator('#canvas .flag').nth(1).boundingBox()
  await t.drag(flag.x + 3, flag.y + 4, 30, 0)
  const right = (await t.saved()).glyphs.a.right
  assert(right > 60 && right < 100, String(right))
  assert.equal(await t.value('right'), right)
  // The family can change below it, the letter keeps its difference.
  await page.click('#scope-all')
  await t.number('weight', 400)
  await page.click('#scope-one')
  assert.equal(await t.value('weight'), 400 + 700 - opening.weight)
  await t.shot('one-letter')
  await page.click('.axis[data-key="weight"] .grip')
  await page.getByRole('menuitem', { name: 'Same as all letters' }).click()
  assert.equal(await t.value('weight'), 400)
  await page.click('#clear-letter')
  await t.rest()
  assert.deepEqual((await t.saved()).glyphs, {})
  // Leaving the view gives the cards back to the family.
  await page.click('[data-view="editor"]')
  assert(await page.locator('.axis[data-key="kerning"]').isVisible())
})

ui('zoom, letters and accents', async (t) => {
  const { page } = t
  await enter(t, 'g')
  const width = async () => (await page.locator('#canvas .glass-ink').boundingBox()).width
  const before = await width()
  const [x, y] = await t.middle('#canvas')
  await page.mouse.move(x, y)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -60)
  await page.keyboard.up('Control')
  await t.frames()
  assert((await width()) > before * 1.5)
  await page.mouse.wheel(0, 80)
  await t.frames()
  await page.keyboard.press('0')
  await t.frames()
  assert(Math.abs((await width()) - before) < 1)
  await page.keyboard.press('p')
  await t.frames()
  assert.equal(await page.locator('#canvas .knot').count(), 0)
  await page.keyboard.press('p')
  // Accented letters lead to their parts.
  await page.fill('#any', 'é')
  await t.rest()
  assert.match(await t.text('#point'), /Assembled from other letters/)
  await t.shot('accent')
  await page.click('[data-part="e"]')
  await t.rest()
  assert.equal(await page.getAttribute('[data-letter="e"]', 'aria-pressed'), 'true')
  // Unknown characters are refused.
  await page.fill('#any', '漢')
  assert.match(await t.text('#toast'), /no 漢/)
  // The sheet opens letters and marks edited ones.
  await t.number('weight', 800)
  await page.click('[data-view="glyphs"]')
  await t.rest()
  assert(await page.locator('#grid [data-char="e"].edited').count())
  await page.selectOption('#category', 'Edited letters')
  assert.equal(await t.text('#tally'), '1 character')
  await t.shot('edited-sheet')
  await page.selectOption('#category', 'Everything')
  await t.rest()
  await t.shot('everything')
  await page.click('#grid [data-char="Q"]')
  assert.equal(await page.getAttribute('[data-letter="Q"]', 'aria-pressed'), 'true')
})
