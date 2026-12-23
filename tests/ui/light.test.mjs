import assert from 'node:assert/strict'
import { shots, ui } from './browser.mjs'

/** WCAG contrast of visible text against the nearest solid background. */
const weak = () => {
  const parse = (c) => {
    const n = c.match(/[\d.]+/g).map(Number)
    return c.startsWith('color(')
      ? [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1]
      : [n[0], n[1], n[2], n[3] ?? 1]
  }
  const lum = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const out = new Set()
  for (const n of document.querySelectorAll(
    'button, label, span, small, p, h2, h3, kbd, output, input, select, a, text',
  )) {
    if (
      !n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ||
      n.closest(':disabled, .locked, .empty')
    )
      continue
    const text = n.matches('input, select')
      ? n.value
      : [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())
    if (!text || n.type === 'range' || n.type === 'radio' || n.type === 'checkbox') continue
    let bg = null
    for (let e = n; e && !bg; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor)
      if (c[3] > 0.95 && e.offsetHeight !== 1) bg = c
    }
    const style = getComputedStyle(n),
      fg = parse(n.matches('text') ? style.fill : style.color)
    if (fg[3] < 0.1) continue
    const [a, b] = [lum(fg), lum(bg ?? [255, 255, 255])].sort((x, y) => y - x)
    const ratio = (a + 0.05) / (b + 0.05)
    if (ratio < 4.5)
      out.add(`${(n.innerText || n.value || n.textContent).slice(0, 20)} ${ratio.toFixed(2)}`)
  }
  return [...out]
}
for (const theme of ['dark', 'light'])
  ui('text is readable in ' + theme, async (t) => {
    const { page } = t,
      found = []
    if (theme === 'light') {
      await page.keyboard.press('d')
      assert.equal(await page.getAttribute('html', 'data-theme'), 'light')
      await page.reload()
      await page.waitForSelector('#sample')
      assert.equal(await page.getAttribute('html', 'data-theme'), 'light')
    }
    const look = async (name) => {
      await page.waitForTimeout(260)
      for (const f of await page.evaluate(weak)) found.push(name + ': ' + f)
      await page.screenshot({ path: `${shots}/${theme}-${name}.png` })
    }
    await look('word')
    for (const rail of ['options', 'shelf', 'variants']) {
      await page.click(`[data-rail="${rail}"]`)
      await look(rail)
    }
    await page.click('[data-group="joins"]')
    await page.click('[data-view="letter"]')
    await page.fill('#any', 'a')
    await look('letter')
    await page.click('[data-view="glyphs"]')
    await look('glyphs')
    await page.click('[data-view="text"]')
    await look('text')
    await page.click('#export')
    await look('export')
    await page.keyboard.press('Escape')
    await page.keyboard.press('/')
    await look('search')
    await page.keyboard.press('Escape')
    await page.keyboard.press('?')
    await look('shortcuts')
    assert.deepEqual([...new Set(found)], [])
  })
