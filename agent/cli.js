#!/usr/bin/env node
/** npx sansery-mcp: an MCP server for agents, the editor for people, and a build command for both. */
import { spawn } from 'node:child_process'
import { parseArgs, styleText } from 'node:util'
import { keep, local, ready, version } from './editor.js'

const help = `Sansery ${version}

npx sansery-mcp                  opens the editor on this computer
npx sansery-mcp build "<link>"   builds the font files from an editor link or a saved design file

Options for build
  --format    kit (default), family, variable, ttf, woff2, svg, picture, html or json
  --weights   for a family, such as 400,700
  --italics   adds italics to a family or a variable font
  --text      the words for svg and picture
  --layout    for a picture: word (default), letter or compare
  --before    for a picture: the link of an earlier design, to show both
  --square    for a picture: as high as wide
  --light     for a picture: black and white swapped
  --out       folder for the files. Without it they go to a new folder in ~/Sansery

As an MCP server
  Claude Code   claude mcp add --scope user sansery -- npx -y sansery-mcp
  Codex         codex mcp add sansery -- npx -y sansery-mcp
  Others        command "npx", arguments "-y" and "sansery-mcp"

Settings, as environment variables
  SANSERY_OUT      the folder for fonts instead of ~/Sansery
  SANSERY_EDITOR   where links lead: "local" for the editor on this computer,
                   or the address of one you host. Without it, www.sansery.com
`
async function build(source, options) {
  const { newer, readDesign } = await import('../engine/link.js')
  const { cut, save } = await import('./files.js')
  const { readFile } = await import('node:fs/promises')
  if (!source) throw Error('Add the link, in quotes: npx sansery-mcp build "<link>"')
  const from = source.endsWith('.json') ? await readFile(source, 'utf8') : source
  const read = (from) => {
    try {
      return readDesign(from)
    } catch (e) {
      if (!e.message.endsWith(newer)) throw e
      throw Error(e.message + '\nThe newest one is npx -y sansery-mcp@latest build "<link>"')
    }
  }
  const design = read(from)
  const posing = options.layout || options.before || options.square || options.light
  const { folder, files } = await save(
    design,
    options.format ?? (posing ? 'picture' : undefined),
    {
      italics: options.italics,
      text: options.text,
      ...(options.weights && { styles: options.weights.split(',').map(cut) }),
      layout: options.layout,
      shape: options.square ? 'square' : 'wide',
      light: options.light,
      before: options.before && read(options.before),
    },
    options.out,
  )
  console.log([`${design.name} is in ${folder}`, ...files.map((f) => '  ' + f)].join('\n'))
}
/** Shows an address in the browser. BROWSER=none keeps it closed. */
function show(address) {
  if (process.env.BROWSER === 'none') return
  const [command, ...rest] =
    { darwin: ['open'], win32: ['rundll32', 'url.dll,FileProtocolHandler'] }[process.platform] ??
    (process.env.DISPLAY || process.env.WAYLAND_DISPLAY ? ['xdg-open'] : [])
  if (!command) return
  // Without a browser the address in the terminal is enough.
  spawn(command, [...rest, address], { stdio: 'ignore', detached: true })
    .on('error', () => {})
    .unref()
}
async function open() {
  if (!ready()) throw Error('The editor is not built yet. Run npm run build first.')
  const address = await local()
  keep()
  console.log(`
  ${styleText('bold', 'Sansery')} is running at ${styleText('underline', address)}

  To let your agent design with you, add it once:
    Claude Code   claude mcp add --scope user sansery -- npx -y sansery-mcp
    Codex         codex mcp add sansery -- npx -y sansery-mcp
    Others        command "npx", arguments "-y" and "sansery-mcp"

  Ctrl C stops the editor. Your work stays in the browser.
`)
  show(address)
}
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      format: { type: 'string' },
      weights: { type: 'string' },
      italics: { type: 'boolean' },
      text: { type: 'string' },
      layout: { type: 'string' },
      square: { type: 'boolean' },
      light: { type: 'boolean' },
      before: { type: 'string' },
      out: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  })
  const [command, source] = positionals
  if (values.help || command === 'help') console.log(help)
  else if (values.version) console.log(version)
  else if (command === 'build') await build(source, values)
  else if (command) throw Error(`There is no command "${command}". Try npx sansery-mcp --help`)
  // Agents talk through a pipe. A person sits at a terminal.
  else if (process.stdin.isTTY) await open()
  else await import('./mcp.js')
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
