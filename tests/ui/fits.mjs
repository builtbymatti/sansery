/** Looks for overflow, cut text and controls outside of the window at one size. */
import assert from 'node:assert/strict'
import { shots, ui } from './browser.mjs'

const inspect = () => {
  const faults = []
  const say = (n) =>
    (n.id ? '#' + n.id : n.className || n.tagName) +
    ' ' +
    JSON.stringify((n.innerText || n.getAttribute('aria-label') || '').slice(0, 24))
  if (document.documentElement.scrollWidth > innerWidth) faults.push('page is wider than the window')
  for (const n of document.querySelectorAll(
    'button, label, h2, h3, .explain, select, input, kbd, summary, .note, output, small',
  )) {
    if (!n.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    const r = n.getBoundingClientRect()
    if (!r.width || n.closest('.cut, svg')) continue
    // Text wider than its own box. Only the name of the typeface may end in dots.
    if (n.matches('button:not(#project), label, .explain, kbd, output') && n.innerText.trim()) {
      const range = document.createRange()
      range.selectNodeContents(n)
      const text = range.getBoundingClientRect()
      if (text.width && (text.left < r.left - 1 || text.right > r.right + 1))
        faults.push('cut text: ' + say(n))
    }
    const scroller = n.closest('.rail, .tools, #letters, #glyphs, #text, #results, dialog, .menu')
    if (
      !scroller &&
      (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5)
    )
      faults.push('outside: ' + say(n))
  }
  // The current view and the shelf must not cover each other.
  const box = (s) => document.querySelector(s)?.getBoundingClientRect()
  const stage = [...document.querySelectorAll('.stage')]
    .map((n) => n.getBoundingClientRect())
    .find((r) => r.width)
  if (stage && stage.height < 90) faults.push('canvas is only ' + stage.height + ' high')
  const header = [...document.querySelectorAll('header .identity, header nav, header .actions')].map(
    (n) => n.getBoundingClientRect(),
  )
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++) {
      const [a, b] = [header[i], header[j]]
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)
        faults.push('header parts overlap')
    }
  const rail = box('#axes')
  if (rail?.width) {
    const style = getComputedStyle(document.querySelector('#axes')),
      edge = rail.right - parseFloat(style.paddingRight)
    const cut = [...document.querySelectorAll('.axis:not([hidden])')]
      .map((n) => n.getBoundingClientRect())
      .find((r) => r.left < edge - 1 && r.right > edge + 1)
    if (cut && innerWidth > 350) faults.push('a card is cut by the edge')
  }
  return faults
}
export const fits = (sizes) => {
  for (const [width, height, touch] of sizes)
    ui(
      `${width} × ${height}`,
      async (t) => {
        const { page } = t,
          faults = new Map()
        const look = async (name, shot) => {
          await t.frames(4)
          for (const f of await page.evaluate(inspect)) !faults.has(f) && faults.set(f, name)
          if (shot) await page.screenshot({ path: `${shots}/${width}-${name}.png` })
        }
        await page.waitForTimeout(150)
        await look('word', true)
        // The longest name a typeface can have gives way to the buttons.
        await page.evaluate(() => (location.hash = 'name=' + 'Long+name+'.repeat(4).slice(0, -1)))
        await page.waitForFunction(() => /^Long/.test(document.querySelector('#name').textContent))
        await look('long name', true)
        for (const rail of ['options', 'shelf', 'variants']) {
          await page.click(`[data-rail="${rail}"]`)
          await look(rail, true)
        }
        // Every card has room for its name, locked or not.
        await page.evaluate(() => {
          const box = document.querySelector('#axes')
          for (const n of box.querySelectorAll('.axis:not([hidden]) .hold')) n.click()
        })
        await page.click('[data-group="ends"]')
        await look('locked')
        await page.evaluate(() => {
          for (const n of document.querySelectorAll('#axes .axis:not([hidden]) .hold')) n.click()
        })
        await look('ends')
        await page.click('[data-view="letter"]')
        await page.fill('#any', 'R')
        await t.rest()
        await page.click('[data-group="shape"]')
        await t.number('weight', 640)
        await page.click('#canvas', { position: { x: 4, y: 4 } })
        await look('letter', true)
        await page.click('#changed')
        await look('changed')
        await page.click('#changed')
        await page.click('#clear-letter')
        await page.click('[data-view="glyphs"]')
        await look('glyphs', true)
        await page.click('[data-view="text"]')
        await look('text', true)
        await page.click('[data-proof="sizes"]')
        await look('sizes')
        await page.click('[data-view="editor"]')
        await page.click('#project')
        await look('menu')
        await page.keyboard.press('Escape')
        await page.click('#size')
        await look('size menu', true)
        await page.keyboard.press('Escape')
        await page.click('[data-group="shape"]')
        await page.click('.axis:not([hidden]) .grip')
        await look('card menu')
        await page.keyboard.press('Escape')
        await page.click('#export')
        await page.check('input[value="family"]')
        await look('export', true)
        const reach = await page.evaluate(() => {
          const d = document.querySelector('#dialog')
          d.scrollTop = d.scrollHeight
          return document.querySelector('#submit').getBoundingClientRect().bottom <= innerHeight
        })
        assert(reach, 'the download button can be reached')
        await page.keyboard.press('Escape')
        await page.click('#find')
        await look('search')
        assert.equal([...faults].map(([f, where]) => f + ' in ' + where).join('\n'), '')
      },
      { viewport: { width, height }, hasTouch: Boolean(touch), isMobile: Boolean(touch) },
    )
}
