import assert from 'node:assert/strict'
import { page, frames, sent, pasted, go } from './page.mjs'
import { parseDesign, initial } from '../../engine/design.js'

page('every copy button copies, in every place', async (p) => {
  const clear = () => p.evaluate(() => navigator.clipboard.writeText('nothing'))
  const prompt = await p.textContent('#prompt')
  const check = async (selector, start) => {
    await clear()
    await p.locator(selector).click()
    await p.waitForSelector(`${selector}.done`)
    await p.waitForTimeout(500)
    const text = await pasted(p)
    assert(text.startsWith(start), `${selector} copied ${text.slice(0, 40)}`)
    const b = await p.locator(selector).evaluate((n) => n.scrollWidth - n.clientWidth)
    assert(b <= 0, 'the answer does not fit in ' + selector)
    return text
  }
  assert.equal(await check('.hero .copy.big', 'Set up Sansery'), prompt)
  await go(p, '#agents')
  await check('.paste .copy', 'Set up Sansery')
  await check('.by-hand .plain', 'claude mcp add')
  await go(p, '#talk')
  await check('.copy.small', 'Set up Sansery')
  await go(p, '#end')
  await check('.end .copy.big', 'Set up Sansery')
  await p.waitForTimeout(3400)
  assert.equal(await p.textContent('.end .copy.big span'), 'Copy agent prompt')
})
page('the prompt carries a design the server accepts', async (p) => {
  await p.click('#shuffle')
  await p.waitForTimeout(900)
  const changes = await sent(p)
  const d = parseDesign({ ...initial, ...changes })
  assert.equal(d.weight, changes.weight ?? initial.weight)
  assert.equal(d.name, 'My Sans')
})
page('each agent has its own steps', async (p) => {
  await go(p, '#agents')
  const seen = new Set()
  const all = await p.textContent('#prompt')
  for (const [id, name, command] of [
    ['codex', 'Codex', 'codex mcp add sansery -- npx -y sansery-mcp'],
    ['grok', 'Grok Build', 'grok mcp add sansery -- npx -y sansery-mcp'],
    ['antigravity', 'Antigravity', 'agy mcp add sansery -- npx -y sansery-mcp'],
    ['copilot', 'GitHub Copilot', 'copilot mcp add sansery -- npx -y sansery-mcp'],
    ['opencode', 'opencode', 'opencode mcp add sansery --global -- npx -y sansery-mcp'],
    ['claude', 'Claude Code', 'claude mcp add --scope user sansery -- npx -y sansery-mcp'],
  ]) {
    await p.click(`#clients [data-id=${id}]`)
    assert.equal(await p.textContent('#client-title'), name)
    // The letters turn over. What stands there is right from the first moment and plain text at the end.
    assert.equal(await p.textContent('#command'), command)
    await p.waitForTimeout(700)
    assert.equal(await p.textContent('#command'), command)
    assert.equal(await p.locator('#command i').count(), 0)
    assert(all.includes(`${name}: ${command}`), 'the prompt leaves out ' + name)
    seen.add(command)
    assert.equal(await p.locator('#clients [aria-pressed=true]').count(), 1)
  }
  assert.equal(seen.size, 6)
})
page('the prompt is folded until someone opens it', async (p) => {
  await go(p, '#agents')
  const tall = () => p.locator('#reader').evaluate((n) => n.offsetHeight)
  const folded = await tall()
  assert(folded < 90, 'folded it is still ' + folded)
  assert.equal(await p.locator('#prompt').isVisible(), false)
  await p.click('#reader summary')
  await p.waitForTimeout(350)
  assert((await tall()) > 500)
  await p.click('#reader summary')
  await p.waitForTimeout(350)
  assert.equal(await tall(), folded)
})
page('the button in the bar waits until no large one is in view', async (p) => {
  const small = () => p.locator('.copy.small').isVisible()
  for (const [where, shown] of [
    ['#top', false],
    ['#agents', false],
    ['#talk', true],
    ['#controls', true],
    ['#end', false],
  ]) {
    await go(p, where)
    await p.waitForTimeout(300)
    assert.equal(await small(), shown, 'at ' + where)
  }
})
page('labels turn over without changing their width or their words', async (p) => {
  const labels = p.locator(
    '.copy > span, .bar nav a, .source > span, .clients button > span, .plain > span',
  )
  assert((await labels.count()) > 15)
  for (const l of await labels.all()) {
    const [text, rolled, plain] = await l.evaluate((n) => {
      const reel = n.querySelector('.reel')
      const copy = document.createElement('span')
      copy.style.cssText = 'position:absolute;white-space:pre;visibility:hidden'
      copy.textContent = n.textContent
      n.append(copy)
      const out = [
        copy.textContent,
        reel.getBoundingClientRect().width,
        copy.getBoundingClientRect().width,
      ]
      copy.remove()
      return out
    })
    assert(Math.abs(rolled - plain) < 0.6, `${text} is ${rolled} wide instead of ${plain}`)
    const control = l.locator('xpath=ancestor-or-self::*[self::a or self::button][1]')
    assert.equal(await control.getAttribute('aria-label'), text)
  }
  // Under the pointer the second row takes the place of the first, exactly.
  const rows = () =>
    p.$$eval('.bar nav a:first-child .reel > span', (list) =>
      list.map((n) => n.firstElementChild.getBoundingClientRect().y),
    )
  const [rest] = await rows()
  await p.hover('.bar nav a:first-child')
  await p.waitForTimeout(500)
  const after = await rows()
  assert(Math.abs(after[1] - rest) < 0.1, 'the second row stops at the wrong height')
})
page(
  'with reduced motion labels are plain text',
  async (p) => {
    assert.equal(await p.locator('.reel').count(), 0)
    await p.click('.hero .copy.big')
    assert.equal(await p.textContent('.hero .copy.big span'), 'Copied. Now paste it')
  },
  { motion: false },
)
page('black and white swap, and the choice stays', async (p) => {
  const paper = () => p.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
  assert.equal(await paper(), 'rgb(13, 13, 12)')
  await p.click('#swap')
  assert.equal(await paper(), 'rgb(246, 247, 246)')
  await p.reload()
  await p.waitForSelector('.stage.live')
  assert.equal(await paper(), 'rgb(246, 247, 246)')
})
page('menu links land under the bar', async (p) => {
  for (const [link, target] of [
    ['Setup', '#agents'],
    ['Controls', '#controls'],
  ]) {
    await p.click(`.bar nav >> text=${link}`)
    await p.waitForTimeout(600)
    const top = await p.locator(target).evaluate((n) => n.getBoundingClientRect().top)
    assert(Math.abs(top - 64) < 2, `${target} is at ${top}`)
  }
  // Without a public repository the header leads to the license line at the end.
  if ((await p.getAttribute('.source', 'href')) === '#end') {
    await p.click('.source')
    await p.waitForTimeout(700)
    assert(await p.locator('.end .pitch').isVisible())
    assert((await p.locator('.end .pitch').evaluate((n) => n.getBoundingClientRect().bottom)) < 900)
  }
  await p.click('.brand')
  await p.waitForTimeout(600)
  assert.equal(await p.evaluate(() => scrollY), 0)
})
page('the wheel takes over from a menu jump', async (p) => {
  await p.click('.bar nav >> text=Controls')
  await p.waitForTimeout(60)
  await p.mouse.wheel(0, -40)
  await p.waitForTimeout(200)
  const at = await p.evaluate(() => scrollY)
  await p.waitForTimeout(500)
  assert(Math.abs((await p.evaluate(() => scrollY)) - at) < 60)
  assert((await p.locator('#controls').evaluate((n) => n.getBoundingClientRect().top)) > 100)
})
page(
  'when copying is blocked, the prompt gets selected',
  async (p) => {
    await p.click('.hero .copy.big')
    await p.waitForTimeout(900)
    assert((await p.evaluate(() => getSelection().toString())).startsWith('Set up Sansery'))
    assert.equal(await p.textContent('.hero .copy.big span'), 'Copy it by hand')
    assert(await p.locator('#reader').evaluate((n) => n.open), 'the prompt stays folded')
    const b = await p.locator('#reader').boundingBox()
    assert(b.y >= 60 && b.y < 400, 'the prompt is out of sight, at ' + b.y)
  },
  {
    init: () => {
      navigator.clipboard.writeText = () => Promise.reject(Error('blocked'))
      document.execCommand = () => false
    },
  },
)
page(
  'the page is complete without JavaScript',
  async (p) => {
    const text = (await p.locator('main').innerText()).replace(/\s+/g, ' ')
    for (const part of [
      'Fonts by',
      'claude mcp add',
      'We fix bicycles',
      '797 glyphs',
      'Ink traps',
      'Open it full size',
    ])
      assert(text.includes(part), part + ' is missing')
    assert(await p.locator('#wordmark path').isVisible())
    for (const b of await p.locator('button:visible').all())
      assert.equal(await b.getAttribute('id'), 'wake')
    await p.click('a[href="#prompt"]')
    await p.waitForTimeout(400)
    assert(await p.locator('#prompt').isVisible())
    const top = (await p.locator('#prompt').boundingBox()).y
    assert(top > 0 && top < 400, 'the prompt is at ' + top)
  },
  { script: false, ready: false },
)
page(
  'without WebGL everything but the light works',
  async (p) => {
    assert(await p.locator('#ink').isVisible())
    await p.click('#shuffle')
    await frames(p)
  },
  {
    init: () => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
        return kind.startsWith('webgl') ? null : get.call(this, kind, ...rest)
      }
    },
  },
)

for (const [where, options, columns] of [
  ['on a desktop', {}, 6],
  ['on a small desktop', { viewport: { width: 1000, height: 800 } }, 3],
  ['in a narrow window', { viewport: { width: 700, height: 900 } }, 2],
])
  page(
    `crosshair and marker land on the agent you point at, ${where}`,
    async (p) => {
      await go(p, '#clients', -200)
      const at = () =>
        p.evaluate(() => {
          const row = document.querySelector('#clients')
          const cross = row.querySelector(':scope > b').getBoundingClientRect(),
            mark = row.querySelector(':scope > i').getBoundingClientRect()
          return [cross.x + 13.5, cross.y + 13.5, mark.x, mark.bottom]
        })
      const corner = async (i) => {
        const b = await p.locator('#clients button').nth(i).boundingBox()
        return [b.x, b.y + b.height, b.x + b.width / 2, b.y + b.height / 2]
      }
      const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1, `${what}: ${a} instead of ${b}`)
      const first = await corner(0)
      assert.equal(
        columns,
        Math.round(
          (await p.locator('#clients').boundingBox()).width /
            (await p.locator('#clients button').first().boundingBox()).width,
        ),
      )
      for (const i of [5, 1, 4, 2]) {
        const [x, y, mx, my] = await corner(i)
        await p.mouse.move(mx, my)
        await p.waitForTimeout(180)
        const over = await at()
        close(over[0], x, 'crosshair across')
        close(over[1], y, 'crosshair down')
        // The choice is made when the button goes down, not when it comes up.
        await p.mouse.down()
        assert.equal(await p.locator('#clients button').nth(i).getAttribute('aria-pressed'), 'true')
        await p.waitForTimeout(180)
        const held = await at()
        close(held[2], x, 'marker across')
        close(held[3], y + 1, 'marker on the line below')
        await p.mouse.up()
      }
      // Point at the first one and leave again: the crosshair goes back to the chosen one.
      await p.mouse.move(first[2], first[3])
      await p.waitForTimeout(180)
      close((await at())[0], first[0], 'crosshair on the first')
      await p.mouse.move(first[2], first[1] + 160)
      await p.waitForTimeout(180)
      close((await at())[0], (await corner(2))[0], 'crosshair back on the chosen')
    },
    options,
  )
