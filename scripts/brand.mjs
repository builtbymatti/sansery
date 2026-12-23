/** Writes every file of the logo from one drawing: a solid block that two cuts turn into an S. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { engine } from '../engine/node.js'
import { initial, parseDesign } from '../engine/design.js'
import { linePath } from '../engine/text.js'
import { bounds } from '../engine/geometry.js'
import { pageFonts } from '../site/fonts.js'

const ink = '#0d0d0c',
  paper = '#f4f5f1'
/** `deep` is where the upper cut ends, `open` its width. The lower cut is the upper one turned round. */
const cut = (deep, open) => {
  const rise = 8,
    stem = 12,
    edge = deep - rise
  const down = (v) => 48 - v
  return `M0 0H48V${edge}L${stem} ${deep}V${deep + open}L48 ${edge + open}V48H0V${down(edge)}L${down(stem)} ${down(deep)}V${down(deep + open)}L0 ${down(edge + open)}Z`
}
const mark = cut(15, 6.5)
/** Under 24 pixels the cuts open a little, so they stay clear. */
const small = cut(15, 7.5)
const svg = (box, body, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"${extra}>${body}</svg>\n`
const png = (text, width) => new Resvg(text, { fitTo: { mode: 'width', value: width } }).render().asPng()

mkdirSync('brand', { recursive: true })
mkdirSync('site/public', { recursive: true })
writeFileSync('brand/mark.svg', svg('0 0 48 48', `<path d="${mark}"/>`, ' fill="currentColor"'))
writeFileSync('brand/mark-small.svg', svg('0 0 48 48', `<path d="${small}"/>`, ' fill="currentColor"'))

/* Mark and name. The name is drawn by Sansery itself, and the block is as deep as its letters. */
const studio = await engine()
const d = parseDesign({ ...initial, ...pageFonts.Medium, name: 'Sansery' })
const { cap, desc } = studio.draw('H', d).metrics
const k = 48 / (cap + 160),
  base = 48 - 80 * k
const word = linePath(studio, d, 'Sansery', 0, base, k)
const first = bounds(studio.flatten('S', d))[0] * k
const name = linePath(studio, d, 'Sansery', 48 + 22 - first, base, k)
const wide = Math.ceil(48 + 22 - first + word.width * k)
writeFileSync(
  'brand/lockup.svg',
  svg(
    `0 0 ${wide} ${Math.ceil(base - desc * k)}`,
    `<path d="${mark}"/><path d="${name.d}"/>`,
    ' fill="currentColor"',
  ),
)

/* Browser tab: the bare mark, black or white like the browser around it. */
const tab = svg(
  '0 0 48 48',
  `<style>path{fill:${ink}}@media(prefers-color-scheme:dark){path{fill:${paper}}}</style><path d="${small}"/>`,
)
writeFileSync('site/public/icon.svg', tab)
/* Older browsers get pictures. Their cuts are filled, so they show on any tab. */
const solid = svg('0 0 48 48', `<path fill="#fff" d="M0 0H48V48H0Z"/><path fill="${ink}" d="${small}"/>`)
const sizes = [16, 32, 48].map((size) => ({ size, data: png(solid, size) }))
const head = Buffer.alloc(6 + 16 * sizes.length)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(sizes.length, 4)
let at = head.length
sizes.forEach(({ size, data }, i) => {
  const o = 6 + 16 * i
  head.writeUInt8(size, o)
  head.writeUInt8(size, o + 1)
  head.writeUInt16LE(1, o + 4)
  head.writeUInt16LE(32, o + 6)
  head.writeUInt32LE(data.length, o + 8)
  head.writeUInt32LE(at, o + 12)
  at += data.length
})
writeFileSync('site/public/favicon.ico', Buffer.concat([head, ...sizes.map((s) => s.data)]))
/* Home screens and profile pictures need a full square. */
const tile = svg(
  '0 0 96 96',
  `<path fill="${ink}" d="M0 0H96V96H0Z"/><g transform="translate(24 24)"><path fill="${paper}" d="${mark}"/></g>`,
)
writeFileSync('site/public/apple-touch-icon.png', png(tile, 180))
writeFileSync('brand/avatar.png', png(tile, 1024))
console.log('mark ', mark)
console.log('small', small)
console.log(
  'tab  ',
  'data:image/svg+xml,' +
    encodeURIComponent(tab.trim())
      .replace(/%20/g, ' ')
      .replace(/%3D/g, '=')
      .replace(/%2F/g, '/')
      .replace(/%3A/g, ':')
      .replace(/%22/g, "'"),
)
