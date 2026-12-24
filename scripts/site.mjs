/** Finishes the website in www/: the editor, the licenses, still drawings and the share picture. */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { editorSchema, write } from './agents.mjs'
import { operator, pages } from './legal.mjs'
import { serve } from './serve.mjs'
import { shorten } from './shorten.mjs'
import { home } from '../site/agents.js'
cpSync('dist', 'www/editor', { recursive: true, filter: (file) => !file.endsWith('Sansery.html') })
const read = (file) => readFileSync(file, 'utf8').trim()
const rule = '\n\n---------------------------------------\n\n'
writeFileSync(
  'www/NOTICES.txt',
  read('public/NOTICES.txt') + rule + read('site/logos-license.txt') + '\n',
)
if (operator) {
  const styles = read('www/index.html').match(/href="\.\/(assets\/[^"]+\.css)"/)[1]
  for (const [folder, html] of pages(styles)) {
    mkdirSync('www/' + folder, { recursive: true })
    writeFileSync(`www/${folder}/index.html`, html)
  }
}
// The editor shows its link to the imprint only here, not on people's own computers.
writeFileSync(
  'www/editor/index.html',
  read('www/editor/index.html').replace(
    '</head>',
    `${operator ? '  <meta name="legal" content="../imprint/" />\n  ' : ''}  <link rel="canonical" href="${home}editor/" />
    <link rel="alternate" type="text/markdown" href="${home}editor.md" />
    <script type="application/ld+json">${JSON.stringify(editorSchema)}</script>
  </head>`,
  ) + '\n',
)

write('www')

const site = await serve('www')
const browser = await chromium.launch({
  args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [],
})
/* The page is complete before the engine has loaded, and without JavaScript. */
const page = await browser.newPage({ viewport: { width: 1440, height: 2400 }, reducedMotion: 'reduce' })
await page.goto(site.url)
await page.waitForSelector('.stage.live')
for (const id of ['controls', 'yours', 'letter']) {
  await page.evaluate((id) => document.getElementById(id).scrollIntoView(), id)
  await page.waitForTimeout(400)
}
const full = await page.evaluate(async () => {
  const doc = new DOMParser().parseFromString(await (await fetch('./')).text(), 'text/html')
  const one = (root, s) => root.querySelector(s)
  for (const s of [
    '#clients',
    '#client-title',
    '#client-note',
    '#command',
    '#turns',
    '#readout',
    '#wall',
    '#own code',
  ])
    one(doc, s).innerHTML = one(document, s).innerHTML
  one(doc, '.layers .say').append(one(document, '.picks').cloneNode(true))
  for (const s of ['#bench', '#sheets', '#wordmark', '#specimen']) {
    const from = one(document, s),
      to = one(doc, s)
    to.innerHTML = from.innerHTML
    to.setAttribute('viewBox', `0 0 ${from.clientWidth} ${from.clientHeight}`)
    to.setAttribute('data-still', '')
  }
  return '<!doctype html>\n' + doc.documentElement.outerHTML + '\n'
})
/* The engine draws all of this again as soon as it is there, so the still drawings can be short. */
const still = [/<svg\b[^>]*\bdata-still\b[\s\S]*?<\/svg>/g, /<section class="wall"[\s\S]*?<\/section>/]
const html = still.reduce(
  (all, part) =>
    all.replace(part, (svg) => svg.replace(/ d="([^"]*)"/g, (_, d) => ` d="${shorten(d)}"`)),
  full,
)
/* The picture people see when the page is shared. */
const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 })
await card.goto(site.url)
await card.addStyleTag({
  content:
    '.plate,.bar nav,.tools,.rule{display:none!important}.hero{min-height:0!important;height:630px!important}.line{display:none}',
})
await card.waitForSelector('.stage.live')
await card.mouse.move(420, 300)
await card.waitForTimeout(3000)
await card.screenshot({ path: 'www/card.jpg', quality: 88 })
await browser.close()
site.close()
writeFileSync('www/index.html', html)
console.log('www/ is ready,', Math.round(html.length / 1024), 'KB of page')
if (!operator)
  console.warn('There is no site/operator.json, so the site has no imprint and no privacy page.')
else if (!operator.taxId)
  console.warn('site/operator.json has no taxId. Fill it in if you have a Wirtschafts-ID or a VAT ID.')
