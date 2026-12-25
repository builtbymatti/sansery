/** Turns a design into downloadable files. Shared by the worker, Node and the MCP server. */
import { init as initWoff, encode } from 'woff2-encode-wasm'
import { strToU8, zipSync } from 'fflate'
import { writeFont } from './font.js'
import { specimen } from './specimen.js'
import { lineSVG } from './text.js'
import { parseDesign, slug, weights } from './design.js'
import { licenseOf } from './sources.js'
import { writeVariable } from './variable.js'

const face = (family, file, weight, style = 'normal') => `@font-face {
  font-family: "${family}";
  src: url("./${file}.woff2") format("woff2");
  font-display: swap;
  font-weight: ${weight};
  font-style: ${style};
}
`
/** The upright design of a family and its italic. A design that leans already is the italic one. */
const slopes = (d) => {
  const leans = d.slant > 0
  return [
    { ...d, slant: leans ? 0 : d.slant },
    { ...d, slant: leans ? d.slant : 12 },
  ]
}
/** The members of a family export, with the design's own weight left out. */
export function members(d, { styles = [400, 700], italics = false } = {}) {
  const [upright, italic] = italics ? slopes(d) : [d]
  return [...new Set(styles)]
    .sort((a, b) => a - b)
    .flatMap((weight) => {
      const label = weights[weight]
      if (!label) throw Error('Unknown weight ' + weight)
      const roman = { design: { ...upright, weight }, style: label, weight, slope: 'normal' }
      if (!italics) return [roman]
      const name = label === 'Regular' ? 'Italic' : label + ' Italic'
      return [roman, { design: { ...italic, weight }, style: name, weight, slope: 'italic' }]
    })
}
/**
 * Formats: ttf, woff2, json, html (specimen), svg (one line), variable (every weight in one file), kit (one
 * cut and the variable font) and family (several weights as files of their own).
 */
export async function makeFile(raw, format, { studio, woff, license }, options) {
  const d = parseDesign(raw),
    name = slug(d),
    terms = licenseOf(d, license)
  const recipe = strToU8(JSON.stringify(d, null, 2) + '\n')
  if (format === 'json') return { data: recipe, filename: name + '.json' }
  if (format === 'svg')
    return { data: strToU8(lineSVG(studio, d, options?.text || d.name)), filename: name + '.svg' }
  if (!['ttf', 'woff2', 'variable', 'kit', 'html', 'family'].includes(format))
    throw Error('Unknown file format.')
  const web = async (ttf) => {
    await initWoff(woff)
    return encode(ttf)
  }
  const pack = (files, ending = '') => ({
    data: zipSync({ ...files, [name + '.json']: recipe, 'OFL.txt': strToU8(terms) }, { level: 3 }),
    filename: name + ending + '.zip',
  })
  if (format === 'family') {
    const files = {}
    let css = ''
    for (const { design, style, weight, slope } of members(d, options)) {
      const file = name + '-' + style.replace(/ /g, ''),
        ttf = writeFont(studio, design, { style })
      files['ttf/' + file + '.ttf'] = ttf
      files['web/' + file + '.woff2'] = await web(ttf)
      css += face(d.name, file, weight, slope)
    }
    files['web/font.css'] = strToU8(css)
    return pack(files, '-family')
  }
  if (format === 'ttf') return { data: writeFont(studio, d), filename: name + '.ttf' }
  if (format === 'woff2') return { data: await web(writeFont(studio, d)), filename: name + '.woff2' }
  /** The variable font with its web version and its rules, upright and, if wanted, italic. */
  const every = async (italics) => {
    const files = {}
    let css = `/* Every weight from 200 to 900 in one file. As designed, it has the font-weight ${d.weight}. */\n`
    for (const [i, design] of (italics ? slopes(d) : [d]).entries()) {
      const file = name + 'Variable' + (i ? '-Italic' : ''),
        ttf = writeVariable(studio, design, { italic: italics ? !!i : null })
      files[file + '.ttf'] = ttf
      files[file + '.woff2'] = await web(ttf)
      css += face(d.name + ' Variable', file, '200 900', i ? 'italic' : 'normal')
    }
    return { files, css: strToU8(css), first: files[name + 'Variable.woff2'] }
  }
  const all = await every(format === 'variable' && options?.italics),
    demo = strToU8(specimen(d, all.first, terms))
  if (format === 'html') return { data: demo, filename: name + '.html' }
  if (format === 'variable')
    return pack({ ...all.files, 'font.css': all.css, 'specimen.html': demo }, '-variable')
  const ttf = writeFont(studio, d)
  return pack({
    [name + '.ttf']: ttf,
    [name + '.woff2']: await web(ttf),
    // One cut stands in for every weight, or a browser smears its own bold over it in headings.
    'font.css': strToU8(face(d.name, name, '100 900')),
    ...all.files,
    'variable.css': all.css,
    'specimen.html': demo,
  })
}
