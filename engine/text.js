/** Sets a line of text as vector outlines. Used for proofs, previews and SVG export. */
import { charmap, kerning } from './font.js'
import { bounds } from './geometry.js'

const n = (v) => String(Math.round(v * 100) / 100)
/** SVG path data. Outlines are y-up, SVG is y-down. */
export function pathData(contours, x = 0, y = 0, k = 1) {
  let d = ''
  for (const c of contours) {
    if (!c.length) continue
    d += 'M' + n(x + c[0].x0 * k) + ' ' + n(y - c[0].y0 * k)
    for (const s of c)
      d += s.q
        ? 'Q' + n(x + s.x1 * k) + ' ' + n(y - s.y1 * k) + ' ' + n(x + s.x2 * k) + ' ' + n(y - s.y2 * k)
        : 'L' + n(x + s.x2 * k) + ' ' + n(y - s.y2 * k)
    d += 'Z'
  }
  return d
}
/** Glyphs of a line with their positions in thousandths of the font size. */
export function setLine(studio, design, text) {
  const { m } = studio,
    map = charmap(m, design.features),
    kern = kerning(studio, design)
  const glyphs = []
  let x = 0,
    last = null
  for (const ch of text) {
    const id = map.get(ch.codePointAt(0)) ?? 0
    const name = m.glyphs[id],
      g = studio.draw(name, design)
    if (last !== null) x += kern(last, id)
    glyphs.push({ ch, name, id, x, advance: g.advance })
    x +=
      Math.max(0, g.advance) +
      (name === 'space' || name === 'uni00A0' ? design.wordSpace * (1 - design.mono / 100) : 0)
    last = id
  }
  return { glyphs, width: x }
}
export function linePath(studio, design, text, x = 0, y = 0, k = 1) {
  const line = setLine(studio, design, text)
  return {
    ...line,
    d: line.glyphs.map((g) => pathData(studio.flatten(g.name, design), x + g.x * k, y, k)).join(''),
  }
}
/** A tightly cropped SVG file of one line. */
export function lineSVG(studio, design, text, size = 1000) {
  const k = size / 1000,
    line = setLine(studio, design, text)
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const g of line.glyphs) {
    const c = studio.flatten(g.name, design)
    if (!c.length) continue
    const b = bounds(c)
    box[0] = Math.min(box[0], b[0] + g.x)
    box[1] = Math.min(box[1], b[1])
    box[2] = Math.max(box[2], b[2] + g.x)
    box[3] = Math.max(box[3], b[3])
  }
  if (box[0] > box[2]) throw Error('There is nothing to draw in this text.')
  const { d } = linePath(studio, design, text, -box[0] * k, box[3] * k, k)
  const w = n((box[2] - box[0]) * k),
    h = n((box[3] - box[1]) * k)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}"/></svg>\n`
}
