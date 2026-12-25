/** The frame of the font tables that hold rules for text: GPOS for places, GSUB for other drawings. */
import { strToU8 } from 'fflate'
import { Bytes } from './bytes.js'

/**
 * `lookups` lists the tag of a feature, the type of the rules and the tables that hold them. `extension`
 * is the type for rules that sit far away: 9 in GPOS, 7 in GSUB.
 */
export function layoutTable(lookups, extension) {
  const features = [...new Set(lookups.map(([tag]) => tag))]
    .sort()
    .map((tag) => [tag, lookups.flatMap(([t], i) => (t === tag ? [i] : []))])
  const b = new Bytes(8192)
  b.u16(1, 0, 0, 0, 0)
  b.view.setUint16(4, b.length)
  // Default and Latin scripts share one language system.
  const scripts = b.length
  b.u16(2)
  b.bytes(strToU8('DFLT'))
  b.u16(14)
  b.bytes(strToU8('latn'))
  b.u16(14)
  b.u16(4, 0)
  b.u16(0, 0xffff, features.length, ...features.map((_, i) => i))
  if (b.length - scripts !== 14 + 4 + 6 + features.length * 2)
    throw Error('Unexpected script table size.')
  const featureAt = b.length
  b.view.setUint16(6, featureAt)
  b.u16(features.length)
  let next = 2 + features.length * 6
  for (const [tag, list] of features) {
    b.bytes(strToU8(tag))
    b.u16(next)
    next += 4 + list.length * 2
  }
  for (const [, list] of features) b.u16(0, list.length, ...list)
  const lookupAt = b.length
  b.view.setUint16(8, lookupAt)
  b.u16(lookups.length, ...lookups.map(() => 0))
  // Extension records keep every offset inside 16 bits.
  const links = []
  lookups.forEach(([, type, subs], i) => {
    const at = b.length
    b.view.setUint16(lookupAt + 2 + i * 2, at - lookupAt)
    b.u16(extension, 0, subs.length, ...subs.map((_, j) => 6 + subs.length * 2 + j * 8))
    for (const s of subs) {
      links.push([b.length, s])
      b.u16(1, type)
      b.u32(0)
    }
  })
  for (const [at, s] of links) {
    b.pad(4)
    b.view.setUint32(at + 4, b.length - at)
    b.bytes(s.done())
  }
  return b.done()
}
