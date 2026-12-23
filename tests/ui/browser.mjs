/** Shared setup: opens the offline file in Chromium and collects every error. */
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
/** Pictures of every step, for looking at by eye. */
export const shots = join(tmpdir(), 'sansery-shots')
mkdirSync(shots, { recursive: true })
/** A test with its own browser that always closes. Letters jump instead of morphing, unless motion is on. */
export const ui = (name, fn, options = {}) =>
  test(name, { timeout: 90000 }, async () => {
    const t = await open(options)
    try {
      await fn(t)
      assert.deepEqual(t.errors, [])
    } finally {
      await t.browser.close()
    }
  })
async function open({ motion = false, url, ...options }) {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: motion ? 'no-preference' : 'reduce',
    ...options,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.stack))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)))
  if (url !== null) {
    await page.goto(url ?? pathToFileURL('dist/Sansery.html').href)
    await page.waitForSelector('#sample')
  }
  const tools = {
    browser,
    context,
    page,
    errors,
    click: (s, o) => page.locator(s).click(o),
    value: async (k) => {
      await tools.frames()
      return Number(await page.inputValue('#' + k))
    },
    text: async (s) => {
      await tools.frames()
      return page.textContent(s)
    },
    /** The saved document, as the next visit would find it. */
    saved: () => page.evaluate(() => JSON.parse(localStorage.getItem('sansery.project')).design),
    async number(key, v) {
      await page.locator(`#${key}-value`).fill(String(v))
      await page.locator(`#${key}-value`).press('Enter')
    },
    async drag(x, y, dx, dy, held) {
      await page.mouse.move(x, y)
      if (held) await page.keyboard.down(held)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 8 })
      await tools.frames()
      await page.mouse.up()
      if (held) await page.keyboard.up(held)
      await tools.frames()
    },
    middle: async (s) => {
      const b = await page.locator(s).boundingBox()
      return [b.x + b.width / 2, b.y + b.height / 2]
    },
    frames: (n = 3) =>
      page.evaluate(
        (n) =>
          new Promise((r) => {
            const step = () => (n-- ? requestAnimationFrame(step) : r())
            step()
          }),
        n,
      ),
    /** Wait until letters have finished moving and the font is installed. */
    rest: async () => {
      if (motion) await page.waitForTimeout(450)
      await tools.frames(3)
      await page.evaluate(() => document.fonts.ready)
      await tools.frames(2)
    },
    shot: async (name) => {
      await page.waitForTimeout(motion ? 500 : 220)
      await page.screenshot({ path: join(shots, name + '.png') })
    },
  }
  return tools
}
