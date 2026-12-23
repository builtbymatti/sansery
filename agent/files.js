/** Builds fonts and puts them on disk. */
import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { unzipSync } from 'fflate'
import { build } from '../engine/node.js'
import { slug } from '../engine/design.js'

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
/** Without a folder the font gets a new one. In a given folder, files with the same name are replaced. */
export async function save(design, format, options, folder) {
  const { data, filename } = await build(design, format, options)
  const files = filename.endsWith('.zip') ? unzipSync(data) : { [filename]: data }
  const to = folder ? resolve(folder) : await fresh(slug(design))
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(to, name)), { recursive: true })
    await writeFile(join(to, name), content)
  }
  return { folder: to, files: Object.keys(files) }
}
