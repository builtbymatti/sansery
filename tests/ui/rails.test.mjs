import assert from 'node:assert/strict'
import { shots, ui } from './browser.mjs'
import { alternates, designs } from '../../engine/design.js'

ui('every alternate and preset can be chosen', async (t) => {
  const { page } = t
  await page.click('[data-rail="options"]')
  for (const key of Object.keys(alternates)) {
    await page.click(`[data-feature="${key}"] [data-on="1"]`)
    assert((await t.saved()).features.includes(key), key)
    await t.frames()
    const [a, b] = await page
      .locator(`[data-feature="${key}"] path`)
      .evaluateAll((list) => list.map((n) => n.getAttribute('d')))
    assert(a && b && a !== b, key + ' looks the same in both versions')
  }
  // The two versions of l exclude each other, the barred zero needs table figures.
  assert(!(await t.saved()).features.includes('ss03'))
  await page.click('[data-feature="tnum"] [data-on="0"]')
  assert(!(await t.saved()).features.includes('ss08'))
  await page.click('[data-rail="shelf"]')
  for (const { label, values } of designs) {
    await page.locator('.preset', { has: page.getByText(label, { exact: true }) }).click()
    const now = await t.saved()
    for (const [k, v] of Object.entries(values)) assert.deepEqual(now[k], v, label + ' ' + k)
    await t.frames()
    assert.equal(await page.locator('.preset[aria-pressed="true"]').innerText(), label)
    await t.rest()
    await page.screenshot({
      path: `${shots}/preset-${label}.png`,
      clip: { x: 0, y: 66, width: 1440, height: 526 },
    })
  }
})

ui('the mixing pad blends four presets', async (t) => {
  const { page } = t
  await page.click('[data-rail="shelf"]')
  await t.frames()
  await t.shot('shelf')
  const pad = await page.locator('#mix').boundingBox()
  // The corners are the presets themselves.
  const name = await page.locator('[data-corner="3"]').inputValue()
  await t.drag(pad.x + pad.width / 2, pad.y + pad.height / 2, pad.width / 2 - 4, pad.height / 2 - 4)
  const corner = designs.find((d) => d.label === name).values
  assert.equal((await t.saved()).squareness, corner.squareness)
  await page.click('#undo')
  assert.equal((await t.saved()).squareness, 0, 'one drag is one undo step')
  await page.focus('#spot')
  await page.keyboard.press('Shift+ArrowLeft')
  await page.keyboard.press('ArrowUp')
  await page.locator('#spot').blur()
  assert.notEqual((await t.saved()).squareness, corner.squareness)
  await page.selectOption('[data-corner="0"]', 'Reactor')
  await page.reload()
  await page.waitForSelector('#sample')
  await page.click('[data-rail="shelf"]')
  assert.equal(await page.locator('[data-corner="0"]').inputValue(), 'Reactor')
})

ui('own presets are kept and can be removed', async (t) => {
  const { page } = t
  await t.number('weight', 611)
  await page.click('[data-rail="shelf"]')
  await page.click('#save-preset')
  await page.fill('#entry', 'Grotesk')
  await page.click('#submit')
  assert.match(await t.text('#error'), /already in use/)
  await page.fill('#entry', 'Harbour')
  await page.click('#submit')
  await page.reload()
  await page.waitForSelector('#sample')
  await page.click('[data-rail="shelf"]')
  await page.locator('.preset', { hasText: 'Compact' }).click()
  await page.locator('.preset', { hasText: 'Harbour' }).click()
  assert.equal((await t.saved()).weight, 611)
  await page.getByRole('button', { name: 'Remove Harbour' }).click()
  assert.equal(await page.locator('.preset', { hasText: 'Harbour' }).count(), 0)
})

ui('variations grow from the one that was picked', async (t) => {
  const { page } = t
  await t.number('weight', 500)
  await page.click('[data-rail="variants"]')
  await t.shot('variants')
  const drawn = () => page.locator('[data-child="0"] path').getAttribute('d')
  const first = await drawn()
  await page.click('#again')
  assert.notEqual(await drawn(), first)
  await page.locator('#amount').fill('100')
  assert.equal(await t.text('#amount-value'), '100%')
  await t.shot('variants-wild')
  const before = await t.saved()
  await page.click('[data-child="1"]')
  assert.notDeepEqual(await t.saved(), before)
  await page.click('#undo')
  const { name, ...rest } = await t.saved()
  assert.equal(rest.weight, before.weight)
  // Surprises always give a valid design.
  for (let i = 0; i < 25; i++) await page.click('#shuffle')
  await t.shot('surprise')
})

ui('the search understands plain words', async (t) => {
  const { page } = t
  const find = async (words) => {
    await page.keyboard.press('/')
    await page.fill('#query', words)
    return page.locator('[aria-selected="true"] span').innerText()
  }
  for (const [words, label] of [
    ['bold', 'Weight'],
    ['narrow', 'Width'],
    ['italic', 'Slant'],
    ['slab', 'Slab'],
    ['open', 'Aperture'],
    ['typewriter', 'Monospace'],
    ['dark', 'Grade'],
    ['chamfer', 'Corner shape'],
    ['tracking', 'Spacing'],
  ]) {
    const list = await find(words).then(() => page.locator('[role="option"] span').allInnerTexts())
    assert(list.slice(0, 4).includes(label), words + ' finds ' + list.slice(0, 5))
    await page.keyboard.press('Escape')
  }
  assert.equal(await find('weight 700'), 'Set weight to 700')
  await page.keyboard.press('Enter')
  assert.equal((await t.saved()).weight, 700)
  await find('trap width')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(450)
  assert.equal(await page.evaluate(() => document.activeElement.id), 'trapWidth')
  assert.equal(await find('Q'), 'Open the letter Q')
  await t.shot('search')
  await page.keyboard.press('Enter')
  assert.equal(await page.getAttribute('[data-letter="Q"]', 'aria-pressed'), 'true')
  await page.locator('#canvas').press('/')
  await page.fill('#query', 'zzz')
  assert.match(await t.text('#results'), /Nothing by that name/)
})
for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [844, 390],
])
  ui(
    `a tab brings the first card of its group to the edge, ${width} × ${height}`,
    async (t) => {
      const { page } = t
      for (const group of ['shape', 'heights', 'curves', 'joins', 'skeleton']) {
        await page.click(`[data-group="${group}"]`)
        await t.frames(4)
        const off = await page.evaluate((group) => {
          const rail = document.querySelector('#axes'),
            edge = rail.getBoundingClientRect().left + parseFloat(getComputedStyle(rail).paddingLeft),
            first = { shape: 'weight', heights: 'xHeight', curves: 'squareness', joins: 'traps' }[group]
          const card = document.querySelector(first ? `.axis[data-key="${first}"]` : '#atlas')
          return card.getBoundingClientRect().left - edge
        }, group)
        assert(Math.abs(off) < 2, group + ' is off by ' + off)
      }
    },
    { viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000 },
  )
