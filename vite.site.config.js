import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { footer } from './scripts/legal.mjs'
/**
 * The repository from package.json. As long as there is none, "Open source" leads to the
 * license line at the end of the page. After that it carries the GitHub mark and leads there.
 */
const pack = JSON.parse(readFileSync('package.json', 'utf8'))
const repository = (process.env.SANSERY_REPOSITORY ?? pack.repository?.url ?? pack.repository ?? '')
  .replace(/^git\+/, '')
  .replace(/\.git$/, '')
const github = readFileSync('site/logos.ts', 'utf8').match(/github:\s*'([^']+)'/)[1]
const source = {
  name: 'source-links',
  transformIndexHtml: (html) =>
    repository
      ? html
          .replaceAll(/href="#end" data-source>/g, `href="${repository}">${mark}`)
          .replace('<!-- repository -->', `<a href="${repository}">Source code</a>`)
      : html.replace('<!-- repository -->', ''),
}
/** The links to the imprint and the privacy page. `scripts/site.mjs` writes the pages. */
const legal = {
  name: 'legal-links',
  transformIndexHtml: (html) => html.replace('<!-- legal -->', footer),
}
const mark = `<svg class="slot" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><g data-fly="up">${github}</g></svg>`
/** The front page. `npm run build:site` puts it in www/ with the editor next to it. */
export default defineConfig({
  root: 'site',
  base: './',
  plugins: [source, legal],
  build: { outDir: '../www', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
  worker: { format: 'iife' },
  server: { fs: { allow: ['..'] } },
})
