/** Serves the editor on this computer, so a link can open it with a design inside. */
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { toLine } from '../engine/link.js'

export const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const page = new URL('../dist/Sansery.html', import.meta.url)
/** S A N S on a phone keypad. A fixed address keeps old links alive, and the browser keeps your presets. */
const home = 7267
const host = '127.0.0.1'
const mark = 'sansery ' + version

async function answer(req, res) {
  const path = new URL(req.url, 'http://x').pathname
  if (req.method !== 'GET' || !['/', '/version'].includes(path)) return res.writeHead(404).end()
  try {
    const body = path === '/' ? await readFile(page) : mark
    res.writeHead(200, {
      'content-type': (path === '/' ? 'text/html' : 'text/plain') + '; charset=utf-8',
      'cache-control': 'no-cache',
    })
    res.end(body)
  } catch {
    res
      .writeHead(500, { 'content-type': 'text/plain' })
      .end('The editor is not built yet: npm run build')
  }
}
/** The agent decides how long this runs, so neither the server nor an open tab keeps the process alive. */
const listen = (at) =>
  new Promise((done, fail) => {
    const server = createServer(answer).unref()
    server.on('connection', (socket) => socket.unref())
    server.once('error', fail)
    server.listen(at, host, () => done(server.address().port))
  })
/** Another agent on this computer may already serve the same editor. */
async function shared() {
  try {
    const res = await fetch(`http://${host}:${home}/version`, { signal: AbortSignal.timeout(800) })
    return (await res.text()) === mark
  } catch {
    return false
  }
}
let port = 0,
  looking = null
async function look() {
  try {
    port = await listen(home)
  } catch {
    // Not ours, so ask again next time: the other agent may be gone by then.
    if (await shared()) return `http://localhost:${home}/`
    try {
      port = await listen(0)
    } catch {
      return page.href
    }
  }
  return `http://localhost:${port}/`
}
/** Address of an editor that answers right now. */
export function editor() {
  const elsewhere = process.env.SANSERY_EDITOR
  if (elsewhere) return Promise.resolve(elsewhere.split('#')[0])
  if (port) return Promise.resolve(`http://localhost:${port}/`)
  return (looking ??= look().finally(() => (looking = null)))
}
export const ready = () => existsSync(page)
export const link = async (design) => (await editor()) + '#' + toLine(design)
/** Takes over when the agent that served the editor stops. */
export const keep = () => setInterval(() => port || editor(), 4000)
