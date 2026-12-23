/** Prompts to copy. Each is set in the kind of typeface it asks for, the last one in the visitor's own. */
import { $, all } from '../src/dom'
import { LiveFont, sketch } from '../src/live'
import { toLine } from '../src/types'
import { home, own } from './agents.js'
import { kinds } from './looks'
import { doc } from './state'

const words = (row: Element) => $('p', row).firstChild!.textContent!
/** The typeface from the top of the page as a link. Agents and the editor can both read it. */
export const link = () => home + 'editor/#' + toLine(doc.design)
export function askText(button: HTMLElement) {
  const row = button.closest<HTMLElement>('.ask')!
  return {
    text: row.id === 'own' ? `${own} ${link()}` : words(row),
    by: $('p', row),
    next: 'Paste it to your agent.',
  }
}
/** The link follows every change, down to the name. */
export const showLink = () => ($('#own code').textContent = link())
/** The part that works before the engine has loaded. */
export function startAsks() {
  const list = $('#rows')
  const over = (row: HTMLElement) =>
    list.style.setProperty('--y', row.offsetTop + row.offsetHeight + 'px')
  for (const row of all('.ask', list)) {
    row.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') over(row)
    })
    row.addEventListener('focusin', () => over(row))
  }
  showLink()
}
/** The fonts are drawn shortly before the lines come into view. */
export function dressAsks() {
  const watch = new IntersectionObserver(
    (list) => {
      for (const { target, isIntersecting } of list) {
        if (!isIntersecting) continue
        watch.unobserve(target)
        const row = target as HTMLElement
        const font = new LiveFont(
          '--own',
          () => sketch,
          () => row,
        )
        font.cover(kinds[row.dataset.kind as keyof typeof kinds], words(row))
      }
    },
    { rootMargin: '1200px 0px' },
  )
  for (const row of all('.ask[data-kind]')) watch.observe(row)
}
