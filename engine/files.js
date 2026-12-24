/** Turns a design into downloadable files. Shared by the worker, Node and the MCP server. */
import { init as initWoff, encode } from 'woff2-encode-wasm'
import { strToU8, zipSync } from 'fflate'
import { writeFont } from './font.js'
import { specimen } from './specimen.js'
import { lineSVG } from './text.js'
import { parseDesign, slug, weights } from './design.js'

const face = (d, file, weight, style) => `@font-face {
  font-family: "${d.name}";
  src: url("./${file}.woff2") format("woff2");
  font-display: swap;
  font-weight: ${weight};
  font-style: ${style};
}
`
/** The members of a family export, with the design's own weight left out. */
export function members(d, { styles = [400, 700], italics = false } = {}) {
  const upright = italics && d.slant > 0 ? 0 : d.slant,
    lean = d.slant > 0 ? d.slant : 12
  return [...new Set(styles)]
    .sort((a, b) => a - b)
    .flatMap((weight) => {
      const label = weights[weight]
      if (!label) throw Error('Unknown weight ' + weight)
      const roman = { design: { ...d, weight, slant: upright }, style: label, weight, slope: 'normal' }
      if (!italics) return [roman]
      const name = label === 'Regular' ? 'Italic' : label + ' Italic'
      return [roman, { design: { ...d, weight, slant: lean }, style: name, weight, slope: 'italic' }]
    })
}
/** Formats: ttf, woff2, json, html (specimen), svg (one line), kit (one cut) and family (several weights). */
export async function makeFile(raw, format, { studio, woff, license }, options) {
  const d = parseDesign(raw),
    name = slug(d)
  const recipe = strToU8(JSON.stringify(d, null, 2) + '\n')
  if (format === 'json') return { data: recipe, filename: name + '.json' }
  if (format === 'svg')
    return { data: strToU8(lineSVG(studio, d, options?.text || d.name)), filename: name + '.svg' }
  if (!['ttf', 'woff2', 'kit', 'html', 'family'].includes(format)) throw Error('Unknown file format.')
  const web = async (ttf) => {
    await initWoff(woff)
    return encode(ttf)
  }
  if (format === 'family') {
    const files = { [name + '.json']: recipe, 'OFL.txt': strToU8(license) }
    let css = ''
    for (const { design, style, weight, slope } of members(d, options)) {
      const file = name + '-' + style.replace(/ /g, ''),
        ttf = writeFont(studio, design, { style })
      files['ttf/' + file + '.ttf'] = ttf
      files['web/' + file + '.woff2'] = await web(ttf)
      css += face(d, file, weight, slope)
    }
    files['web/font.css'] = strToU8(css)
    return { data: zipSync(files, { level: 3 }), filename: name + '-family.zip' }
  }
  const ttf = writeFont(studio, d)
  if (format === 'ttf') return { data: ttf, filename: name + '.ttf' }
  const small = await web(ttf)
  if (format === 'woff2') return { data: small, filename: name + '.woff2' }
  const demo = specimen(d, small, license)
  if (format === 'html') return { data: strToU8(demo), filename: name + '.html' }
  return {
    filename: name + '.zip',
    data: zipSync(
      {
        [name + '.ttf']: ttf,
        [name + '.woff2']: small,
        [name + '.json']: recipe,
        // One cut stands in for every weight, or a browser smears its own bold over it in headings.
        'font.css': strToU8(face(d, name, '100 900', 'normal')),
        'specimen.html': strToU8(demo),
        'OFL.txt': strToU8(license),
      },
      { level: 3 },
    ),
  }
}
