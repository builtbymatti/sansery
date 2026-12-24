/** The word view: live text, height lines, preview size and kerning by hand. */
import { $, all, btn, input, on, track } from './dom'
import { icon } from './icons'
import { change, commit, doc, onPaint, repaint, save } from './model'
import { glyphName, LiveFont, studio } from './live'
import { setLine } from '../engine/text.js'
import { bounds } from '../engine/geometry.js'
import { missing } from '../engine/picture.js'
import { clamp, controls, type Design } from './types'

export const samples = [
  'Signal',
  'Hamburg',
  'Reykjavik',
  'Foundry',
  'Rhythm',
  'Analog',
  'Quiet',
  'Neue',
  'Minimum',
  '2,467.95',
]
export const ascii = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('') + ' '
export const live = new LiveFont('--live')
let size = 0,
  width = 0,
  height = 0,
  inset = 0,
  px = 0,
  current = 0,
  scrolled = true
let visible = () => true
const sample = () => $('#sample')
const text = () => sample().textContent ?? ''

function counter() {
  const i = samples.indexOf(text())
  if (i >= 0) current = i
  // Letters of other scripts come from another font, and no control reaches them.
  const others = missing(studio, doc.design, text())
  if (others.length > 4) others.splice(3, Infinity, '…')
  $('#counter').textContent = others.length
    ? 'Not in this typeface: ' + others.join(' ')
    : i >= 0
      ? 'Type your own'
      : 'Your text'
}
function measure(d: Design) {
  const known = text() || 'Type here'
  const line = setLine(studio, d, known)
  let left = 0,
    right = line.width,
    rest = 0
  for (const g of line.glyphs) {
    if (g.id === 0) rest += 0.62
    const ink = studio.flatten(g.name, d)
    if (!ink.length) continue
    const b = bounds(ink)
    left = Math.min(left, g.x + b[0])
    right = Math.max(right, g.x + b[2])
  }
  return { em: line.width / 1000 + rest, over: Math.max(-left, right - line.width) / 1000 }
}
export function fit(d: Design = doc.shown) {
  if (!width || !height || !visible()) return
  const { em, over } = measure(d),
    side = Math.max(0.03, over + 0.012)
  const most = (width - 2 * inset) / (em + side * 2)
  const wanted = Math.min(
    height * 0.86,
    (width - inset * 2) / Math.max(1.7, (text().length || 9) * 0.54),
  )
  const paper = $('#paper').style
  px = Math.round((size || Math.max(12, Math.min(wanted, most))) * 100) / 100
  paper.setProperty('--em', px + 'px')
  paper.setProperty('--side', side + 'em')
  $('#size-label').textContent = Math.round(px) + ' px'
  const { cap, xh, desc } = studio.draw('x', d).metrics
  $('.cap').style.top = 0.77 - cap / 1000 + 'em'
  $('.x-height').style.top = 0.77 - xh / 1000 + 'em'
  $('.desc').style.top = 0.77 - desc / 1000 + 'em'
  $('#rulers').style.visibility = px < 92 ? 'hidden' : 'visible'
  const crop = $('#crop')
  if (!size) {
    if (scrolled) crop.scrollLeft = 0
    scrolled = false
  } else if (document.activeElement !== sample()) {
    scrolled = true
    crop.scrollLeft =
      (crop.scrollWidth - crop.clientWidth) *
      ({ left: 0, center: 0.5, right: 1 }[sample().style.textAlign] ?? 0)
  }
}
export function setSample(words: string) {
  sample().textContent = words
  doc.sample = words
  size = 0
  counter()
  repaint()
  save()
}
export const cycle = (dir: number) =>
  setSample(samples[(current + dir + samples.length) % samples.length])
export function setSize(value: number) {
  size = value
  fit()
}
export function selectText() {
  sample().focus({ preventScroll: true })
  window.getSelection()?.selectAllChildren(sample())
}

/** The two letters around the text cursor. */
function pairAtCursor(): [string, string] | null {
  const sel = window.getSelection()
  if (!sel?.isCollapsed || document.activeElement !== sample() || !sample().contains(sel.anchorNode))
    return null
  const range = document.createRange()
  range.setStart(sample(), 0)
  range.setEnd(sel.anchorNode!, sel.anchorOffset)
  const before = Array.from(range.toString()),
    after = Array.from(text()).slice(before.length)
  const a = before[before.length - 1],
    b = after[0]
  return a && b && a.trim() && b.trim() ? [a, b] : null
}
let pair: [string, string] | null = null
const pairKey = () => {
  if (!pair) return null
  const [a, b] = pair.map((ch) => glyphName(doc.design, ch))
  return a && b ? a + ' ' + b : null
}
function showPair() {
  const next = visible() ? pairAtCursor() : null
  pair = next
  const key = pairKey()
  $('#kern').hidden = !key
  $('#pager').hidden = Boolean(key)
  if (!key) return
  for (const [i, side] of ['left', 'right'].entries()) {
    const b = $('#kern-' + side)
    b.textContent = pair![i]
    b.title = `Open the letter ${pair![i]}`
    b.setAttribute('aria-label', b.title)
  }
  const v = doc.design.pairs[key] ?? 0
  $('#kern-value').textContent = (v > 0 ? '+' : '') + v
}
let settle = 0
function kern(by: number) {
  const key = pairKey()
  if (!key) return
  const pairs = { ...doc.design.pairs },
    v = clamp((pairs[key] ?? 0) + by, -400, 400)
  if (v) pairs[key] = v
  else delete pairs[key]
  change({ pairs }, true)
  showPair()
  clearTimeout(settle)
  settle = window.setTimeout(commit, 500)
}

function dragLine(selector: string, key: string, direction: number) {
  const handle = $(selector + ' span')
  handle.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    if (doc.design.locks.includes(key)) return
    const from = doc.design[key],
      { min, max } = controls[key]
    handle.classList.add('scrubbing')
    track(
      e,
      handle,
      (_dx, dy) =>
        change({ [key]: clamp(Math.round(from - (dy * 1000 * direction) / px), min, max) }, true),
      () => {
        handle.classList.remove('scrubbing')
        commit()
      },
    )
  }
}
const toggle = (id: string, active: boolean) => {
  $(id).setAttribute('aria-pressed', String(active))
  return active
}
export function compare(active: boolean) {
  toggle('#compare', active)
  doc.shown = active ? doc.start : doc.design
  repaint()
}

export function startSpecimen(isVisible: () => boolean, openLetter: (ch: string) => void) {
  visible = isVisible
  const box = sample()
  box.textContent = doc.sample
  counter()
  new ResizeObserver(() => {
    const stage = $('#editor .stage')
    width = stage.clientWidth
    height = stage.clientHeight
    inset = width < 600 ? Math.min(42, width * 0.08) : Math.max(68, width * 0.07)
    $('#paper').style.setProperty('--inset', inset + 'px')
    fit()
  }).observe($('#editor .stage'))
  on('#edit-text', selectText)
  on('#editor .stage', (e) => {
    const node = e.target as Element
    if (node !== box && !node.closest('.rule')) selectText()
  })
  box.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault()
      box.blur()
    }
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && pair) {
      e.preventDefault()
      kern((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 20 : 5))
    }
  }
  box.onbeforeinput = (e) => {
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') e.preventDefault()
  }
  box.oninput = () => {
    if (text().length > 125 || text().includes('\n')) {
      box.textContent = text()
        .replace(/[\r\n]+/g, ' ')
        .slice(0, 125)
      window.getSelection()?.collapse(box, box.childNodes.length)
    }
    doc.sample = text()
    counter()
    repaint()
    save()
  }
  box.onblur = () => {
    if (!text().trim()) setSample(samples[current])
    setTimeout(showPair)
  }
  document.addEventListener('selectionchange', showPair)
  // The browser scrolls along when someone types past the edge.
  $('#crop').onscroll = () => (scrolled = true)
  for (const [id, by] of [
    ['#kern-less', -5],
    ['#kern-more', 5],
  ] as const) {
    // Keep the cursor where it is.
    $(id).onpointerdown = (e) => e.preventDefault()
    $(id).onclick = (e) => kern(e.shiftKey ? by * 4 : by)
  }
  for (const [i, id] of ['#kern-left', '#kern-right'].entries()) {
    $(id).onpointerdown = (e) => e.preventDefault()
    $(id).onclick = () => pair && openLetter(pair[i])
  }
  on('#prev', () => cycle(-1))
  on('#next', () => cycle(1))
  const align = (which: string) => {
    for (const pos of ['left', 'center', 'right']) toggle('#align-' + pos, pos === which)
    box.style.textAlign = which
    fit()
  }
  for (const pos of ['left', 'center', 'right']) on('#align-' + pos, () => align(pos))
  align('center')
  dragLine('.cap', 'capHeight', 1)
  dragLine('.x-height', 'xHeight', 1)
  dragLine('.desc', 'descender', -1)
  const guides = (v: boolean) => {
    $('#rulers').hidden = !toggle('#metrics', v)
  }
  on('#metrics', () => guides(Boolean($('#rulers').hidden)))
  guides(true)
  on('#outline', () => toggle('#outline', box.classList.toggle('show-outline')))
  toggle('#outline', false)
  toggle('#compare', false)
  const hold = $('#compare')
  hold.onpointerdown = (e) => {
    if (e.button) return
    hold.setPointerCapture(e.pointerId)
    compare(true)
  }
  hold.onlostpointercapture = () => compare(false)
  hold.onkeydown = (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (!e.repeat) compare(true)
    }
  }
  hold.onkeyup = hold.onblur = () => {
    if (hold.getAttribute('aria-pressed') === 'true') compare(false)
  }
  onPaint((d) => {
    if (!visible()) return
    live.cover(d, text() || 'Type here', ascii)
    fit(d)
  })
}
export function sizeMenu(open: () => void) {
  const steps = [0, 24, 48, 72, 96, 120, 160, 200, 240, 320, 400]
  $('#size-menu').innerHTML = steps
    .map(
      (v) =>
        `<button data-size="${v}" role="menuitemradio" aria-checked="${size === v}">${v ? v + ' px' : 'Fit to screen'}${size === v ? icon('check', 16) : ''}</button>`,
    )
    .join('')
  for (const b of all('[data-size]')) b.onclick = () => setSize(+b.dataset.size!)
  open()
}
export { btn, input }
