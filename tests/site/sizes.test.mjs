import assert from 'node:assert/strict'
import { page, go } from './page.mjs'
for (const [w, h] of [
  [320, 640],
  [390, 844],
  [768, 1024],
  [901, 700],
  [1024, 768],
  [1920, 1080],
  [2560, 1300],
])
  page(
    `fits ${w} x ${h}`,
    async (p) => {
      const out = await p.evaluate(() => {
        const bad = [],
          width = document.documentElement.clientWidth
        if (document.documentElement.scrollWidth > width) bad.push('the page scrolls sideways')
        for (const n of document.querySelectorAll('h1,h2,h3,p,a,button,label,pre,blockquote,text')) {
          const b = n.getBoundingClientRect()
          if (!b.width || !n.checkVisibility({ visibilityProperty: true }) || n.closest('.skip,.hush'))
            continue
          if (b.left < 8 || b.right > width - 8)
            bad.push(
              `${n.tagName} ${n.textContent.slice(0, 20)} ${Math.round(b.left)} to ${Math.round(b.right)}`,
            )
          if (n.tagName !== 'PRE' && n.scrollWidth > n.clientWidth + 1 && n.clientWidth)
            bad.push('cut: ' + n.textContent.slice(0, 30))
        }
        const hero = document.querySelector('.hero').getBoundingClientRect()
        if (Math.abs(hero.height - innerHeight) > 1 && innerHeight >= 600)
          bad.push('the first screen is ' + hero.height)
        return bad
      })
      assert.deepEqual(out, [])
    },
    { viewport: { width: w, height: h }, motion: false },
  )

for (const width of [720, 820, 1024, 1440])
  page(
    `the names under the sheets never touch at ${width}`,
    async (p) => {
      // On the way in as well as at rest.
      for (const more of [-500, -300, -100, 0]) {
        await go(p, '#sheets', more)
        await p.waitForTimeout(250)
        const boxes = await p.$$eval('#sheets text', (list) =>
          list.map((n) => {
            const b = n.getBoundingClientRect()
            return [b.left, b.top, b.right, b.bottom]
          }),
        )
        for (let i = 1; i < boxes.length; i++) {
          const [a, b] = [boxes[i - 1], boxes[i]]
          assert(
            b[0] - a[2] > 4 || b[1] >= a[3] - 4 || a[1] >= b[3] - 4,
            `${i} touches its neighbour at ${more}: ${a} and ${b}`,
          )
        }
      }
    },
    { viewport: { width, height: 1000 } },
  )
