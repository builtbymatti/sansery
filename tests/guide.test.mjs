/** The guide: every setting it names exists, every link opens, and the pages reach the agent. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { guide, topics } from '../agent/guide.js'
import { formats } from '../agent/files.js'
import { alternates, controls, parseDesign } from '../engine/design.js'
import { publicEditor, readDesign } from '../engine/link.js'

const names = Object.keys(topics)
const pages = Object.fromEntries(await Promise.all(names.map(async (t) => [t, await guide(t)])))

test('there is one page for each topic', async () => {
  const files = await readdir(new URL('../guide/', import.meta.url))
  assert.deepEqual(files.sort(), names.map((t) => t + '.md').sort())
  // An agent reads them in the middle of its work.
  for (const [topic, text] of Object.entries(pages)) assert(text.length < 6500, topic + ' is too long')
})
test('settings, alternates and values in the guide exist', () => {
  const known = [...Object.keys(controls), ...Object.keys(alternates), ...names, ...formats, 'mixtures']
  const other =
    /^(glyphs|pairs|features|sample|base|italics|localFont|\w+_\w+|h1|font.*|variable\.css|\w+ Variable|weight: .*|line-height|letter.*|OFL.*|@.*|\{.*)$/
  for (const [topic, text] of Object.entries(pages)) {
    for (const [, word] of text.replace(/```[^`]+```/g, '').matchAll(/`([^`]+)`/g))
      assert(known.includes(word) || other.test(word), `${topic} names ${word}`)
    for (const [, key, value] of text.matchAll(/`(\w+)` (-?\d+)/g))
      if (controls[key])
        assert(+value >= controls[key].min && +value <= controls[key].max, `${topic}: ${key} ${value}`)
  }
})
test('every recipe is a complete design', () => {
  const links = pages.recipes.match(/https:\S+/g)
  assert.equal(links.length, 14)
  const designs = links.map((link) => {
    assert(link.startsWith(publicEditor + '#'))
    return readDesign(link)
  })
  assert.equal(new Set(designs.map((d) => d.name)).size, 14)
  for (const d of designs) assert.deepEqual(parseDesign(d), d)
})
test('an agent gets the guide as a tool and as resources', async () => {
  const client = new Client({ name: 'test', version: '1.0' })
  const cli = new URL('../agent/cli.js', import.meta.url).pathname
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli] }))
  try {
    const read = async (args) =>
      (await client.callTool({ name: 'read_guide', arguments: args })).content[0].text
    assert.equal(await read({}), pages.brief)
    const { resources } = await client.listResources()
    assert.equal(resources.length, names.length)
    for (const topic of names) {
      assert.equal(await read({ topic }), pages[topic])
      const { contents } = await client.readResource({ uri: 'sansery://guide/' + topic })
      assert.equal(contents[0].text, pages[topic])
    }
  } finally {
    await client.close()
  }
})
