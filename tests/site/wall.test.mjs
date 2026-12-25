import assert from 'node:assert/strict'
import { page, frames, sent, go } from './page.mjs'
import { controls } from '../../engine/design.js'
const keys = Object.keys(controls)

page('all 45 cells respond, and a click keeps the change', async (p) => {
  await go(p, '#controls', 40)
  const cells = p.locator('.cell')
  assert.equal(await cells.count(), 45)
  assert.equal(keys.length, 45)
  for (let i = 0; i < 45; i++) {
    const cell = cells.nth(i)
    await cell.scrollIntoViewIfNeeded()
    const b = await cell.boundingBox()
    const label = await cell.locator('span').textContent()
    await p.mouse.move(b.x + 16, b.y + 60)
    await p.waitForTimeout(110)
    const low = await cell.locator('b').textContent()
    await p.mouse.move(b.x + b.width - 16, b.y + 60, { steps: 2 })
    await p.waitForTimeout(160)
    assert.notEqual(await cell.locator('b').textContent(), low, label + ' does not move')
  }
  // Squareness, set to its right end.
  const at = keys.indexOf('squareness')
  await cells.nth(at).scrollIntoViewIfNeeded()
  const b = await cells.nth(at).boundingBox()
  await p.mouse.click(b.x + b.width - 6, b.y + 70)
  await frames(p)
  assert((await sent(p)).squareness > 80)
  assert.equal(await p.locator('.cell.kept').count(), 1)
})
page('the wall works with the keyboard', async (p) => {
  await go(p, '#controls')
  await p.locator('.cell input[aria-label^="Weight"]').focus()
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('ArrowRight')
  await frames(p)
  assert.equal((await sent(p)).width, 96)
})
page(
  'a finger slides a value and scrolls without changing one',
  async (p, { context }) => {
    await go(p, '#controls', 150)
    const cdp = await context.newCDPSession(p)
    const touch = async (from, to) => {
      const send = (type, at) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] })
      await send('touchStart', from)
      for (let i = 1; i <= 8; i++) {
        await send('touchMove', [
          from[0] + ((to[0] - from[0]) * i) / 8,
          from[1] + ((to[1] - from[1]) * i) / 8,
        ])
        await frames(p, 1)
      }
      await send('touchEnd')
      await frames(p)
    }
    const weight = p.locator('.cell').nth(keys.indexOf('weight')),
      b = await weight.boundingBox()
    const x = b.x + 20,
      y = b.y + 60,
      before = await sent(p)
    await touch([x, y + 200], [x + 3, y])
    assert.deepEqual(await sent(p), before)
    assert((await p.evaluate(() => scrollY)) > 0)
    await weight.scrollIntoViewIfNeeded()
    await frames(p, 4)
    const c = await weight.boundingBox()
    await touch([c.x + 60, c.y + 50], [c.x + 22, c.y + 52])
    assert((await sent(p)).weight < 400)
  },
  { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
)
page('the talk follows the scroll', async (p) => {
  await go(p, '#talk', 200)
  const seen = []
  for (let i = 0; i < 5; i++) {
    await p.locator('#turns li').nth(i).click()
    await p.waitForTimeout(1500)
    seen.push(await p.locator('#bench .now').getAttribute('d'))
    assert.equal(
      await p.locator('#turns li').nth(i).getAttribute('class'),
      'on',
      `turn ${i + 1} is not the active one`,
    )
  }
  assert.equal(new Set(seen.slice(0, 4)).size, 4)
  assert((await p.textContent('#readout')).includes('SpokeSans-BoldItalic'))
})
page('letters can be taken apart', async (p) => {
  await go(p, '#letter', 260)
  const seen = new Set()
  for (const b of await p.locator('.picks button').all()) {
    await b.click()
    await frames(p)
    seen.add(await p.locator('.sheet .solid').getAttribute('d'))
  }
  assert.equal(seen.size, 7)
  const b = await p.locator('.sheet').nth(1).boundingBox()
  await p.mouse.move(b.x + 40, b.y + b.height / 2)
  await p.waitForTimeout(200)
  assert.equal(await p.locator('.sheet.on').count(), 1)
})
