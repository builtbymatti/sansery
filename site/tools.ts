/** WebMCP: an agent that has this page open in a browser can use it without clicking. */
import { parse } from '../src/types'
import { install, line } from './agents.js'
import { link } from './asks'
import { doc, glide, quick } from './state'

type Tool = {
  name: string
  title: string
  description: string
  inputSchema: object
  annotations: object
  execute: (input: any) => Promise<object>
}
const text = (text: string) => ({ content: [{ type: 'text', text }] })
export function offerTools(halt: () => void) {
  const tools: Tool[] = [
    {
      name: 'get_install_instructions',
      title: 'How to install Sansery',
      description:
        'Returns the line a person can paste to a coding agent, and the full instructions behind it.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: async () => text(`${line}\n\n${install}`),
    },
    {
      name: 'try_typeface',
      title: 'Try a typeface on this page',
      description:
        'Changes the typeface of the headlines on this page and returns a link to the design. The controls and their ranges are listed in https://www.sansery.com/editor.md. Without changes it returns the link to the typeface on show.',
      inputSchema: {
        type: 'object',
        properties: {
          changes: {
            type: 'object',
            description: 'Controls and their values, such as {"weight": 800, "width": 80}',
          },
        },
      },
      annotations: { readOnlyHint: false },
      execute: async ({ changes } = {}) => {
        if (changes && Object.keys(changes).length) {
          const design = parse({ ...doc.design, ...changes })
          halt()
          glide(design, 420, quick)
        }
        return text(link())
      },
    },
  ]
  const { toolManager } = window as any,
    { modelContext } = document as any
  for (const { description, inputSchema, ...tool } of tools)
    if (toolManager)
      toolManager.registerTool({
        ...tool,
        naturalLanguageProperties: { description, inputSchema, outputSchema: { type: 'object' } },
      })
    else modelContext?.registerTool?.({ ...tool, description, inputSchema })
}
