/**
 * A design as one readable line. It is the part after # in every link to the editor:
 *
 *   name=Canal+Sans&weight=700&features=ss05,ss06&a:weight=30&a@12=4,-10&A+V=-20
 *
 * a:weight is an offset for one letter, a@12 a moved point and A+V a kerning pair. Whatever equals
 * the default is left out, so changing a default would change every link that is already out there.
 */
import { controls, initial, parseDesign } from './design.js'

const lists = ['features', 'locks']
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** Only what differs from the defaults, as an object. */
export function brief(design) {
  const out = { name: design.name }
  for (const [k, v] of Object.entries(design)) if (k in initial && !same(v, initial[k])) out[k] = v
  return out
}
export function toLine(design) {
  const out = ['name=' + design.name]
  for (const k of Object.keys(controls)) if (design[k] !== initial[k]) out.push(k + '=' + design[k])
  for (const k of lists) if (design[k].length) out.push(k + '=' + design[k].join())
  for (const [g, edits] of Object.entries(design.glyphs))
    for (const [k, v] of Object.entries(edits)) out.push(`${g}:${k}=${v}`)
  for (const [g, moves] of Object.entries(design.points))
    for (const [i, move] of Object.entries(moves)) out.push(`${g}@${i}=${move.join()}`)
  for (const [pair, v] of Object.entries(design.pairs)) out.push(pair + '=' + v)
  return out.join('&').replaceAll(' ', '+')
}
function fromLine(line) {
  const design = {}
  /** Letter names come from outside, so they never touch a normal object. */
  const inside = (part, letter) =>
    ((design[part] ??= Object.create(null))[letter] ??= Object.create(null))
  for (const part of line.replaceAll('&amp;', '&').split('&')) {
    if (!part) continue
    const at = part.indexOf('='),
      [key, value] = [part.slice(0, at), part.slice(at + 1)].map((s) =>
        decodeURIComponent(s.replaceAll('+', ' ')),
      )
    const number = (s) => {
      if (at < 1 || !/^-?\d+(\.\d+)?$/.test(s)) throw Error('Unreadable value: ' + part)
      return Number(s)
    }
    const [, letter, sign, what] = key.match(/^([^:@]+)([:@])(.+)$/) ?? []
    if (key === 'name') design.name = value
    else if (lists.includes(key)) design[key] = value.split(',').filter(Boolean)
    else if (sign === ':') inside('glyphs', letter)[what] = number(value)
    else if (sign === '@') inside('points', letter)[what] = value.split(',').map(number)
    else if (key.includes(' ')) (design.pairs ??= Object.create(null))[key] = number(value)
    else design[key] = number(value)
  }
  return parseDesign(design)
}
/** Reads a design from an object, a link, a line of settings, JSON, or any text that holds one of them. */
export function readDesign(from) {
  if (typeof from !== 'string') return parseDesign(from)
  // Links looked like this before December 2026.
  const old = from.match(/#design=([^\s"'<>)\]]+)/)
  if (old) return parseDesign(JSON.parse(decodeURIComponent(old[1])))
  const line = from.match(/(?:^|[#\s"'`(<])(name=[^\s"'`<>)\]]+)/)
  if (line) return fromLine(line[1].replace(/[.,;:!?]+$/, ''))
  const start = from.indexOf('{'),
    end = from.lastIndexOf('}')
  if (start < 0 || end < start) throw SyntaxError('There is no Sansery design in this text.')
  return parseDesign(JSON.parse(from.slice(start, end + 1)))
}
