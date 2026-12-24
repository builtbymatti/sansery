import assert from 'node:assert/strict'
import { ui } from './browser.mjs'

ui('canvas tools', async (t) => {
  const { page } = t
  // Height lines are handles.
  for (const [line, key, sign] of [
    ['.cap', 'capHeight', 1],
    ['.x-height', 'xHeight', 1],
    ['.desc', 'descender', -1],
  ]) {
    const [x, y] = await t.middle(line + ' span')
    await t.drag(x, y, 0, -14 * sign)
    const v = await t.value(key)
    assert(v > 20 && v < 60, key + ' ' + v)
    // The line sits on the letter, so it follows the pointer.
    const [, moved] = await t.middle(line + ' span')
    assert(Math.abs(moved - (y - 14 * sign)) < 3, line)
  }
  await page.click('#undo')
  await page.click('#undo')
  await page.click('#undo')
  assert.equal(await t.value('capHeight'), 0)
  // Preview size, alignment, outlines, guides.
  await page.click('#size')
  await page.click('[data-size="96"]')
  assert.equal(await t.text('#size-label'), '96 px')
  await page.click('#align-left')
  const left = await page.locator('#sample').evaluate((n) => getComputedStyle(n).textAlign)
  assert.equal(left, 'left')
  await page.click('#align-center')
  await page.click('#size')
  await page.click('[data-size="0"]')
  await page.click('#outline')
  assert(await page.locator('#sample.show-outline').count())
  await page.click('#outline')
  await page.click('#metrics')
  assert(await page.locator('#rulers').isHidden())
  await page.click('#metrics')
  // Compare shows the start only while it is held.
  await t.number('weight', 880)
  await t.rest()
  const [cx, cy] = await t.middle('#compare')
  // Leaves out the toolbar, whose buttons light up.
  const word = async () => {
    const b = await page.locator('#paper').boundingBox()
    return page.screenshot({ clip: { ...b, y: b.y + 60, height: b.height - 60 } })
  }
  const bold = await word()
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await t.rest()
  const start = await word()
  assert(!bold.equals(start))
  await page.mouse.up()
  await t.rest()
  assert((await word()).equals(bold))
  await page.locator('#editor .bar').click({ position: { x: 500, y: 10 } })
  await page.keyboard.down('\\')
  await t.rest()
  assert((await word()).equals(start))
  await page.keyboard.up('\\')
  // Full screen and back.
  await page.click('#expand')
  assert(await page.locator('#dock').isHidden())
  await t.shot('focus')
  await page.keyboard.press('Escape')
  assert(await page.locator('#dock').isVisible())
  // Words.
  await page.click('#next')
  assert.equal(await t.text('#sample'), 'Hamburg')
  await page.click('#prev')
  await page.click('#prev')
  assert.equal(await t.text('#sample'), '2,467.95')
  // Letters it doesn't have would show another font, so it says so.
  for (const [word, label] of [
    ['Привет', 'Not in this typeface: П р и …'],
    ['Zürich я', 'Not in this typeface: я'],
    ['Zürich', 'Your text'],
  ]) {
    await page.fill('#sample', word)
    assert.equal(await t.text('#counter'), label)
  }
})

ui('kerning by hand', async (t) => {
  const { page } = t
  await page.fill('#sample', 'AVTo')
  await page.press('#sample', process.platform === 'darwin' ? 'Meta+ArrowLeft' : 'Home')
  await page.press('#sample', 'ArrowRight')
  await page.waitForSelector('#kern:not([hidden])')
  assert.equal(await t.text('#kern-pair'), 'AV')
  const width = () =>
    page.evaluate(() => {
      const r = document.createRange()
      r.selectNodeContents(document.querySelector('#sample'))
      return (
        r.getBoundingClientRect().width /
        parseFloat(getComputedStyle(document.querySelector('#sample')).fontSize)
      )
    })
  const before = await width()
  for (let i = 0; i < 4; i++) await page.press('#sample', 'Alt+ArrowRight')
  await page.click('#kern-more')
  assert.equal(await t.text('#kern-value'), '+25')
  await page.waitForTimeout(560)
  const wider = (await width()) - before
  assert(Math.abs(wider - 0.025) < 0.004, 'text grew by ' + wider + ' em')
  assert.deepEqual((await t.saved()).pairs, { 'A V': 25 })
  await t.shot('kerning')
  await page.press('#sample', 'Escape')
  await page.waitForSelector('#pager:not([hidden])')
  await page.click('#undo')
  assert.deepEqual((await t.saved()).pairs, {})
})

ui('long and wide words are never cut', async (t) => {
  const { page } = t
  for (const look of [
    {},
    { weight: 900, width: 125, slant: 18, spacing: 200 },
    { slant: -12, serif: 100, contrast: -100 },
  ]) {
    for (const [k, v] of Object.entries(look)) await t.number(k, v)
    for (const word of ['W', 'fjord', 'WWWWWW', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'Straße', 'Jj', 'ff']) {
      await page.fill('#sample', word)
      await t.rest()
      const edge = await page.evaluate(() => {
        const c = document.querySelector('#crop')
        return c.scrollWidth - c.clientWidth
      })
      assert(edge <= 1, word + ' overflows by ' + edge)
      // Nothing may touch the sides of the canvas.
      const inked = await page.evaluate(async () =>
        document.querySelector('#crop').getBoundingClientRect().toJSON(),
      )
      const png = await page.screenshot({
        clip: { x: inked.x, y: inked.y + inked.height * 0.12, width: 2, height: inked.height * 0.5 },
      })
      assert(png.length < 260, word + ' touches the left side')
    }
  }
})
ui('a long word is back in full view after typing past the edge', async (t) => {
  const { page } = t
  await page.click('#sample')
  await page.keyboard.press('End')
  await page.keyboard.type(' and then a much longer line of words')
  await page.locator('#crop').evaluate((n) => (n.scrollLeft = 40))
  await t.frames()
  await page.keyboard.type('s')
  await t.rest()
  const [crop, word] = await page.evaluate(() => {
    const text = document.createRange()
    text.selectNodeContents(document.querySelector('#sample'))
    return [document.querySelector('#crop'), text].map((n) => {
      const { left, right } = n.getBoundingClientRect()
      return { left, right }
    })
  })
  assert(word.left >= crop.left - 1 && word.right <= crop.right + 1, JSON.stringify([crop, word]))
})
