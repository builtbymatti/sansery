/**
 * The map of typefaces that letters are made from. A place on it is one of them, and everything
 * between is a mixture of the two or three around it. Neighbours go well together.
 */
import { $, all, notify, track } from './dom'
import { icon } from './icons'
import { commit, doc } from './model'
import { glyphName, sketch } from './live'
import { outside, pure } from './pure'
import {
  locked,
  mixtureMoved,
  mixtureOf,
  own,
  resetMixture,
  scope,
  setMixture,
  toggleLock,
} from './values'
import { controls, remix, shares, skeletons, type Design } from './types'
import { bounds } from '../engine/geometry.js'
import { pathData } from '../engine/text.js'

const rows = [
  'deco poster grotesque quirky',
  'classic gothic square geometric base',
  'humanist highway wide soft',
].map((row) => row.split(' '))
const title = (key: string) => (key === 'base' ? 'Neutral' : controls[key].label)
type Spot = [number, number]
/** Where everything is, in parts of the field. */
const places = new Map<string, Spot>(
  rows.flatMap((row, r) =>
    row.map((key, i): [string, Spot] => [
      key,
      [(i + 0.5 + (5 - row.length) / 2) / 5, (r + 0.5) / rows.length],
    ]),
  ),
)
const keys = [...places.keys()]
/** Every three places that touch. */
const corners = keys.flatMap((a, i) =>
  keys.slice(i + 1).flatMap((b, j) =>
    keys
      .slice(i + j + 2)
      .filter((c) =>
        [
          [a, b],
          [b, c],
          [a, c],
        ].every(([p, q]) => near(places.get(p)!, places.get(q)!)),
      )
      .map((c) => [a, b, c]),
  ),
)
function near(p: Spot, q: Spot) {
  const across = Math.abs(p[0] - q[0]) * 5,
    down = Math.abs(p[1] - q[1]) * rows.length
  return down < 0.5 ? across < 1.5 : down < 1.5 && across < 1
}
/** The outline of all places together, clockwise. */
const edge = ['deco', 'quirky', 'base', 'soft', 'humanist', 'classic'].map((k) => places.get(k)!)

/** The field in pixels, how large things are on it, and the height of a row. */
const size = { w: 0, h: 0, u: 1, row: 0 }
const EDGE = 11,
  /** The height of a sample, and how far below its middle the name stands. */
  SAMPLE = 27,
  NAME = 28
const X = (p: Spot) => p[0] * size.w,
  Y = (p: Spot) => size.h / 2 + (p[1] - 0.5) * 3 * size.row - 7 * size.u
/** The nearest spot between the places. */
function inside(x: number, y: number): Spot {
  let best: Spot = [x, y],
    far = Infinity,
    out = false
  edge.forEach((p, i) => {
    const q = edge[(i + 1) % edge.length],
      [ax, ay, bx, by] = [X(p), Y(p), X(q), Y(q)],
      [dx, dy] = [bx - ax, by - ay]
    if (dx * (y - ay) - dy * (x - ax) < 0) out = true
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))),
      spot: Spot = [ax + dx * t, ay + dy * t],
      d = Math.hypot(spot[0] - x, spot[1] - y)
    if (d < far) {
      far = d
      best = spot
    }
  })
  return out ? best : [x, y]
}
/** What a spot stands for, in percent. Close to a place or to a line between two, `snap` leaves out the rest. */
function partsAt(px: number, py: number, snap: boolean): Record<string, number> {
  const [x, y] = inside(px, py)
  for (const k of snap ? keys : []) {
    const p = places.get(k)!
    if (Math.hypot(X(p) - x, Y(p) - y) < 9 * size.u) return { [k]: 100 }
  }
  let best: number[] = [],
    names: string[] = [],
    most = -Infinity
  for (const three of corners) {
    const [[ax, ay], [bx, by], [cx, cy]] = three.map((k): Spot => [X(places.get(k)!), Y(places.get(k)!)])
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy),
      a = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / area,
      b = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / area,
      parts = [a, b, 1 - a - b]
    if (Math.min(...parts) > most) {
      most = Math.min(...parts)
      best = parts
      names = three
    }
  }
  const clean = best.map((v) => (v < (snap ? 0.07 : 0.004) ? 0 : v)),
    sum = clean.reduce((n, v) => n + v, 0)
  return Object.fromEntries(
    names.map((k, i) => [k, (clean[i] / sum) * 100] as const).filter(([, v]) => v),
  )
}
/** Everything that takes part in a design, the largest share first. */
const partsOf = (d: Design) =>
  shares(mixtureOf(d))
    .map((share, i): [string, number] => [i ? skeletons[i - 1] : 'base', share])
    .filter(([, share]) => share > 0.0005)
    .sort((a, b) => b[1] - a[1])
const inWords = (parts: [string, number][]) =>
  parts.length === 1
    ? title(parts[0][0])
    : parts.map(([k, share]) => title(k) + ' ' + Math.round(share * 100)).join(', ')

/** The letters at a place. Their outlines stay in font units, so a new size draws nothing again. */
function lettersOf(d: Design) {
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  let at = 0,
    path = ''
  for (const name of scope.glyph ? [scope.glyph] : ['R', 'g'].map((ch) => glyphName(d, ch)!)) {
    const ink = sketch.flatten(name, d)
    if (ink.length) {
      const b = bounds(ink)
      box[0] = Math.min(box[0], b[0] + at)
      box[1] = Math.min(box[1], b[1])
      box[2] = Math.max(box[2], b[2] + at)
      box[3] = Math.max(box[3], b[3])
    }
    path += pathData(ink, at)
    at += sketch.draw(name, d).advance
  }
  return { path, box }
}
const stale = new Set<string>(),
  boxes = new Map<string, number[]>()
let of = '',
  busy = 0
/** Letters follow a change place by place, as fast as there is time for it. */
function draw() {
  const now = scope.glyph + outside(doc.design)
  if (now !== of) {
    of = now
    for (const k of keys) stale.add(k)
  }
  if (stale.size) busy ||= requestAnimationFrame(step)
}
function step() {
  busy = 0
  if (!size.w) return
  // Large letters on their way to another design go first.
  if (doc.shown !== doc.design) return void (busy = requestAnimationFrame(step))
  const begin = performance.now()
  for (const key of stale) {
    stale.delete(key)
    const { path, box } = lettersOf(pure(doc.design, key))
    $(`[data-place="${key}"] path`).setAttribute('d', path)
    boxes.set(key, box)
    if (performance.now() - begin > 5) break
  }
  settle()
  if (stale.size) busy = requestAnimationFrame(step)
}
/** One size and one baseline for all of them, so that they can be compared. */
function settle() {
  const list = [...boxes.values()].filter((b) => b[2] > b[0])
  if (!list.length) return
  const middle = (i: number) => list.map((b) => b[i]).sort((a, b) => a - b)[list.length >> 1]
  const [low, high] = [middle(1), middle(3)],
    wide = Math.max(...list.map((b) => b[2] - b[0])),
    k = Math.min((SAMPLE * size.u) / Math.max(420, high - low), (size.w / 5) * (0.72 / wide))
  for (const [key, b] of boxes) {
    const p = places.get(key)!
    $(`[data-place="${key}"] path`).setAttribute(
      'transform',
      `translate(${(X(p) - ((b[0] + b[2]) / 2) * k).toFixed(2)} ${(Y(p) + ((low + high) / 2) * k).toFixed(2)}) scale(${k.toFixed(5)})`,
    )
  }
  scale = k
  seat()
}
let scale = 0,
  /** The one typeface that everything is made of, if there is only one. */
  alone = ''
/** It lies on a plate that is as large as its letters and its name, with some room around them. */
function seat() {
  $('#places').classList.toggle('alone', Boolean(alone))
  if (!alone) return
  const p = places.get(alone)!,
    [left, , right] = boxes.get(alone) ?? [0, 0, 0],
    name = $<SVGTextElement>(`[data-place="${alone}"] text`).getComputedTextLength(),
    wide = Math.max(name, (right - left) * scale) + 18,
    [top, bottom] = [(-SAMPLE / 2) * size.u, NAME * size.u + 2.5],
    room = Math.max(3.5, Math.min(8, (size.row - (bottom - top)) / 2 + 1.5)),
    tall = bottom - top + 2 * room
  const plate = { x: X(p) - wide / 2, y: Y(p) + top - room, width: wide, height: tall }
  for (const [k, v] of Object.entries(plate)) $('#plate').setAttribute(k, v.toFixed(1))
  // The ring for keys goes around it.
  $('#aim').style.setProperty('--wide', wide.toFixed(1) + 'px')
  $('#aim').style.setProperty('--tall', tall.toFixed(1) + 'px')
  $('#aim').style.setProperty('--rise', (top - room).toFixed(1) + 'px')
}

let shown = ''
export function paintAtlas(d: Design) {
  if (!size.w) return
  draw()
  const parts = partsOf(d),
    x = parts.reduce((n, [k, v]) => n + X(places.get(k)!) * v, 0),
    y = parts.reduce((n, [k, v]) => n + Y(places.get(k)!) * v, 0)
  const now = [x, y, size.w, ...parts].join()
  if (now !== shown) {
    shown = now
    $('#aim').style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    const share = Object.fromEntries(parts)
    for (const node of all('[data-place]')) {
      const v = share[node.dataset.place!] ?? 0
      node.style.setProperty('--part', String(v && 0.4 + 0.6 * v))
    }
    // Lines lead to the places it is made of. One place alone gets a plate instead.
    alone = parts.length === 1 ? parts[0][0] : ''
    $('#aim').classList.toggle('docked', Boolean(alone))
    seat()
    $('#lines').setAttribute(
      'd',
      parts
        .map(([k]) => {
          const [dx, dy] = [X(places.get(k)!) - x, Y(places.get(k)!) - y],
            to = 1 - (15 * size.u) / Math.hypot(dx, dy)
          return to > 0
            ? `M${x.toFixed(1)} ${y.toFixed(1)}l${(dx * to).toFixed(1)} ${(dy * to).toFixed(1)}`
            : ''
        })
        .join(''),
    )
  }
  const goal = partsOf(doc.design),
    words = inWords(goal),
    hold = skeletons.every(locked),
    node = $('#atlas')
  if ($('#shares').dataset.words !== words) {
    $('#shares').dataset.words = words
    $('#shares span').innerHTML = goal
      .map(([k, share]) => title(k) + (goal.length > 1 ? ` <b>${Math.round(share * 100)}</b>` : ''))
      .join('<i></i>')
    $('#aim').setAttribute('aria-valuetext', words)
  }
  node.classList.toggle('locked', hold)
  node.classList.toggle('edited', Boolean(own()) && mixtureMoved())
  const back = $<HTMLButtonElement>('#atlas .back')
  back.hidden = hold || !mixtureMoved()
  back.title = own() ? 'Same as all letters' : 'Back to ' + inWords(partsOf(doc.start))
  const lock = $('#atlas .hold')
  if (lock.getAttribute('aria-pressed') !== String(hold) || !lock.firstChild) {
    lock.innerHTML = icon(hold ? 'lock' : 'open', 16)
    lock.setAttribute('aria-pressed', String(hold))
    lock.title = hold ? 'Unlock the skeleton' : 'Lock the skeleton'
    lock.setAttribute('aria-label', lock.title)
  }
}

const go = (x: number, y: number, live: boolean | 'glide', snap = true) =>
  setMixture(remix(mixtureOf(), partsAt(x, y, snap)), live)
export function startAtlas() {
  const field = $('#field-of-type'),
    aim = $('#aim')
  field.insertAdjacentHTML(
    'afterbegin',
    `<svg id="places" aria-hidden="true"><rect id="plate" rx="9"/><path id="lines"/>${keys.map((k) => `<g data-place="${k}"><path/><text>${title(k)}</text></g>`).join('')}</svg>`,
  )
  field.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    if (skeletons.every(locked)) return notify('The skeleton is locked')
    const box = field.getBoundingClientRect(),
      held = aim.contains(e.target as Element)
    const x = e.clientX - box.left,
      y = e.clientY - box.top,
      spot = aim.getBoundingClientRect(),
      // The spot stays where it was picked up.
      dx = held ? spot.left + spot.width / 2 - e.clientX : 0,
      dy = held ? spot.top + spot.height / 2 - e.clientY : 0
    // A sideways swipe still scrolls the shelf, so a finger moves the spot itself or taps a place.
    if (e.pointerType === 'touch' && !held) {
      field.onpointerup = (up) => {
        field.onpointerup = null
        if (Math.hypot(up.clientX - e.clientX, up.clientY - e.clientY) < 9) go(x, y, false)
      }
      field.onpointercancel = () => (field.onpointerup = null)
      return
    }
    e.preventDefault()
    // A ring around the spot is for keys only.
    aim.classList.add('held')
    aim.focus({ preventScroll: true })
    field.classList.add('mixing')
    if (!held) go(x, y, 'glide')
    track(
      e,
      field,
      (_dx, _dy, ev) => go(ev.clientX - box.left + dx, ev.clientY - box.top + dy, true),
      () => {
        field.classList.remove('mixing')
        commit()
      },
    )
  }
  aim.onkeydown = (e) => {
    const by = e.shiftKey ? 24 : 6
    const way = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[
      e.key
    ]
    if (!way) return
    e.preventDefault()
    e.stopPropagation()
    aim.classList.remove('held')
    const parts = partsOf(doc.design),
      sum = (at: (p: Spot) => number) => parts.reduce((n, [k, v]) => n + at(places.get(k)!) * v, 0)
    go(sum(X) + way[0], sum(Y) + way[1], true, false)
  }
  aim.onblur = () => {
    aim.classList.remove('held')
    commit()
  }
  $('#atlas .hold').onclick = () => toggleLock(skeletons, 'The skeleton')
  $('#atlas .back').onclick = () => {
    resetMixture()
    aim.focus({ preventScroll: true })
  }
  new ResizeObserver(() => {
    size.w = field.clientWidth
    size.h = field.clientHeight
    if (!size.w) return
    size.row = Math.min(66, (size.h - 2 * EDGE) / rows.length)
    size.u = Math.max(0.7, Math.min(1.2, size.row / 50, size.w / 5 / 70))
    field.style.setProperty('--u', String(size.u))
    $('#places').setAttribute('viewBox', `0 0 ${size.w} ${size.h}`)
    for (const k of keys) {
      const text = $(`[data-place="${k}"] text`)
      text.setAttribute('x', X(places.get(k)!).toFixed(1))
      text.setAttribute('y', (Y(places.get(k)!) + NAME * size.u).toFixed(1))
    }
    settle()
    shown = ''
    paintAtlas(doc.shown)
  }).observe(field)
  document.fonts.ready.then(seat)
}
