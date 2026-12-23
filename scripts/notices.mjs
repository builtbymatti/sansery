import { readFileSync, writeFileSync } from 'node:fs'
const deps = [
  'LICENSE',
  'engine/OFL.txt',
  'engine/LICENSE',
  ...[
    '@fontsource-variable/host-grotesk',
    '@fontsource-variable/geist-mono',
    'fflate',
    'woff2-encode-wasm',
  ].map((dep) => 'node_modules/' + dep + '/LICENSE'),
  'engine/woff2-license.txt',
  'engine/brotli-license.txt',
]
const notices = deps
  .map((file) => file + '\n\n' + readFileSync(file, 'utf8').trim())
  .join('\n\n---------------------------------------\n\n')
writeFileSync('public/NOTICES.txt', notices + '\n')
