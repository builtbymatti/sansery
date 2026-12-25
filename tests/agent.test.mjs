/** The package as an agent and a terminal use it. Needs `npm run build` first. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { access, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { publicEditor, readDesign, toLine } from '../engine/link.js'
import { initial, parseDesign, skeletons } from '../engine/design.js'
import { tools } from '../site/agents.js'

const cli = new URL('../agent/cli.js', import.meta.url).pathname
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const canal = parseDesign({ ...initial, name: 'Canal Sans', weight: 640 })

/** Starts the server the way agents do and gives it a folder of its own. */
async function agent(run, env = {}) {
  const out = await mkdtemp(join(tmpdir(), 'sansery-test-')),
    client = new Client({ name: 'test', version: '1.0' }),
    transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli],
      env: { ...process.env, SANSERY_OUT: out, ...env },
    })
  const ask = (name, args = {}) => client.callTool({ name, arguments: args })
  const call = async (name, args) => {
    const { isError, content } = await ask(name, args)
    assert(!isError, content[0]?.text)
    const words = content.find((c) => c.type === 'text'),
      image = content.find((c) => c.type === 'image')
    return { ...JSON.parse(words.text), image: image && Buffer.from(image.data, 'base64') }
  }
  try {
    await client.connect(transport)
    await run({ client, ask, call, out, pid: transport.pid })
  } finally {
    await client.close()
    await rm(out, { recursive: true, force: true })
  }
}
const isPng = (image) => assert.equal(image.subarray(1, 4).toString(), 'PNG')

test('an agent designs, looks, corrects and exports', () =>
  agent(async ({ client, ask, call, out }) => {
    assert.deepEqual(client.getServerVersion(), { name: 'sansery', version })
    assert.match(client.getInstructions(), /Copy for agent/)
    const names = (await client.listTools()).tools.map((t) => t.name)
    assert.deepEqual(names.sort(), tools.map(([name]) => name).sort())
    // Claude Code cuts instructions at 2048 characters, Codex reads the first 512.
    assert(client.getInstructions().length < 2048)
    assert.match(client.getInstructions().slice(0, 512), /read_guide.*link.*export_typeface/)
    const studio = await call('describe_studio')
    assert.deepEqual(studio.initial, initial)

    const { link, design } = await call('design_typeface', {
      preset: 'Crate',
      changes: { name: 'Meridian', traps: 95, width: 105, features: ['ss06', 'ss07', 'ss01'] },
    })
    assert.deepEqual([design.name, design.traps, design.width], ['Meridian', 95, 105])
    assert.equal(link, publicEditor + '#' + toLine(design), 'anybody can open it')
    assert.deepEqual(readDesign(link), design)

    const proof = await call('proof_typeface', { design: link, sample: 'Meridian' })
    isPng(proof.image)
    assert(proof.image.byteLength > 7000)
    assert.equal(proof.link, link)

    const letter = await call('inspect_letter', { design: link, letter: 'n' })
    isPng(letter.image)
    assert(letter.points.length > 10)
    const moved = await call('design_typeface', {
      base: link,
      changes: { points: { n: { 0: [0, 12] } }, locks: ['traps', 'width'] },
    })
    // The move belongs to the n of this skeleton, as another one has other points.
    const [[drawing, moves], ...others] = Object.entries(moved.design.points)
    assert.match(drawing, /^n\.\.\d+$/)
    assert.deepEqual([moves, others], [{ 0: [0, 12] }, []])
    const edited = await call('inspect_letter', { design: moved.link, letter: 'n' })
    assert.deepEqual(edited.edits.points, { 0: [0, 12] })
    assert(
      Math.abs(edited.points[0][2] - letter.points[0][2] - 12) < 0.11,
      'the point is where it should be',
    )

    // Locked values survive whatever comes next.
    const mixed = await call('design_typeface', {
      base: moved.link,
      mix: { from: 'Pill', to: 'Crate', amount: 0.5 },
    })
    assert.deepEqual([mixed.design.traps, mixed.design.width], [95, 105])
    const seeds = { design: moved.link, amount: 0.6, count: 4, seed: 7 }
    const { variations, image } = await call('explore_typeface', seeds)
    isPng(image)
    assert.equal(variations.length, 4)
    assert.equal(new Set(variations.map((v) => v.link)).size, 4)
    for (const v of variations) {
      const d = readDesign(v.link)
      assert.deepEqual([d.name, d.traps, d.width], ['Meridian', 95, 105])
    }
    assert.deepEqual((await call('explore_typeface', seeds)).variations, variations)

    const kit = await call('export_typeface', { design: link })
    assert.equal(kit.folder, join(out, 'Meridian'))
    assert.deepEqual(kit.files.sort(), (await readdir(kit.folder, { recursive: true })).sort())
    assert.equal((await readFile(join(kit.folder, 'Meridian.woff2'))).subarray(0, 4).toString(), 'wOF2')
    assert.deepEqual(readDesign(await readFile(join(kit.folder, 'Meridian.json'), 'utf8')), design)
    // A heading asks for bold. One cut has to answer without the browser making its own.
    assert.match(await readFile(join(kit.folder, 'font.css'), 'utf8'), /font-weight: 100 900;/)
    const vector = await call('export_typeface', { design: link, format: 'svg', text: 'Hi' })
    assert.equal(vector.folder, join(out, 'Meridian-2'), 'the first folder is left alone')
    assert.match(await readFile(join(vector.folder, vector.files[0]), 'utf8'), /^<svg .*<path d="M/)

    // A poster, large on disk and small in the conversation.
    const width = (image) => image.readUInt32BE(16)
    const poster = await call('export_typeface', {
      design: moved.link,
      text: 'Meridian',
      picture: { before: toLine(initial), shape: 'square' },
    })
    isPng(poster.image)
    const file = await readFile(join(poster.folder, 'Meridian-picture.png'))
    assert.deepEqual([width(poster.image), width(file)], [1200, 2160])

    // A link from a newer version. Only one tool goes on without the missing part, and it says so.
    const later = link + '&shape=4'
    const { isError, content } = await ask('proof_typeface', { design: later })
    assert(isError)
    assert.match(content[0].text, /shape.*newer version.*design_typeface/)
    const rest = await call('design_typeface', { base: later })
    assert.deepEqual(rest.missing, ['shape'])
    assert.equal(rest.link, link)
    assert(!('missing' in (await call('design_typeface', { base: link }))))

    // Mistakes come back as words the agent can act on.
    for (const [name, args, words] of [
      ['proof_typeface', { design: 'the last one' }, /no Sansery design/],
      ['export_typeface', { design: link, format: 'kit', picture: { light: true } }, /format picture/],
      ['inspect_letter', { design: link, letter: '漢' }, /no letter/],
      [
        'design_typeface',
        { preset: 'Pill', mix: { from: 'Pill', to: 'Crate', amount: 0.5 } },
        /preset or a mix/,
      ],
    ]) {
      const { isError, content } = await ask(name, args)
      assert(isError)
      assert.match(content[0].text, words)
    }
  }))

test('every new typeface gets a skeleton, and a chosen one stays', () =>
  agent(async ({ call }) => {
    const shares = ({ design }) =>
      Object.fromEntries(skeletons.filter((k) => design[k]).map((k) => [k, design[k]]))
    const make = (changes, base) => call('design_typeface', { changes, ...(base && { base }) })
    const { start, mixtures } = await call('describe_studio')
    assert.deepEqual(start.features, ['liga'])
    assert(mixtures.length > 9 && mixtures.every((m) => /^[a-z]+ \d+(, [a-z]+ \d+)*$/.test(m)))

    // Nobody said a word about it. The name decides, and always the same way.
    const names = ['Harbor', 'Lantern', 'Meridian', 'Orbit', 'Quill', 'Tundra'],
      made = await Promise.all(names.map((name) => make({ name })))
    for (const one of made) {
      const parts = Object.values(shares(one))
      assert.equal(
        parts.reduce((sum, v) => sum + v),
        100,
      )
      assert.match(one.skeleton, /Nobody chose a skeleton/)
    }
    assert(new Set(made.map((one) => JSON.stringify(shares(one)))).size > 3, 'they differ')
    assert.equal((await make({ name: 'Harbor' })).link, made[0].link)

    const chosen = await make({ name: 'Harbor', geometric: 70, deco: 30 })
    assert.deepEqual([shares(chosen), chosen.skeleton], [{ geometric: 70, deco: 30 }, undefined])
    assert.deepEqual(shares(await make({ name: 'Harbor', geometric: 0 })), {}, 'neutral on request')
    // More of one takes from the others, and everything else leaves them alone.
    assert.deepEqual(shares(await make({ geometric: 90 }, chosen.link)), { geometric: 90, deco: 10 })
    assert.deepEqual(shares(await make({ weight: 800 }, chosen.link)), { geometric: 70, deco: 30 })
    assert.deepEqual(shares(await make({ weight: 800 }, 'name=Canal')), {}, 'old links stay as they are')
  }))
test('a variable font holds every weight, and its license names the right people', () =>
  agent(async ({ ask, call }) => {
    const design = 'name=Canal&humanist=70&gothic=30'
    const { isError, content } = await ask('export_typeface', {
      design,
      format: 'variable',
      styles: ['400'],
    })
    assert(isError)
    assert.match(content[0].text, /every weight in one file/)
    const { folder, files } = await call('export_typeface', {
      design,
      format: 'variable',
      italics: true,
    })
    assert.deepEqual(files.filter((f) => f.endsWith('.ttf')).sort(), [
      'CanalVariable-Italic.ttf',
      'CanalVariable.ttf',
    ])
    const read = (file) => readFile(join(folder, file), 'latin1')
    for (const file of files.filter((f) => f.endsWith('.ttf')))
      for (const table of ['fvar', 'gvar', 'STAT'])
        assert((await read(file)).slice(0, 600).includes(table))
    assert.equal((await read('font.css')).match(/font-weight: 200 900;/g).length, 2)
    const license = await read('OFL.txt')
    for (const name of ['Mona Sans', 'Commissioner', 'Public Sans'])
      assert.match(license, new RegExp(name))
    assert.doesNotMatch(license, /Jost|TikTok/)
    assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/)
  }))

const local = { SANSERY_EDITOR: 'local' }
test('a wrong call gets an answer instead of the start design', () =>
  agent(async ({ ask, call }) => {
    const refused = async (name, args, reason) => {
      const { isError, content } = await ask(name, args)
      assert(isError, `${name} ${JSON.stringify(args)}`)
      assert.match(content[0].text, reason)
    }
    await refused('design_typeface', { settings: { weight: 700 } }, /settings/)
    await refused('design_typeface', { name: 'Canal', weight: 700 }, /name.*weight/)
    await refused('design_typeface', { changes: { wieght: 700 } }, /wieght/)
    const design = 'name=Canal'
    await refused('proof_typeface', { design, text: 'Canal' }, /text/)
    // Letters it doesn't have are named. They would be drawn as placeholders.
    await refused('proof_typeface', { design, sample: 'Привет, Zürich' }, /no П р и в е т in/)
    await refused('export_typeface', { design, format: 'svg', text: 'Ωmega 👋' }, /no Ω 👋 in/)
    await refused('export_typeface', { design, format: 'ttf', styles: ['400'] }, /family/)
    // Accents that come as characters of their own are the same letters.
    await call('proof_typeface', { design, sample: 'Zu\u0308rich' })
    const { files } = await call('export_typeface', { design, styles: [400, '700'] })
    assert.deepEqual(files.filter((f) => f.endsWith('.ttf')).sort(), [
      'ttf/Canal-Bold.ttf',
      'ttf/Canal-Regular.ttf',
    ])
  }))
test('links to this computer open for as long as an agent is there', async () => {
  let link
  await agent(async (first) => {
    link = (await first.call('design_typeface', { preset: 'Pill' })).link
    const page = await fetch(link)
    assert.equal(page.status, 200)
    assert.match(await page.text(), /<title>Sansery/)
    assert.equal((await fetch(new URL('/../package.json', link))).status, 404)
    await agent(async (second) => {
      const other = (await second.call('design_typeface', { preset: 'Pill' })).link
      if (new URL(link).port === '7267') assert.equal(other, link, 'both share one address')
      await first.client.close()
      // The second one takes over, so the link in the first conversation still works.
      const end = Date.now() + 9000
      let ok = false
      while (!ok && Date.now() < end) {
        await new Promise((r) => setTimeout(r, 200))
        ok = await fetch(link).then(
          (r) => r.ok,
          () => false,
        )
      }
      if (new URL(link).port === '7267') assert(ok, 'the link still opens')
    }, local)
  }, local)
})
test('old links to this computer open without the setting too', () =>
  agent(async () => {
    const end = Date.now() + 9000
    let ok = false
    while (!ok && Date.now() < end) {
      ok = await fetch('http://localhost:7267/').then(
        (r) => r.ok,
        () => false,
      )
      if (!ok) await new Promise((r) => setTimeout(r, 200))
    }
    assert(ok)
  }))
test('the address of the editor can be another one', () =>
  agent(
    async ({ call }) => {
      const { link, design } = await call('design_typeface', { preset: 'Pill' })
      assert.equal(link, 'https://type.example/editor/#' + toLine(design))
    },
    { SANSERY_EDITOR: 'https://type.example/editor/' },
  ))
test('the server ends with its agent', async () => {
  let id
  await agent(async ({ pid }) => (id = pid))
  await new Promise((r) => setTimeout(r, 300))
  assert.throws(() => process.kill(id, 0), { code: 'ESRCH' })
})

test('one command builds a font from a link', async () => {
  const out = await mkdtemp(join(tmpdir(), 'sansery-test-'))
  const run = (...args) =>
    promisify(execFile)(process.execPath, [cli, ...args], { env: { ...process.env, SANSERY_OUT: out } })
  const refused = async (words, ...args) =>
    assert.match(
      (
        await run(...args).then(
          () => assert.fail(args.join()),
          (e) => e,
        )
      ).stderr,
      words,
    )
  const link = publicEditor + '#' + toLine(canal)
  try {
    assert.equal((await run('--version')).stdout.trim(), version)
    assert.match((await run('--help')).stdout, /npx sansery-mcp build "<link>"/)
    const { stdout } = await run('build', link)
    assert(stdout.startsWith('Canal Sans is in ' + join(out, 'CanalSans') + '\n'))
    await access(join(out, 'CanalSans', 'CanalSans.ttf'))
    const saved = join(out, 'canal.json'),
      here = join(out, 'here')
    await writeFile(saved, JSON.stringify(canal))
    const family = await run('build', saved, '--weights', '400,700', '--italics', '--out', here)
    assert.equal(family.stdout.match(/\.ttf/g).length, 4)
    // A named folder gets the new version over the old one.
    await run('build', link, '--format', 'ttf', '--out', here)
    await run('build', link, '--format', 'ttf', '--out', here)
    await run('build', link, '--format', 'picture', '--light', '--out', here)
    isPng(await readFile(join(here, 'CanalSans-picture.png')))
    await refused(/in quotes/, 'build')
    await refused(/no Sansery design/, 'build', 'http://localhost:7267/')
    await refused(/newer version of Sansery.*sansery-mcp@latest/s, 'build', link + '&shape=4')
    await refused(/no command "biuld"/, 'biuld', link)
    await refused(/Unknown option/, 'build', link, '--wieghts', '400')
    await refused(/formats are kit, family/, 'build', link, '--format', 'docx')
    await refused(/Layouts are word/, 'build', link, '--format', 'picture', '--layout', 'grid')
    await refused(/no weight "123".*400 Regular/, 'build', link, '--weights', '123')
    await refused(/come as a family/, 'build', link, '--weights', '400', '--format', 'ttf')
    await refused(/every weight/, 'build', link, '--weights', '400', '--format', 'variable')
    // Weights by name, and a home folder that no shell has filled in.
    await promisify(execFile)(process.execPath, [cli, 'build', link, '--weights', 'bold, 900'], {
      env: { ...process.env, HOME: out, USERPROFILE: out, SANSERY_OUT: '~/Fonts' },
    })
    assert.deepEqual((await readdir(join(out, 'Fonts', 'CanalSans', 'ttf'))).sort(), [
      'CanalSans-Black.ttf',
      'CanalSans-Bold.ttf',
    ])
  } finally {
    await rm(out, { recursive: true, force: true })
  }
})
