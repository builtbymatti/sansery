/** The files the website has for agents. They must match the tools, the page and each other. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { schema, write } from '../scripts/agents.mjs'
import { shorten } from '../scripts/shorten.mjs'
import { readDesign } from '../engine/link.js'
import { asks, clients, home, install, line, source, tools } from '../site/agents.js'

const folder = mkdtempSync(join(tmpdir(), 'sansery-agents-'))
const names = write(folder)
test.after(() => rmSync(folder, { recursive: true }))
const read = (name) => readFileSync(join(folder, name), 'utf8')
const pack = JSON.parse(readFileSync('package.json', 'utf8'))

test('the tools in the files are the tools of the server', () => {
  const real = [...readFileSync('agent/mcp.js', 'utf8').matchAll(/^tool\(\s*'(\w+)'/gm)].map((m) => m[1])
  assert.equal(real.length, 7)
  assert.deepEqual(tools.map(([name]) => name).sort(), real.sort())
})
test('install.md installs and does nothing else', () => {
  assert(line.endsWith(home + 'install.md'))
  assert(install.length < 2400, 'it is getting long: ' + install.length)
  for (const { command } of clients) assert(install.includes(command))
  const json = JSON.parse(install.match(/```json\n([\s\S]+?)```/)[1])
  assert.deepEqual(json.mcpServers.sansery.args, ['-y', pack.name])
  assert(install.includes(pack.engines.node.replace('>=', '')), 'the version of Node.js is wrong')
  assert.match(install, /Don't start a design until they ask/)
})
test('README, package and website name the same places', () => {
  assert(readFileSync('README.md', 'utf8').includes(line))
  assert(pack.repository.url.includes(source))
  assert.equal(schema.softwareVersion, pack.version)
})
test('every link to this website leads to a page', () => {
  const pages = ['', 'editor/', 'imprint/', 'privacy/', 'NOTICES.txt', 'card.jpg', ...names]
  for (const name of names)
    for (const [, path] of read(name).matchAll(/https:\/\/www\.sansery\.com\/([^\s)"<>#`,]*)/g))
      assert(pages.includes(path.replace(/\.$/, '')), `${name} links to ${path}`)
})
test('pages start with a title, a description, their address and a date', () => {
  for (const name of ['index.md', 'install.md', 'editor.md', 'sitemap.md'])
    assert.match(
      read(name),
      /^---\ntitle: "[^\n]+"\ndescription: "[^\n]+"\ncanonical_url: https:\/\/www\.sansery\.com\/\S*\nlast_updated: \d{4}-\d\d-\d\d\n---\n\n# /,
    )
})
test('the example of a link in editor.md is a design', () => {
  const design = readDesign(read('editor.md').match(/```text\n(\S+)/)[1])
  assert.equal(design.name, 'Canal Sans')
  assert.equal(design.weight, 700)
})
test('index.md has the prompts of the page', () => {
  for (const { text } of asks) assert(read('index.md').includes(text))
})
test('the skill is listed with its real checksum', () => {
  const [skill] = JSON.parse(read('.well-known/agent-skills/index.json')).skills
  const file = skill.url.slice(home.length)
  assert(existsSync(join(folder, file)))
  assert.equal(skill.digest, 'sha256:' + createHash('sha256').update(read(file)).digest('hex'))
})
test('the website sends Markdown to whoever asks for it', () => {
  const { routes, headers } = JSON.parse(readFileSync('site/public/vercel.json', 'utf8'))
  const get = (path, request) =>
    routes.find(
      (r) =>
        new RegExp(`^${r.src}$`).test(path) &&
        (r.has ?? []).every((h) => matches(h, request)) &&
        !(r.missing ?? []).some((h) => matches(h, request)),
    )?.dest ?? path
  const matches = ({ key, value }, request) =>
    new RegExp(`^${value.replace('(?i)', '')}$`, 'i').test(request[key] ?? '')
  const browser = { accept: 'text/html,*/*;q=0.8', 'user-agent': 'Mozilla/5.0 Safari' }
  assert.equal(get('/', browser), '/')
  assert.equal(get('/', { accept: 'text/markdown' }), '/index.md')
  assert.equal(get('/', { accept: '*/*', 'user-agent': 'ClaudeBot/1.0' }), '/index.md')
  assert.equal(get('/', { accept: 'text/html', 'user-agent': 'ClaudeBot/1.0' }), '/')
  assert.equal(get('/', { accept: '*/*', 'user-agent': 'Twitterbot/1.0' }), '/')
  assert.equal(get('/editor/', { accept: 'text/markdown' }), '/editor.md')
  // Agents get a short answer in Markdown for a page that does not exist, and only for those.
  assert.equal(get('/nothing/', { accept: 'text/markdown' }), '/404.md')
  assert.equal(get('/nothing.md', { accept: 'text/markdown' }), '/404.md')
  assert.equal(get('/editor/nothing/', { accept: 'text/markdown' }), '/404.md')
  assert.equal(get('/nothing/', browser), '/nothing/')
  for (const path of [...names, 'NOTICES.txt', 'card.jpg', 'imprint/', 'privacy/', 'editor/assets/a.js'])
    assert.equal(get('/' + path, { accept: 'text/markdown' }), '/' + path)
  for (const path of ['/', '/editor/'])
    assert.match(
      headers.find((h) => h.source === path).headers.find((h) => h.key === 'Vary').value,
      /Accept/,
    )
  // Headers for a page do not reach the Markdown sent in its place, so these need their own.
  for (const route of routes) assert.match(route.headers.Vary, /Accept/)
})
test('a shortened drawing keeps every point', () => {
  const d =
    'M10.04 20L30.5 -4.25Q31.1 0.55 40 7.75L40.6 7.75H12.3V-3Q1 2 3 4ZL5 6ZM0.5 0.5C1 2 3 4 5 6L7.25 8L9 10Z'
  // Reads both kinds of drawing back into the positions of all points.
  const points = (text) => {
    const out = []
    let x = 0,
      y = 0,
      sx = 0,
      sy = 0
    for (const [, c, rest] of text.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
      const v = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number)
      const own = c === c.toLowerCase()
      const C = c.toUpperCase()
      if (C === 'Z') [x, y] = [sx, sy]
      else if (C === 'H') for (const n of v) out.push([(x = own ? x + n : n), y])
      else if (C === 'V') for (const n of v) out.push([x, (y = own ? y + n : n)])
      else {
        const size = { M: 2, L: 2, Q: 4, C: 6 }[C]
        for (let i = 0; i < v.length; i += size) {
          const at = v.slice(i, i + size).map((n, k) => (own ? n + (k % 2 ? y : x) : n))
          for (let k = 0; k < size; k += 2) out.push([at[k], at[k + 1]])
          ;[x, y] = at.slice(-2)
          if (C === 'M' && !i) [sx, sy] = [x, y]
        }
      }
    }
    return out.flat()
  }
  const [before, after] = [points(d), points(shorten(d))]
  assert.equal(after.length, before.length)
  before.forEach((v, i) => assert(Math.abs(v - after[i]) < 0.0501, `${i}: ${v} is ${after[i]}`))
})
