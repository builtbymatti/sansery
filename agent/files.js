/** Builds fonts and puts them on disk. */
import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { unzipSync } from 'fflate'
import { Resvg } from '@resvg/resvg-js'
import { build, engine } from '../engine/node.js'
import { lacking, picture } from '../engine/picture.js'
import { slug, weights } from '../engine/design.js'

export const formats = ['kit', 'family', 'variable', 'ttf', 'woff2', 'svg', 'picture', 'html', 'json']

/** The settings of an agent never pass through a shell, so ~ arrives as it was typed. */
const path = (folder) => resolve(folder.replace(/^~(?=$|[\\/])/, () => homedir()))
/** Finished fonts go where people find them, not into the package folder. */
const home = () => path(process.env.SANSERY_OUT || '~/Sansery')
/** 700, "700" and "bold" are the same weight. */
export function cut(weight) {
  const wanted = String(weight)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
  const found = Object.entries(weights).find(([n, label]) => [n, label.toLowerCase()].includes(wanted))
  if (found) return Number(found[0])
  const all = Object.entries(weights).map(([n, label]) => `${n} ${label}`)
  throw Error(`There is no weight "${weight}". A family can have ${all.join(', ')}.`)
}
/** ~/Sansery/CanalSans, then CanalSans-2. Earlier fonts are never touched. */
async function fresh(name) {
  await mkdir(home(), { recursive: true })
  for (let i = 1; ; i++) {
    const folder = join(home(), name + (i > 1 ? '-' + i : ''))
    try {
      await mkdir(folder)
      return folder
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
  }
}
/** An SVG as pixels. The engine draws all letters, so no installed font is needed. */
export const toPng = (svg) => new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng()
/** Words to draw. Letters the typeface doesn't have would only turn into placeholders. */
export async function words(design, text) {
  const reason = lacking(await engine(), design, text)
  if (reason) throw Error(reason)
  return text.normalize('NFC')
}
/** A poster of the typeface. With a design to compare it to, it shows both. */
export const poster = async (design, options = {}) =>
  toPng(
    picture(await engine(), design, {
      ...options,
      layout: options.layout ?? (options.before && 'compare'),
    }),
  )

/**
 * Without a folder the font gets a new one. In a given folder, files with the same name are replaced.
 * Without a format it is a family if weights or italics are wanted, and one cut if not.
 */
export async function save(design, format, options, folder) {
  const { styles, italics } = options
  format ??= styles?.length || italics ? 'family' : 'kit'
  if (!formats.includes(format)) throw Error('The formats are ' + formats.join(', ') + '.')
  if (format === 'variable' && styles?.length)
    throw Error('A variable font has every weight in one file. Leave the weights out.')
  if ((styles?.length && format !== 'family') || (italics && !['family', 'variable'].includes(format)))
    throw Error(`Several weights and italics come as a family, not as ${format}.`)
  if (options.text && ['svg', 'picture'].includes(format))
    options = { ...options, text: await words(design, options.text) }
  const { data, filename } =
    format === 'picture'
      ? { data: await poster(design, options), filename: slug(design) + '-picture.png' }
      : await build(design, format, options)
  const files = filename.endsWith('.zip') ? unzipSync(data) : { [filename]: data }
  const to = folder ? path(folder) : await fresh(slug(design))
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(to, name)), { recursive: true })
    await writeFile(join(to, name), content)
  }
  return { folder: to, files: Object.keys(files) }
}
