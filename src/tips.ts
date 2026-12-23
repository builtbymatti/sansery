/** Names for the icon buttons. They come sooner than the browser's own and show the key next to the name. */
import { escape } from './dom'

const fine = window.matchMedia('(hover: hover) and (pointer: fine)')
export function startTips() {
  const tip = document.createElement('div')
  tip.id = 'tip'
  tip.hidden = true
  tip.setAttribute('aria-hidden', 'true')
  document.body.append(tip)
  let on: HTMLElement | null = null,
    pressed: HTMLElement | null = null,
    title = '',
    timer = 0,
    gone = 0
  const show = () => {
    // Whoever opened a menu or a dialog knows what the button does.
    if (!on?.isConnected || document.querySelector('.menu:not([hidden]), dialog[open]')) return
    const [, label, key] = title.match(/^(.*?)(?: \(([^()]+)\))?$/) ?? [, title]
    tip.innerHTML = escape(label!) + (key ? `<kbd>${escape(key)}</kbd>` : '')
    tip.hidden = false
    const r = on.getBoundingClientRect(),
      w = tip.offsetWidth,
      h = tip.offsetHeight
    const below = r.bottom + h + 14 < innerHeight && !on.closest('#dock')
    tip.style.left =
      Math.round(Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2))) + 'px'
    tip.style.top = Math.round(below ? r.bottom + 7 : r.top - h - 7) + 'px'
  }
  const hide = () => {
    clearTimeout(timer)
    if (!tip.hidden) gone = performance.now()
    tip.hidden = true
  }
  const leave = () => {
    // The title goes back, for screen readers and for the next visit.
    if (on && !on.title) on.title = title
    on = null
    hide()
  }
  const enter = (node: HTMLElement, wait: number) => {
    leave()
    on = node
    title = node.title
    node.removeAttribute('title')
    // Moving along a row of buttons does not ask for patience again.
    timer = window.setTimeout(show, performance.now() - gone < 300 ? 0 : wait)
  }
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch' || !fine.matches || e.buttons) return
    const node = (e.target as Element).closest<HTMLElement>('[title]')
    if (node && node === pressed) return
    pressed = null
    if (node) enter(node, node.matches('label') ? 700 : 350)
    else if (on && !on.contains(e.target as Node)) leave()
  })
  document.addEventListener('focusin', (e) => {
    const node = e.target as HTMLElement
    if (node.title && node.matches('button:focus-visible')) enter(node, 350)
  })
  document.addEventListener('focusout', leave)
  document.documentElement.addEventListener('pointerleave', leave)
  document.addEventListener('pointerdown', () => (pressed = on), { capture: true })
  for (const type of ['pointerdown', 'keydown', 'wheel'])
    document.addEventListener(type, hide, { capture: true, passive: true })
}
