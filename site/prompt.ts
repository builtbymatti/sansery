/** What the visitor pastes. It carries the typeface they made on this page. */
import { brief } from '../src/types'
import { doc, firstWords } from './state'

export function agentPrompt() {
  const words = doc.words.trim() || firstWords
  const custom = words !== firstWords
  return `Set up Sansery for me, then draw a typeface with me.

Sansery is an open source tool for designing sans serif fonts. It runs on this computer as an MCP server. It needs Node.js 22.13 or newer.

1. Add an MCP server named "sansery" for all my projects. It starts with: npx -y sansery-mcp
${clients.map((c) => `   ${c.name}: ${c.command}`).join('\n')}
   Any other client, or the Grok Build desktop app: command "npx", arguments "-y" and "sansery-mcp".
2. If its tools need a restart to show up, ask me to restart and to paste this again.
3. Call describe_studio to learn the controls.
4. Call design_typeface with the changes below. ${doc.own ? 'I made this start on sansery.com.' : 'It is the typeface from sansery.com.'}
5. Show me proof_typeface with the words "${words}". Send me the link from the result too, so I can change the typeface by hand in the editor.
6. ${custom ? 'Ask me what it is for.' : 'Ask me what the typeface is for and what to call it.'} Then change it in small steps, with a proof and the new link after each one.
7. If I paste a link or a message from the editor, continue from that design. Run export_typeface once I say it is done.

${JSON.stringify({ changes: brief(doc.design) })}`
}
type Client = { id: string; name: string; command: string; note?: string }
/** Every one of them adds a local MCP server with a single line. Checked against their docs in December 2026. */
export const clients: Client[] = [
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
    command: 'opencode mcp add sansery --global -- npx -y sansery-mcp',
  },
]
