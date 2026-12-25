/** Back to the agent: the design as a message, a link or plain settings. */
import { $, escape, notify } from './dom'
import { modal } from './modal'
import { doc } from './model'
import { brief, publicEditor, toLine, type Design } from './types'

export type Order = { format?: string; styles?: number[]; italics?: boolean; text?: string }
/** Nobody else can open an address on this computer, so from here links lead to the public editor. */
export const onThisComputer = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname)
export const linkTo = (d: Design) =>
  (onThisComputer ? publicEditor : location.origin + location.pathname) + '#' + toLine(d)

/** The order repeats what was chosen in the export dialog, for agents with and without the tools. */
export function message(d: Design, { format = 'kit', styles = [], italics, text = '' }: Order = {}) {
  let tool = `format "${format}"`,
    command = ''
  if (format !== 'kit') command += ' --format ' + format
  if (format === 'family') {
    tool += `, styles ${styles.map((s) => `"${s}"`).join(', ')}${italics ? ' and italics' : ''}`
    command += ` --weights ${styles.join()}${italics ? ' --italics' : ''}`
  }
  if (format === 'variable' && italics) {
    tool += ' with italics'
    command += ' --italics'
  }
  if (format === 'svg') {
    tool += `, text ${JSON.stringify(text)}`
    command += ` --text '${text.replaceAll("'", `'\\''`)}'`
  }
  return `This is my current version of ${d.name}. Continue from this link and build the font files from it:
${linkTo(d)}

Call export_typeface from your Sansery tools with the link and ${tool}.
Without those tools, run: npx -y sansery-mcp build "<link>"${command}
`
}
async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify(done)
  } catch {
    // Some browsers only copy by hand.
    modal(
      'Copy this',
      `<textarea class="field" id="by-hand" aria-label="Text to copy" rows="9" readonly spellcheck="false">${escape(text)}</textarea>`,
    )
    $<HTMLTextAreaElement>('#by-hand').select()
  }
}
export const copyMessage = (d = doc.design, order?: Order) =>
  copy(message(d, order), 'Copied. Paste it to your agent and it builds the font.')
export const copyLink = () => copy(linkTo(doc.design), 'Link copied. It opens this design for anyone.')
export const copySettings = () =>
  copy(JSON.stringify(brief(doc.design), null, 2) + '\n', 'Settings copied as JSON')
