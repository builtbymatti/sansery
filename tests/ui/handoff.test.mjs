/** Between the agent and the editor: links in, messages out, and the way back to earlier work. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ui } from './browser.mjs'
import { serve } from '../../scripts/serve.mjs'
import { publicEditor, readDesign, toLine } from '../../engine/link.js'
import { initial, opening, parseDesign } from '../../engine/design.js'

const canal = parseDesign({
  ...initial,
  name: 'Canal Sans',
  weight: 700,
  traps: 70,
  features: ['ss05'],
  glyphs: { a: { weight: 30 } },
  points: { n: { 2: [4, -10] } },
  pairs: { 'A V': -20 },
})
const spoke = parseDesign({ ...initial, name: 'Spoke', corner: 60 })
/** The editor on a local server, as an agent would serve it. */
const local = (name, run, options = {}) =>
  ui(
    name,
    async (t) => {
      const site = await serve('dist')
      const address = site.url + 'Sansery.html'
      try {
        await t.context.grantPermissions(['clipboard-read', 'clipboard-write'])
        await t.page.goto(address)
        await t.page.waitForSelector('#sample')
        await run(t, address, () => t.page.evaluate(() => navigator.clipboard.readText()))
      } finally {
        site.close()
      }
    },
    { ...options, url: null },
  )
const named = (page, name) =>
  page.waitForFunction((name) => document.querySelector('#name').textContent === name, name)

local('a link opens the design, and the work before it stays within reach', async (t, address) => {
  const { page } = t
  await t.number('weight', 300)
  await page.evaluate((line) => (location.hash = line), toLine(canal))
  await named(page, 'Canal Sans')
  assert.deepEqual(await t.saved(), canal)
  assert.equal(page.url(), address, 'the address is clean again')
  await page.click('#toast button')
  await named(page, 'Signal Sans')
  assert.equal((await t.saved()).weight, 300)
  // Older links, and a damaged one.
  await page.goto(address + '#design=' + encodeURIComponent(JSON.stringify(spoke)))
  await page.reload()
  await named(page, 'Spoke')
  // A link without a readable design changes nothing and stays in the address.
  await page.evaluate(() => (location.hash = 'design=%7B%22na'))
  await page.waitForSelector('#dialog[open]')
  assert.match(await t.text('#dialog'), /cannot be read.*Spoke is still open/s)
  assert.match(page.url(), /#design=%7B%22na$/)
  await page.keyboard.press('Escape')
  assert.equal(await t.text('#name'), 'Spoke')
  // The menu keeps what was replaced.
  await page.click('#project')
  assert.match(await t.text('#recent'), /Signal Sans/)
  assert(await page.locator('#recent svg path').first().getAttribute('d'))
  await page.click('#recent button:has-text("Signal Sans")')
  await named(page, 'Signal Sans')
  assert.equal((await t.saved()).weight, 300)
  await page.click('#project')
  assert.match(await t.text('#recent'), /Spoke/)
  assert.doesNotMatch(await t.text('#recent'), /Signal Sans/)
})

local('a link or a message can be pasted anywhere', async (t) => {
  const { page } = t
  const paste = async (text) => {
    await page.evaluate((text) => navigator.clipboard.writeText(text), text)
    await page.keyboard.press('ControlOrMeta+v')
  }
  await paste(`Here is the next version: http://localhost:7267/#${toLine(canal)}.`)
  await named(page, 'Canal Sans')
  assert.deepEqual(await t.saved(), canal)
  await page.click('#edit-text')
  await paste('[Spoke](http://localhost:7267/#' + toLine(spoke) + ')')
  await named(page, 'Spoke')
  assert.equal(await t.text('#sample'), 'Signal', 'the word stays')
  await page.click('#edit-text')
  await paste('Bicycle')
  assert.equal(await t.text('#sample'), 'Bicycle')
  await page.keyboard.press('Escape')
  await page.click('#project')
  await page.click('#recipe')
  await page.fill(
    '#json',
    'npx -y sansery-mcp build "https://sansery.com/editor/#' + toLine(canal) + '"',
  )
  await page.click('#submit')
  await named(page, 'Canal Sans')
})

local('the agent gets a message, a link or the settings', async (t, address, pasted) => {
  const { page } = t
  await page.evaluate((line) => (location.hash = line), toLine(canal))
  await named(page, 'Canal Sans')
  const copy = async (what) => {
    await page.click('#hand')
    await page.click('#hand-' + what)
    await page.waitForFunction(() => /opied/.test(document.querySelector('#toast').textContent))
    return pasted()
  }
  const message = await copy('message')
  assert.deepEqual(readDesign(message), canal)
  // Nobody else could open the address of this computer.
  assert(message.includes('\n' + publicEditor + '#' + toLine(canal) + '\n'))
  assert.match(message, /export_typeface .* format "kit"/)
  assert.match(message, /npx -y sansery-mcp build "<link>"\n$/)
  assert.equal(await copy('link'), publicEditor + '#' + toLine(canal))
  assert.match(await t.text('#toast'), /for anyone/)
  const settings = JSON.parse(await copy('settings'))
  assert.equal(settings.weight, 700)
  assert(!('width' in settings))
  assert.deepEqual(readDesign(JSON.stringify(settings)), canal)
  // The export dialog hands over what was chosen there.
  await page.click('#export')
  await page.fill('#family', 'Canal Two')
  await page.check('input[value="family"]')
  await page.check('#italics')
  await page.click('#hand-over')
  const order = await pasted()
  assert.equal(readDesign(order).name, 'Canal Two')
  assert.match(order, /format "family", styles "400", "700" and italics/)
  assert.match(order, /--format family --weights 400,700 --italics\n$/)
  assert.equal(await t.text('#name'), 'Canal Two')
  assert(!(await page.locator('#dialog').isVisible()))
  await page.click('#export')
  await page.check('input[value="svg"]')
  // Letters it doesn't have are named, not drawn as placeholders.
  await page.fill('#vector-text', 'Привет')
  await page.click('#hand-over')
  assert.match(await page.textContent('#error'), /no П р и в е т in/)
  await page.fill('#vector-text', "Rock 'n' $(roll)")
  await page.click('#hand-over')
  assert(
    (await pasted()).endsWith(`--format svg --text 'Rock '\\''n'\\'' $(roll)'\n`),
    'quotes are safe in a shell',
  )
  // Without access to the clipboard the text is there to copy by hand.
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(Error('blocked'))
  })
  await page.click('#hand')
  await page.click('#hand-link')
  assert.match(await page.inputValue('#by-hand'), /#name=Canal\+Two&/)
})

local('a link from a newer version opens without the parts nobody here knows', async (t) => {
  const { page, context } = t
  await page.evaluate((line) => (location.hash = line), toLine(canal) + '&shape=4&width=999')
  await named(page, 'Canal Sans')
  assert.deepEqual(await t.saved(), { ...canal, width: 125 })
  assert.match(await t.text('#dialog'), /Canal Sans is open.*shape, Width/s)
  await t.shot('newer')
  // The public editor is always the newest one, and it gets the whole link.
  await context.route('https://www.sansery.com/**', (route) => route.fulfill({ body: 'the new one' }))
  const next = context.waitForEvent('page')
  await page.click('#submit')
  const tab = await next
  await tab.waitForLoadState()
  assert.equal(tab.url(), publicEditor + '#' + toLine(canal) + '&shape=4&width=999')
})

local('an editor somebody hosts keeps its own address', async (t) => {
  const { page, context } = t
  const body = await readFile('dist/Sansery.html', 'utf8')
  await context.route('https://type.example/**', (route) =>
    route.fulfill({ body, contentType: 'text/html' }),
  )
  await page.goto('https://type.example/fonts/?from=mail#' + toLine(canal))
  await named(page, 'Canal Sans')
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => (window.copied = text)
  })
  await page.click('#hand')
  await page.click('#hand-link')
  assert.equal(await page.evaluate('copied'), 'https://type.example/fonts/#' + toLine(canal))
})

local('work in another tab, earlier versions and presets stay within reach', async (t, address) => {
  const { page, context } = t
  const go = async (tab, design) => {
    await tab.evaluate((line) => (location.hash = line), toLine(design))
    await named(tab, design.name)
  }
  await go(page, canal)
  const other = await context.newPage()
  await other.goto(address + '#' + toLine(spoke))
  await named(other, 'Spoke')
  // Both tabs save in one place. The one that saves last does not wipe out the other.
  await t.number('weight', 710)
  await page.click('#project')
  assert.match(await t.text('#recent'), /Spoke/)
  await page.keyboard.press('Escape')
  for (const weight of [500, 600, 650, 660]) await go(page, { ...canal, weight })
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('sansery.recent')))
  assert.deepEqual(
    kept.map((r) => r.design.name + ' ' + r.design.weight),
    ['Canal Sans 650', 'Canal Sans 600', 'Canal Sans 500', 'Spoke 535'],
  )
  // Presets from both tabs, and a damaged one between them.
  const preset = async (tab, name) => {
    await tab.click('[data-rail="shelf"]')
    await tab.click('#save-preset')
    await tab.fill('#entry', name)
    await tab.click('#submit')
  }
  await preset(page, 'One')
  await preset(other, 'Two')
  await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('sansery.presets'))
    list.splice(1, 0, null)
    localStorage.setItem('sansery.presets', JSON.stringify(list))
  })
  await page.reload()
  await page.click('[data-rail="shelf"]')
  const shelf = await page.locator('#shelf .preset').allTextContents()
  assert.deepEqual(shelf.slice(-2), ['One', 'Two'])
})

ui('changed values are listed and go back with one click', async (t) => {
  const { page } = t
  assert(!(await page.locator('#changed').isVisible()))
  await t.number('weight', 700)
  await page.click('[data-group="joins"]')
  await t.number('corner', 40)
  assert.match(await t.text('#changed'), /2\s*changed/)
  await page.click('#changed')
  const cards = () =>
    page.locator('.axis:not([hidden])').evaluateAll((list) => list.map((n) => n.dataset.key))
  assert.deepEqual(await cards(), ['weight', 'corner'])
  await page.click('[data-key="weight"] .back')
  assert.equal(await t.value('weight'), opening.weight)
  assert.equal(await page.evaluate(() => document.activeElement.id), 'weight')
  assert(!(await page.locator('[data-key="weight"] .back').isVisible()))
  assert.deepEqual(await cards(), ['weight', 'corner'], 'cards stay under the hand')
  // A preset brings its own changes into the list.
  await page.click('[data-rail="shelf"]')
  await page.click('.preset:has-text("Slab")')
  await page.click('#changed')
  assert((await cards()).includes('serif'))
  // Choosing a group or searching shows everything again.
  await page.click('[data-group="curves"]')
  assert.equal((await cards()).length, 33)
  await page.click('#changed')
  await page.keyboard.press('/')
  await page.fill('#query', 'grade')
  await page.keyboard.press('Enter')
  assert.equal((await cards()).length, 33)
  assert.equal(await page.evaluate(() => document.activeElement.id), 'grade')
  // For one letter the list holds what differs from the others.
  await page.click('[data-view="letter"]')
  await page.locator('#changed').waitFor({ state: 'hidden' })
  await t.number('left', 30)
  assert.match(await t.text('#changed'), /1\s*changed/)
  await page.click('[data-key="left"] .back')
  assert.deepEqual((await t.saved()).glyphs, {})
})

ui('menus have icons, keys and names that come quickly', async (t) => {
  const { page } = t
  await page.click('#project')
  for (const b of await page.locator('#project-menu button').all())
    assert(await b.locator('svg').isVisible(), await b.innerText())
  // Escape leads back to where the menu was opened.
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'new')
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'project')
  assert(!(await page.locator('#project-menu').isVisible()))
  const tip = page.locator('#tip')
  await page.hover('#metrics')
  await tip.waitFor({ state: 'visible' })
  assert.match(await tip.innerText(), /^Height lines\s*G$/)
  await page.hover('#outline')
  assert(await tip.isVisible(), 'the next one needs no waiting')
  await page.mouse.move(700, 400)
  assert(!(await tip.isVisible()))
  assert.equal(await page.getAttribute('#outline', 'title'), 'Outlines (O)', 'the title comes back')
  await page.click('.axis:not([hidden]) .grip')
  await page.waitForTimeout(500)
  assert(!(await tip.isVisible()), 'no name covers an open menu')
  for (const b of await page.locator('#card-menu button').all())
    assert(await b.locator('svg').isVisible())
  await page.keyboard.press('Escape')
  // From two letters in the word to one of them.
  await page.click('#sample')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  assert.equal(await t.text('#kern-pair'), 'Si')
  await page.click('#kern-right')
  assert.equal(await t.text('#strip [aria-pressed="true"]'), 'i')
})
