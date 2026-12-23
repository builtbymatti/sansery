/** Frame times while a slider moves, with letters, cards and the live font all updating. */
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const begin = Date.now()
await page.goto(pathToFileURL('dist/Sansery.html').href)
await page.waitForSelector('#sample')
console.log('ready after', Date.now() - begin, 'ms')
await page.waitForTimeout(500)
const run = (key, word) =>
  page.evaluate(
    async ([key, word]) => {
      const sample = document.querySelector('#sample')
      sample.textContent = word
      sample.dispatchEvent(new Event('input'))
      await new Promise((r) => setTimeout(r, 600))
      const slider = document.querySelector('#' + key),
        work = [],
        gaps = []
      let last = 0
      for (let i = 0; i < 90; i++) {
        slider.value = +slider.min + ((slider.max - slider.min) * i) / 90
        slider.dispatchEvent(new Event('input'))
        // The time a frame began, before the editor's own callback in it.
        const start = await new Promise((r) => requestAnimationFrame(r))
        if (last) gaps.push(start - last)
        last = start
        await new Promise((r) => {
          const c = new MessageChannel()
          c.port1.onmessage = r
          c.port2.postMessage(0)
        })
        work.push(performance.now() - start)
      }
      slider.dispatchEvent(new Event('change'))
      const at = (list, q) => [...list].sort((a, b) => a - b)[Math.floor(list.length * q)].toFixed(1)
      return {
        key,
        word,
        workMedian: at(work, 0.5),
        work95: at(work, 0.95),
        frameMedian: at(gaps, 0.5),
        frame95: at(gaps, 0.95),
      }
    },
    [key, word],
  )
const rows = []
for (const key of ['weight', 'terminal', 'traps', 'serif', 'contrast'])
  rows.push(await run(key, 'Signal'))
rows.push(await run('weight', 'Hamburgefonstiv 2468'))
console.table(rows)
await browser.close()
