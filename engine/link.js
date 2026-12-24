/**
 * A design as one readable line. It is the part after # in every link to the editor:
 *
 *   name=Canal+Sans&weight=700&features=ss05,ss06&a:weight=30&a@12=4,-10&A+V=-20
 *
 * a:weight is an offset for one letter, a@12 a moved point and A+V a kerning pair. Whatever equals
 * the default is left out, so changing a default would change every link that is already out there.
 */
import { controls, initial, parseDesign } from './design.js'

/** Where links lead, so that anybody can open them. */
export const publicEditor = 'https://www.sansery.com/editor/'
/** Added to errors about links, as the reason is outside of this text. */
export const newer = 'The link is damaged or comes from a newer version of Sansery.'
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
const record = (v) => v && typeof v === 'object' && !Array.isArray(v)
/**
 * Versions differ from computer to computer, and links get cut off on the way. With a list in `left`
 * the rest of the design still opens, and the list names what this version could not read.
 * Without one, a design has to be complete.
 */
function settle(raw, left) {
  if (!left) return parseDesign(raw)
  try {
    return parseDesign(raw)
  } catch (e) {
    if (!record(raw) || !raw.name) throw e
  }
  const out = {}
  const fits = (part) => {
    try {
      return !!parseDesign({ name: 'A', ...part })
    } catch {
      return false
    }
  }
  const take = (label, part) => fits(part) || (left.push(label), false)
  const plain = String(raw.name)
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9 -]/g, '')
    .slice(0, 40)
  out.name = take('name', { name: raw.name })
    ? raw.name
    : fits({ name: plain })
      ? plain
      : 'Untitled Sans'
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'name') continue
    if (lists.includes(key) && Array.isArray(value)) {
      const list = (out[key] = [])
      for (const one of value) if (take(String(one), { [key]: [...list, one] })) list.push(one)
    } else if ((key === 'glyphs' || key === 'points') && record(value)) {
      out[key] = {}
      for (const [letter, edits] of Object.entries(value))
        for (const [what, v] of Object.entries(edits ?? {}))
          if (
            take(`${key === 'points' ? 'point ' : ''}${what} of ${letter}`, {
              [key]: { [letter]: { [what]: v } },
            })
          )
            (out[key][letter] ??= {})[what] = v
    } else if (key === 'pairs' && record(value)) {
      out.pairs = {}
      for (const [pair, v] of Object.entries(value))
        if (take(pair, { pairs: { [pair]: v } })) out.pairs[pair] = v
    } else if (take(key, { [key]: value })) out[key] = value
    // A value beyond the range becomes the nearest one there is.
    else if (Object.hasOwn(controls, key) && Number.isFinite(value))
      out[key] = Math.round(Math.min(controls[key].max, Math.max(controls[key].min, value)))
  }
  return parseDesign(out)
}
function fromLine(line, left) {
  /** Names come from outside, so they never touch a normal object. */
  const design = Object.create(null)
  const inside = (part, letter) =>
    ((design[part] ??= Object.create(null))[letter] ??= Object.create(null))
  const take = (part) => {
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
  for (const part of line.replaceAll('&amp;', '&').split('&'))
    try {
      if (part) take(part)
    } catch (e) {
      if (!left) throw e
      // The name is checked again below, where it gets replaced.
      if (part.startsWith('name=')) design.name = '?'
      else left.push(part.split('=')[0])
    }
  return settle(design, left)
}
/**
 * Reads a design from an object, a link, a line of settings, JSON, or any text that holds one of them.
 * Pass an array as `left` to open what is readable. It then names what is missing, so say it.
 */
export function readDesign(from, left) {
  if (typeof from !== 'string') return settle(from, left)
  // Links looked like this before December 2026.
  const old = from.match(/#design=([^\s"'<>)\]]+)/),
    line = from.match(/(?:^|[#\s"'`(<])(name=[^\s"'`<>)\]]+)/)
  if (old || line)
    try {
      return old
        ? settle(JSON.parse(decodeURIComponent(old[1])), left)
        : fromLine(line[1].replace(/[.,;:!?]+$/, ''), left)
    } catch (e) {
      if (e instanceof SyntaxError || e instanceof URIError) throw Error(newer)
      throw Error(e.message.replace(/\.?$/, '. ') + newer)
    }
  const start = from.indexOf('{'),
    end = from.lastIndexOf('}')
  if (start < 0 || end < start) throw SyntaxError('There is no Sansery design in this text.')
  const raw = JSON.parse(from.slice(start, end + 1))
  // Any other file has settings of its own, often a name among them.
  const own = Object.keys(raw ?? {}).filter((k) => k in initial)
  if (!own.length || (own.length === 1 && own[0] === 'name' && Object.keys(raw).length > 1))
    throw SyntaxError('There is no Sansery design in this text.')
  return settle(raw, left)
}
