/** With motion on: designs morph, land exactly, can be interrupted, and views stay readable. */
import assert from 'node:assert/strict'
import { shots, ui } from './browser.mjs'
import { designs, initial } from '../../engine/design.js'

ui(
  'letters morph between designs',
  async (t) => {
    const { page } = t
    await page.click('[data-rail="shelf"]')
    await page.waitForTimeout(300)
    const watch = page.evaluate(async () => {
      const seen = []
      const end = performance.now() + 1100
      while (performance.now() < end) {
        const text = document.createRange()
        text.selectNodeContents(document.querySelector('#sample'))
        seen.push(Math.round(text.getBoundingClientRect().width))
        await new Promise(requestAnimationFrame)
      }
      return seen
    })
    const compact = designs.findIndex((d) => d.label === 'Compact')
    await page.click(`.preset[data-index="${compact}"]`)
    await page.waitForTimeout(120)
    await page.screenshot({ path: shots + '/morph.png' })
    const widths = await watch
    const steps = widths.filter((w, i) => w !== widths[i - 1])
    assert(steps.length > 6, 'passes through in-between widths: ' + steps)
    assert(steps.at(-1) < steps[0] * 0.85, 'ends narrow: ' + steps)
    const back = steps.filter((w, i) => i && w > steps[i - 1] + 2)
    assert.equal(back.length, 0, 'without going back: ' + steps)
    assert.equal((await t.saved()).weight, designs[compact].values.weight)
    // Change your mind halfway: the last choice wins.
    await page.click('.preset[data-index="1"]')
    await page.waitForTimeout(90)
    await page.click('.preset[data-index="0"]')
    await page.waitForTimeout(900)
    const first = designs[0].values.weight ?? initial.weight
    assert.equal((await t.saved()).weight, first)
    await page.click('[data-group="shape"]')
    await page.waitForTimeout(450)
    assert.equal(await t.value('weight'), first)
    // A dialog without a field gives focus to its title.
    await page.keyboard.press('Escape')
    await page.keyboard.press('?')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'modal-title')
    assert.equal(await page.locator('#dialog').evaluate((n) => getComputedStyle(n).opacity), '1')
  },
  { motion: true },
)
