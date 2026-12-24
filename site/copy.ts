/** Everything the page puts on the clipboard, and how its buttons say so. */
import { $, all } from '../src/dom'
import { roll, rolls, spin } from './roll'

const icon = `<svg viewBox="0 0 20 20" aria-hidden="true"><path class="back" fill="none" stroke="currentColor" stroke-width="1.3" d="M12.4 4.9V3.6H3.6V12.4H4.9"/><path class="front" fill="currentColor" d="M7 7H13.8L16.4 9.6V16.4H7Z"/><path class="tick" fill="none" stroke="currentColor" stroke-width="1.8" d="M4 10.4L8 14.4L16 5.6"/></svg>`
export const say = (text: string) => {
  $('#said').textContent = ''
  requestAnimationFrame(() => ($('#said').textContent = text))
}
/** For each kind of button the text, and the place on the page where the same can be copied by hand. */
type Texts = Record<string, (button: HTMLElement) => { text: string; by: HTMLElement; next?: string }>
export function startCopying(texts: Texts) {
  for (const b of all<HTMLButtonElement>('[data-copy]')) {
    b.insertAdjacentHTML('beforeend', icon)
    const label = roll($('span', b)),
      rest = label.text
    let timer = 0
    b.onclick = async () => {
      const { text, by, next = '' } = texts[b.dataset.copy!](b)
      const ok = await put(text)
      label.set(ok ? 'Copied' : 'Copy it by hand')
      b.classList.toggle('done', ok)
      say(
        ok
          ? `Copied. ${next}`.trim()
          : 'Copying was blocked. The text is selected, so you can copy it by hand.',
      )
      if (!ok) select(by)
      // Whoever takes it along may want to see where it comes from.
      else if (b.dataset.copy === 'install') {
        rolls.get($('.source span'))?.turn()
        spin($('.source'))
      }
      clearTimeout(timer)
      timer = window.setTimeout(
        () => {
          label.set(rest)
          b.classList.remove('done')
        },
        b.classList.contains('big') ? 5200 : 2400,
      )
    }
  }
}
/** Hands the address of this page to the share sheet of the phone, or to the clipboard without one. */
export function startSending(url: string) {
  for (const b of all<HTMLButtonElement>('[data-send]')) {
    const label = roll($('span', b)),
      rest = label.text
    let timer = 0
    b.onclick = async () => {
      try {
        if (navigator.share) return await navigator.share({ title: 'Sansery', url })
      } catch (e) {
        // Closing the share sheet is an answer too.
        if ((e as Error).name === 'AbortError') return
      }
      if (!(await put(url)))
        return void (location.href = 'mailto:?subject=Sansery&body=' + encodeURIComponent(url))
      label.set('Link copied')
      b.classList.add('done')
      say('Link copied. Send it to yourself and open it on your computer.')
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        label.set(rest)
        b.classList.remove('done')
      }, 5200)
    }
  }
}
async function put(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.style.cssText = 'position:fixed;top:0;opacity:0'
    document.body.append(box)
    box.select()
    const ok = document.execCommand('copy')
    box.remove()
    return ok
  }
}
function select(node: HTMLElement) {
  const reader = node.closest('details')
  if (reader) reader.open = true
  ;(reader ?? node).scrollIntoView({ block: reader ? 'start' : 'center' })
  getSelection()?.selectAllChildren(node)
}
