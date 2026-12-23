import assert from 'node:assert/strict'
import { page, frames, sent, middle } from './page.mjs'
const value = (p, key) => p.locator(`#pull-${key} button`).getAttribute('aria-valuenow').then(Number)

page('shuffle draws another typeface and ends the opening sequence', async (p) => {
  const before = await sent(p)
  await p.click('#shuffle')
  await p.waitForTimeout(900)
  const after = await sent(p)
  assert.notDeepEqual(after, before)
  await p.waitForTimeout(5600)
  assert.deepEqual(await sent(p), after)
})
page('the headline changes by itself until someone touches it', async (p) => {
  const before = await p.locator('#ink').getAttribute('d')
  await p.waitForTimeout(5400)
  assert.notEqual(await p.locator('#ink').getAttribute('d'), before)
})
page(
  'with reduced motion nothing moves by itself',
  async (p) => {
    const before = await p.locator('#ink').getAttribute('d')
    await p.waitForTimeout(5000)
    assert.equal(await p.locator('#ink').getAttribute('d'), before)
  },
  { motion: false },
)
page(
  'points can be pulled with a finger',
  async (p, { context }) => {
    const before = await value(p, 'weight')
    const [x, y] = await middle(p, '#pull-weight button')
    const cdp = await context.newCDPSession(p)
    const touch = (type, dx) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y }],
      })
    await touch('touchStart', 0)
    for (const dx of [4, 10, 16]) {
      await touch('touchMove', dx)
      await frames(p, 1)
    }
    await touch('touchEnd')
    await frames(p)
    assert((await value(p, 'weight')) > before)
    assert.equal(await p.evaluate(() => scrollY), 0)
  },
  { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
)

for (const theme of ['light', 'dark'])
  page(
    `with reduced motion every section keeps its paper in the ${theme} theme`,
    async (p) => {
      const at = async (selector) => {
        await p.evaluate(
          (s) => document.querySelector(s).scrollIntoView({ behavior: 'instant' }),
          selector,
        )
        await p.waitForTimeout(400)
        const png = (await p.screenshot({ clip: { x: 4, y: 560, width: 30, height: 200 } })).toString(
          'base64',
        )
        return p.evaluate(async (png) => {
          const i = new Image()
          i.src = 'data:image/png;base64,' + png
          await i.decode()
          const c = document.createElement('canvas')
          const g = c.getContext('2d')
          g.drawImage(i, 0, 0, 1, 1)
          return g.getImageData(0, 0, 1, 1).data[1]
        }, png)
      }
      for (const s of ['#top', '#agents', '#talk', '#letter', '#end']) {
        const tone = await at(s)
        assert(
          theme === 'light' ? tone > 150 : tone < 110 && tone > 5,
          `${s} has a background of ${tone}`,
        )
      }
    },
    { motion: false, init: `localStorage.setItem('sansery.theme', '${theme}')` },
  )

page(
  'crosshairs go to the line next to the pointer, and only the lines learn where it is',
  async (p) => {
    const lines = await p.$$eval('.rails i', (list) => list.map((n) => n.getBoundingClientRect().x))
    for (const [i, x] of lines.entries()) {
      await p.mouse.move(x + (i === lines.length - 1 ? -20 : 20), 300)
      await p.waitForTimeout(180)
      const cross = await p.$eval('.plate .rule b', (n) => n.getBoundingClientRect().x + 13)
      assert.ok(Math.abs(cross - x) <= 1, `crosshair at ${cross}, line at ${x}`)
    }
    assert.equal(await p.evaluate(() => document.documentElement.style.cssText.includes('--px')), false)
    assert.match(await p.$eval('.plate .rule', (n) => n.style.cssText), /--px: ?\d/)
  },
)
