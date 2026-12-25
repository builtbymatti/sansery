/** Draws the fonts of the front page with Sansery and keeps only the characters it needs. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { init, encode } from 'woff2-encode-wasm'
import { engine } from '../engine/node.js'
import { charmap } from '../engine/characters.js'
import { writeFont } from '../engine/font.js'
import { initial, parseDesign } from '../engine/design.js'
import { pageFonts } from '../site/fonts.js'
const chars =
  ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;!?\'"’‘“”„()[]{}<>/\\|@#%&*+-=_~^$€£`°§×–…©äöüÄÖÜßéèêáàâçñøåÅØÉ\u00a0'
const studio = await engine()
await init(readFileSync(new URL(import.meta.resolve('woff2-encode-wasm/encoder.wasm'))))
mkdirSync('site/fonts', { recursive: true })
for (const [name, look] of Object.entries(pageFonts)) {
  const d = parseDesign({ ...initial, ...look, name: 'Sansery ' + name })
  const map = charmap(studio.m, d.features)
  const only = new Set([...chars].map((c) => map.get(c.codePointAt(0))).filter((id) => id !== undefined))
  const data = await encode(writeFont(studio, d, { only }))
  writeFileSync(`site/fonts/${name.toLowerCase()}.woff2`, data)
  console.log(name, (data.length / 1024).toFixed(1) + ' KB')
}
