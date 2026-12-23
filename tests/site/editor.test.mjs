import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { page, sent, go } from './page.mjs'

page('the editor starts in place with the typeface from the page', async (p) => {
  await p.locator('#pull-weight button').focus()
  for (let i = 0; i < 4; i++) await p.keyboard.press('Shift+ArrowLeft')
  const { weight } = await sent(p)
  await go(p, '#desk', 100)
  await p.click('#wake')
  await p.waitForSelector('.window.awake')
  const inside = p.frameLocator('#window iframe')
  await inside.locator('#sample').waitFor()
  // The letters travel to the opened design first.
  await p.waitForTimeout(900)
  assert.equal(Number(await inside.locator('#weight').inputValue()), weight)
  assert.equal(await p.textContent('#wake-text span'), 'It’s running. Go ahead')
})
page('the full editor opens with the typeface from the page', async (p) => {
  await p.locator('#pull-weight button').focus()
  await p.keyboard.press('Shift+ArrowLeft')
  const { weight } = await sent(p)
  await go(p, '#desk', 700)
  await p.click('.under a')
  await p.waitForSelector('#sample')
  await p.waitForTimeout(900)
  assert.equal(Number(await p.inputValue('#weight')), weight)
})
page('the font can be named and downloaded', async (p) => {
  await go(p, '#yours', 300)
  await p.fill('#name', 'Mona Two')
  await p.click('#take')
  assert(!(await p.locator('#name').evaluate((n) => n.checkValidity())))
  await p.fill('#name', 'Hafen')
  assert.equal((await sent(p)).name, 'Hafen')
  const wait = p.waitForEvent('download', { timeout: 20000 })
  await p.click('#take')
  const file = await wait
  assert.equal(file.suggestedFilename(), 'Hafen.zip')
  const zip = unzipSync(await readFile(await file.path()))
  assert(
    Object.keys(zip).some((n) => n.endsWith('.ttf')) &&
      Object.keys(zip).some((n) => n.endsWith('.woff2')),
  )
  await p.waitForFunction(
    () => document.querySelector('#take span').textContent === 'Saved to your downloads',
  )
  // The name stays when the letters change.
  await go(p, '#top')
  await p.click('#shuffle')
  await p.waitForTimeout(900)
  assert.equal((await sent(p)).name, 'Hafen')
})
