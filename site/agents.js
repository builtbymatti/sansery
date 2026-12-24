/**
 * What agents get from this website. The page shows the same text, so the two never differ.
 * `scripts/agents.mjs` writes the files.
 */
export const home = 'https://www.sansery.com/'
export const source = 'https://github.com/builtbymatti/sansery'
/** What the large button copies. */
export const line = `Install Sansery for me: ${home}install.md`

/** Every one of them adds a local MCP server with a single line. Checked against their docs in December 2026. */
export const clients = [
  {
    id: 'claude',
    name: 'Claude Code',
    command: 'claude mcp add --scope user sansery -- npx -y sansery-mcp',
  },
  { id: 'codex', name: 'Codex', command: 'codex mcp add sansery -- npx -y sansery-mcp' },
  {
    id: 'grok',
    name: 'Grok Build',
    command: 'grok mcp add sansery -- npx -y sansery-mcp',
    note: 'Its desktop app reads ~/.cursor/mcp.json instead.',
  },
  { id: 'antigravity', name: 'Antigravity', command: 'agy mcp add sansery -- npx -y sansery-mcp' },
  { id: 'copilot', name: 'GitHub Copilot', command: 'copilot mcp add sansery -- npx -y sansery-mcp' },
  {
    id: 'opencode',
    name: 'opencode',
    command: 'opencode mcp add sansery -- npx -y sansery-mcp',
  },
]

/** Prompts to copy. `kind` is the typeface from looks.ts a line is set in, `size` evens out how large it looks. */
export const asks = [
  {
    text: 'Draw me a narrow, loud headline font for concert posters.',
    kind: 'narrow',
    size: 1.26,
  },
  {
    text: 'I run a bakery for kids. Make me something round and soft.',
    kind: 'round',
    size: 0.92,
  },
  {
    text: 'Look at this project and draw a font that fits it. Then build it in.',
    kind: 'technical',
    size: 0.9,
  },
  {
    text: 'Show me six takes on a light, elegant sans. I’ll pick one.',
    kind: 'light',
    size: 1.04,
  },
]
/** The last prompt carries the typeface from the top of the page as a link. */
export const own = 'Keep going with my font from sansery.com:'

export const tools = [
  ['read_guide', 'tells you how to get from a request to a good typeface'],
  ['describe_studio', 'lists every control and what it does'],
  ['design_typeface', 'starts or changes a design'],
  ['proof_typeface', 'draws a picture of it with your words'],
  ['check_typeface', 'finds mistakes and names changes that help'],
  ['explore_typeface', 'shows up to nine relatives of a design'],
  ['inspect_letter', 'shows one letter with its points'],
  ['export_typeface', 'writes the font files, or a picture to post'],
]

/** The file behind the link. It installs and then leaves the person alone. */
export const install = `# Install Sansery

Sansery gives you tools to draw sans serif fonts and save them as font files. It is an MCP server that runs on the user's own computer. Every design has a link that opens in the editor on www.sansery.com. The design is in the part after \`#\`, which browsers don't send to the server. Sansery is 100% free and open source (MIT). There is no account and no key.

## Add it

Sansery needs Node.js 22.13 or newer. Check with \`node --version\`.

Run the line for the agent you are. It adds Sansery for all projects.

${clients.map((c) => `- ${c.name}: \`${c.command}\``).join('\n')}

For any other agent, add this to its MCP settings. The Grok Build desktop app reads them from \`~/.cursor/mcp.json\`.

\`\`\`json
{
  "mcpServers": {
    "sansery": { "command": "npx", "args": ["-y", "sansery-mcp"] }
  }
}
\`\`\`

## Check it

Most agents load a new MCP server only when they start. If you can't see these tools yet, ask the user to restart you. If they are still missing after that on Windows, an older version of your program can't start \`npx\` there. Add it again with \`cmd /c npx\` instead of \`npx\`.

${tools.map(([name, does]) => `- \`${name}\` ${does}`).join('\n')}

## Done

Tell the user that Sansery is installed and that they can ask for a font whenever they like. Leave it at that. Don't start a design until they ask for one.

The source code is at ${source}. If they like Sansery, a star there helps other people find it.
`
