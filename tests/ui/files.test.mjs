import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'
import { shots, ui } from './browser.mjs'
import { initial, opening } from '../../engine/design.js'

const download = async (t, go) => {
  const waiting = t.page.waitForEvent('download', { timeout: 20000 })
  await go()
  const file = await waiting
  const path = shots + '/' + file.suggestedFilename()
  await file.saveAs(path)
  return { name: file.suggestedFilename(), data: await readFile(path) }
}
const loads = (page, bytes) =>
  page.evaluate(
    async (b) => {
      const face = await new FontFace('Proof', new Uint8Array(b)).load()
      document.fonts.add(face)
      return face.status
    },
    [...bytes],
  )

ui('every export format works and matches the canvas', async (t) => {
  const { page } = t
  await page.locator('#sample').fill('Handy')
  await t.number('traps', 90)
  await t.number('spacing', 24)
  const choose = async (format) => {
    await page.click('#export')
    await page.fill('#family', 'Final Test')
    await page.check(`input[value="${format}"]`)
  }
  await page.click('#export')
  await t.shot('export')
  await page.keyboard.press('Escape')
  await choose('kit')
  const kit = await download(t, () => page.click('#submit'))
  assert.equal(kit.name, 'FinalTest.zip')
  const files = unzipSync(kit.data)
  assert.deepEqual(Object.keys(files).sort(), [
    'FinalTest.json',
    'FinalTest.ttf',
    'FinalTest.woff2',
    'FinalTestVariable.ttf',
    'FinalTestVariable.woff2',
    'OFL.txt',
    'font.css',
    'specimen.html',
    'variable.css',
  ])
  assert.equal(JSON.parse(strFromU8(files['FinalTest.json'])).name, 'Final Test')
  assert.equal(await t.text('#name'), 'Final Test')
  for (const kind of ['woff2', 'ttf'])
    assert.equal(await loads(page, files['FinalTest.' + kind]), 'loaded')
  // The browser sets the exported font exactly like the canvas.
  const off = await page.evaluate(async () => {
    const live = getComputedStyle(document.querySelector('#sample')).getPropertyValue('--live')
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;left:0;top:0;width:max-content;font-size:200px;white-space:pre'
    document.body.append(probe)
    const out = {}
    for (const text of ['Signal', 'AVATAR', 'Hello world', '0123456789']) {
      probe.textContent = text
      probe.style.fontFamily = live
      const a = probe.getBoundingClientRect().width
      probe.style.fontFamily = 'Proof'
      out[text] = Math.abs(a - probe.getBoundingClientRect().width)
    }
    probe.remove()
    return out
  })
  assert(Math.max(...Object.values(off)) < 0.6, JSON.stringify(off))
  for (const [format, name] of [
    ['ttf', 'FinalTest.ttf'],
    ['woff2', 'FinalTest.woff2'],
    ['html', 'FinalTest.html'],
    ['svg', 'FinalTest.svg'],
  ]) {
    await choose(format)
    const file = await download(t, () => page.click('#submit'))
    assert.equal(file.name, name)
    assert(file.data.length > 800)
  }
  await writeFile(shots + '/specimen.html', files['specimen.html'])
  await page.goto(pathToFileURL(shots + '/specimen.html').href)
  await page.evaluate(() => document.fonts.ready)
  await t.shot('specimen')
})

ui('a family with italics', async (t) => {
  const { page } = t
  await page.click('#export')
  await page.check('input[value="family"]')
  for (const w of ['400', '700']) await page.uncheck(`.styles input[value="${w}"]`)
  await page.click('#submit')
  assert.match(await t.text('#error'), /at least one weight/)
  for (const w of ['300', '400', '700']) await page.check(`.styles input[value="${w}"]`)
  await page.check('#italics')
  await t.shot('export-family')
  const zip = await download(t, () => page.click('#submit'))
  const names = Object.keys(unzipSync(zip.data)).filter((n) => n.endsWith('.ttf'))
  assert.deepEqual(
    names.sort(),
    ['Bold', 'BoldItalic', 'Italic', 'Light', 'LightItalic', 'Regular'].map(
      (s) => `ttf/SignalSans-${s}.ttf`,
    ),
  )
})

ui('a variable font has every weight in one file', async (t) => {
  const { page } = t
  await page.click('#export')
  await page.check('input[value="variable"]')
  assert(await page.locator('#italics').isVisible())
  assert(!(await page.locator('#weights').isVisible()), 'there are no weights to choose')
  await page.check('#italics')
  await t.shot('export-variable')
  const zip = await download(t, () => page.click('#submit')),
    files = unzipSync(zip.data)
  assert.equal(zip.name, 'SignalSans-variable.zip')
  assert.deepEqual(Object.keys(files).sort(), [
    'OFL.txt',
    'SignalSans.json',
    'SignalSansVariable-Italic.ttf',
    'SignalSansVariable-Italic.woff2',
    'SignalSansVariable.ttf',
    'SignalSansVariable.woff2',
    'font.css',
    'specimen.html',
  ])
  // Every weight has its own width, and the one on the canvas is the same as there.
  const [own, live, ...rising] = await page.evaluate(
    async ([bytes, weight]) => {
      const face = new FontFace('Every', new Uint8Array(bytes), { weight: '200 900' })
      document.fonts.add(await face.load())
      const probe = document.createElement('div')
      probe.style.cssText = 'position:fixed;left:0;top:0;font-size:200px;white-space:pre'
      probe.textContent = 'Hamburg 0123'
      document.body.append(probe)
      const wide = (family, weight) => {
        probe.style.fontFamily = family
        probe.style.fontWeight = weight
        return probe.getBoundingClientRect().width
      }
      return [
        wide('Every', weight),
        wide(getComputedStyle(document.querySelector('#sample')).getPropertyValue('--live'), 400),
        ...[200, 350, 500, 650, 800, 900].map((w) => wide('Every', w)),
      ]
    },
    [[...files['SignalSansVariable.woff2']], opening.weight],
  )
  assert(Math.abs(own - live) < 2, own + ' ' + live)
  for (let i = 1; i < rising.length; i++) assert(rising[i] > rising[i - 1] + 4, String(rising))
  // The test page moves through the weights as well.
  await writeFile(shots + '/variable.html', files['specimen.html'])
  await page.goto(pathToFileURL(shots + '/variable.html').href)
  await page.evaluate(() => document.fonts.ready)
  const width = () =>
    page
      .locator('.all p')
      .last()
      .evaluate((n) => {
        const range = document.createRange()
        range.selectNodeContents(n)
        return range.getBoundingClientRect().width
      })
  const before = await width()
  await page.locator('#weight').fill('900')
  assert.equal(await page.textContent('output'), '900')
  assert((await width()) > before * 1.03)
  await t.shot('variable')
})

ui('designs can be renamed, saved, opened and edited as text', async (t) => {
  const { page } = t
  const menu = async (item) => {
    await page.click('#project')
    await page.click(item)
  }
  await menu('#rename')
  await page.fill('#entry', 'Mona Copy')
  await page.click('#submit')
  assert.match(await t.text('#error'), /Mona is reserved/)
  await page.fill('#entry', 'Aurora')
  await page.click('#submit')
  assert.equal(await t.text('#name'), 'Aurora')
  await t.number('weight', 723)
  const file = await download(t, () => menu('#save'))
  assert.equal(file.name, 'Aurora.json')
  assert.equal(JSON.parse(file.data).weight, 723)
  await menu('#new')
  await t.shot('new')
  await page.fill('#entry', 'Kestrel Slab')
  await page.selectOption('#from', 'Slab')
  await page.click('#submit')
  assert.equal(await t.text('#sample'), 'Kestrel')
  assert.equal((await t.saved()).serif, 62)
  await page.setInputFiles('#upload', {
    name: 'Aurora.json',
    mimeType: 'application/json',
    buffer: file.data,
  })
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Aurora')
  await page.setInputFiles('#upload', {
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{nope'),
  })
  await page.waitForFunction(() =>
    /not a Sansery design/.test(document.querySelector('#toast').textContent),
  )
  await menu('#recipe')
  await page.fill('#json', '{"weight":1}')
  await page.click('#submit')
  assert((await t.text('#error')).length > 0)
  await page.fill(
    '#json',
    JSON.stringify({ ...initial, name: 'Amber', traps: 100, glyphs: { a: { weight: 80 } } }),
  )
  await t.shot('as-text')
  await page.click('#submit')
  assert.equal(await t.text('#name'), 'Amber')
  await page.reload()
  await page.waitForSelector('#sample')
  assert.equal((await t.saved()).traps, 100)
  // Reset leads back to the design as it was opened, and undo returns.
  await t.number('weight', 300)
  await page.click('#reset')
  assert.equal((await t.saved()).weight, 723)
  await page.click('#undo')
  assert.equal((await t.saved()).weight, 300)
  await menu('#help')
  await t.shot('shortcuts')
  await page.keyboard.press('Escape')
  await menu('#about')
  await t.shot('about')
  await page.click('#dismiss')
})

ui('damaged storage does not block the start', async (t) => {
  const { page } = t
  await page.evaluate(() => {
    localStorage.setItem('sansery.project', '{"design":{"name":"x","weight":"heavy"}}')
    localStorage.setItem('sansery.presets', '[{"label":"!"}]')
    localStorage.setItem('sansery.order', '"weight"')
  })
  await page.reload()
  await page.waitForSelector('#sample')
  await t.rest()
  assert.equal(await t.value('weight'), initial.weight)
})
