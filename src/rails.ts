/** The other shelves: alternates, presets with the mixing pad, and variations. */
import { $, all, btn, calm, escape, input, notify, on, pick, read, store, track } from './dom'
import { icon } from './icons'
import { change, commit, doc, onPaint, repaint } from './model'
import { glyphName, sketch, studio } from './live'
import { railOpen } from './dock'
import { bounds } from '../engine/geometry.js'
import { linePath, pathData, setLine } from '../engine/text.js'
import * as random from '../engine/random.js'
import {
  clamp,
  initial,
  lookOf,
  mix,
  parse,
  presets,
  readDesign,
  same,
  withLocks,
  type Design,
  type Look,
  type Preset,
} from './types'

export const custom: Preset[] = []
/** Reads the presets again, as another tab may have changed them. A damaged one does not cost the others. */
function readCustom() {
  const kept = read<Preset[] | null>('presets', null)
  if (!Array.isArray(kept)) return
  custom.length = 0
  for (const p of kept)
    try {
      const design = readDesign({ ...p.values, name: p.label }, [])
      custom.push({ label: design.name, values: lookOf(design) })
    } catch {
      notify('A saved preset could not be read')
    }
}
export const everyPreset = () => [...presets, ...custom]
const full = (look: Look) => ({ ...initial, ...look }) as Design
export const applyLook = (look: Look) => change(withLocks(doc.design, look))

/** A word as an SVG that is fitted and optically centered in its box. */
export function word(d: Design, text: string, w: number, h: number, engine = sketch) {
  const line = setLine(engine, d, text)
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const g of line.glyphs) {
    const c = engine.flatten(g.name, d)
    if (!c.length) continue
    const b = bounds(c)
    box[0] = Math.min(box[0], b[0] + g.x)
    box[1] = Math.min(box[1], b[1])
    box[2] = Math.max(box[2], b[2] + g.x)
    box[3] = Math.max(box[3], b[3])
  }
  if (box[0] > box[2]) return ''
  const cap = engine.draw('H', d).metrics.cap
  // One scale for every tile: capitals share their height unless a word is too wide.
  const k = Math.min((h * 0.44) / 720, w / (box[2] - box[0]))
  return linePath(engine, d, text, w / 2 - ((box[0] + box[2]) / 2) * k, h / 2 + (cap / 2) * k, k).d
}

// Alternates
export function setFeature(key: string, active: boolean) {
  const set = new Set(doc.design.features)
  if (active) {
    set.add(key)
    if (key === 'ss03') set.delete('ss04')
    if (key === 'ss04') set.delete('ss03')
    if (key === 'ss08') set.add('tnum')
  } else {
    set.delete(key)
    if (key === 'tnum') set.delete('ss08')
  }
  change({ features: [...set] })
}
const sampleOf: Record<string, string> = {
  ss05: 'a',
  ss06: 'g',
  ss07: 'G',
  ss09: 'Q',
  ss02: 'I',
  ss03: 'l',
  ss10: 'J',
  ss01: 'i',
  ss04: 'l',
  tnum: '1',
  ss08: '0',
  liga: 'fi',
}
/** Letters that join, and the same ones apart. */
function joined(d: Design, on: boolean) {
  const own = { ...d, spacing: 0, mono: 0, features: d.features.filter((f) => f !== 'liga') }
  if (on) own.features.push('liga')
  return word(own as Design, sampleOf.liga, 84, 120, studio)
}
function drawOptions(d: Design) {
  for (const node of all('#options .variant')) {
    const key = node.dataset.feature!,
      active = doc.design.features.includes(key)
    for (const b of all('[data-on]', node)) {
      const chosen = b.dataset.on === '1',
        svg = $<SVGSVGElement>('svg', b)
      b.setAttribute('aria-pressed', String(chosen === active))
      svg.setAttribute('viewBox', '0 0 100 120')
      if (key === 'liga') {
        svg.innerHTML = `<path transform="translate(8 0)" d="${joined(d, chosen)}"/>`
        continue
      }
      const others = d.features.filter(
        (f) => f !== key && !(chosen && ['ss03', 'ss04'].includes(key) && ['ss03', 'ss04'].includes(f)),
      )
      const name = glyphName(
        { ...d, features: chosen ? [...others, key, ...(key === 'ss08' ? ['tnum'] : [])] : others },
        sampleOf[key],
      )!
      const g = studio.draw(name, d),
        ink = studio.flatten(name, d),
        box = bounds(ink)
      const k = 0.106
      svg.innerHTML = `<path d="${pathData(ink, 50 - ((box[0] + box[2]) / 2) * k, 60 + (g.metrics.cap / 2 - (/[ag]/.test(sampleOf[key]) ? (g.metrics.cap - g.metrics.xh) / 2 : 0)) * k, k)}"/>`
    }
  }
}

// Presets
const corners: string[] = ['Slab', 'Pill', 'Chisel', 'Hull']
const spot = { x: 0.5, y: 0.5, used: false }
let COLS = 9,
  ROWS = 4
const byLabel = (label: string) => everyPreset().find((p) => p.label === label) ?? presets[0]
const mixed = (x: number, y: number) => {
  const [a, b, c, d] = corners.map((l) => byLabel(l).values)
  return mix(mix(a, b, x), mix(c, d, x), y)
}
function drawField() {
  const pad = $('#mix'),
    w = pad.clientWidth,
    h = pad.clientHeight
  if (!w || !h) return
  COLS = Math.max(4, Math.round(w / 62))
  ROWS = Math.max(2, Math.round(h / 38))
  const cw = w / COLS,
    ch = h / ROWS
  let cells = ''
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const d = full({ ...mixed(c / (COLS - 1), r / (ROWS - 1)), spacing: 0, mono: 0 })
      const name = glyphName(d, 'a')!,
        ink = sketch.flatten(name, d),
        b = bounds(ink),
        k = Math.min(cw / 1150, ch / 860)
      cells += `<path d="${pathData(ink, (c + 0.5) * cw - ((b[0] + b[2]) / 2) * k, (r + 0.5) * ch + ((b[1] + b[3]) / 2) * k, k)}"/>`
    }
  $('#field').setAttribute('viewBox', `0 0 ${w} ${h}`)
  $('#field').innerHTML = cells
  placeSpot()
}
function placeSpot() {
  const s = $('#spot')
  // The knob stays inside the field: letters sit in the middle of their cells.
  s.style.left = (0.5 / COLS + spot.x * (1 - 1 / COLS)) * 100 + '%'
  s.style.top = (0.5 / ROWS + spot.y * (1 - 1 / ROWS)) * 100 + '%'
  s.classList.toggle('used', spot.used)
  s.setAttribute(
    'aria-valuetext',
    `${Math.round(spot.x * 100)}% across, ${Math.round(spot.y * 100)}% down`,
  )
}
function moveSpot(x: number, y: number) {
  spot.x = clamp(x, 0, 1)
  spot.y = clamp(y, 0, 1)
  spot.used = true
  change(withLocks(doc.design, mixed(spot.x, spot.y)), true)
  placeSpot()
}
function drawShelf() {
  const list = everyPreset()
  const corner = (i: number) =>
    pick(
      `data-corner="${i}" aria-label="Preset in the ${['top left', 'top right', 'bottom left', 'bottom right'][i]} corner"`,
      list.map((p) => p.label),
      list.indexOf(byLabel(corners[i])),
    )
  $('#shelf').innerHTML =
    `<div class="mixer"><div class="corner-row">${corner(0)}<span>Mix four presets</span>${corner(1)}</div>
      <div id="mix"><svg id="field" aria-hidden="true"></svg><button id="spot" role="slider" aria-label="Mix of the four presets" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"></button></div>
      <div class="corner-row">${corner(2)}${corner(3)}</div></div>` +
    list
      .map(
        (p, i) =>
          `<div class="tile"><button class="preset" data-index="${i}"><svg class="example" viewBox="0 0 200 150" aria-hidden="true"><path d="${word(full(p.values), 'Rag', 160, 150)}" transform="translate(20 0)"/></svg><span class="label">${escape(p.label)}</span></button>${i >= presets.length ? btn('remove-' + i, 'close', 'Remove ' + escape(p.label), 16) : ''}</div>`,
      )
      .join('')
  for (const node of all('#shelf .preset')) {
    const index = +node.dataset.index!
    node.onclick = () => {
      spot.used = false
      placeSpot()
      applyLook(everyPreset()[index].values)
    }
  }
  for (const node of all('#shelf .tile > .icon')) {
    node.onclick = () => {
      const gone = everyPreset()[+node.id.slice(7)]
      readCustom()
      custom.splice(0, Infinity, ...custom.filter((p) => p.label !== gone.label))
      store('presets', custom)
      drawShelf()
      mark()
      notify(gone.label + ' removed')
    }
  }
  for (const node of all<HTMLSelectElement>('[data-corner]'))
    node.onchange = () => {
      corners[+node.dataset.corner!] = node.value
      store('corners', corners)
      drawField()
    }
  const pad = $('#mix'),
    knob = $('#spot')
  pad.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    knob.focus({ preventScroll: true })
    const r = pad.getBoundingClientRect()
    const go = (x: number, y: number) =>
      moveSpot(
        ((x - r.left) / r.width - 0.5 / COLS) / (1 - 1 / COLS),
        ((y - r.top) / r.height - 0.5 / ROWS) / (1 - 1 / ROWS),
      )
    go(e.clientX, e.clientY)
    pad.classList.add('mixing')
    track(
      e,
      pad,
      (_dx, _dy, ev) => go(ev.clientX, ev.clientY),
      () => {
        pad.classList.remove('mixing')
        commit()
      },
    )
  }
  knob.onkeydown = (e) => {
    const by = e.shiftKey ? 0.1 : 0.02
    const step = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[
      e.key
    ]
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    moveSpot(spot.x + step[0], spot.y + step[1])
  }
  knob.onblur = () => commit()
  new ResizeObserver(drawField).observe(pad)
}
function mark() {
  const now = lookOf(doc.design)
  for (const node of all('#shelf .preset'))
    node.setAttribute(
      'aria-pressed',
      String(same(lookOf(parse({ name: 'x', ...everyPreset()[+node.dataset.index!].values })), now)),
    )
}
export function addPreset(label: string) {
  readCustom()
  if (everyPreset().some((p) => p.label.toLowerCase() === label.toLowerCase()))
    throw Error('This name is already in use.')
  custom.push({ label, values: lookOf(doc.design) })
  const kept = store('presets', custom)
  drawShelf()
  mark()
  $('#shelf').scrollLeft = $('#shelf').scrollWidth
  if (kept) notify(label + ' is on the shelf')
}

// Variations
let amount = 45,
  parent: Design | null = null,
  brood: Design[] = []
const shownWord = () => {
  const first = doc.sample.trim().split(/\s+/)[0] ?? ''
  return first.length > 1 && first.length < 8 && Array.from(first).every((c) => glyphName(doc.design, c))
    ? first
    : 'Rag'
}
/** A new set takes over tile by tile, because every design gets checked before it shows. */
function grow() {
  parent = doc.design
  const litter = random.relatives(sketch, parent, amount / 100, 10) as Iterator<Design>,
    mine: Design[] = (brood = [])
  const next = () => {
    const { value, done } = litter.next()
    if (done) return
    drawVariant(value, brood.push(value) - 1)
    setTimeout(() => mine === brood && next())
  }
  next()
}
function drawVariant(d: Design, i: number) {
  if (!all('[data-child]')[i])
    $('#litter').insertAdjacentHTML(
      'beforeend',
      `<button class="preset" data-child="${i}" aria-label="Variation ${i + 1}"><svg class="example" viewBox="0 0 200 180" aria-hidden="true"><path transform="translate(20 0)"/></svg></button>`,
    )
  const tile = all('[data-child]')[i]
  $('path', tile).setAttribute('d', word(d, shownWord(), 160, 180))
  tile.onclick = () => {
    change(withLocks(doc.design, lookOf(d)))
    grow()
    $('#variants').scrollTo({ left: 0, behavior: calm.matches ? 'instant' : 'smooth' })
  }
}
function openVariants() {
  if (!$('#litter')) {
    $('#variants').innerHTML =
      `<div class="breeder"><div><label for="amount">How different</label><output id="amount-value"></output></div>
      <div class="track"><input type="range" id="amount" min="5" max="100" value="${amount}"/></div>
      <p>Pick one and the next set grows from it. Locked values stay.</p>
      <button id="again" class="solid">${icon('shuffle', 18)}New set</button></div><div id="litter"></div>`
    const range = input('#amount')
    const show = () => {
      amount = +range.value
      $('#amount-value').textContent = amount + '%'
      const line = range.parentElement!.style
      line.setProperty('--a', '0')
      line.setProperty('--b', String((amount - 5) / 95))
    }
    show()
    range.oninput = show
    range.onchange = () => {
      store('amount', amount)
      grow()
    }
    on('#again', grow)
  }
  if (!parent || !same(lookOf(parent), lookOf(doc.design))) grow()
  else brood.forEach(drawVariant)
}

/** Shuffle: a good design with a twist, never one that is broken. */
export const surprise = () => change(random.surprise(studio, doc.design) as Design)

export const railHandlers = {
  options: () => {},
  shelf: () => {
    if (!$('#shelf .preset')) drawShelf()
    mark()
  },
  variants: openVariants,
}
export function startRails() {
  readCustom()
  const kept = read<string[]>('corners', [])
  if (Array.isArray(kept) && kept.length === 4)
    corners.splice(0, 4, ...kept.map((l) => byLabel(l).label))
  amount = clamp(Number(read('amount', 45)) || 45, 5, 100)
  for (const b of all('#options [data-on]'))
    b.onclick = () =>
      setFeature(b.closest<HTMLElement>('.variant')!.dataset.feature!, b.dataset.on === '1')
  let marked: Design | null = null
  onPaint((d) => {
    if (railOpen() === 'options') drawOptions(d)
    if (railOpen() === 'shelf' && marked !== doc.design) {
      marked = doc.design
      mark()
    }
  })
  repaint()
}
