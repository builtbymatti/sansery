import assert from 'node:assert/strict'
import { page, frames, sent, middle } from './page.mjs'
const value = (p, key) => p.locator(`#pull-${key} button`).getAttribute('aria-valuenow').then(Number)

page('every point in the headline can be pulled, and the prompt follows', async (p) => {
  for (const [key, dx, dy, up] of [
    ['weight', 24, 0, true],
    ['weight', -40, 0, false],
    ['xHeight', 0, -14, true],
    ['width', 30, 0, true],
    ['roundness', -14, -14, true],
    ['traps', 0, 0, null],
  ]) {
    await frames(p)
    const before = await value(p, key)
    const [x, y] = await middle(p, `#pull-${key} button`)
    await p.mouse.move(x, y)
    await p.mouse.down()
    if (up === null) await p.mouse.move(x, y - 30, { steps: 6 })
    else await p.mouse.move(x + dx, y + dy, { steps: 6 })
    await frames(p)
    await p.mouse.up()
    await frames(p)
    const after = await value(p, key)
    if (up === null) assert.notEqual(after, before, key)
    else assert.equal(after > before, up, `${key} went from ${before} to ${after}`)
    assert.equal((await sent(p))[key] ?? after, after)
    // The point stays under the pointer.
    if (key === 'weight' || key === 'xHeight') {
      const [x2, y2] = await middle(p, `#pull-${key} button`)
      const off = key === 'weight' ? Math.abs(x2 - x - dx) : Math.abs(y2 - y - dy)
      assert(off < 26, `${key} is ${off}px away from the pointer`)
    }
  }
})
page('a pull changes the headlines, the wordmark and the alphabet too', async (p) => {
  const look = () =>
    p.evaluate(() => [
      getComputedStyle(document.documentElement).getPropertyValue('--live'),
      document.querySelector('#wordmark path').getAttribute('d').slice(0, 200),
      document.querySelector('#specimen path').getAttribute('d').slice(0, 200),
    ])
  const before = await look()
  await p.locator('#pull-weight button').focus()
  for (let i = 0; i < 5; i++) await p.keyboard.press('Shift+ArrowLeft')
  await p.waitForTimeout(300)
  const after = await look()
  for (const i of [0, 1, 2]) assert.notEqual(after[i], before[i])
  assert((await value(p, 'weight')) < 600)
})
page('words can be typed into the headline', async (p) => {
  const shape = () => p.locator('#ink').getAttribute('d')
  const first = await shape()
  await p.mouse.click(700, 300)
  assert(await p.locator('.stage.chosen').count(), 'the words should be selected')
  await p.keyboard.type('Bäcker 24')
  await frames(p)
  assert.notEqual(await shape(), first)
  assert(await p.locator('#caret').isVisible())
  assert(!(await p.locator('#names').isVisible()))
  await p.keyboard.press('Escape')
  await frames(p)
  assert((await p.textContent('#prompt')).includes('proof_typeface with the words "Bäcker 24"'))
  assert.equal((await sent(p)).name, 'Backer 24 Sans')
  // Letters the font does not have are dropped, and an empty line goes back.
  await p.mouse.click(700, 300)
  await p.keyboard.type('漢字ok')
  assert.equal(await p.inputValue('#words'), 'ok')
  await p.keyboard.press('ControlOrMeta+a')
  await p.keyboard.press('Backspace')
  await p.keyboard.press('Enter')
  await frames(p)
  assert.equal(await p.inputValue('#words'), 'Fonts by your agent')
  assert.equal(await shape(), first)
})
/** What sticks out of the sheet, and which label covers a letter or another label. */
const faults = (p) =>
  p.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect()
    const a = box('#ink'),
      b = box('#stage'),
      c = box('.pit')
    const fit = [a.left - c.left, c.right - a.right, a.top - b.top, b.bottom - a.bottom].map(Math.round)
    const ink = document.querySelector('#ink'),
      names = [...document.querySelectorAll('#names span')].filter((n) => !n.hidden)
    const bad = Math.min(...fit) < -2 ? ['sticks out ' + fit] : []
    const rects = names.map((n) => n.getBoundingClientRect())
    rects.forEach((r, i) => {
      const label = names[i].textContent
      if (r.left < 0 || r.right > innerWidth || r.top < b.top || r.bottom > b.bottom)
        bad.push(label + ' leaves the sheet')
      for (let x = r.left + 1; x < r.right; x += 6)
        for (let y = r.top + 2; y < r.bottom; y += 5)
          if (ink.isPointInFill(new DOMPoint(x - b.left, y - b.top))) {
            bad.push(label + ' covers a letter')
            return
          }
      rects.forEach((q, j) => {
        if (j > i && r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom)
          bad.push(label + ' covers ' + names[j].textContent)
      })
    })
    return bad
  })
const words = [
  'Fonts by your agent',
  'i',
  'Hamburg',
  'Donaudampfschifffahrtsgesell',
  'Quickly jumping foxes gjpqy',
  'W W W W W W W',
  'Type is a voice',
]
for (const [w, h] of [
  [1440, 900],
  [390, 844],
  [820, 1180],
])
  page(
    `any words fit the sheet, and no label covers them, at ${w} x ${h}`,
    async (p) => {
      for (const text of words) {
        await p.locator('#words').focus()
        await p.keyboard.press('ControlOrMeta+a')
        await p.keyboard.type(text)
        await p.keyboard.press('Escape')
        await frames(p)
        assert.deepEqual(await faults(p), [], text)
      }
    },
    { viewport: { width: w, height: h }, motion: false },
  )
/** Headlines further down that take more than two lines. They are set in the same letters. */
const tall = async (p) => {
  await p.evaluate(() => document.fonts.ready)
  await frames(p)
  return p.evaluate(() =>
    [...document.querySelectorAll('h2')]
      .filter((n) => {
        const words = document.createRange()
        words.selectNodeContents(n)
        return words.getBoundingClientRect().height > parseFloat(getComputedStyle(n).lineHeight) * 2.5
      })
      .map((n) => n.innerText),
  )
}
for (const [w, h] of [
  [1440, 900],
  [390, 844],
  [820, 1180],
  [901, 700],
])
  page(
    `shuffle deals only typefaces picked by hand, and all of them fit, at ${w} x ${h}`,
    async (p) => {
      const seen = new Map()
      let last = JSON.stringify(await sent(p))
      for (const words of ['Fonts by your agent', 'Quick rabbits']) {
        await p.locator('#words').focus()
        await p.keyboard.press('ControlOrMeta+a')
        await p.keyboard.type(words)
        await p.keyboard.press('Escape')
        for (let i = 0; i < 16; i++) {
          await p.click('#shuffle')
          await frames(p)
          const { name, ...look } = await sent(p),
            now = JSON.stringify(look)
          assert.notEqual(now, last, 'every click shows another one')
          last = now
          seen.set(now, look)
          assert.deepEqual(await faults(p), [], words + ' ' + now)
          assert.deepEqual(await tall(p), [], now)
        }
      }
      const looks = [...seen.values()]
      assert.equal(looks.length, 8)
      assert(looks.some((d) => d.width === 125))
      assert(looks.some((d) => d.roundness === 100))
      assert(looks.some((d) => d.glyphs?.n?.stemCut === 30))
      // Nothing that needs getting used to.
      for (const d of looks) assert(!d.stencil && !d.serif && !d.contrast && !d.flare && !(d.traps > 40))
    },
    { viewport: { width: w, height: h }, motion: false },
  )
