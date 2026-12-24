/** Builds fonts and puts them on disk. */
import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { unzipSync } from 'fflate'
import { Resvg } from '@resvg/resvg-js'
import { build, engine } from '../engine/node.js'
import { picture } from '../engine/picture.js'
import { slug } from '../engine/design.js'

export const formats = ['kit', 'family', 'ttf', 'woff2', 'svg', 'picture', 'html', 'json']

/** Finished fonts go where people find them, not into the package folder. */
const home = () => resolve(process.env.SANSERY_OUT || join(homedir(), 'Sansery'))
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
/** A poster of the typeface. With a design to compare it to, it shows both. */
export const poster = async (design, options = {}) =>
  toPng(
    picture(await engine(), design, {
      ...options,
      layout: options.layout ?? (options.before && 'compare'),
    }),
  )

/** Without a folder the font gets a new one. In a given folder, files with the same name are replaced. */
export async function save(design, format, options, folder) {
  if (!formats.includes(format)) throw Error('The formats are ' + formats.join(', ') + '.')
  const { data, filename } =
    format === 'picture'
      ? { data: await poster(design, options), filename: slug(design) + '-picture.png' }
      : await build(design, format, options)
  const files = filename.endsWith('.zip') ? unzipSync(data) : { [filename]: data }
  const to = folder ? resolve(folder) : await fresh(slug(design))
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(to, name)), { recursive: true })
    await writeFile(join(to, name), content)
  }
  return { folder: to, files: Object.keys(files) }
}
