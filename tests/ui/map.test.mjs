/** The map of typefaces: every way to move on it, what it leaves alone, and the exact shares behind it. */
import assert from 'node:assert/strict'
import { ui } from './browser.mjs'
import { controls, opening, skeletons } from '../../engine/design.js'

/** The shares in a design, without those that are zero. */
const mixed = (d) => Object.fromEntries(skeletons.map((k) => [k, d[k]]).filter(([, v]) => v))
const first = mixed(opening)
/** Nothing is saved before the first change. */
const parts = async (t) => {
  await t.frames()
  const kept = await t.page.evaluate(() => localStorage.getItem('sansery.project'))
  return mixed(kept ? JSON.parse(kept).design : opening)
}
/** The middle of the sample letters of a typeface on the map. */
const place = (t, key) => t.middle(`[data-place="${key}"] path`)
const heard = (t) => t.page.getAttribute('#aim', 'aria-valuetext')

ui('every control has an id of its own', async (t) => {
  await t.page.click('#shares')
  const [twice, wrong] = await t.page.evaluate((keys) => {
    const ids = [...document.querySelectorAll('[id]')].map((n) => n.id)
    return [
      ids.filter((id, i) => ids.indexOf(id) !== i),
      keys.filter((k) => document.getElementById(k)?.type !== 'range'),
    ]
  }, Object.keys(controls))
  assert.deepEqual(twice, [])
  assert.deepEqual(wrong, [])
})

ui('a spot on the map is a mixture of the typefaces around it', async (t) => {
  const { page } = t
  assert.deepEqual(await parts(t), first)
  assert.match(await t.text('#shares'), /Geometric 60\s*Quirky 40/)
  assert(!(await page.locator('#atlas .back').isVisible()), 'nothing to go back to')
  // A click goes there, and close to a name it means this one alone.
  await page.mouse.click(...(await place(t, 'square')))
  assert.deepEqual(await parts(t), { square: 100 })
  assert.equal(await heard(t), 'Square')
  // Between two names it is made of both, and dragging is one step back.
  const [ax, ay] = await place(t, 'square'),
    [bx] = await place(t, 'geometric')
  await t.drag(ax, ay, (bx - ax) / 2, 0)
  const half = await parts(t)
  assert.deepEqual(Object.keys(half).sort(), ['geometric', 'square'])
  assert(Math.abs(half.square - 50) < 8 && half.square + half.geometric === 100, JSON.stringify(half))
  await page.click('#undo')
  assert.deepEqual(await parts(t), { square: 100 })
  // The right end of the middle row is the drawing without any other typeface.
  await page.mouse.click(...(await place(t, 'base')))
  assert.deepEqual(await parts(t), {})
  assert.equal(await heard(t), 'Neutral')
  await page.click('#atlas .back')
  assert.deepEqual(await parts(t), first)
  // Outside of all places the spot stays at the edge.
  const field = await page.locator('#field-of-type').boundingBox(),
    [dx] = await place(t, 'deco')
  await page.mouse.click(dx - 12, field.y + 2)
  assert.deepEqual(await parts(t), { deco: 100 })
})

ui('keys move the spot, and one stay is one step back', async (t) => {
  const { page } = t
  await page.focus('#aim')
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowLeft')
  await t.frames()
  assert.match(await heard(t), /Square \d+/)
  assert.equal(await page.getAttribute('#shares', 'data-words'), await heard(t))
  await page.keyboard.press('Shift+Tab')
  const moved = await parts(t)
  assert.notDeepEqual(moved, first)
  await page.click('#undo')
  assert.deepEqual(await parts(t), first)
  await page.click('#redo')
  assert.deepEqual(await parts(t), moved)
})

ui('a locked skeleton stays through presets and surprises', async (t) => {
  const { page } = t
  await page.click('#atlas .hold')
  const letters = await page.innerHTML('#places')
  await page.mouse.click(...(await place(t, 'wide')))
  assert.match(await t.text('#toast'), /locked/)
  await page.click('[data-rail="shelf"]')
  await page.locator('.preset', { hasText: 'Compact' }).click()
  assert.equal((await t.saved()).weight, 720)
  assert.deepEqual(await parts(t), first)
  for (let i = 0; i < 4; i++) await page.click('#shuffle')
  assert.deepEqual(await parts(t), first)
  await page.click('[data-group="skeleton"]')
  await page.click('#atlas .hold')
  await page.mouse.click(...(await place(t, 'wide')))
  assert.deepEqual(await parts(t), { wide: 100 })
  await t.rest()
  assert.notEqual(await page.innerHTML('#places'), letters, 'the samples follow the other controls')
})

ui('exact shares come out behind the map', async (t) => {
  const { page } = t
  const cards = () =>
    page.locator('.axis:not([hidden])').evaluateAll((list) => list.map((n) => n.dataset.key))
  assert.equal((await cards())[0], 'weight')
  await page.click('#shares')
  assert.deepEqual((await cards()).slice(0, 3), ['geometric', 'quirky', 'deco'], 'the largest first')
  // More of one leaves less for the others, in the proportions they had.
  await t.number('poster', 50)
  assert.deepEqual(await parts(t), { geometric: 30, quirky: 20, poster: 50 })
  // Sliding away and back in one go changes nothing.
  await page.click('[data-group="skeleton"]')
  await t.frames(4)
  const box = await page.locator('#geometric').boundingBox(),
    x = box.x + 6 + (box.width - 12) * 0.3,
    y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width + 30, y, { steps: 6 })
  await t.frames()
  assert.equal(await t.value('geometric'), 100)
  assert.equal(await t.value('poster'), 0)
  await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.up()
  const back = await parts(t)
  assert(Math.abs(back.geometric - 30) <= 1 && Math.abs(back.poster - 50) <= 1, JSON.stringify(back))
  // The next visit remembers it, and the search finds a typeface either way.
  await page.reload()
  await page.waitForSelector('#sample')
  assert((await cards()).includes('geometric'))
  await page.click('#shares')
  assert(!(await cards()).includes('geometric'))
  await page.keyboard.press('/')
  await page.fill('#query', 'humanist')
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'humanist')
})

ui('one letter can have a skeleton of its own', async (t) => {
  const { page } = t
  await page.click('[data-view="letter"]')
  await page.fill('#any', 'g')
  await t.rest()
  await page.mouse.click(...(await place(t, 'classic')))
  await t.frames()
  const saved = await t.saved()
  assert.deepEqual(saved.glyphs, { g: { geometric: -60, quirky: -40, classic: 100 } })
  assert.deepEqual(await parts(t), first, 'the others keep theirs')
  await page.click('#atlas .back')
  assert.deepEqual((await t.saved()).glyphs, {})
})
