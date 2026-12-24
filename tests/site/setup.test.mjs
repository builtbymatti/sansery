import assert from 'node:assert/strict'
import { page, frames, sent, pasted, go } from './page.mjs'
import { brief, readDesign } from '../../engine/link.js'
import * as agents from '../../site/agents.js'

page('every copy button copies, in every place', async (p) => {
  const check = async (selector, expected) => {
    await p.evaluate(() => navigator.clipboard.writeText('nothing'))
    await p.locator(selector).click()
    await p.waitForSelector(`${selector}.done`)
    await p.waitForTimeout(500)
    assert.equal(await pasted(p), expected)
    assert.equal(await p.textContent(selector + ' > span .reel > span:first-child'), 'Copied')
    const b = await p.locator(selector).evaluate((n) => n.scrollWidth - n.clientWidth)
    assert(b <= 0, 'the answer does not fit in ' + selector)
  }
  const line = 'Install Sansery for me: https://www.sansery.com/install.md'
  assert.equal(line, agents.line)
  await check('.hero .copy.mouse', line)
  await go(p, '#agents')
  await check('.paste .copy.mouse', line)
  await check('.by-hand .plain', 'claude mcp add --scope user sansery -- npx -y sansery-mcp')
  await go(p, '#talk')
  await check('.copy.small.mouse', line)
  await go(p, '#end')
  await check('.end .copy.mouse', line)
  await p.waitForTimeout(5400)
  assert.equal(await p.textContent('.end .copy.mouse span'), 'Copy install link')
})
page('a copy button says what it copies, and then where to paste it', async (p) => {
  // Only one of the two may be in sight, whole.
  const seen = () =>
    p.$$eval('.hero .what b', (list) =>
      list
        .filter((n) => {
          const a = n.getBoundingClientRect(),
            box = n.parentElement.getBoundingClientRect()
          return a.top < box.bottom - 1 && a.bottom > box.top + 1
        })
        .map((n) => n.innerText.replace(/\s+/g, ' ')),
    )
  assert.deepEqual(await seen(), ['Install Sansery for me: www.sansery.com/install.md'])
  await p.click('.hero .copy.mouse')
  await p.waitForTimeout(400)
  assert.deepEqual(await seen(), ['Now paste it into Claude Code, Codex or any other agent.'])
})
page('every prompt copies its own words from anywhere on its line', async (p) => {
  await go(p, '#asks')
  const rows = p.locator('.ask')
  assert.equal(await rows.count(), agents.asks.length + 1)
  for (const [i, { text }] of agents.asks.entries()) {
    await rows.nth(i).click({ position: { x: 120, y: 60 } })
    await p.waitForTimeout(80)
    assert.equal(await pasted(p), text)
    assert.equal(await rows.nth(i).locator('.done').count(), 1)
  }
  // All the buttons are called Copy, so each one is described by its prompt.
  for (const b of await p.locator('.ask button').all())
    assert((await p.textContent('#' + (await b.getAttribute('aria-describedby')))).length > 30)
  // Each is set in a typeface of its own.
  const faces = await p.$$eval('.ask p', (list) => list.map((n) => getComputedStyle(n).fontFamily))
  assert.equal(new Set(faces).size, faces.length)
  // The last one waits in the font of the page until somebody changes it.
  for (const face of faces.slice(0, -1)) assert.match(face, /^"?Live\d+/)
})
page('the last prompt takes the typeface of this page along', async (p) => {
  await p.click('#shuffle')
  await p.waitForTimeout(900)
  await go(p, '#own')
  await p.click('#own')
  await p.waitForTimeout(80)
  const text = await pasted(p)
  assert(text.startsWith(agents.own + ' https://www.sansery.com/editor/#name=My+Sans&'), text)
  // The server reads the design out of the whole message.
  assert.deepEqual(brief(readDesign(text)), await sent(p))
})
page('the crosshair goes to the line of the prompt you point at', async (p) => {
  await go(p, '#asks')
  for (const i of [2, 0, 1]) {
    const b = await p.locator('.ask').nth(i).boundingBox()
    await p.mouse.move(200, b.y + b.height / 2)
    await p.waitForTimeout(200)
    const cross = await p.locator('.rows > b').boundingBox()
    assert(Math.abs(cross.y + 13.5 - (b.y + b.height)) <= 1.5, `${cross.y + 13.5}, ${b.y + b.height}`)
    const fill = await p
      .locator('.ask .frame')
      .nth(i)
      .evaluate((n) => getComputedStyle(n).backgroundColor)
    assert.equal(fill, 'rgb(244, 244, 240)')
  }
})
page('each agent has its own steps', async (p) => {
  await go(p, '#agents')
  const seen = new Set()
  const all = await p.textContent('#file')
  for (const [id, name, command] of [
    ['codex', 'Codex', 'codex mcp add sansery -- npx -y sansery-mcp'],
    ['grok', 'Grok Build', 'grok mcp add sansery -- npx -y sansery-mcp'],
    ['antigravity', 'Antigravity', 'agy mcp add sansery -- npx -y sansery-mcp'],
    ['copilot', 'GitHub Copilot', 'copilot mcp add sansery -- npx -y sansery-mcp'],
    ['opencode', 'opencode', 'opencode mcp add sansery -- npx -y sansery-mcp'],
    ['claude', 'Claude Code', 'claude mcp add --scope user sansery -- npx -y sansery-mcp'],
  ]) {
    await p.click(`#clients [data-id=${id}]`)
    assert.equal(await p.textContent('#client-title'), name)
    // The letters turn over. What stands there is right from the first moment and plain text at the end.
    assert.equal(await p.textContent('#command'), command)
    await p.waitForTimeout(700)
    assert.equal(await p.textContent('#command'), command)
    assert.equal(await p.locator('#command i').count(), 0)
    assert(all.includes(`${name}: \`${command}\``), 'install.md leaves out ' + name)
    seen.add(command)
    assert.equal(await p.locator('#clients [aria-pressed=true]').count(), 1)
  }
  assert.equal(seen.size, 6)
})
page('install.md is folded until someone opens it, and it is the same file', async (p, { site }) => {
  await go(p, '#agents')
  const tall = () => p.locator('#reader').evaluate((n) => n.offsetHeight)
  const folded = await tall()
  assert(folded < 90, 'folded it is still ' + folded)
  assert.equal(await p.locator('#file').isVisible(), false)
  await p.click('#reader summary')
  await p.waitForTimeout(350)
  assert((await tall()) > 500)
  await p.click('#reader summary')
  await p.waitForTimeout(350)
  assert.equal(await tall(), folded)
  const file = await (await fetch(site.url + 'install.md')).text()
  assert.equal(file.split('---\n\n')[1], await p.textContent('#file'))
})
page('the button in the bar waits until no large one is in view', async (p) => {
  const small = () => p.locator('.copy.small.mouse').isVisible()
  for (const [where, shown] of [
    ['#top', false],
    ['#agents', false],
    ['#asks', true],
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
    await p.click('.hero .copy.mouse')
    assert.equal(await p.textContent('.hero .copy.mouse span'), 'Copied')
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
  assert.equal(await p.getAttribute('.source', 'href'), agents.source)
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
  'when copying is blocked, the instructions get selected',
  async (p) => {
    await p.click('.hero .copy.mouse')
    await p.waitForTimeout(900)
    assert((await p.evaluate(() => getSelection().toString())).startsWith('# Install Sansery'))
    assert.equal(await p.textContent('.hero .copy.mouse span'), 'Copy it by hand')
    assert(await p.locator('#reader').evaluate((n) => n.open), 'install.md stays folded')
    const b = await p.locator('#reader').boundingBox()
    assert(b.y >= 60 && b.y < 400, 'install.md is out of sight, at ' + b.y)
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
      'concert posters',
      'editor/#name=My+Sans',
      '100% free and open source',
      'We fix bicycles',
      '797 glyphs',
      'Ink traps',
      'Open it full size',
    ])
      assert(text.includes(part), part + ' is missing')
    assert(await p.locator('#wordmark path').isVisible())
    for (const b of await p.locator('button:visible').all())
      assert.equal(await b.getAttribute('id'), 'wake')
    await p.click('a[href="#file"]')
    await p.waitForTimeout(400)
    assert(await p.locator('#file').isVisible())
    const top = (await p.locator('#file').boundingBox()).y
    assert(top > 0 && top < 400, 'install.md is at ' + top)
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
