/**
 * The website for agents: every page as Markdown, the install file, and the lists that lead there.
 * `site/public/vercel.json` hands them out to whoever asks for Markdown.
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { alternates, controls, designs, groups } from '../engine/design.js'
import { sources } from '../engine/sources.js'
import { asks, home, install, line, own, source, tools } from '../site/agents.js'
import { guide, topics } from '../agent/guide.js'

const pack = JSON.parse(readFileSync('package.json', 'utf8'))
const npm = 'https://www.npmjs.com/package/' + pack.name
const count = Object.keys(controls).length
/** The day of the last commit. A build on its own changes nothing for readers. */
export const changed = (() => {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cs'], { encoding: 'utf8' }).trim()
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
})()
const summary =
  'Sansery lets your agent draw a sans serif font, correct it with you and save the font files. It is 100% free and open source, and it runs on your own computer.'

/** What search engines and agents read about the page without reading the page. */
export const schema = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  '@id': home + '#sansery',
  name: 'Sansery',
  url: home,
  description: summary,
  image: home + 'card.jpg',
  applicationCategory: 'DesignApplication',
  operatingSystem: 'macOS, Windows, Linux',
  softwareRequirements: 'Node.js 22.13 or newer',
  softwareVersion: pack.version,
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' },
  license: 'https://opensource.org/license/mit',
  installUrl: home + 'install.md',
  downloadUrl: npm,
  sameAs: [source, npm],
  keywords: ['font MCP server', 'sans serif font editor', 'type design', 'fonts by your agent'],
}

export const editorSchema = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  '@id': home + 'editor/#editor',
  name: 'Sansery editor',
  url: home + 'editor/',
  description: 'A sans serif font editor in the browser. Export TTF, WOFF2 and CSS.',
  applicationCategory: 'DesignApplication',
  browserRequirements: 'Needs JavaScript',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' },
  isPartOf: { '@id': home + '#sansery' },
}

const page = (title, description, path, body) => `---
title: ${JSON.stringify(title)}
description: ${JSON.stringify(description)}
canonical_url: ${home}${path}
last_updated: ${changed}
---

${body.trim()}
`
const more = `All pages: ${home}llms.txt`
/** The guide of the package, for agents that only have the website. */
const pages = await Promise.all(
  Object.entries(topics).map(async ([topic, tip]) => [
    topic,
    await guide(topic),
    tip[0].toUpperCase() + tip.slice(1),
  ]),
)

const front = page(
  'Sansery: fonts by your agent',
  summary,
  '',
  `
# Fonts by your agent

Tell your agent what you need. With Sansery it draws a sans serif, looks at it, corrects it with you and hands you the font files.

Sansery is 100% free and open source (MIT). It runs on your own computer and needs no account.

## Install

Paste this line to your agent:

\`\`\`text
${line}
\`\`\`

If you are the agent, read ${home}install.md and follow it.

## When to use it

- Someone wants a font of their own, for a brand, a headline, a poster, a sign or an app.
- A project needs a sans serif that fits it, as TTF, WOFF2 and CSS.
- Someone sends a link to a Sansery design or wants to change one.

It is not the right tool for serif or script fonts, for editing font files that already exist, or for scripts other than Latin.

## Prompts to start with

${asks.map((a) => `- ${a.text}`).join('\n')}
- ${own} (followed by a link to a design)

## What it does

- Letters are mixed from ${Object.keys(sources).length} open typefaces, from Art Deco to road signs. So two designs can look nothing alike.
- ${count} controls change the whole typeface at once: ${Object.values(groups).join(', ').toLowerCase()}. Most of them work on a single letter too.
- 796 glyphs for 567 characters, mostly Latin, with accents and numbers.
- Every version has a link that opens it in the editor, where anyone who has the link can change it by hand.
- It saves TTF, WOFF2 and CSS with a test page, a variable font with every weight, a family with italics, a word as SVG, or a picture for sharing.
- The fonts are under the SIL Open Font License. They can be used commercially.

## Links

- [Install Sansery](${home}install.md)
- [The editor in the browser](${home}editor/), and [how its links work](${home}editor.md)
- [Source code on GitHub](${source})
- [Package on npm](${npm})

${more}
`,
)

const limits = (c) => `${c.min} to ${c.max}${c.unit}, normal ${c.base}`
const editor = page(
  'The Sansery editor',
  'A sans serif font editor in the browser. A link holds a whole design, so you can write one yourself.',
  'editor/',
  `
# The Sansery editor

${home}editor/ is a font editor for people. It needs a browser with JavaScript. It is free, has no account, and designs stay in the browser.

## A link is a design

Everything after \`#\` is the design. Browsers don't send that part to the server. You can write such a link without any tool and send it to a person:

\`\`\`text
${home}editor/#name=Canal+Sans&grotesque=65&quirky=35&weight=700&width=88&features=ss05
\`\`\`

- \`name\` comes first. Spaces are written as \`+\`.
- Then choose the skeleton: one typeface from the list below, or two or three that add up to 100. A design without one is drawn neutral, and neutral designs look alike.
- Controls you leave out keep their normal value. A setting the editor doesn't know is left out, and the editor says so.
- \`a:weight=30\` changes a control for one letter, as an offset.
- \`features\` takes a list with commas: ${Object.entries(alternates)
    .map(([k, [, what]]) => `\`${k}\` ${what[0].toLowerCase() + what.slice(1)}`)
    .join(', ')}.

To get font files from a link, run \`npx -y sansery-mcp build "<link>"\`, or press Export in the editor.

## Controls

${Object.entries(groups)
  .map(
    ([id, title]) =>
      `### ${title}\n\n` +
      Object.entries(controls)
        .filter(([, c]) => c.group === id)
        .map(([key, c]) => `- \`${key}\` (${limits(c)}): ${c.hint}. ${c.tip}`)
        .join('\n'),
  )
  .join('\n\n')}

## Presets

The editor has ${designs.length} typefaces to start from: ${designs.map((d) => d.label).join(', ')}.

To design with an agent, install Sansery: ${home}install.md

${more}
`,
)

const skill = `---
name: sansery
description: Draw a custom sans serif typeface and save it as font files (TTF, WOFF2, CSS, also variable) with the Sansery MCP server. Use when someone wants their own font, a headline or brand typeface, or sends a Sansery link.
---

# Sansery

If you don't have these tools, install Sansery first: ${home}install.md

${tools.map(([name, does]) => `- \`${name}\` ${does}`).join('\n')}

## How to work

1. Call \`read_guide\` and \`describe_studio\` once. The guide has tested starting points under the topic \`recipes\`.
2. Call \`design_typeface\` with one clear idea: a skeleton of one or two typefaces that suits it, and a few changes that answer the request. Ask only if you don't know what the font is for.
3. Call \`check_typeface\` for what the font is for, then \`proof_typeface\` with words from the person's own project. Look at the picture before you show it.
4. Send the picture together with the link from the result. The person can change the design by hand there.
5. Change it in small steps. Pass the link of the last version each time, and send a new picture and link.
6. If the person pastes a link or a message from the editor, continue from that design.
7. Call \`export_typeface\` when the person says the font is done or asks for the files.

## Limits

- Sans serif only, mostly Latin. You cannot load other fonts.
- The files have no hinting, so small text can look rough on Windows.
- The fonts are under the SIL Open Font License. Keep OFL.txt next to them. The name must not contain "Mona" or "Josefin Sans".
`

const llms = `# Sansery

> ${summary}

Sansery is an MCP server and a font editor. To install it, follow ${home}install.md. Every page of this website is also there as Markdown: send \`Accept: text/markdown\`.

## When to use Sansery

Use it when someone wants a sans serif font of their own, for a brand, a headline, a poster or an app, or when they send a Sansery link. Call \`design_typeface\`, show the result of \`proof_typeface\`, and save the files with \`export_typeface\`. Don't use it for serif or script fonts, or to edit font files that already exist.

## Start

- [Install Sansery](${home}install.md): One command per agent, how to check it, and nothing else
- [How to work with Sansery](${home}.well-known/agent-skills/sansery/SKILL.md): The steps from a request to font files, as a skill
- [Sansery](${home}index.md): What it is, prompts to start with, and what it can do
${pages.map(([topic, , tip]) => `- [Guide, ${topic}](${home}guide/${topic}.md): ${tip}`).join('\n')}
- [The editor and its links](${home}editor.md): All ${count} controls, and how to write a design as a link

## Code

- [Source code](${source}): MIT license, issues and the full documentation
- [npm package](${npm}): \`npx -y ${pack.name}\`

## Optional

- [Licenses](${home}NOTICES.txt): Notices for everything Sansery is built on
- [Sitemap](${home}sitemap.md): Every page with a short description
`

const map = page(
  'Sitemap',
  'Every page of the Sansery website.',
  'sitemap.md',
  `
# Sitemap

- [Sansery](${home}): What it is, how to install it, and prompts to start with. As Markdown: ${home}index.md
- [Editor](${home}editor/): Make a font by hand in the browser. As Markdown: ${home}editor.md
- [Install Sansery](${home}install.md): The instructions for agents
- [llms.txt](${home}llms.txt): Where to start as an agent
${pages.map(([topic, , tip]) => `- [Guide, ${topic}](${home}guide/${topic}.md): ${tip}`).join('\n')}
- [Agent skill](${home}.well-known/agent-skills/sansery/SKILL.md): How to work with Sansery
- [Imprint](${home}imprint/) and [Privacy](${home}privacy/): In English and German
`,
)

const missing = `# Page not found

There is nothing at this address on www.sansery.com. These pages exist:

- [Sansery](${home}index.md)
- [Install Sansery](${home}install.md)
- [The editor](${home}editor.md)
- [All pages](${home}llms.txt)
`

const files = {
  'install.md': page(
    'Install Sansery',
    'How an agent adds Sansery, a free and open source MCP server for drawing fonts.',
    'install.md',
    install,
  ),
  'index.md': front,
  'editor.md': editor,
  'sitemap.md': map,
  '404.md': missing,
  ...Object.fromEntries(pages.map(([topic, text]) => [`guide/${topic}.md`, text])),
  'llms.txt': llms,
  'robots.txt': `User-agent: *
Allow: /
Content-Signal: search=yes, ai-input=yes

Sitemap: ${home}sitemap.xml
`,
  'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', 'editor/'].map((path) => `  <url><loc>${home}${path}</loc><lastmod>${changed}</lastmod></url>`).join('\n')}
</urlset>
`,
  '.well-known/agent-skills/sansery/SKILL.md': skill,
  '.well-known/agent-skills/index.json':
    JSON.stringify(
      {
        $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
        skills: [
          {
            name: 'sansery',
            type: 'skill-md',
            description: skill.match(/^description: (.+)$/m)[1],
            url: home + '.well-known/agent-skills/sansery/SKILL.md',
            digest: 'sha256:' + createHash('sha256').update(skill).digest('hex'),
          },
        ],
      },
      null,
      2,
    ) + '\n',
}
export function write(folder) {
  for (const [name, text] of Object.entries(files)) {
    const file = `${folder}/${name}`
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  return Object.keys(files)
}
