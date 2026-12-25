/** The letter view: one glyph large, with points, side spaces and its neighbours. */
import { $, all, input, notify, on, store, read, track } from './dom'
import { change, commit, doc, onPaint, repaint } from './model'
import { glyphName, studio } from './live'
import { live } from './specimen'
import { bounds } from '../engine/geometry.js'
import { fromPoints } from '../engine/geometry.js'
import { pathData } from '../engine/text.js'
import { reshaped, stem } from '../engine/outline.js'
import { setScope } from './dock'
import { resetValue, scope, setValue, valueOf } from './values'
import { clamp, type Design, type Glyph, type Move } from './types'

let visible = () => true
let letter = 'a',
  only = true,
  nodes = true,
  busy = false,
  free = false
const chosen = new Set<number>()
const view = { s: 1, x: 0, y: 0, w: 0, h: 0, edge: 0 }
let snaps: { x?: number; y?: number } = {},
  box: number[] | null = null
const X = (x: number) => view.x + x * view.s,
  Y = (y: number) => view.y - y * view.s
const r1 = (v: number) => Math.round(v * 10) / 10

export const currentLetter = () => letter
const nameNow = (d: Design = doc.design) => glyphName(d, letter) ?? 'a'
const glyph = (d: Design = doc.shown) => studio.draw(nameNow(d), d)

export function openLetter(ch: string) {
  if (!glyphName(doc.design, ch)) return notify('The font has no ' + ch)
  letter = ch
  chosen.clear()
  free = false
  scope.glyph && setScope(only ? nameNow() : null)
  if (visible()) enter()
  drawStrip()
}
export function enter() {
  setScope(only ? nameNow() : null)
  refit()
  drawStrip()
  repaint()
}
export const leave = () => {
  chosen.clear()
  setScope(null)
}
function setOnly(value: boolean) {
  only = value
  $('#scope-one').setAttribute('aria-pressed', String(only))
  $('#scope-all').setAttribute('aria-pressed', String(!only))
  setScope(only ? nameNow() : null)
}
function refit() {
  const stage = $('#letter .stage')
  view.w = stage.clientWidth
  view.h = stage.clientHeight
  view.edge = parseFloat(getComputedStyle($('#letter .bar')).marginLeft)
  if (!view.w || !view.h) return
  const g = glyph(),
    { cap, desc, asc } = g.metrics
  const ink = studio.flatten(g.name, doc.shown),
    b = ink.length ? bounds(ink) : [0, 0, g.advance, cap]
  const top = Math.max(cap, asc, b[3]) + 50,
    low = Math.min(desc, b[1]) - 70
  view.s = Math.min((view.h - 12) / (top - low), (view.w * 0.62) / Math.max(240, g.advance))
  view.y = view.h / 2 + ((top + low) / 2) * view.s
  view.x = view.w / 2 - (g.advance / 2) * view.s
  free = false
}
function zoom(k: number, cx: number, cy: number) {
  const s = clamp(view.s * k, 0.12, 14)
  view.x = cx - ((cx - view.x) * s) / view.s
  view.y = cy - ((cy - view.y) * s) / view.s
  view.s = s
  free = true
  repaint()
}

const smooth = (g: Glyph, i: number, a: number, b: number) => {
  const { xs, ys } = g.points!
  const ux = xs[i] - xs[a],
    uy = ys[i] - ys[a],
    vx = xs[b] - xs[i],
    vy = ys[b] - ys[i]
  const n = Math.hypot(ux, uy) * Math.hypot(vx, vy)
  return n > 0 && (ux * vx + uy * vy) / n > 0.985
}
function around(g: Glyph, i: number): [number, number] {
  let from = 0
  for (const end of g.points!.ends) {
    if (i <= end) return [i === from ? end : i - 1, i === end ? from : i + 1]
    from = end + 1
  }
  return [i, i]
}
function paint(d: Design) {
  if (!visible()) return
  const g = studio.draw(nameNow(d), d),
    svg = $<SVGSVGElement>('#canvas')
  if (!free && !busy) view.x = view.w / 2 - (g.advance / 2) * view.s
  const word = Array.from(doc.sample),
    at = word.indexOf(letter)
  const before = at > 0 && word[at - 1].trim() ? word[at - 1] : 'n',
    after = at >= 0 && word[at + 1]?.trim() ? word[at + 1] : 'n'
  live.cover(d, word.join('') + letter + before + after)
  const ink = studio.flatten(g.name, d)
  const beside = [before, after].map((ch, i) => {
    const n = glyphName(d, ch) ?? 'n',
      other = studio.draw(n, d)
    return pathData(studio.flatten(n, d), X(i ? g.advance : -other.advance), view.y, view.s)
  })
  const { cap, xh, desc } = g.metrics
  const level = (y: number, label: string, dash = false) =>
    `<path class="level${dash ? ' dash' : ''}" d="M0 ${r1(Y(y))}H${view.w}"/><text class="tag" x="${view.edge}" y="${r1(Y(y) - 7)}">${label}</text>`
  const b = ink.length ? bounds(ink) : [0, 0, g.advance, 0]
  const end = Math.min(view.h - 16, Y(desc) + 30)
  const side = (x: number, value: number, right: boolean) =>
    `<path class="level" d="M${r1(X(x))} 0V${r1(end)}"/><path class="flag" d="M${r1(X(x))} ${r1(end)}l${right ? 11 : -11} 0l0 -7l${right ? -4 : 4} -4h${right ? -7 : 7}Z"/><text class="size" x="${r1(X(x) + (right ? 18 : -18))}" y="${r1(end - 1.5)}" text-anchor="${right ? 'start' : 'end'}">${Math.round(value)}</text>`
  let marks = ''
  const points = nodes ? g.points : null
  if (points) {
    const { xs, ys, on: isOn, ends } = points
    marks += `<path class="bones" d="${pathData(fromPoints(xs, ys, isOn, ends) as any, view.x, view.y, view.s)}"/>`
    let arms = '',
      dots = '',
      picked = ''
    for (let i = 0; i < xs.length; i++) {
      const [, next] = around(g, i)
      if (!isOn[i] || !isOn[next])
        arms += `M${r1(X(xs[i]))} ${r1(Y(ys[i]))}L${r1(X(xs[next]))} ${r1(Y(ys[next]))}`
      const x = r1(X(xs[i])),
        y = r1(Y(ys[i])),
        moved = d.points[g.places]?.[i]
      const mark = isOn[i]
        ? `<path d="M${x - 3.5} ${y - 3.5}h7v7h-7Z"/>`
        : `<circle cx="${x}" cy="${y}" r="3.1"/>`
      if (moved)
        marks += `<path class="trail" d="M${r1(X(xs[i] - moved[0]))} ${r1(Y(ys[i] - moved[1]))}L${x} ${y}"/>`
      if (chosen.has(i))
        picked += isOn[i]
          ? `<path d="M${x - 5.5} ${y - 5.5}h11v11h-11Z"/>`
          : `<circle cx="${x}" cy="${y}" r="5.2"/>`
      else dots += isOn[i] ? `<g class="knot">${mark}</g>` : `<g class="arm">${mark}</g>`
    }
    marks += `<path class="arms" d="${arms}"/>${dots}<g class="picked">${picked}</g>`
  }
  if (snaps.x !== undefined) marks += `<path class="snap" d="M${r1(X(snaps.x))} 0V${view.h}"/>`
  if (snaps.y !== undefined) marks += `<path class="snap" d="M0 ${r1(Y(snaps.y))}H${view.w}"/>`
  if (box) marks += `<path class="lasso" d="M${box[0]} ${box[1]}H${box[2]}V${box[3]}H${box[0]}Z"/>`
  svg.setAttribute('viewBox', `0 0 ${view.w} ${view.h}`)
  svg.innerHTML =
    level(cap, 'Capitals') +
    level(xh, 'x-height', true) +
    level(0, 'Baseline') +
    level(desc, 'Tails', true) +
    `<path class="beside" d="${beside.join('')}"/>` +
    side(0, b[0], false) +
    side(g.advance, g.advance - b[2], true) +
    `<path class="${points ? 'glass-ink' : 'ink'}" d="${pathData(ink, view.x, view.y, view.s)}"/>${marks}`
  panel(g, d)
}
function panel(g: Glyph, d: Design) {
  const node = $('#point')
  const one = chosen.size ? [...chosen][0] : -1
  const assembled = !g.points && g.parts
  node.hidden = !(assembled || (nodes && g.points && one >= 0))
  if (assembled) {
    const parts = [...new Set(g.parts!.map((p) => p.name))]
    const chars = parts.map((n) => [n, charOf(n)] as const).filter(([, c]) => c)
    const text = `Assembled from other letters. ${chars.length ? 'Reshape those instead:' : ''}`
    const html = `<span>${text}</span>${chars.map(([, c]) => `<button data-part="${c}" class="face">${c}</button>`).join('')}`
    if (node.dataset.kind !== g.name) {
      node.dataset.kind = g.name
      node.innerHTML = html
      for (const b of all('[data-part]', node)) b.onclick = () => openLetter(b.dataset.part!)
    }
  } else if (!node.hidden) {
    if (node.dataset.kind !== 'point') {
      node.dataset.kind = 'point'
      node.innerHTML = `<label>x<input id="point-x" inputmode="decimal" autocomplete="off" aria-label="Horizontal position"/></label><label>y<input id="point-y" inputmode="decimal" autocomplete="off" aria-label="Vertical position"/></label><button id="point-reset">Reset</button>`
      for (const axis of [0, 1]) {
        const field = input(axis ? '#point-y' : '#point-x')
        field.onfocus = () => field.select()
        field.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === 'Escape') field.blur()
        }
        field.onblur = () => {
          const now = glyph(),
            i = [...chosen][0]
          const list = axis ? now.points?.ys : now.points?.xs
          const v = Number(field.value.replace(',', '.'))
          if (
            list &&
            i !== undefined &&
            field.value.trim() &&
            Number.isFinite(v) &&
            Math.abs(v - list[i]) > 0.05
          ) {
            move(axis ? 0 : v - list[i], axis ? v - list[i] : 0, snapshot())
            commit()
          }
          repaint()
        }
      }
      on('#point-reset', resetPoints)
    }
    const { xs, ys } = g.points!
    for (const [field, v] of [
      ['#point-x', xs[one]],
      ['#point-y', ys[one]],
    ] as const)
      if (document.activeElement !== input(field)) input(field).value = String(Math.round(v))
    $<HTMLButtonElement>('#point-reset').disabled = ![...chosen].some((i) => d.points[g.places]?.[i])
  }
  $('#clear-letter').hidden = !(reshaped(d.points, g.name).length || d.glyphs[stem(g.name)])
}
const charOf = (name: string): string => {
  const id = studio.m.ids.get(name)
  const code = Object.keys(studio.m.cmap).find((cp) => studio.m.cmap[cp] === id)
  if (code) return String.fromCodePoint(+code)
  const base = stem(name)
  return name === 'dotlessi' ? 'ı' : base !== name && studio.m.ids.has(base) ? charOf(base) : ''
}

type Base = { places: string; edits: Record<string, Move>; set: Map<number, number>; g: Glyph }
/** Which points travel, and where they were when the gesture began. */
function snapshot(): Base {
  const g = glyph(doc.design),
    set = new Map<number, number>()
  for (const i of chosen) {
    set.set(i, 1)
    if (!g.points!.on[i]) continue
    // Handles follow the point they belong to.
    for (const k of around(g, i)) if (!g.points!.on[k] && !chosen.has(k)) set.set(k, 1)
  }
  return { places: g.places, edits: doc.design.points[g.places] ?? {}, set, g }
}
function move(dx: number, dy: number, base: Base) {
  const edits = { ...base.edits }
  const put = (i: number, x: number, y: number) => {
    const old = base.edits[i] ?? [0, 0]
    const next: Move = [clamp(r1(old[0] + x), -600, 600), clamp(r1(old[1] + y), -600, 600)]
    if (next[0] || next[1]) edits[i] = next
    else delete edits[i]
  }
  for (const i of base.set.keys()) put(i, dx, dy)
  // A single handle turns the one across a smooth point with it.
  if (chosen.size === 1) {
    const i = [...chosen][0],
      { xs, ys, on: isOn } = base.g.points!
    if (!isOn[i])
      for (const k of around(base.g, i)) {
        if (!isOn[k]) continue
        const [p, q] = around(base.g, k),
          far = p === i ? q : p
        if (isOn[far] || !smooth(base.g, k, p, q)) continue
        const vx = xs[k] - (xs[i] + dx),
          vy = ys[k] - (ys[i] + dy),
          n = Math.hypot(vx, vy)
        if (n < 1) continue
        const reach = Math.hypot(xs[far] - xs[k], ys[far] - ys[k])
        put(far, xs[k] + (vx / n) * reach - xs[far], ys[k] + (vy / n) * reach - ys[far])
      }
  }
  const points = { ...doc.design.points, [base.places]: edits }
  if (!Object.keys(edits).length) delete points[base.places]
  change({ points }, true)
}
function resetPoints() {
  const { places } = glyph(doc.design),
    edits = { ...doc.design.points[places] }
  for (const i of chosen) delete edits[i]
  const points = { ...doc.design.points, [places]: edits }
  if (!Object.keys(edits).length) delete points[places]
  change({ points })
}
/** Pull the leading point onto height lines and other points. */
function snap(base: Base, lead: number, dx: number, dy: number, off: boolean): [number, number] {
  snaps = {}
  if (off) return [dx, dy]
  const { xs, ys } = base.g.points!,
    near = 5 / view.s,
    { cap, xh, desc } = base.g.metrics
  let best = near
  const x = xs[lead] + dx,
    y = ys[lead] + dy
  for (let i = 0; i < xs.length; i++)
    if (!base.set.has(i) && Math.abs(xs[i] - x) < best) {
      best = Math.abs(xs[i] - x)
      snaps.x = xs[i]
    }
  best = near
  for (const v of [0, xh, cap, desc, ...Array.from(ys).filter((_, i) => !base.set.has(i))])
    if (Math.abs(v - y) < best) {
      best = Math.abs(v - y)
      snaps.y = v
    }
  return [
    snaps.x === undefined ? dx : snaps.x - xs[lead],
    snaps.y === undefined ? dy : snaps.y - ys[lead],
  ]
}
function hit(x: number, y: number, touch: boolean) {
  const g = glyph(),
    p = nodes ? g.points : null
  let best = -1,
    near = touch ? 24 : 11
  if (p)
    for (let i = 0; i < p.xs.length; i++) {
      const d = Math.hypot(X(p.xs[i]) - x, Y(p.ys[i]) - y) + (chosen.has(i) ? -2 : 0)
      if (d < near) {
        near = d
        best = i
      }
    }
  if (best >= 0) return { point: best }
  const reach = touch ? 20 : 8,
    end = Math.min(view.h - 16, Y(g.metrics.desc) + 30)
  if (y > end - 24 && y < end + 12) {
    if (Math.abs(X(0) - x) < reach + 34 && x < X(0) + reach) return { side: 'left' as const }
    if (Math.abs(X(g.advance) - x) < reach + 34 && x > X(g.advance) - reach)
      return { side: 'right' as const }
  }
  if (Math.abs(X(0) - x) < reach) return { side: 'left' as const }
  if (Math.abs(X(g.advance) - x) < reach) return { side: 'right' as const }
  return {}
}
/** Two fingers move and scale the view. What the first one had begun to drag goes back to its place. */
const fingers = new Map<number, [number, number]>()
let pinching = false,
  untouched = doc.design
const place = (e: PointerEvent): [number, number] => {
  const r = $('#canvas').getBoundingClientRect()
  return [e.clientX - r.left, e.clientY - r.top]
}
function touchDown(e: PointerEvent) {
  if (e.isPrimary) {
    fingers.clear()
    pinching = false
    untouched = doc.design
  }
  if (e.pointerType !== 'touch' || fingers.size > 1) return
  fingers.set(e.pointerId, place(e))
  if (fingers.size < 2) return
  $('#canvas').setPointerCapture(e.pointerId)
  pinching = true
  const { points, glyphs } = untouched
  if (doc.design !== untouched) change({ points, glyphs }, true)
}
function touchMove(e: PointerEvent) {
  if (!fingers.has(e.pointerId)) return
  const middle = () => {
    const [[ax, ay], [bx, by]] = [...fingers.values()]
    return { x: (ax + bx) / 2, y: (ay + by) / 2, far: Math.hypot(ax - bx, ay - by) }
  }
  const from = pinching && fingers.size > 1 && middle()
  fingers.set(e.pointerId, place(e))
  if (!from) return
  const to = middle()
  view.x += to.x - from.x
  view.y += to.y - from.y
  zoom(to.far / Math.max(1, from.far), to.x, to.y)
}
function press(e: PointerEvent) {
  const svg = $<SVGSVGElement>('#canvas')
  if (!e.isPrimary || e.button > 1) return
  const r = svg.getBoundingClientRect(),
    x = e.clientX - r.left,
    y = e.clientY - r.top,
    touch = e.pointerType === 'touch'
  svg.focus({ preventScroll: true })
  const target = e.button === 1 || spaceDown ? {} : hit(x, y, touch)
  busy = true
  // A second finger turns the gesture into a pinch.
  const drag: typeof track = (e, node, move, done) =>
    track(e, node, (...to) => pinching || move(...to), done)
  const finish = () => {
    busy = false
    snaps = {}
    box = null
    commit()
    repaint()
  }
  if ('point' in target) {
    const i = target.point!
    if (e.shiftKey) {
      if (chosen.has(i)) chosen.delete(i)
      else chosen.add(i)
    } else if (!chosen.has(i)) {
      chosen.clear()
      chosen.add(i)
    }
    repaint()
    if (!chosen.has(i)) return finish()
    const base = snapshot()
    return drag(
      e,
      svg,
      (dx, dy, ev) => {
        let [mx, my] = [dx / view.s, -dy / view.s]
        if (ev.shiftKey) Math.abs(mx) > Math.abs(my) ? (my = 0) : (mx = 0)
        move(...snap(base, i, mx, my, ev.altKey), base)
      },
      finish,
    )
  }
  if ('side' in target) {
    const key = target.side!,
      name = stem(nameNow()),
      from = doc.design.glyphs[name]?.[key] ?? 0
    return drag(
      e,
      svg,
      (dx) => {
        const v = clamp(Math.round(from + ((key === 'left' ? -dx : dx) / view.s) * 1), -120, 200)
        const edits = { ...doc.design.glyphs[name], [key]: v }
        if (!v) delete edits[key]
        change({ glyphs: { ...doc.design.glyphs, [name]: edits } }, true)
      },
      finish,
    )
  }
  if (e.button === 1 || spaceDown || touch) {
    const from = { ...view }
    return drag(
      e,
      svg,
      (dx, dy) => {
        view.x = from.x + dx
        view.y = from.y + dy
        free = true
        repaint()
      },
      finish,
    )
  }
  const kept = e.shiftKey ? [...chosen] : []
  track(
    e,
    svg,
    (dx, dy) => {
      box = [x, y, x + dx, y + dy].map(r1)
      const p = nodes ? glyph().points : null
      chosen.clear()
      for (const i of kept) chosen.add(i)
      if (p)
        for (let i = 0; i < p.xs.length; i++) {
          const px = X(p.xs[i]),
            py = Y(p.ys[i])
          if (
            px > Math.min(x, x + dx) &&
            px < Math.max(x, x + dx) &&
            py > Math.min(y, y + dy) &&
            py < Math.max(y, y + dy)
          )
            chosen.add(i)
        }
      repaint()
    },
    (moved) => {
      if (!moved && !e.shiftKey) chosen.clear()
      finish()
    },
  )
}
let spaceDown = false
/** Keys for the canvas. Returns true when the key was used. */
export function letterKey(e: KeyboardEvent) {
  const g = glyph()
  if (e.key === ' ') {
    spaceDown = true
    $('#canvas').classList.add('grab')
    return true
  }
  if (e.key === '0') {
    refit()
    repaint()
    return true
  }
  if (e.key === 'p' || e.key === 'P') {
    $('#nodes').click()
    return true
  }
  if (e.key === '+' || e.key === '=' || e.key === '-') {
    zoom(e.key === '-' ? 0.8 : 1.25, view.w / 2, view.h / 2)
    return true
  }
  if ((e.key === '.' || e.key === ',') && g.points && nodes) {
    const n = g.points.xs.length,
      i = chosen.size ? [...chosen][0] : -1
    chosen.clear()
    chosen.add((i + (e.key === '.' ? 1 : n - 1) + n) % n)
    repaint()
    return true
  }
  if (!chosen.size) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const list = stripLetters(),
        i = list.indexOf(letter)
      openLetter(list[(i + (e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length])
      return true
    }
    return false
  }
  if (e.key === 'Escape') {
    chosen.clear()
    repaint()
    return true
  }
  if (e.key === 'Backspace' || e.key === 'Delete') {
    resetPoints()
    return true
  }
  const by = e.shiftKey ? 10 : 1
  const step = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key]
  if (!step) return false
  move(step[0], step[1], snapshot())
  clearTimeout(settle)
  settle = window.setTimeout(commit, 500)
  return true
}
let settle = 0
export function letterKeyUp(e: KeyboardEvent) {
  if (e.key !== ' ') return
  spaceDown = false
  $('#canvas').classList.remove('grab')
}
const stripLetters = () => {
  const list = [...new Set(Array.from(doc.sample).filter((c) => c.trim() && glyphName(doc.design, c)))]
  return list.includes(letter) ? list : [letter, ...list]
}
function drawStrip() {
  const list = stripLetters()
  $('#strip').innerHTML =
    '<div id="letters">' +
    list
      .map(
        (c) =>
          `<button class="face" data-letter="${c === '"' ? '&quot;' : c === '&' ? '&amp;' : c === '<' ? '&lt;' : c}" aria-pressed="${c === letter}">${c === '&' ? '&amp;' : c === '<' ? '&lt;' : c}</button>`,
      )
      .join('') +
    `</div><input id="any" placeholder="Any letter" aria-label="Open any letter" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="4"/>`
  for (const b of all('[data-letter]')) b.onclick = () => openLetter(b.dataset.letter!)
  const any = input('#any')
  any.oninput = () => {
    const ch = Array.from(any.value.trim()).pop()
    if (!ch) return
    openLetter(ch)
    $('#canvas').focus({ preventScroll: true })
  }
}
export function startLetter(isVisible: () => boolean) {
  visible = isVisible
  letter = Array.from(doc.sample).find((c) => c.trim() && glyphName(doc.design, c)) ?? 'a'
  nodes = read('nodes', true) === true
  const svg = $<SVGSVGElement>('#canvas')
  svg.addEventListener('pointerdown', (e) => {
    touchDown(e)
    press(e)
  })
  svg.addEventListener('pointermove', touchMove)
  for (const type of ['pointerup', 'pointercancel'] as const)
    svg.addEventListener(type, (e) => fingers.delete(e.pointerId))
  svg.addEventListener('pointermove', ((e: PointerEvent) => {
    if (busy) return
    const r = svg.getBoundingClientRect(),
      t = hit(e.clientX - r.left, e.clientY - r.top, false)
    svg.style.cursor = spaceDown ? '' : 'point' in t ? 'move' : 'side' in t ? 'ew-resize' : ''
  }) as EventListener)
  svg.addEventListener('dblclick', ((e: MouseEvent) => {
    const r = svg.getBoundingClientRect(),
      t = hit(e.clientX - r.left, e.clientY - r.top, false)
    if ('point' in t) resetPoints()
    if ('side' in t && t.side) {
      const keep = scope.glyph
      scope.glyph = nameNow()
      resetValue(t.side)
      scope.glyph = keep
    }
  }) as EventListener)
  svg.addEventListener(
    'wheel',
    ((e: WheelEvent) => {
      e.preventDefault()
      const r = svg.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey)
        return zoom(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top)
      view.x -= e.deltaX
      view.y -= e.deltaY
      free = true
      repaint()
    }) as EventListener,
    { passive: false },
  )
  new ResizeObserver(() => {
    if (!visible()) return
    refit()
    repaint()
  }).observe($('#letter .stage'))
  on('#scope-one', () => setOnly(true))
  on('#scope-all', () => setOnly(false))
  on('#refit', () => {
    refit()
    repaint()
  })
  const points = $('#nodes')
  points.setAttribute('aria-pressed', String(nodes))
  points.onclick = () => {
    nodes = !nodes
    chosen.clear()
    points.setAttribute('aria-pressed', String(nodes))
    store('nodes', nodes)
    repaint()
  }
  on('#clear-letter', () => {
    const name = nameNow(),
      glyphs = { ...doc.design.glyphs },
      points = { ...doc.design.points }
    delete glyphs[stem(name)]
    for (const places of reshaped(points, name)) delete points[places]
    chosen.clear()
    change({ glyphs, points })
    notify('This letter follows the family again')
  })
  onPaint(paint)
  onPaint(() => {
    // Swapping an alternate changes which drawing belongs to the open letter.
    if (visible() && scope.glyph && scope.glyph !== nameNow()) {
      chosen.clear()
      setScope(nameNow())
    }
  })
}
export { setValue, valueOf }
