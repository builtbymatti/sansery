import { build } from 'vite'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
await build({ mode: 'standalone', logLevel: 'warn' })
const read = (file) => readFileSync('dist/offline/' + file, 'utf8')
let html = read('index.html').replace(
  /<link rel="stylesheet"[^>]+href="([^"]+)">/,
  (_, path) => '<style>' + read(path) + '</style>',
)
html = html.replace(
  /<script type="module"[^>]+src="([^"]+)"><\/script>/,
  (_, path) => '<script type="module">' + read(path).replaceAll('</script', '<\\/script') + '</script>',
)
const notices = readFileSync('public/NOTICES.txt', 'utf8')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
html = html.replace('</body>', () => '<pre hidden id="licenses">' + notices + '</pre></body>')
writeFileSync('dist/Sansery.html', html)
rmSync('dist/offline', { recursive: true })
