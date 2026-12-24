import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { schema } from './scripts/agents.mjs'
import { footer } from './scripts/legal.mjs'
import { asks, install, line, own, source } from './site/agents.js'
const github = readFileSync('site/logos.ts', 'utf8').match(/github:\s*'([^']+)'/)[1]
const mark = `<svg class="slot" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><g data-fly="up">${github}</g></svg>`
const html = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/** What the button copies, and what to do with it afterwards. */
const [order, link] = line.split(/ (?=https)/)
const copied = `<small class="what" aria-hidden="true"><b>${order}<br />${link.replace('https://', '')}</b><b>Now paste it into Claude Code, Codex or any other agent.</b></small>`
/** A phone has no agent to paste it to. There the page itself goes to the computer. */
const sent = `<small class="what"><b>Your agent works on your computer. Install it from there.</b><b>Send the link to yourself and open it there.</b></small>`
const computer = `<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.3" d="M4.2 12.4V4.2H15.8V12.4"/><path fill="currentColor" d="M1.8 13.8H18.2L16.2 16.4H3.8Z"/></svg>`
const row = (id, attributes, text, more = '') =>
  `<li class="ask" ${attributes}><div class="frame"><p id="${id}">${html(text)}${more}</p><button type="button" data-copy="ask" aria-describedby="${id}"><span>Copy</span></button></div><div class="rule"></div></li>`
const parts = {
  '<!-- source -->': source,
  '<!-- github -->': mark,
  '<!-- schema -->': `<script type="application/ld+json">${JSON.stringify(schema)}</script>`,
  '<!-- line -->': copied,
  '<!-- send -->': `<button type="button" class="copy big touch" data-send><span>Send it to my computer</span>${sent}${computer}</button>`,
  '<!-- computer -->': computer,
  // The part you would type stays on one line.
  '<!-- install -->': html(install).replace(/(?:-- )?npx -y sansery-mcp|--[a-z]+/g, '<span>$&</span>'),
  '<!-- asks -->':
    asks
      .map((a) => row('ask-' + a.kind, `data-kind="${a.kind}" style="--size: ${a.size}"`, a.text))
      .join('') + row('ask-own', 'id="own"', own, '<code></code>'),
}
/** The texts for agents. They stand in the page as well, so it is complete without JavaScript. */
const agents = {
  name: 'agents',
  transformIndexHtml: (page) =>
    page.replace(new RegExp(Object.keys(parts).join('|'), 'g'), (part) => parts[part]),
}
/** The links to the imprint and the privacy page. `scripts/site.mjs` writes the pages. */
const legal = {
  name: 'legal-links',
  transformIndexHtml: (html) => html.replace('<!-- legal -->', footer),
}
/** The front page. `npm run build:site` puts it in www/ with the editor next to it. */
export default defineConfig({
  root: 'site',
  base: './',
  plugins: [agents, legal],
  build: { outDir: '../www', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
  worker: { format: 'iife' },
  server: { fs: { allow: ['..'] } },
})
