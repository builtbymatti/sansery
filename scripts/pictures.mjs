/**
 * Takes the pictures of the front page and the README from the built editor and website, and sets
 * the names of all presets in their own typeface. `npm run pictures` builds first.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { serve } from './serve.mjs'
import { engine } from '../engine/node.js'
import { linePath } from '../engine/text.js'
import { designs, initial, opening, parseDesign } from '../engine/design.js'
import { toLine } from '../engine/link.js'
import { headline } from '../site/fonts.js'

mkdirSync('docs', { recursive: true })
const browser = await chromium.launch({
  args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [],
})
const lab = await browser.newPage()
/** Chromium writes WebP too, so no image library is needed. */
async function webp(file, png, quality = 0.9) {
  const url = await lab.evaluate(
    async ([data, quality]) => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
      const canvas = new OffscreenCanvas(image.width, image.height)
      canvas.getContext('2d').drawImage(image, 0, 0)
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality })
      return new Promise((done) => {
        const reader = new FileReader()
        reader.onload = () => done(reader.result)
        reader.readAsDataURL(blob)
      })
    },
    [png.toString('base64'), quality],
  )
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
  console.log(file)
}
/** What the headline of the website is set in, and what the editor starts with. */
const front = { ...initial, ...headline, name: 'My Sans' },
  first = { ...opening, name: 'My Sans' }
async function editor(design, width, height, theme, act = () => {}, clip) {
  const touch = width < 900
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: touch,
    isMobile: touch,
  })
  await page.addInitScript((theme) => {
    localStorage.setItem('sansery.theme', theme)
    localStorage.setItem('sansery.project', JSON.stringify({ sample: 'Sansery' }))
  }, theme)
  await page.goto(pathToFileURL('dist/Sansery.html').href + '#' + toLine(parseDesign(design)))
  await page.waitForSelector('#sample')
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'My Sans')
  await page.addStyleTag({ content: '#toast{display:none!important}' })
  await act(page)
  await page.waitForTimeout(500)
  const png = await page.screenshot({ clip })
  await page.close()
  return png
}
/** The first screen of the website without its bar and its buttons. */
async function hero(site, theme) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 640 },
    deviceScaleFactor: 2,
    colorScheme: theme,
    reducedMotion: 'reduce',
  })
  await page.addInitScript((theme) => localStorage.setItem('sansery.theme', theme), theme)
  await page.goto(site.url)
  await page.addStyleTag({
    content:
      '.plate,.bar nav,.tools,.rule{display:none!important}.hero{min-height:0!important;height:640px!important}.line{display:none}',
  })
  await page.waitForSelector('.stage.live')
  await page.waitForTimeout(1500)
  const png = await page.screenshot()
  await page.close()
  return png
}
/** Every preset sets its own name. It brings its own paper, because npm is white for everyone. */
async function presets() {
  const studio = await engine(),
    list = [{ label: 'Signal', values: opening }, ...designs],
    columns = 3,
    [wide, high] = [400, 128]
  const names = list.map(({ label, values }, i) => {
    const d = parseDesign({ ...initial, ...values, name: label })
    const x = (i % columns) * wide + 56,
      y = Math.floor(i / columns) * high + 122
    const { width } = linePath(studio, d, label)
    return `<path d="${linePath(studio, d, label, x, y, Math.min(0.076, (wide - 40) / width)).d}"/>`
  })
  const size = [columns * wide + 72, Math.ceil(list.length / columns) * high + 64]
  writeFileSync(
    'docs/presets.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.join(' ')}" role="img"><title>${list.map((p) => p.label).join(', ')}</title><style>rect{fill:#f7f7f6}path{fill:#101010}@media(prefers-color-scheme:dark){rect{fill:#101010}path{fill:#f4f4f2}}</style><rect width="100%" height="100%"/>${names.join('')}</svg>\n`,
  )
  console.log('docs/presets.svg')
}

const site = await serve('www')
const menu = (page) => page.click('#hand')
await Promise.all([
  editor(front, 1440, 900, 'dark').then((png) => webp('site/editor.webp', png)),
  editor(front, 780, 900, 'dark').then((png) => webp('site/editor-tablet.webp', png)),
  editor(front, 390, 720, 'dark').then((png) => webp('site/editor-phone.webp', png)),
  ...['dark', 'light'].flatMap((theme) => [
    editor(first, 1440, 900, theme).then((png) => webp(`docs/editor-${theme}.webp`, png)),
    editor(first, 1180, 503, theme, menu, { x: 0, y: 0, width: 1180, height: 290 }).then((png) =>
      webp(`docs/copy-${theme}.webp`, png),
    ),
    hero(site, theme).then((png) => webp(`docs/hero-${theme}.webp`, png)),
  ]),
  presets(),
])
site.close()
await browser.close()
