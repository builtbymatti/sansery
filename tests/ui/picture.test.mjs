/** Save as picture: every way in, what the choices do, and what comes out. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { devices } from 'playwright'
import { ui } from './browser.mjs'
import { mark } from '../../engine/picture.js'

const size = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)]

ui(
  'a typeface as a picture',
  async (t) => {
    const { page } = t
    await page.keyboard.press('p')
    const shown = () => page.locator('#preview svg').getAttribute('viewBox')
    await page.waitForSelector('#preview svg')
    assert.equal(await shown(), '0 0 1600 900')
    assert((await page.innerHTML('#preview')).includes(mark), 'branded')
    // Nothing has changed yet, so there is nothing to compare.
    assert.equal(await page.locator('[data-layout="compare"]').count(), 0)
    const download = page.waitForEvent('download')
    await t.click('#dialog .primary')
    const file = await download
    assert.equal(file.suggestedFilename(), 'SignalSans-word.png')
    assert.deepEqual(size(await readFile(await file.path())), [2400, 1350])
    assert.equal(await page.locator('dialog[open]').count(), 0)

    await t.number('weight', 700)
    await t.click('#picture')
    await t.click('[data-layout="compare"]')
    await t.click('[data-shape="square"]')
    await t.frames()
    assert.equal(await shown(), '0 0 1200 1200')
    assert.equal(await page.getAttribute('[data-layout="compare"]', 'aria-pressed'), 'true')
    const before = await page.innerHTML('#preview')
    await t.click('#turn')
    await page.fill('#words', 'Harbor')
    await t.frames()
    assert.notEqual(await page.innerHTML('#preview'), before)
    await t.click('#pass-on')
    await page.waitForFunction(() => document.querySelector('#pass-on').textContent === 'Copied')
    const copied = await page.evaluate(async () => {
      const [item] = await navigator.clipboard.read()
      return Array.from(new Uint8Array(await (await item.getType('image/png')).arrayBuffer()))
    })
    assert.deepEqual(size(Buffer.from(copied)), [2160, 2160])
    await t.shot('picture')
    await page.keyboard.press('Escape')
    // The word on the canvas stays what it was.
    assert.equal(await t.text('#sample'), 'Signal')

    await t.click('#export')
    await t.click('#to-picture')
    await page.waitForSelector('#preview svg')
    await page.keyboard.press('Escape')
    await t.click('#project')
    await t.click('#save-picture')
    await page.waitForSelector('#preview svg')
  },
  { permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true },
)
const { defaultBrowserType, ...phone } = devices['iPhone 13']
ui(
  'a phone hands the picture to its share sheet',
  async (t) => {
    const { page } = t
    await page.evaluate(() => {
      navigator.canShare = () => true
      navigator.share = async (what) => (window.shared = what.files.map((f) => [f.name, f.type, f.size]))
    })
    await page.locator('#project').tap()
    await page.locator('#save-picture').tap()
    await page.waitForSelector('#preview svg')
    assert.equal(await t.text('#pass-on'), 'Share picture')
    await page.locator('#pass-on').tap()
    await page.waitForFunction(() => window.shared)
    const [[name, type, bytes]] = await page.evaluate(() => window.shared)
    assert.deepEqual([name, type], ['SignalSans-word.png', 'image/png'])
    assert(bytes > 10000)
    await t.shot('picture-phone')
    // Held sideways, the picture stays large and the button in sight.
    await page.setViewportSize({ width: 750, height: 342 })
    await t.frames()
    const box = (s) => page.locator(s).boundingBox()
    assert((await box('#preview')).width > 300)
    const { y, height } = await box('#dialog .primary')
    assert(y + height < 342)
  },
  phone,
)
