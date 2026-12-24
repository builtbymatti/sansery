/** The check: silent on good designs, clear about broken ones, and right about its cures. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { check, findings, guessUse, sound } from '../engine/check.js'
import { designs, initial, parseDesign } from '../engine/design.js'
import { readDesign } from '../engine/link.js'
import { engine } from '../engine/node.js'
import { headline } from '../site/fonts.js'

const studio = await engine()
const from = (values) => parseDesign({ ...initial, traps: 0, spacing: 0, ...values })
/** The first finding of a kind, whose changes must really remove it. */
function cured(design, use, rule) {
  const found = check(studio, design, use)
  const finding = found.findings.find((f) => f.rule === rule)
  assert(finding, `${rule} is missing in ${JSON.stringify(found)}`)
  assert(finding.changes, 'no changes for: ' + finding.problem)
  const after = findings(studio, { ...design, ...finding.changes }, use)
  if (!finding.note) assert(!after.some((f) => f.problem === finding.problem), finding.problem)
  return finding
}

test('presets and the looks of the front page have no mistakes for what they are made for', () => {
  // looks.ts needs a browser, but its list of designs is plain JavaScript.
  const source = readFileSync(new URL('../site/looks.ts', import.meta.url), 'utf8'),
    list = source.match(/export const kinds = (\{[^]*?\n\})/)[1]
  const kinds = new Function('look', 'return ' + list)((values) => ({ traps: 0, ...values }))
  const good = [
    ...designs.map((p) => [p.label, p.values]),
    ...Object.entries({ ...kinds, start: headline }),
  ]
  assert.equal(good.length, designs.length + 8)
  for (const [label, values] of good) {
    const design = parseDesign({ ...initial, ...values })
    // Terminal is the only one for code, and there I and l need alternates.
    const problems = findings(studio, design).filter((f) => label !== 'Terminal' || f.rule !== 'alike')
    assert.deepEqual(
      problems.filter((f) => f.level === 'serious').map((f) => f.problem),
      [],
      label,
    )
    assert(sound(studio, design), label)
  }
})

test('letters that touch are found, and more spacing helps', () => {
  const tight = from({ spacing: -60 })
  assert.equal(cured(tight, 'headline', 'touch').level, 'serious')
  assert(cured(tight, 'text', 'touch').changes.spacing > -60)
  assert(!sound(studio, tight))
  // Headlines may be tight, small text may not.
  const snug = from({ spacing: -34, optical: 100, weight: 700 })
  assert.deepEqual(findings(studio, snug, 'headline'), [])
  assert(findings(studio, snug, 'interface').some((f) => f.rule === 'crowded'))
})

test('uneven spacing by hand is named with its letter and side', () => {
  const design = from({ glyphs: { a: { left: 90 } }, pairs: { 'n o': -90 } })
  const { findings: found } = check(studio, design, 'headline')
  assert.match(found.find((f) => f.letters[0] === 'a').problem, /before this letter is 90 units wider/)
  assert.deepEqual(found.find((f) => f.letters[0] === 'a').changes, { glyphs: {} })
  assert.deepEqual(found.find((f) => f.letters[0] === 'n o').changes, { pairs: {} })
})

test('closed openings, vanishing strokes and merged dots are found at the size of the use', () => {
  const black = from({ weight: 900, width: 75, contrast: -80 })
  assert(cured(black, 'headline', 'closed').letters.length)
  const thin = from({ weight: 200, contrast: 90 })
  assert.deepEqual(findings(studio, thin, 'headline'), [])
  assert(cured(thin, 'text', 'thin').letters.length > 5)
  // The engine keeps white under large dots, but at 13 pixels that isn't enough.
  assert(cured(from({ dots: 150, weight: 900 }), 'interface', 'dots').changes)
})

test('I, l and 1 matter in interfaces only, and the alternates it names tell them apart', () => {
  const design = from({})
  assert.deepEqual(findings(studio, design, 'text'), [])
  assert(cured(design, 'interface', 'alike').changes.features.length)
})

test('a letter wrecked by moved points is found, a letter redrawn with care is not', () => {
  const wrecked = from({ points: { n: { 3: [200, -300], 5: [-260, 100] } } })
  assert.deepEqual(cured(wrecked, 'headline', 'outline').changes, { points: {} })
  assert.deepEqual(findings(studio, from({ points: { A: { 2: [0, 60] } } }), 'headline'), [])
})

test('changes respect locked values, and one set of them settles everything', () => {
  const design = from({ weight: 900, grade: 40, width: 75, spacing: -40, locks: ['spacing', 'width'] })
  const { findings: found, together } = check(studio, design, 'text')
  assert(found.length > 1)
  for (const { changes } of [...found, together])
    for (const locked of design.locks) assert(!(locked in (changes ?? {})), locked)
  const free = { ...design, locks: [] },
    all = check(studio, free, 'text')
  assert.deepEqual(all.together.left, [])
  assert.deepEqual(findings(studio, { ...free, ...all.together.changes }, 'text'), [])
})

test('the use follows from the design, and checking leaves the letters of others alone', () => {
  assert.deepEqual(
    [{}, { optical: 10, weight: 400 }, { mono: 100 }].map((v) => guessUse(from(v))),
    ['headline', 'text', 'interface'],
  )
  const before = studio.draw('n', from({ weight: 300 }))
  check(studio, from({ weight: 900 }))
  assert.equal(studio.draw('n', from({ weight: 300 })), before)
})

test('agents get findings, a picture and the repaired link, and hear about them while proofing', async () => {
  const out = await mkdtemp(join(tmpdir(), 'sansery-check-')),
    client = new Client({ name: 'test', version: '1.0' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [new URL('../agent/cli.js', import.meta.url).pathname],
      env: { ...process.env, SANSERY_OUT: out },
    }),
  )
  const call = async (name, args) => {
    const { isError, content } = await client.callTool({ name, arguments: args })
    assert(!isError, content[0].text)
    return {
      ...JSON.parse(content.find((c) => c.type === 'text').text),
      picture: content.some((c) => c.type === 'image'),
    }
  }
  try {
    const good = JSON.stringify(from({})),
      bad = JSON.stringify(from({ weight: 900, grade: 40, width: 75 }))
    const fine = await call('check_typeface', { design: good })
    assert.deepEqual([fine.use, fine.findings, fine.picture], ['headline', [], false])
    const found = await call('check_typeface', { design: bad })
    assert(found.findings.length && found.picture)
    const repaired = readDesign(found.repaired.link)
    assert.deepEqual(findings(studio, repaired, 'headline'), [])
    assert.equal((await call('proof_typeface', { design: good })).problems, undefined)
    assert((await call('proof_typeface', { design: bad })).problems.length)
    const family = await call('export_typeface', {
      design: JSON.stringify(from({ width: 75, contrast: -80 })),
      format: 'family',
      styles: ['400', '900'],
    })
    assert(family.problems.every((p) => p.startsWith('Black: ')))
  } finally {
    await client.close()
    await rm(out, { recursive: true, force: true })
  }
})
