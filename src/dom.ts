import { icon, type Icon } from './icons'
export const $ = <T extends Element = HTMLElement>(s: string, from: ParentNode = document) =>
  from.querySelector<T>(s)!
export const all = <T extends Element = HTMLElement>(s: string, from: ParentNode = document) =>
  Array.from(from.querySelectorAll<T>(s))
export const input = (s: string) => $<HTMLInputElement>(s)
export const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const mac = /Mac|iP/.test(navigator.platform)
/** Shortcuts are written for a Mac and translated for everyone else. */
export const keyName = (key: string) =>
  mac ? key : key.replace('⇧', 'Shift ').replace('⌥', 'Alt ').replace('⌘', 'Ctrl ')
export const btn = (id: string, name: Icon, title: string, size = 20) =>
  `<button class="icon" id="${id}" title="${keyName(title)}" aria-label="${title.replace(/ \(.*\)$/, '')}">${icon(name, size)}</button>`
/** A row in a menu: icon, label, and what else is worth knowing. */
export const item = (
  attributes: string,
  name: Icon,
  label: string,
  { key = '', hint = '' }: { key?: string; hint?: string } = {},
) =>
  `<button role="menuitem" ${attributes}>${icon(name, 18)}<span>${label}${hint ? `<small>${hint}</small>` : ''}</span>${key ? `<kbd>${keyName(key)}</kbd>` : ''}</button>`
/** A native select that is as wide as its choice, with our own chevron. */
export const pick = (attributes: string, options: string[], selected = 0) =>
  `<span class="pick"><select ${attributes}>${options.map((o, i) => `<option${i === selected ? ' selected' : ''}>${escape(o)}</option>`).join('')}</select>${icon('chevron', 16)}</span>`
export const on = (s: string, fn: (e: MouseEvent) => void) =>
  $(s).addEventListener('click', fn as EventListener)
export const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('sansery.' + key)!) ?? fallback
  } catch {
    return fallback
  }
}
let warned = false
export function store(key: string, value: unknown) {
  try {
    localStorage.setItem('sansery.' + key, JSON.stringify(value))
    return true
  } catch {
    if (!warned) notify('This browser does not keep data here. Use Save design.')
    warned = true
    return false
  }
}
let timer = 0
/** A short message. When something was replaced, it offers the way back. */
export function notify(message: string, undo?: () => void) {
  const toast = $('#toast')
  toast.textContent = message
  if (undo) {
    const back = document.createElement('button')
    back.textContent = 'Undo'
    back.onclick = () => {
      hush()
      undo()
    }
    toast.append(back)
  }
  toast.classList.add('visible')
  clearTimeout(timer)
  timer = window.setTimeout(hush, undo ? 7000 : 2600)
}
export const hush = () => $('#toast').classList.remove('visible')
/** Follow a pointer until it is released. Moves arrive at most once per frame. */
export function track(
  e: PointerEvent,
  node: Element,
  move: (dx: number, dy: number, e: PointerEvent) => void,
  done?: (moved: boolean) => void,
) {
  const x = e.clientX,
    y = e.clientY
  let last: PointerEvent | null = null,
    frame = 0,
    moved = false
  node.setPointerCapture(e.pointerId)
  const flush = () => {
    frame = 0
    if (last) move(last.clientX - x, last.clientY - y, last)
    last = null
  }
  const step = (ev: Event) => {
    const p = ev as PointerEvent
    if (p.pointerId !== e.pointerId) return
    if (!moved && Math.hypot(p.clientX - x, p.clientY - y) < 2) return
    moved = true
    last = p
    frame ||= requestAnimationFrame(flush)
  }
  const end = (ev: Event) => {
    if ((ev as PointerEvent).pointerId !== e.pointerId) return
    node.removeEventListener('pointermove', step)
    node.removeEventListener('lostpointercapture', end)
    cancelAnimationFrame(frame)
    flush()
    done?.(moved)
  }
  node.addEventListener('pointermove', step)
  node.addEventListener('lostpointercapture', end)
}
