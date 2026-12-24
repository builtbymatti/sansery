/** The page on phones and tablets, where no agent waits for an install link. */
import assert from 'node:assert/strict'
import { page, pasted, go } from './page.mjs'
import { readDesign } from '../../engine/link.js'
const home = 'https://www.sansery.com/'
const phone = (width, height, more) => ({
  viewport: { width, height },
  hasTouch: true,
  isMobile: true,
  motion: false,
  ...more,
})
/** What the share sheet was given. `end` is what it answers. */
const sheet = (end) => `
  window.shared = []
  navigator.share = async (it) => { shared.push(it); ${end} }`

for (const [width, height] of [
  [320, 568],
  [360, 640],
  [390, 664],
  [664, 390],
  [768, 1024],
  [1024, 700],
])
  page(
    `on a touch screen of ${width} x ${height} the first screen offers the editor`,
    async (p) => {
      const seen = await p.evaluate(() => {
        const see = (n) => n.checkVisibility({ visibilityProperty: true })
        const box = (s) => document.querySelector(s).getBoundingClientRect()
        const wide = document.documentElement.clientWidth
        return {
          labels: [...document.querySelectorAll('.hero .copy, .hero [data-send]')]
            .filter(see)
            .map((n) => n.querySelector('span').innerText.trim()),
          install: [...document.querySelectorAll('[data-copy="install"]')].some(see),
          sideways: document.documentElement.scrollWidth > wide,
          out: [...document.querySelectorAll('.copy, [data-send]')]
            .filter(see)
            .some((n) => n.getBoundingClientRect().right > wide - 8 || n.scrollWidth > n.clientWidth),
          low: [...document.querySelectorAll('.go a, .go button')].map(
            (n) => n.getBoundingClientRect().height,
          ),
          hero: box('.hero').height - innerHeight,
          stage: box('.stage').height,
          ink: document.querySelector('#ink').getBBox().height,
        }
      })
      assert.deepEqual(seen.labels, ['Try the editor', 'Send it to my computer'])
      assert(!seen.install, 'no install link where it is of no use')
      assert(!seen.sideways && !seen.out, 'a button is too wide')
      assert(
        seen.low.every((h) => h >= 44),
        'too low to tap',
      )
      assert(height < 640 || Math.abs(seen.hero) < 1, 'the hero owns the first screen')
      assert(seen.stage >= 200 && seen.ink > 50, 'the letters keep their size')
    },
    phone(width, height),
  )
page(
  'the phone hands the address to the share sheet',
  async (p) => {
    await p.tap('.go [data-send]')
    await go(p, '#agents')
    await p.tap('.paste [data-send]')
    await go(p, '#end')
    await p.tap('.end [data-send]')
    assert.deepEqual(await p.evaluate(() => shared), Array(3).fill({ title: 'Sansery', url: home }))
    assert.equal(await p.locator('.done').count(), 0)
  },
  phone(390, 664, { init: sheet('') }),
)
page(
  'closing the share sheet is an answer, and nothing gets copied',
  async (p) => {
    await p.evaluate(() => navigator.clipboard.writeText('mine'))
    await p.tap('.go [data-send]')
    await p.waitForTimeout(200)
    assert.equal(await p.locator('.done').count(), 0)
    assert.equal(await pasted(p), 'mine')
  },
  phone(390, 664, { init: sheet(`throw new DOMException('closed', 'AbortError')`) }),
)
for (const [name, init] of [
  ['without a share sheet', 'delete Navigator.prototype.share'],
  ['with a share sheet that fails', sheet(`throw new DOMException('no', 'NotAllowedError')`)],
])
  page(
    `${name} the address is copied, and the button says so`,
    async (p) => {
      await p.tap('.go [data-send]')
      await p.waitForSelector('.go .done')
      assert.equal(await pasted(p), home)
      assert.equal(await p.textContent('.go .done > span'), 'Link copied')
      await p.getByText('open it on your computer').waitFor({ state: 'attached' })
    },
    phone(390, 664, { init }),
  )
page(
  'the editor opens with the headline as it was left',
  async (p) => {
    await p.tap('#shuffle')
    await p.waitForTimeout(700)
    for (const link of ['.go a', '.bar a.touch']) {
      // The link takes the letters along as soon as a finger is on it.
      await p.dispatchEvent(link, 'pointerdown')
      const design = readDesign(await p.locator(link).evaluate((n) => n.hash))
      assert(Object.keys(design).length > 1, link)
    }
    await go(p, '#agents')
    assert(await p.isHidden('.bar a.touch'), 'one large button in sight is enough')
    await go(p, '#talk')
    await p.waitForTimeout(300)
    await p.tap('.bar a.touch')
    await p.waitForURL('**/editor/**')
    await p.waitForSelector('#sample')
  },
  phone(390, 664),
)
page('a computer sees none of it', async (p) => {
  const seen = await p.$$eval('.touch', (list) => list.filter((n) => n.checkVisibility()).length)
  assert.equal(seen, 0)
  assert.equal(await p.textContent('.hero .copy.big > span'), 'Copy install link')
})
