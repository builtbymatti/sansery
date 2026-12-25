import assert from 'node:assert/strict'
import { shots, ui } from './browser.mjs'
import { opening } from '../../engine/design.js'

const card = (k) => `.axis[data-key="${k}"]`
const order = (page) =>
  page.locator('#axes .axis:not([hidden])').evaluateAll((list) => list.map((n) => n.dataset.key))

ui('the magnifier edits the picture under the pointer', async (t) => {
  const { page } = t
  await page.click('[data-group="joins"]')
  await t.rest()
  const [x, y] = await t.middle(card('traps') + ' .window')
  await page.mouse.move(x, y)
  await page.waitForSelector(card('traps') + ' .looking')
  await page.waitForTimeout(160)
  assert.equal(
    await page.locator(card('traps') + ' .glass').evaluate((n) => getComputedStyle(n).opacity),
    '1',
  )
  await page.mouse.down()
  await page.mouse.move(x + 90, y, { steps: 8 })
  await t.frames()
  await page.locator('#dock').screenshot({ path: shots + '/loupe.png' })
  await page.mouse.up()
  assert((await t.value('traps')) > 39)
  await page.click('#undo')
  assert.equal(await t.value('traps'), opening.traps)
  // Shift is slower.
  await page.mouse.move(x, y)
  await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(x + 90, y, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  const fine = await t.value('traps')
  assert(fine > 4 && fine < 14, String(fine))
  await page.click('#loupe')
  await page.mouse.move(x + 4, y)
  await page.waitForTimeout(180)
  assert.equal(
    await page.locator(card('traps') + ' .glass').evaluate((n) => getComputedStyle(n).opacity),
    '0',
  )
})

ui('sliders, numbers and labels all edit the value', async (t) => {
  const { page } = t
  const box = await page.locator('#weight').boundingBox()
  await t.drag(
    box.x + 6 + (box.width - 12) * ((opening.weight - 200) / 700),
    box.y + box.height / 2,
    60,
    0,
  )
  const slid = await t.value('weight')
  assert(slid > 700, String(slid))
  await page.dblclick('#weight')
  assert.equal(await t.value('weight'), opening.weight)
  const [x, y] = await t.middle('label[for="weight"]')
  await t.drag(x, y, 100, 0)
  const scrubbed = await t.value('weight')
  assert(scrubbed > 760, String(scrubbed))
  await page.focus('#weight-value')
  await page.keyboard.press('Shift+ArrowDown')
  assert.equal(await t.value('weight'), scrubbed - 10)
  await page.keyboard.press('Escape')
  // Text that is not a number changes nothing, and values stay in range.
  await t.number('weight', 'abc')
  assert.equal(await t.value('weight'), scrubbed - 10)
  await t.number('weight', 5000)
  assert.equal(await t.value('weight'), 900)
  await t.number('slant', '−8')
  assert.equal(await t.value('slant'), -8)
  await page.focus('#width')
  await page.keyboard.press('ArrowRight')
  assert.equal(await t.value('width'), opening.width + 1)
})

ui('groups, sorting, pins and locks', async (t) => {
  const { page } = t
  for (const group of ['heights', 'curves', 'ends', 'joins', 'serifs', 'space', 'shape']) {
    await page.click(`[data-group="${group}"]`)
    await page.waitForTimeout(450)
    assert.equal(await page.getAttribute(`[data-group="${group}"]`, 'aria-pressed'), 'true', group)
    assert.equal(await page.locator('.tools [aria-pressed="true"]').count(), 1)
  }
  // Drag a card past its neighbour and find it there after a reload.
  const [x, y] = await t.middle(card('weight') + ' .grip')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 480, y, { steps: 12 })
  await page.locator('#dock').screenshot({ path: shots + '/sorting.png' })
  await page.mouse.up()
  await t.frames()
  assert.equal((await order(page)).indexOf('weight'), 2)
  await page.reload()
  await page.waitForSelector('#sample')
  assert.equal((await order(page)).indexOf('weight'), 2)
  await page.locator(card('weight') + ' .grip').press('ArrowLeft')
  assert.equal((await order(page)).indexOf('weight'), 1)
  // Pins travel to the front and get their own tab.
  await page.click('[data-group="serifs"]')
  await page.waitForTimeout(450)
  await page.click(card('serif') + ' .grip')
  await page.screenshot({ path: shots + '/card-menu.png' })
  await page.getByRole('menuitem', { name: 'Pin to the front' }).click()
  await page.waitForTimeout(450)
  assert.equal((await order(page))[0], 'serif')
  assert(await page.locator('[data-group="pinned"]').isVisible())
  await page.click(card('serif') + ' .grip')
  await page.getByRole('menuitem', { name: 'Unpin' }).click()
  assert(await page.locator('[data-group="pinned"]').isHidden())
  // A locked value survives presets and surprises.
  await page.click('[data-group="shape"]')
  await page.waitForTimeout(450)
  await page.click(card('weight') + ' .hold')
  await t.frames()
  assert(await page.locator('#weight').isDisabled())
  await page.click('[data-rail="shelf"]')
  await page.locator('.preset', { hasText: 'Display' }).click()
  assert.equal((await t.saved()).weight, opening.weight)
  assert.equal((await t.saved()).optical, 98)
  for (let i = 0; i < 5; i++) await page.click('#shuffle')
  assert.equal((await t.saved()).weight, opening.weight)
  await page.click('[data-group="shape"]')
  await page.waitForTimeout(450)
  await page.click(card('weight') + ' .hold')
  await t.frames()
  assert(await page.locator('#weight').isEnabled())
})

ui('a control turns on what it needs, once', async (t) => {
  const { page } = t
  await page.click('[data-group="serifs"]')
  await page.waitForTimeout(450)
  assert.match(await t.text('#hint-bracket'), /Turns on serif length/)
  await t.number('bracket', 70)
  assert.equal(await t.value('serif'), 50)
  assert.match(await t.text('#hint-bracket'), /Curve into the stem/)
  await page.click('#undo')
  assert.equal(await t.value('serif'), 0)
  assert.equal(await t.value('bracket'), 0)
})
ui('the stem cut card finds the stem with any other ending', async (t) => {
  await t.click('[data-group="ends"]')
  await t.number('flare', 45)
  await t.number('roundness', 30)
  await t.number('terminal', 85)
  await t.rest()
  assert.equal(await t.text('[data-key="stemCut"] .explain'), 'Slanted stroke tops')
})
