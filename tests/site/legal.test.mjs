/** The privacy page makes promises. These tests keep them, and keep the imprint within reach. */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { operator } from '../../scripts/legal.mjs'
import { page } from './page.mjs'

const kept = async (p) => ({
  cookies: await p.context().cookies(),
  ...(await p.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    databases: (await indexedDB.databases()).length,
  }))),
})
const nothing = { cookies: [], local: [], session: [], databases: 0 }

page('nothing is stored before a change, and nothing comes from elsewhere', async (p, { site }) => {
  const elsewhere = []
  p.context().on('request', (r) => {
    if (/^(https?|wss?):/.test(r.url()) && !r.url().startsWith(site.url)) elsewhere.push(r.url())
  })
  await p.reload()
  await p.waitForSelector('.stage.live')
  for (let i = 0; i < 16; i++) {
    await p.mouse.wheel(0, 800)
    await p.waitForTimeout(60)
  }
  await p.locator('#wake').click()
  await p.frameLocator('#window iframe').locator('#brand').waitFor()
  assert.deepEqual(await kept(p), nothing)
  await p.goto(site.url + 'editor/')
  await p.locator('#brand').waitFor()
  assert.deepEqual(await kept(p), nothing)
  await p.locator('#theme').click()
  assert.deepEqual((await kept(p)).local, ['sansery.theme'])
  assert.deepEqual(elsewhere, [])
})

if (operator && existsSync('www/imprint/index.html')) {
  page('the footer leads to the imprint and the privacy page', async (p, { site }) => {
    for (const [name, title] of [
      ['imprint', 'Imprint'],
      ['privacy', 'Privacy'],
    ]) {
      await p.goto(site.url)
      await p.locator(`.end nav a[href="./${name}/"]`).click()
      await p.waitForURL(`**/${name}/`)
      assert.equal(await p.locator('h1').innerText(), title)
      const text = await p.locator('main').innerText()
      for (const key of ['name', 'street', 'city', 'phone', 'email'])
        assert(text.includes(operator[key]), name + ' names the ' + key)
      assert(!/undefined|null|\[object/.test(text))
    }
  })
  page('the editor leads to them from its menu', async (p, { site, context }) => {
    await p.goto(site.url + 'editor/')
    await p.locator('#project').click()
    const next = context.waitForEvent('page')
    await p.locator('#legal').click()
    const tab = await next
    await tab.waitForURL('**/imprint/')
    assert.equal(await tab.locator('h1').innerText(), 'Imprint')
  })
  for (const width of [320, 390, 820, 901, 1440, 2560])
    page(
      `both languages fit and line up at ${width}`,
      async (p, { site }) => {
        for (const name of ['imprint', 'privacy']) {
          await p.goto(site.url + name + '/')
          const { wide, en, de, cut } = await p.evaluate(() => {
            const tops = (s) =>
              [...document.querySelectorAll(s + ' h2')].map((n) =>
                Math.round(n.getBoundingClientRect().top),
              )
            return {
              wide: document.documentElement.scrollWidth - innerWidth,
              en: tops('#en'),
              de: tops('#de'),
              cut: [...document.querySelectorAll('main *, .bar a')]
                .filter((n) => n.getBoundingClientRect().right > innerWidth - 8)
                .filter((n) => !n.matches('section, article'))
                .map((n) => n.outerHTML.slice(0, 80)),
            }
          })
          assert.equal(wide, 0)
          assert.deepEqual(cut, [])
          assert.equal(en.length, de.length)
          if (width > 900) assert.deepEqual(en, de)
        }
      },
      { viewport: { width, height: 900 }, ready: false },
    )
}
