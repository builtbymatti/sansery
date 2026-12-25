/** The tools an agent designs with. */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { engine } from '../engine/node.js'
import { check, findings, uses } from '../engine/check.js'
import { members } from '../engine/files.js'
import { charmap } from '../engine/characters.js'
import { linePath, pathData } from '../engine/text.js'
import { relatives } from '../engine/random.js'
import { settingsFor, stem } from '../engine/outline.js'
import { brief, newer, readDesign } from '../engine/link.js'
import { layouts, shapes } from '../engine/picture.js'
import { keep, link, local, version } from './editor.js'
import { cut, formats, poster, save, toPng, words } from './files.js'
import { guide, topics } from './guide.js'
import {
  alternates,
  bearings,
  blend,
  controls,
  designs,
  familyOnly,
  groups,
  initial,
  mixtureFor,
  mixtures,
  needs,
  opening,
  parseDesign,
  remix,
  reshare,
  skeletons,
  weights,
  withLocks,
} from '../engine/design.js'

const server = new McpServer(
  { name: 'sansery', version },
  {
    // Some agents only read the first 512 characters, so those have to stand alone.
    instructions: `Sansery draws sans serif typefaces together with a person. Before the first design call read_guide and describe_studio, once each. Then design_typeface, check_typeface, proof_typeface. Look at every proof yourself and correct what is off before you show it. Send the link of the design with it, as a clickable link: the person can change the typeface by hand there. When they are happy, export_typeface writes the font files on this computer.

- Decide what the brief leaves open and draw. One clear idea per typeface, everything else plain.
- The skeleton decides most of the character. It is a mixture of 13 open typefaces, best of two at a time. Choose it for the brief, and another one for the next typeface.
- "Copy for agent" in the editor gives the person a message with a new link. Once they paste it, that link is the current design. Pass it to the tools as it is, never go back to an older one, and leave locked values alone.
- If the font is for the project you work in, copy the files there. read_guide with the topic project says how.
- To show the typeface around, export_typeface with the format picture makes a poster of it.`,
  },
)
const whole = (spec) => z.int().min(spec.min).max(spec.max)
const numbers = Object.fromEntries(
  Object.entries(controls).map(([k, c]) => [
    k,
    whole(c)
      .optional()
      .describe(c.label + '. ' + c.tip),
  ]),
)
const changeable = z.strictObject({
  name: z.string().min(1).max(40).optional(),
  ...numbers,
  features: z
    .array(z.enum(Object.keys(alternates)))
    .max(Object.keys(alternates).length)
    .optional()
    .describe('Alternates that are on, and `liga` for ligatures. The list replaces the old one.'),
  locks: z
    .array(z.enum(Object.keys(controls)))
    .optional()
    .describe('Attributes the person wants left alone.'),
  glyphs: z
    .record(z.string(), z.record(z.string(), z.int()))
    .optional()
    .describe(
      'Offsets for single letters by glyph name, added to the family value. {"a":{"weight":30,"left":-10}}',
    ),
  points: z
    .record(z.string(), z.record(z.string(), z.tuple([z.number(), z.number()])))
    .optional()
    .describe(
      'Moved points by glyph name and point number, [dx, dy] in 1/1000 em. inspect_letter has both. They belong to the skeleton they were drawn on.',
    ),
  pairs: z
    .record(z.string(), z.int().min(-400).max(400))
    .optional()
    .describe('Extra kerning by two glyph names. {"A V":-20}'),
})
/** In text size the same letters have to work without anybody noticing them. */
const small = 'Illegal 1lI0O, a quick agreement for 2,480 rooms at €12.60 each. Is this easy to read?'
/** Designs travel as links, so an agent never has to repeat forty values. */
const given = z
  .string()
  .describe('The link of the design, from these tools or from the person. A design as JSON works too.')
const text = (value) => ({ type: 'text', text: JSON.stringify(value) })
/** Strict, so a wrong argument is an answer the agent can act on, not a design without its settings. */
function tool(name, description, shape, run, readOnlyHint = true) {
  server.registerTool(
    name,
    {
      description,
      inputSchema: z.strictObject(shape),
      annotations: { readOnlyHint, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      try {
        return { content: await run(args) }
      } catch (e) {
        // Every other tool needs a complete design. This one can start from a part of it.
        const next = e.message.endsWith(newer)
          ? 'Pass the link to design_typeface as base. It opens what is readable and names the rest. A restart loads the newest version of Sansery.'
          : undefined
        return { isError: true, content: [text({ message: e.message, next })] }
      }
    },
  )
}
const image = (data) => ({ type: 'image', mimeType: 'image/png', data: data.toString('base64') })
const png = (svg) => image(toPng(svg))
/** Serious findings in one line each, for tools that were not asked for them. */
const problems = (studio, d) =>
  findings(studio, d)
    .filter((f) => f.level === 'serious')
    .map((f) => `${f.problem} (${f.letters.slice(0, 6).join(' ')})`)
const warn = (list) =>
  list.length
    ? { problems: list, repair: 'check_typeface shows these problems and names changes that help.' }
    : {}
const byLabel = (label) => designs.find((p) => p.label === label).values
const presetName = z.enum(designs.map((p) => p.label))
/** No typeface has a share, all is neutral. */
const none = Object.fromEntries(skeletons.map((k) => [k, 0]))
/** A mixture in words, the largest share first. */
const inWords = (mixture) =>
  Object.entries(mixture)
    .sort((a, b) => b[1] - a[1])
    .map(([k, share]) => k + ' ' + share)
    .join(', ')

tool(
  'read_guide',
  'Advice on type design for this studio, tested on its controls. Read brief before the first design. recipes has starting points as links for a software startup, an interface, editorial, sport, friendly, technical and luxury.',
  {
    topic: z
      .enum(Object.keys(topics))
      .default('brief')
      .describe(
        Object.entries(topics)
          .map(([k, tip]) => `${k}: ${tip}.`)
          .join(' '),
      ),
  },
  async ({ topic }) => [{ type: 'text', text: await guide(topic) }],
)
// Clients that show resources to people get the same pages there.
for (const [topic, description] of Object.entries(topics))
  server.registerResource(
    topic,
    `sansery://guide/${topic}`,
    { title: `Sansery guide: ${topic}`, description, mimeType: 'text/markdown' },
    async ({ href }) => ({
      contents: [{ uri: href, mimeType: 'text/markdown', text: await guide(topic) }],
    }),
  )
tool(
  'describe_studio',
  'List every control with its range and meaning, the alternates, presets, characters and the starting design. Call it once before the first design.',
  {},
  async () => {
    const { m } = await engine()
    return [
      text({
        // What a new design starts with. Its skeleton comes from the name if nobody chooses one.
        start: brief({ ...opening, ...none, name: 'Any' }),
        initial,
        groups,
        controls,
        letterOnly: bearings,
        familyOnly,
        needs,
        alternates,
        mixtures: mixtures.map(inWords),
        // A preset sets everything, so only what differs from `initial` is worth reading.
        presets: Object.fromEntries(
          designs.map(({ label, values }) => {
            const { name, ...rest } = brief({ name: label, ...values })
            return [label, rest]
          }),
        ),
        weights,
        characters: Object.keys(m.cmap)
          .map((cp) => String.fromCodePoint(+cp))
          .join(''),
        notes:
          'The controls of the group skeleton are shares in percent. What is missing to 100 is a neutral grotesque. `mixtures` go well together. 60 to 75 for one typeface and the rest for a second one makes something new, 100 is that typeface itself. A new design starts with `start`. ss03 and ss04 exclude each other. ss08 turns on tnum. `needs` lists controls that do nothing until another one is set. Family names cannot contain Mona or Josefin Sans. Exported fonts stay under the SIL Open Font License. A link lists every value that differs from `initial`, so a link without shares is all neutral.',
      }),
    ]
  },
)
/**
 * Points belong to one drawing of a letter, and typefaces draw it differently. An agent knows a letter
 * by its name only, so moves that come without a drawing go to the one this design uses.
 */
async function settled(design, moves = {}) {
  const studio = await engine(),
    points = { ...design.points }
  for (const name of Object.keys(moves)) {
    if (!studio.m.ids.has(name) || !design.points[name]) continue
    const { places } = studio.draw(name, { ...design, points: {} })
    if (!places || places === name) continue
    delete points[name]
    points[places] = { ...points[places], ...design.points[name] }
  }
  return points
}
tool(
  'design_typeface',
  'Create or edit a design. Start from a link in the recipes of read_guide or an earlier design as base, a preset, a blend of two presets, or nothing. Then apply changes. Shares of the skeleton in changes are kept, and the other typefaces in the mixture divide what is left. Lists and letter edits in changes replace the old ones. Locked attributes of the base stay as they are. Returns the design and its link.',
  {
    base: given.optional(),
    preset: presetName.optional(),
    mix: z
      .strictObject({ from: presetName, to: presetName, amount: z.number().min(0).max(1) })
      .optional(),
    changes: changeable.optional(),
  },
  async ({ base, preset, mix, changes = {} }) => {
    if (preset && mix) throw Error('Choose a preset or a mix.')
    const missing = []
    const seed = base ? readDesign(base, missing) : parseDesign({ ...opening, ...none })
    const look = preset
      ? byLabel(preset)
      : mix
        ? blend(byLabel(mix.from), byLabel(mix.to), mix.amount)
        : undefined
    const { locks, ...rest } = changes,
      chosen = skeletons.some((k) => k in rest),
      // Typefaces that nobody chose a skeleton for would all look alike.
      picked = !base && !look && !chosen && mixtureFor(rest.name ?? seed.name)
    const mixture = look || picked ? { ...seed, ...remix(seed, look ?? picked) } : seed
    const design = parseDesign({
      ...withLocks(seed, { ...look, ...rest }),
      ...reshare(mixture, chosen ? rest : {}),
      locks: locks ?? seed.locks,
    })
    design.points = await settled(design, rest.points)
    return [
      text({
        link: await link(design),
        design,
        ...(picked && {
          skeleton: `Nobody chose a skeleton, so the name did: ${inWords(picked)}. If the brief asks for something else, set two shares in changes.`,
        }),
        ...(missing.length && {
          missing,
          note: 'This version of Sansery could not read these parts of the base. Tell the person.',
        }),
      }),
    ]
  },
)
tool(
  'proof_typeface',
  'Render a PNG of a design with your own words, the alphabet, figures and two lines in text size. Returns the link to send along with it.',
  {
    design: given,
    sample: z.string().trim().min(1).max(64).optional(),
    light: z.boolean().optional(),
  },
  async ({ design, sample = 'Signal', light }) => {
    const d = readDesign(design),
      studio = await engine()
    const own = await words(d, sample)
    const row = (line, y, most) => {
      const { width } = linePath(studio, d, line)
      const k = Math.min(most, 1100 / Math.max(1, width))
      return `<path d="${linePath(studio, d, line, 600 - (width * k) / 2, y, k).d}"/>`
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="640"><rect width="100%" height="100%" fill="${light ? '#fff' : '#101010'}"/><g fill="${light ? '#101010' : '#fff'}">${row(own, 236, 0.21)}${row('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 356, 0.05)}${row('abcdefghijklmnopqrstuvwxyz', 424, 0.05)}${row('0123456789 &?!@ “Hand” minimum', 492, 0.05)}${row(small, 560, 0.022)}${row(small, 600, 0.015)}</g></svg>`
    return [
      png(svg),
      text({
        link: await link(d),
        ...warn(problems(studio, d)),
        next: 'Send the person this link with the picture. They can change the typeface by hand there, then "Copy for agent" gives them a message for you.',
      }),
    ]
  },
)
tool(
  'check_typeface',
  'Look for mistakes in a design: letters that touch, uneven spacing, counters and strokes that vanish at small sizes, I l 1 and O 0 that look the same, and broken outlines. Every finding names the letters and, if there is a way, changes for design_typeface that were tried and help. The picture shows the letters now and after the repair. It finds mistakes and says nothing about style, so look at the proof as well.',
  {
    design: given,
    use: z
      .enum(Object.keys(uses))
      .optional()
      .describe(
        'What the font is for. Headlines may be tight, running text has to work at 16 pixels, interfaces at 13. Without it the design decides.',
      ),
  },
  async ({ design, use }) => {
    const d = readDesign(design),
      studio = await engine()
    const { together, ...result } = check(studio, d, use)
    if (!result.findings.length)
      return [text({ ...result, link: await link(d), next: 'Nothing to repair for this use.' })]
    const repaired = together && parseDesign({ ...d, ...together.changes })
    return [
      comparison(studio, d, result, repaired),
      text({
        ...result,
        link: await link(d),
        ...(repaired ? { repaired: { ...together, link: await link(repaired) } } : {}),
        next: 'Changes that go against what the person asked for are not worth it. Leave those findings and say so.',
      }),
    ]
  },
)
/** One row for each finding: the letters now, and after the repair. */
function comparison(studio, d, { findings, size }, repaired) {
  const marks = digits(studio),
    height = 150,
    sides = [d, repaired].filter(Boolean)
  const label = (words, x, y) => `<path d="${marks.label(words, x, y)}" fill="#777"/>`
  const rows = findings.slice(0, 6).map(({ rule, letters }, i) => {
    const y = 40 + i * height
    const words =
      rule === 'words'
        ? 'one and one'
        : rule === 'crowded'
          ? 'minimum'
          : rule === 'uneven' && [...letters[0]].length === 1
            ? `n${letters[0]}n${letters[0]}o`
            : letters.slice(0, 7).join(' ')
    const widest = Math.max(1, ...sides.map((one) => linePath(studio, one, words).width))
    // What vanishes at small sizes shows in real pixels, enlarged.
    const small = size < 40 && ['closed', 'thin', 'dots'].includes(rule)
    const cells = sides.map((one, side) => {
      const x = 50 + side * 580
      if (!small) {
        const k = Math.min(0.1, 520 / widest)
        return `<path d="${linePath(studio, one, words, x, y + 100, k).d}"/>`
      }
      const [w, h] = [Math.ceil((widest * size) / 1000) + 4, Math.ceil(size * 1.4)],
        k = Math.min(6, 520 / w),
        line = linePath(studio, one, words, 2, Math.round(size * 1.05), size / 1000).d
      const { data } = png(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#fff"/><path d="${line}"/></svg>`,
      )
      return `<image x="${x}" y="${y + (height - h * k) / 2}" width="${w * k}" height="${h * k}" image-rendering="optimizeSpeed" href="data:image/png;base64,${data}"/>`
    })
    return label(String(i + 1), 16, y + 90) + cells.join('')
  })
  const titles = label('Now', 50, 28) + (repaired ? label('Repaired', 630, 28) : '')
  return png(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${50 + rows.length * height}"><rect width="100%" height="100%" fill="#fff"/>${titles}${rows.join('')}</svg>`,
  )
}
tool(
  'explore_typeface',
  'Make relatives of a design and show them side by side in one numbered PNG. Each one goes in a direction of its own, often with another skeleton, and passes the check for mistakes. Serifs and stencil cuts only appear if the design has them, so set them first if you want them. Pick one and continue from it. The same seed gives the same set. Locked attributes stay.',
  {
    design: given,
    amount: z
      .number()
      .min(0.05)
      .max(1)
      .default(0.45)
      .describe('0.05 is nearly the same, 1 is far away.'),
    count: z.int().min(1).max(9).default(6),
    seed: z.int().min(0).default(1),
    sample: z.string().trim().min(1).max(16).default('Rag'),
  },
  async ({ design, amount, count, seed, sample }) => {
    const d = readDesign(design),
      studio = await engine()
    let state = seed + 1
    const random = () => {
      state = (state + 0x6d2b79f5) | 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const list = Array.from(relatives(studio, d, amount, count, random), parseDesign)
    const columns = count === 4 ? 2 : Math.min(3, count),
      rows = Math.ceil(count / columns),
      marks = digits(studio)
    const cells = list.map((one, i) => {
      const x = (i % columns) * 400,
        y = Math.floor(i / columns) * 240
      const { width } = linePath(studio, one, sample),
        k = Math.min(0.16, 340 / Math.max(1, width))
      return `<path d="${linePath(studio, one, sample, x + 200 - (width * k) / 2, y + 168, k).d}" fill="#fff"/><path d="${marks.label(String(i), x + 14, y + 26)}" fill="#999"/>`
    })
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${columns * 400}" height="${rows * 240}"><rect width="100%" height="100%" fill="#101010"/>${cells.join('')}</svg>`
    const links = await Promise.all(list.map(link))
    return [png(svg), text({ variations: links.map((link, number) => ({ number, link })) })]
  },
)
tool(
  'inspect_letter',
  'Show one letter large with numbered points and return its points, stroke ends, joins and measurements. Use the point numbers in `points` to redraw it by hand.',
  {
    design: given,
    letter: z.string().min(1).max(40).describe('A character, or a glyph name such as a.ss05'),
  },
  async ({ design, letter }) => {
    const d = readDesign(design),
      studio = await engine()
    const { m } = studio
    const name =
      m.ids.has(letter) && [...letter].length > 1
        ? letter
        : m.glyphs[charmap(m, d.features).get(letter.codePointAt(0)) ?? 0]
    if (name === '.notdef') throw Error('The font has no letter ' + letter)
    const g = studio.draw(name, d)
    const round = (v) => Math.round(v * 10) / 10
    if (!g.points)
      return [
        text({
          name,
          note: 'This letter is assembled from other letters. Edit those instead.',
          parts: g.parts?.map((p) => p.name) ?? [],
          advance: round(g.advance),
        }),
      ]
    const k = 0.72,
      left = 500 - (g.advance * k) / 2,
      base = 760
    const px = (x) => round(left + x * k),
      py = (y) => round(base - y * k)
    const { xs, ys, on, ends } = g.points
    let lines = ''
    for (const y of [g.metrics.cap, g.metrics.xh, 0, g.metrics.desc])
      lines += `<path d="M0 ${py(y)}H1000" stroke="#0003" fill="none"/>`
    const marks = digits(studio)
    const dots = [...xs].map((x, i) => {
      const X = px(x),
        Y = py(ys[i])
      const shape = on[i]
        ? `<rect x="${X - 4}" y="${Y - 4}" width="8" height="8" fill="#000"/>`
        : `<circle cx="${X}" cy="${Y}" r="3.5" fill="#fff" stroke="#000"/>`
      return shape + `<path d="${marks.label(String(i), X + 7, Y - 6)}" fill="#c00"/>`
    })
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><rect width="100%" height="100%" fill="#fff"/>${lines}<path d="${pathData(g.contours, left, base, k)}" fill="#0002" stroke="#000"/>${dots.join('')}</svg>`
    return [
      png(svg),
      text({
        name,
        advance: round(g.advance),
        metrics: Object.fromEntries(Object.entries(g.metrics).map(([key, v]) => [key, round(v)])),
        points: [...xs].map((x, i) => [i, round(x), round(ys[i]), on[i] ? 'corner' : 'handle']),
        contourEnds: ends,
        strokeEnds: g.caps.map((c) => ({ x: round(c.x), y: round(c.y), type: c.type })),
        joins: g.joins.map((j) => ({ x: round(j.x), y: round(j.y) })),
        edits: { offsets: d.glyphs[stem(name)] ?? {}, points: d.points[g.places] ?? {} },
        effective: Object.fromEntries(
          Object.keys(controls)
            .filter((c) => !familyOnly.includes(c))
            .map((c) => [c, settingsFor(d, name)[c]]),
        ),
      }),
    ]
  },
)
/** Point numbers are drawn with the engine itself, so no installed font is needed. */
function digits(studio) {
  const small = parseDesign({ ...initial, weight: 560, optical: 0, spacing: 20 })
  return { label: (s, x, y) => linePath(studio, small, s, x, y, 0.015).d }
}
tool(
  'export_typeface',
  'Build the font files on this computer, in a new folder inside ~/Sansery or the folder in SANSERY_OUT. Returns the folder and its files. kit is this one cut and the variable font with all weights, as TTF and WOFF2 with CSS and a test page. variable is only the variable font, with italics if wanted. family makes several weights as files of their own, with italics if wanted. svg draws `text` as vector outlines. picture is a poster of the typeface to post or send, with `text` large. Look at it before you hand it over.',
  {
    design: given,
    format: z
      .enum(formats)
      .optional()
      .describe(
        'Without it: kit, family if there are styles or italics, picture if there are settings for one.',
      ),
    styles: z
      .array(z.preprocess(String, z.enum(Object.keys(weights))))
      .optional()
      .describe('Weights for a family, such as ["400","700"]'),
    italics: z.boolean().optional().describe('For a family or a variable font.'),
    text: z.string().max(200).optional(),
    picture: z
      .strictObject({
        layout: z
          .enum(Object.keys(layouts))
          .optional()
          .describe(
            Object.entries(layouts)
              .map(([k, tip]) => `${k}: ${tip}.`)
              .join(' '),
          ),
        shape: z.enum(Object.keys(shapes)).optional().describe('wide is 16:9 and the default.'),
        light: z.boolean().optional().describe('Swaps black and white.'),
        before: given.optional().describe('The link of the earlier design, for a before and after.'),
      })
      .optional(),
  },
  async ({ design, format, styles, italics, text: line, picture: look }) => {
    const d = readDesign(design)
    // Settings for a picture are a request for one.
    if (look) format ??= 'picture'
    if (look && format !== 'picture')
      throw Error(`The settings in picture only work with the format picture, not with ${format}.`)
    const options = {
      italics,
      text: line,
      ...(styles?.length && { styles: styles.map(cut) }),
      ...(look && { ...look, before: look.before && readDesign(look.before) }),
    }
    // A family can be fine in one weight and closed up in the next.
    const family = format ? format === 'family' : styles?.length || italics
    const cuts = family
      ? members(d, options)
      : format === 'variable'
        ? members(d, { styles: [200, 400, 700, 900] })
        : format === 'json'
          ? []
          : [{ design: d, style: '' }]
    const studio = await engine()
    const list = cuts.flatMap(({ design, style }) =>
      problems(studio, design).map((problem) => (style ? `${style}: ${problem}` : problem)),
    )
    const done = text({ ...(await save(d, format, options)), link: await link(d), ...warn(list) })
    return format === 'picture' ? [image(await poster(d, { ...options, width: 1200 })), done] : [done]
  },
  false,
)
// Links from earlier conversations open again as soon as the agent is back.
keep().unref()
local()
await server.connect(new StdioServerTransport())
