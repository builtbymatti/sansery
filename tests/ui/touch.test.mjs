/** The static web build on a phone: design links, touch, and files that load on demand. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { ui } from './browser.mjs'
import { initial, skeletons } from '../../engine/design.js'
import { readDesign } from '../../engine/link.js'

ui(
  'touch editing on the static site',
  async (t) => {
    const { page, context } = t
    const requests = []
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.hostname !== 'studio.test') return route.abort()
      requests.push(url.pathname)
      return route.fulfill({ path: join('dist', url.pathname.slice(8)) })
    })
    const shared = { name: 'Mosaic', traps: 95, glyphs: { a: { weight: 60 } } }
    await page.goto(
      'https://studio.test/sansery/index.html#design=' + encodeURIComponent(JSON.stringify(shared)),
    )
    await page.waitForSelector('#sample')
    assert.equal(await t.text('#name'), 'Mosaic')
    assert.equal((await t.saved()).traps, 95)
    assert(!requests.some((r) => r.endsWith('.wasm')), 'the encoder waits for the export')
    const cdp = await context.newCDPSession(page)
    const swipe = async (x, y, dx, dy) => {
      for (let i = 0; i < 11; i++)
        await cdp.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: x + (i * dx) / 10, y: y + (i * dy) / 10 }],
        })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(450)
    }
    // On the map a finger moves the spot, a tap chooses a place, and a swipe goes on to the cards.
    const parts = async () => {
      const d = await t.saved()
      return Object.fromEntries(skeletons.map((k) => [k, d[k]]).filter(([, v]) => v))
    }
    assert.deepEqual(await parts(), {}, 'the link names no skeleton')
    const spot = await t.middle('#aim')
    await swipe(...spot, -70, 0)
    assert(((await parts()).square ?? 0) + ((await parts()).geometric ?? 0) > 50)
    const place = async (key) => {
      const b = await page.locator(`[data-place="${key}"] text`).boundingBox()
      return [b.x + b.width / 2, b.y - 8]
    }
    await page.touchscreen.tap(...(await place('gothic')))
    await t.frames()
    assert.deepEqual(await parts(), { gothic: 100 })
    const [ax, ay] = await place('deco')
    await swipe(ax + 200, ay, -190, 6)
    assert.deepEqual(await parts(), { gothic: 100 }, 'a swipe over the map only scrolls')
    assert((await page.locator('#axes').evaluate((n) => n.scrollLeft)) > 80)
    // Up and down edits, sideways scrolls.
    await page.tap('[data-group="shape"]')
    await page.waitForTimeout(400)
    const card = await page.locator('.window[data-key="weight"]').boundingBox(),
      from = await page.locator('#axes').evaluate((n) => n.scrollLeft)
    await swipe(card.x + 69, card.y + 60, 0, -52)
    const weight = await t.value('weight')
    assert(weight > initial.weight)
    await swipe(card.x + 140, card.y + 45, -130, 12)
    assert.equal(await t.value('weight'), weight)
    assert((await page.locator('#axes').evaluate((n) => n.scrollLeft)) > from + 80)
    // An iPhone zooms into fields with smaller type.
    await page.locator('#width-value').tap()
    const type = await page
      .locator('#width-value')
      .evaluate((n) => [n === document.activeElement, getComputedStyle(n).fontSize])
    assert.deepEqual(type, [true, '16px'])
    await page.keyboard.press('Escape')
    // Drag a point with a finger.
    await page.tap('[data-view="letter"]')
    await t.rest()
    const p = await page.locator('#canvas .knot').first().boundingBox()
    await swipe(p.x + 4, p.y + 4, 24, -18)
    assert.equal(Object.keys((await t.saved()).points).length, 1)
    // Two fingers come closer to the letter, and never move a point on the way.
    const before = await t.saved(),
      wide = () =>
        page.$$eval('#canvas .knot', (list) => {
          const at = list.map((n) => n.getBoundingClientRect().x)
          return Math.max(...at) - Math.min(...at)
        }),
      was = await wide()
    const stage = await page.locator('#canvas').boundingBox(),
      q = await page.locator('#canvas .knot').first().boundingBox(),
      [fx, fy] = [q.x + 4, q.y + 4],
      sx = fx < stage.x + stage.width / 2 ? 1 : -1
    const pinch = (type, ...touchPoints) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: touchPoints.map((p, id) => ({ ...p, id })),
      })
    await pinch('touchStart', { x: fx, y: fy })
    await pinch('touchMove', { x: fx + 6, y: fy + 6 })
    await pinch('touchStart', { x: fx + 6, y: fy + 6 }, { x: fx + sx * 60, y: fy + 30 })
    for (let i = 1; i < 9; i++)
      await pinch('touchMove', { x: fx + 6, y: fy + 6 }, { x: fx + sx * (60 + i * 10), y: fy + 30 })
    await pinch('touchEnd')
    await t.frames(4)
    assert((await wide()) > was * 1.4, 'two fingers make the letter larger')
    assert.deepEqual(await t.saved(), before)
    await page.tap('#refit')
    // Links hold the whole design, in one readable line.
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.tap('#hand')
    await page.tap('#hand-link')
    const link = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(link, /^https:\/\/studio\.test\/sansery\/index\.html#name=Mosaic&/)
    assert.deepEqual(readDesign(link), await t.saved())
    assert(!link.includes('kerning'), 'only changes are in the link')
    await page.tap('#export')
    const waiting = page.waitForEvent('download', { timeout: 30000 })
    await page.tap('#submit')
    assert.equal((await waiting).suggestedFilename(), 'Mosaic.zip')
    assert.equal(requests.filter((r) => r.endsWith('.wasm')).length, 1)
  },
  { url: null, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
)
