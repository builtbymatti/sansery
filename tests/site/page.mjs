/** Opens the built website from www/ in Chromium and collects every error. */
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import test from 'node:test'
import { brief, readDesign } from '../../engine/link.js'
import { serve } from '../../scripts/serve.mjs'
export const page = (name, fn, options = {}) =>
  test(name, { timeout: 60000 }, async () => {
    const site = await serve('www')
    const browser = await chromium.launch({
      args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [],
    })
    const { motion = true, script = true, ready = true, init, ...rest } = options
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: motion ? 'no-preference' : 'reduce',
      javaScriptEnabled: script,
      permissions: ['clipboard-read', 'clipboard-write'],
      ...rest,
    })
    const p = await context.newPage()
    p.setDefaultTimeout(6000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.stack))
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)))
    if (init) await p.addInitScript(init)
    try {
      await p.goto(site.url)
      if (ready) await p.waitForSelector('.stage.live')
      await fn(p, { site, context, browser, errors })
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
      site.close()
    }
  })
export const frames = (p, n = 3) =>
  p.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame)
  }, n)
/** The typeface as it goes out in the link of the last prompt. */
export const sent = async (p) => brief(readDesign(await p.textContent('#own code')))
export const pasted = (p) => p.evaluate(() => navigator.clipboard.readText())
/** Middle of an element on screen. */
export async function middle(p, selector) {
  const b = await p.locator(selector).boundingBox()
  return [b.x + b.width / 2, b.y + b.height / 2]
}
/** Scroll without the smooth ride. */
export async function go(p, selector, more = 0) {
  await p.evaluate(
    ([s, more]) => {
      document.documentElement.style.scrollBehavior = 'auto'
      scrollTo(0, document.querySelector(s).getBoundingClientRect().top + scrollY - 64 + more)
    },
    [selector, more],
  )
  await p.waitForTimeout(250)
}
