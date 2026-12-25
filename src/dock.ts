/** The shelf of control cards: scrolling, groups, sorting, pins, locks and the loupe. */
import { $, all, calm, input, item, notify, read, store, track } from './dom'
import { icon, type Icon } from './icons'
import { commit, doc, onPaint, repaint } from './model'
import { paintCut } from './cuts'
import { paintAtlas, startAtlas } from './atlas'
import {
  available,
  homeOf,
  locked,
  own,
  resetValue,
  scope,
  setValue,
  toggleLock,
  valueOf,
} from './values'
import { bearings, clamp, groups, keys, needs, opening, skeletons, specs, type Design } from './types'

const everything = [...keys, ...Object.keys(bearings)]
const cards = new Map<string, HTMLElement>()
const seen = new Set<string>(),
  /** Slider positions already on screen. */
  lines = new Map<string, string>()
let order: string[] = [],
  pins: string[] = [],
  railName = 'axes',
  rails: Record<string, () => void> = {}

/** While this is a set, the shelf shows only controls that differ from the default, or from the family. */
let only: Set<string> | null = null
const differing = () => {
  const letter = own(),
    d = doc.design,
    // The first design is nobody's change either. Its shares only mean something together.
    mixed = skeletons.some((k) => d[k] !== opening[k])
  return everything.filter(
    (k) =>
      available(k) &&
      (letter
        ? d.glyphs[letter]?.[k]
        : skeletons.includes(k)
          ? mixed && d[k]
          : !(k in bearings) && d[k] !== specs[k].base && d[k] !== opening[k]),
  )
}
/** The map stands for the shares of all typefaces. Their own cards come out behind it on request. */
const atlas = () => $('#atlas')
let exact = false,
  leading: string[] = []
const hideCards = () => {
  for (const [key, node] of cards)
    node.hidden =
      !available(key) ||
      (only ? !only.has(key) : !exact && skeletons.includes(key) && !pins.includes(key))
  atlas().hidden = Boolean(only)
}
function showShares(on: boolean) {
  exact = on
  // Nothing is stored before someone chooses it.
  if (on !== read<boolean>('shares', false)) store('shares', on)
  // Those that take part come first. They keep their places while the shares change.
  if (on) leading = [...skeletons].sort((a, b) => valueOf(b) - valueOf(a))
  $('#shares').setAttribute('aria-expanded', String(on))
  $('#shares').title = on ? 'Hide the exact shares' : 'Show the exact shares'
  arrange()
  hideCards()
  navigation()
  repaint()
}
let counted: unknown[] = []
/** Cards never vanish under the hand: what is back to normal leaves when the list is opened again. */
function countChanges() {
  if (counted[0] === doc.design && counted[1] === scope.glyph && counted[2] === only) return
  counted = [doc.design, scope.glyph, only]
  const list = differing(),
    b = $('#changed')
  if (only && list.some((k) => !only!.has(k))) {
    for (const k of list) only.add(k)
    hideCards()
  }
  b.hidden = !list.length && !only
  $('b', b).textContent = String(list.length)
}
export function showChanged(on: boolean) {
  only = on ? new Set(differing()) : null
  if (only && !only.size) only = null
  if (railName !== 'axes') openRail('axes')
  goalGroup = ''
  hideCards()
  axes().scrollLeft = 0
  navigation()
  repaint()
}

export const axes = () => $('#axes')
const shownCards = () => all('.axis:not([hidden])', axes())
const groupOf = (key: string) => (pins.includes(key) ? 'pinned' : specs[key].group)
/** The first card of a group that is on the shelf, or the map, which begins the first one. */
const headOf = (node: HTMLElement) => (node === atlas() ? 'skeleton' : groupOf(node.dataset.key!))
const shownHeads = () => all('#atlas:not([hidden]), .axis:not([hidden])', axes())
function arrange() {
  const names = Object.keys(groups),
    within = (k: string) => (skeletons.includes(k) ? leading : order).indexOf(k)
  const list = [...order].sort((a, b) => {
    const p = pins.indexOf(a),
      q = pins.indexOf(b)
    if (p >= 0 || q >= 0) return (p < 0 ? 999 : p) - (q < 0 ? 999 : q)
    return names.indexOf(specs[a].group) - names.indexOf(specs[b].group) || within(a) - within(b)
  })
  // Side spaces come first, they are what a single letter needs most.
  if (own()) list.sort((a, b) => Number(b in bearings) - Number(a in bearings))
  const before = list.filter((k) => pins.includes(k) || (own() && k in bearings)),
    after = list.filter((k) => !before.includes(k))
  axes().append(...before.map((k) => cards.get(k)!), atlas(), ...after.map((k) => cards.get(k)!))
  $('[data-group="pinned"]').hidden = !pins.some(available)
}
/** Show the right cards for the family or for one letter. */
export function setScope(glyph: string | null) {
  goalGroup = ''
  const before = own()
  scope.glyph = glyph
  if (only) only = new Set(differing())
  if (only && !only.size) only = null
  hideCards()
  if (Boolean(before) !== Boolean(own())) {
    for (const b of all('[data-group]'))
      if (b.dataset.group !== 'pinned')
        b.hidden = !everything.some((k) => available(k) && specs[k].group === b.dataset.group)
    arrange()
    // The tabs follow the order of the cards.
    const spacing = $('[data-group="space"]'),
      anchor = own() ? $('[data-group="skeleton"]') : $('.tools .sep')
    anchor.before(spacing)
    axes().scrollLeft = 0
  }
  axes().classList.toggle('single', Boolean(own()))
  navigation()
  repaint()
}

const currentRail = () => $('#' + railName)
export function navigation() {
  const node = currentRail(),
    limit = node.scrollWidth - node.clientWidth
  $<HTMLButtonElement>('#earlier').disabled = node.scrollLeft < 2
  $<HTMLButtonElement>('#later').disabled = node.scrollLeft >= limit - 2
  let group = ''
  if (railName === 'axes') {
    const edge = node.getBoundingClientRect().left + parseFloat(getComputedStyle(node).paddingLeft)
    const list = shownHeads()
    // At the far end the last group counts, even if its first card cannot reach the edge.
    const goal = goalGroup && list.some((c) => headOf(c) === goalGroup) ? goalGroup : ''
    const first = list.find((c) => c.getBoundingClientRect().right > edge + c.offsetWidth * 0.4)
    group = only ? '' : goal || (first ? headOf(first) : '')
  }
  $('#changed').setAttribute('aria-pressed', String(railName === 'axes' && Boolean(only)))
  fades()
  for (const b of all('.tools button')) {
    const on = b.dataset.rail ? b.dataset.rail === railName : b.dataset.group === group
    b.setAttribute('aria-pressed', String(on))
    if (on && b.dataset.said !== '1') keepVisible(b)
    b.dataset.said = on ? '1' : ''
  }
}
/** The row of tabs fades where more tabs follow. */
function fades() {
  const row = $('.tools')
  row.classList.toggle('less', row.scrollLeft > 2)
  row.classList.toggle('more', row.scrollLeft < row.scrollWidth - row.clientWidth - 2)
}
function keepVisible(b: HTMLElement) {
  const row = $('.tools'),
    r = row.getBoundingClientRect(),
    q = b.getBoundingClientRect()
  if (q.left < r.left || q.right > r.right) row.scrollLeft += q.left - r.left - 24
}
let goalGroup = '',
  scrollEnd = 0
export function openRail(name: string) {
  railName = name
  for (const node of all('.rail')) node.hidden = node.id !== name
  $('#save-preset').hidden = name !== 'shelf'
  $('#loupe').hidden = name !== 'axes'
  rails[name]?.()
  navigation()
  repaint()
}
export const railOpen = () => railName
let journey = 0
const halt = () => {
  cancelAnimationFrame(journey)
  currentRail().classList.remove('traveling')
}
/** Scroll a shelf in the same time for any distance. Touching it takes over. */
export function travel(rail: HTMLElement, to: number, smooth = true) {
  halt()
  const from = rail.scrollLeft,
    end = clamp(to, 0, rail.scrollWidth - rail.clientWidth)
  if (!smooth || calm.matches || Math.abs(end - from) < 2) {
    rail.scrollLeft = end
    return
  }
  rail.classList.add('traveling')
  const begin = performance.now()
  const step = (now: number) => {
    const t = clamp((now - begin) / 380, 0, 1)
    rail.scrollLeft = from + (end - from) * (1 - (1 - t) ** 4)
    if (t < 1) journey = requestAnimationFrame(step)
    else rail.classList.remove('traveling')
  }
  journey = requestAnimationFrame(step)
}
export function scrollToCard(node: HTMLElement, smooth = true) {
  const rail = axes(),
    pad = parseFloat(getComputedStyle(rail).paddingLeft),
    // On a phone held sideways the shelf begins in the middle of the window.
    begin = node.offsetParent === rail.offsetParent ? rail.offsetLeft : 0
  rail.scrollTo({
    left: node.offsetLeft - begin - pad,
    behavior: smooth && !calm.matches ? 'smooth' : 'instant',
  })
}
export function openGroup(name: string) {
  if (railName !== 'axes') openRail('axes')
  if (only) showChanged(false)
  const first = shownHeads().find((c) => headOf(c) === name)
  if (!first) return
  goalGroup = name
  scrollToCard(first)
  navigation()
}
/** Bring a control into view and point at it. */
export function reveal(key: string) {
  if (!available(key)) return false
  openRail('axes')
  const node = cards.get(key)!
  if (node.hidden) showChanged(false)
  if (node.hidden) showShares(true)
  goalGroup = groupOf(key)
  scrollToCard(node)
  navigation()
  input('#' + key).focus({ preventScroll: true })
  return true
}

function paint(d: Design) {
  countChanges()
  if (railName !== 'axes' || document.documentElement.classList.contains('focus')) return
  const focused = document.activeElement
  if (seen.has('atlas')) paintAtlas(d)
  for (const key of everything) {
    const node = cards.get(key)!
    if (node.hidden) continue
    const value = valueOf(key, d),
      { min, max } = specs[key]
    const range = input('#' + key),
      number = input('#' + key + '-value')
    if (+range.value !== value) range.value = String(value)
    if (focused !== number && number.value !== String(Math.round(value)))
      number.value = String(Math.round(value))
    const at = (v: number) => (clamp(v, min, max) - min) / (max - min)
    const home = own() ? at(d[key] ?? 0) : at(min < 0 && max > 0 ? 0 : min),
      here = at(value)
    if (lines.get(key) !== home + ' ' + here) {
      lines.set(key, home + ' ' + here)
      const line = range.parentElement!.style
      line.setProperty('--a', String(Math.min(home, here)))
      line.setProperty('--b', String(Math.max(home, here)))
      line.setProperty('--home', String(home))
      line.setProperty('--tick', home > 0 ? '1' : '0')
    }
    const hold = locked(key)
    if (node.classList.contains('locked') !== hold) {
      node.classList.toggle('locked', hold)
      range.disabled = number.disabled = hold
      const b = $('.hold', node)
      b.innerHTML = icon(hold ? 'lock' : 'open', 16)
      b.setAttribute('aria-pressed', String(hold))
      b.title = hold ? 'Unlock this value' : 'Lock this value'
      b.setAttribute('aria-label', (hold ? 'Unlock ' : 'Lock ') + specs[key].label)
    }
    node.classList.toggle('edited', own() ? Boolean(d.glyphs[own()!]?.[key]) : false)
    const back = $<HTMLButtonElement>('.back', node),
      still = hold || valueOf(key) === homeOf(key)
    if (back.hidden !== still) back.hidden = still
    if (!still) {
      const label = own() ? 'Same as all' : `Back to ${homeOf(key)}${specs[key].unit}`,
        text = $('span', back)
      if (text.textContent !== label) back.title = text.textContent = label
    }
    if (seen.has(key)) {
      const { idle, empty } = paintCut($('.cut-drawing', node), key, d, scope.glyph)
      const hint = $('.explain', node)
      const need = needs[key]
      const text =
        empty ||
        (idle
          ? need[1]
            ? 'Turns on ' + specs[need[0]].label.toLowerCase()
            : 'Turns off ' + specs[need[0]].label.toLowerCase()
          : specs[key].hint)
      if (hint.textContent !== text) hint.textContent = text
      node.classList.toggle('empty', Boolean(empty))
    }
  }
}

function installLoupe(panel: HTMLElement, key: string) {
  const svg = $<SVGSVGElement>('svg', panel),
    use = $('use', panel)
  const circles = all<SVGCircleElement>('clipPath circle, .backing, .rim', panel)
  const upright = specs[key].group === 'heights'
  let active = false,
    frame = 0,
    cx = 0,
    cy = 0
  function look(x: number, y: number) {
    cx = x
    cy = y
    if (frame || !axes().classList.contains('magnify')) return
    frame = requestAnimationFrame(() => {
      frame = 0
      const m = svg.getScreenCTM()
      if (!m || m.a === 0) return
      const px = (cx - m.e) / m.a,
        py = (cy - m.f) / m.d
      for (const c of circles) {
        c.setAttribute('cx', String(px))
        c.setAttribute('cy', String(py))
      }
      use.setAttribute('transform', `translate(${px} ${py}) scale(2.15) translate(${-px} ${-py})`)
      if (active || panel.matches(':hover')) panel.classList.add('looking')
    })
  }
  panel.onpointermove = (e) => {
    if (!active && e.pointerType !== 'touch') look(e.clientX, e.clientY)
  }
  panel.onpointerleave = () => {
    if (!active) panel.classList.remove('looking')
  }
  panel.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary || active) return
    if (locked(key)) return notify(specs[key].label + ' is locked')
    active = true
    const from = valueOf(key),
      { min, max } = specs[key],
      touch = e.pointerType === 'touch'
    panel.classList.add('editing')
    look(e.clientX, e.clientY)
    // On touch screens a sideways swipe still scrolls the shelf.
    let ready = !touch
    track(
      e,
      panel,
      (dx, dy, ev) => {
        if (!ready) {
          if (Math.abs(dy) < 6 || Math.abs(dy) <= Math.abs(dx)) return
          ready = true
        }
        setValue(
          key,
          from + ((upright || touch ? -dy : dx) * (max - min)) / (ev.shiftKey ? 900 : 190),
          true,
        )
      },
      () => {
        active = false
        panel.classList.remove('editing', 'looking')
        commit()
      },
    )
  }
}
function movable(card: HTMLElement) {
  const group = groupOf(card.dataset.key!)
  return shownCards().filter(
    (c) =>
      groupOf(c.dataset.key!) === group && c.dataset.key! in bearings === card.dataset.key! in bearings,
  )
}
function reorder(card: HTMLElement, target: number) {
  const list = movable(card).map((c) => c.dataset.key!),
    key = card.dataset.key!
  const from = list.indexOf(key)
  if (target < 0 || target >= list.length || target === from) return
  list.splice(target, 0, ...list.splice(from, 1))
  if (pins.includes(key)) {
    pins = [...list, ...pins.filter((k) => !list.includes(k))]
    store('pins', pins)
  } else if (skeletons.includes(key)) leading = list
  else {
    const slots = order.map((k, i) => (list.includes(k) ? i : -1)).filter((i) => i >= 0)
    list.forEach((k, i) => (order[slots[i]] = k))
    store('order', order)
  }
  const left = axes().scrollLeft
  arrange()
  axes().scrollLeft = left
  repaint()
}
function installGrip(card: HTMLElement, key: string) {
  const grip = $<HTMLButtonElement>('.grip', card)
  grip.onkeydown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
    reorder(card, movable(card).indexOf(card) + (e.key === 'ArrowRight' ? 1 : -1))
    grip.focus({ preventScroll: true })
    card.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  let dragged = false
  grip.onclick = (e) => {
    e.stopPropagation()
    if (!dragged) openMenu(card, key)
    dragged = false
  }
  grip.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    dragged = false
    const list = movable(card),
      source = list.indexOf(card)
    const rail = axes(),
      startScroll = rail.scrollLeft
    const step = card.offsetWidth + parseFloat(getComputedStyle(rail).columnGap)
    const bounds = rail.getBoundingClientRect()
    let index = source,
      shift = 0,
      x = 0,
      pan = 0
    const place = () => {
      const offset = shift + rail.scrollLeft - startScroll
      index = clamp(source + Math.round(offset / step), 0, list.length - 1)
      list.forEach((node, i) => {
        const d =
          i === source ? offset : i > source && i <= index ? -step : i < source && i >= index ? step : 0
        node.style.transform = `translateX(${d}px)`
      })
    }
    const glide = () => {
      const speed = x > bounds.right - 44 ? 9 : x < bounds.left + 44 ? -9 : 0
      if (speed) {
        rail.scrollLeft += speed
        place()
      }
      pan = requestAnimationFrame(glide)
    }
    track(
      e,
      grip,
      (dx, _dy, ev) => {
        if (!dragged) {
          if (Math.abs(dx) < 5) return
          dragged = true
          rail.classList.add('sorting')
          card.classList.add('lifted')
          pan = requestAnimationFrame(glide)
        }
        x = ev.clientX
        shift = dx
        place()
      },
      () => {
        cancelAnimationFrame(pan)
        rail.classList.remove('sorting')
        card.classList.remove('lifted')
        for (const node of list) node.style.transform = ''
        if (dragged && index !== source) reorder(card, index)
      },
    )
  }
}
function openMenu(card: HTMLElement, key: string) {
  const menu = $('#card-menu')
  if (!menu.hidden && menu.dataset.key === key) return closeCardMenu()
  const list = movable(card),
    at = list.indexOf(card),
    spec = specs[key]
  const home = homeOf(key)
  const entries: [Icon, string, () => void, boolean?][] = [
    [
      'reset',
      own() ? 'Same as all letters' : 'Reset to ' + home + spec.unit,
      () => resetValue(key),
      valueOf(key) === home,
    ],
  ]
  if (!own()) {
    entries.push([
      locked(key) ? 'open' : 'lock',
      locked(key) ? 'Unlock' : 'Lock value',
      () => toggleLock([key], spec.label),
    ])
    entries.push([
      'pin',
      pins.includes(key) ? 'Unpin' : 'Pin to the front',
      () => {
        pins = pins.includes(key) ? pins.filter((k) => k !== key) : [...pins, key]
        store('pins', pins)
        arrange()
        hideCards()
        goalGroup = groupOf(key)
        scrollToCard(card)
        navigation()
        repaint()
      },
    ])
  }
  entries.push(
    ['left', 'Move left', () => reorder(card, at - 1), at === 0],
    ['right', 'Move right', () => reorder(card, at + 1), at === list.length - 1],
  )
  menu.dataset.key = key
  menu.innerHTML =
    `<p>${spec.tip}</p><hr>` +
    entries
      .map(([name, label, , off], i) => item(`data-i="${i}"${off ? ' disabled' : ''}`, name, label))
      .join('')
  for (const b of all<HTMLButtonElement>('button', menu))
    b.onclick = () => {
      closeCardMenu()
      entries[+b.dataset.i!][2]()
      $<HTMLButtonElement>('.grip', card).focus({ preventScroll: true })
    }
  menu.hidden = false
  const c = card.getBoundingClientRect(),
    w = menu.offsetWidth
  menu.style.left = clamp(c.left, 12, innerWidth - w - 12) + 'px'
  menu.style.top = Math.max(12, c.top - menu.offsetHeight - 8) + 'px'
  menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
}
export function closeCardMenu() {
  $('#card-menu').hidden = true
}

export function startDock(handlers: Record<string, () => void>) {
  rails = handlers
  for (const node of all('.axis')) cards.set(node.dataset.key!, node)
  const saved = read<string[]>('order', [])
  order = Array.isArray(saved) ? saved.filter((k) => everything.includes(k)) : []
  for (const k of everything) if (!order.includes(k)) order.push(k)
  const kept = read<string[]>('pins', [])
  pins = Array.isArray(kept) ? kept.filter((k) => keys.includes(k)) : []
  for (const [key, node] of cards) {
    installLoupe($('.window', node), key)
    installGrip(node, key)
    $('.hold', node).onclick = () => toggleLock([key], specs[key].label)
    $('.back', node).onclick = () => {
      resetValue(key)
      // The button leaves with the change it undoes.
      input('#' + key).focus({ preventScroll: true })
    }
    const range = input('#' + key),
      number = input('#' + key + '-value')
    range.oninput = () => setValue(key, +range.value, true)
    range.onchange = range.onblur = range.onpointercancel = () => commit()
    range.ondblclick = () => resetValue(key)
    number.onfocus = () => number.select()
    number.onblur = () => {
      const v = Number(number.value.replace(',', '.').replace(/[−–]/, '-'))
      if (number.value.trim() && Number.isFinite(v) && Math.round(v) !== valueOf(key)) setValue(key, v)
      commit()
      number.value = String(valueOf(key))
    }
    number.onkeydown = (e) => {
      if (e.key === 'Escape') {
        number.value = String(valueOf(key))
        number.blur()
      }
      if (e.key === 'Enter') number.blur()
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      e.preventDefault()
      setValue(key, valueOf(key) + (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1), true)
      number.value = String(valueOf(key))
    }
    const label = $('label', node)
    label.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary || e.pointerType === 'touch' || locked(key)) return
      const from = valueOf(key),
        { min, max } = specs[key]
      track(
        e,
        label,
        (dx, _dy, ev) => setValue(key, from + (dx * (max - min)) / (ev.shiftKey ? 900 : 260), true),
        () => commit(),
      )
    }
  }
  $('#changed').onclick = () => showChanged(!(only && railName === 'axes'))
  startAtlas()
  $('#shares').onclick = () => {
    showShares(!exact)
    const first = cards.get(leading[0])!
    // On a phone the map fills the shelf, and what came out is behind it.
    if (exact && first.getBoundingClientRect().right > axes().getBoundingClientRect().right)
      scrollToCard(first)
  }
  showShares(read<boolean>('shares', false))
  // Only cards on screen are drawn.
  const watcher = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const node = e.target as HTMLElement,
          key = node.dataset.key ?? node.id
        if (e.isIntersecting) seen.add(key)
        else seen.delete(key)
      }
      repaint()
    },
    { root: axes(), rootMargin: '0px 120px' },
  )
  for (const node of [atlas(), ...cards.values()]) watcher.observe(node)

  const move = (direction: number) => {
    const node = currentRail(),
      // The wide cards at the front of some shelves are no measure.
      first = all(':scope > :not([hidden]):not(.mixer)', node)[0]
    const step = first.offsetWidth + parseFloat(getComputedStyle(node).columnGap)
    goalGroup = ''
    travel(
      node,
      node.scrollLeft + direction * step * Math.max(1, Math.floor(node.clientWidth / step) - 1),
    )
  }
  $('#earlier').onclick = () => move(-1)
  $('#later').onclick = () => move(1)
  for (const node of all('.rail')) {
    node.addEventListener('scroll', () => {
      closeCardMenu()
      navigation()
      // Once a jump has settled, scrolling decides which group is current.
      clearTimeout(scrollEnd)
      scrollEnd = window.setTimeout(() => {
        const limit = node.scrollWidth - node.clientWidth
        if (node.scrollLeft < limit - 2) goalGroup = ''
      }, 160)
    })
    node.addEventListener(
      'wheel',
      (e) => {
        goalGroup = ''
        if (
          e.ctrlKey ||
          e.shiftKey ||
          Math.abs(e.deltaX) >= Math.abs(e.deltaY) ||
          node.scrollWidth <= node.clientWidth
        )
          return
        e.preventDefault()
        node.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 20 : 1)
      },
      { passive: false },
    )
    node.addEventListener('pointerdown', () => {
      goalGroup = ''
      halt()
    })
    new ResizeObserver(navigation).observe(node)
    new MutationObserver(navigation).observe(node, { childList: true })
  }
  for (const b of all('.tools button'))
    b.onclick = () => (b.dataset.rail ? openRail(b.dataset.rail) : openGroup(b.dataset.group!))
  const zoom = $('#loupe')
  const setZoom = (enabled: boolean) => {
    axes().classList.toggle('magnify', enabled)
    zoom.setAttribute('aria-pressed', String(enabled))
  }
  setZoom(read('magnify', true) === true)
  zoom.onclick = () => {
    const enabled = !axes().classList.contains('magnify')
    setZoom(enabled)
    store('magnify', enabled)
    notify(enabled ? 'Magnifier on. Drag a picture to change its value.' : 'Magnifier off')
  }
  $('.tools').addEventListener('scroll', fades, { passive: true })
  onPaint(paint)
  navigation()
}
