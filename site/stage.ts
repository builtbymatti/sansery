/** The headline as a working drawing: live letters, their guide lines and points to pull. */
import { bounds, cast } from '../engine/geometry.js'
import { charmap } from '../engine/characters.js'
import { pathData, setLine } from '../engine/text.js'
import { $, calm, track } from '../src/dom'
import { studio } from '../src/live'
import { clamp, controls, type Design, type Glyph } from '../src/types'
import { doc, firstWords, glide, onPaint, quick, repaint, set, settle } from './state'
import { deal, looks } from './looks'

type Placed = { ch: string; index: number; line: number; x: number; y: number; g: Glyph }
type Row = { text: string; from: number }
type Pull = {
  key: string
  at: [number, number]
  /** Change of the value for a drag in pixels. */
  by: (dx: number, dy: number) => number
  guide: string
  label: [number, number]
  side: 'start' | 'end'
}
const pulls = ['weight', 'traps', 'xHeight', 'width', 'roundness']
const half = (v: number) => Math.round(v) + 0.5
const n1 = (v: number) => Math.round(v * 10) / 10

/** Every way to set the words on one to three lines. */
function breaks(words: string): Row[][] {
  const parts: Row[] = []
  for (const m of words.matchAll(/\S+/g)) parts.push({ text: m[0], from: m.index })
  if (!parts.length) return [[{ text: '', from: 0 }]]
  const out: Row[][] = []
  const last = parts.length
  const row = (a: number, b: number) => ({
    text: words.slice(parts[a].from, parts[b - 1].from + parts[b - 1].text.length),
    from: parts[a].from,
  })
  out.push([row(0, last)])
  for (let i = 1; i < last; i++) {
    out.push([row(0, i), row(i, last)])
    for (let j = i + 1; j < last; j++) out.push([row(0, i), row(i, j), row(j, last)])
  }
  return out
}

export class Stage {
  private box = $('#stage')
  private ink = $<SVGPathElement>('#ink')
  private guides = $<SVGPathElement>('#guides')
  private levels = $<SVGGElement>('#levels')
  private field = $<HTMLInputElement>('#words')
  private caret = $('#caret')
  private rows: Row[] = []
  private w = 0
  private h = 0
  private left = 0
  /** Share of the sheet the words may fill. */
  private fill = 1
  private placed: Placed[] = []
  private k = 0.2
  private lines: { base: number; end: number }[] = []
  private pulled = ''
  private timer = 0
  private round = 0
  outline = ''
  onDraw = () => {}
  visible = true

  constructor() {
    for (const key of pulls) this.handle(key)
    onPaint((d) => this.draw(d))
    new ResizeObserver(() => this.measure()).observe(this.box)
    this.typing()
    $('#shuffle').onclick = () => {
      this.halt()
      glide({ ...deal(doc.design), name: doc.design.name }, 420, quick)
    }
    this.measure()
    this.box.classList.add('live')
    if (!calm.matches) this.timer = window.setTimeout(() => this.play(), 3600)
  }
  /** Stop the opening sequence for good: from here on the letters belong to the visitor. */
  halt() {
    clearTimeout(this.timer)
    this.timer = 0
    doc.own = true
  }
  private play() {
    if (doc.own) return
    if (this.visible && !document.hidden) {
      glide(looks[this.round++ % looks.length], 1500)
      this.timer = window.setTimeout(() => this.play(), 5200)
    } else this.timer = window.setTimeout(() => this.play(), 900)
  }
  private measure() {
    const b = this.box.getBoundingClientRect(),
      f = $('.pit', this.box).getBoundingClientRect()
    if (!b.width || !b.height) return
    this.left = f.left - b.left
    this.w = f.width
    this.fill = Number(getComputedStyle(this.box).getPropertyValue('--fill')) || 1
    this.h = b.height
    this.arrange()
    this.draw(doc.shown)
  }
  /** Width of a line. Slanted letters lean out of their own space at both ends. */
  private reach(text: string, d: Design) {
    const { glyphs, width } = (setLine as any)(studio, d, text)
    const ink = (g?: { name: string }) =>
      g && (studio.flatten(g.name, d) as Parameters<typeof bounds>[0])
    const [first, last] = [glyphs[0], glyphs.at(-1)],
      [head, tail] = [ink(first), ink(last)]
    if (!head?.length || !tail?.length) return width
    return Math.max(width, last.x + (bounds(tail) as number[])[2] - (bounds(head) as number[])[0])
  }
  private extent(rows: Row[], d: Design) {
    const { cap, asc, desc } = studio.draw('H', d).metrics,
      low = studio.draw('p', d).metrics.desc
    const top = Math.max(cap, studio.draw('l', d).metrics.asc, asc)
    const wide = Math.max(1, ...rows.map((r) => this.reach(r.text, d)))
    const lead = (top - Math.min(desc, low)) * 0.965
    const deep = /[gjpqyQ,;]/.test(rows[rows.length - 1].text) ? -low : 0
    // Room for the names of the points above and below.
    const room = Math.max(24, this.h - (this.w < 700 ? 96 : 148))
    const tall = top + (rows.length - 1) * lead + deep
    return { k: Math.min((this.w * this.fill) / wide, room / tall, 0.52), wide, top, lead, tall, low }
  }
  private arrange() {
    let best = 0,
      narrow = 0
    for (const rows of breaks(doc.words)) {
      const { k, wide } = this.extent(rows, doc.design)
      // Two lines are plenty, unless three make the letters much larger.
      const worth = rows.length > 2 ? k / 1.6 : k
      // Where the height sets the size, the lines of more even length win.
      if (worth > best * 1.02 || (worth > best * 0.98 && wide < narrow)) {
        best = worth
        narrow = wide
        this.rows = rows
      }
    }
  }
  draw(d: Design) {
    if (!this.w) return
    const { rows } = this,
      { k, top, lead, tall } = this.extent(rows, d)
    this.k = k
    // A tall sheet leaves more room below, where the light falls. The still headline does the same.
    const free = this.h - tall * k,
      lift = Math.max(0, Math.min(56, (free - 200) * 0.25))
    const first = free / 2 - lift + top * k
    let path = ''
    this.placed = []
    this.lines = []
    rows.forEach((r, i) => {
      const { glyphs, width } = (setLine as any)(studio, d, r.text),
        base = first + i * lead * k
      const head = glyphs[0] && studio.flatten(glyphs[0].name, d)
      const pull = head?.length ? (bounds(head) as number[])[0] * k : 0
      let at = r.from
      for (const g of glyphs) {
        const x = this.left - pull + g.x * k
        path += pathData(studio.flatten(g.name, d), x, base, k)
        this.placed.push({ ch: g.ch, index: at, line: i, x, y: base, g: studio.draw(g.name, d) })
        at += g.ch.length
      }
      this.lines.push({ base, end: this.left - pull + width * k })
    })
    this.outline = path
    this.ink.setAttribute('d', path)
    const m = studio.draw('x', d).metrics
    this.levels.innerHTML = this.lines
      .map(
        ({ base }) =>
          `<path d="M0 ${half(base)}H9999"/><path class="dash" d="M0 ${half(base - m.xh * k)}H9999"/><path d="M0 ${half(base - m.cap * k)}H9999"/>`,
      )
      .join('')
    this.place(d, top)
    this.moveCaret()
    this.onDraw()
  }
  private wall(g: Placed, y: number, right = false): [number, number] | null {
    const ink = g.g.contours
    if (!ink.length) return null
    const [x0, , x1] = bounds(ink) as number[]
    if (right) {
      const b = x1 + 50 - cast(ink, x1 + 50, y, -1, 0, 900)
      const a = b - 1 - cast(ink, b - 1, y, -1, 0, 900, 1)
      return b - a < 500 ? [a, b] : null
    }
    const a = x0 - 50 + cast(ink, x0 - 50, y, 1, 0, 900)
    const b = a + 1 + cast(ink, a + 1, y, 1, 0, 900, 1)
    return b - a < 500 ? [a, b] : null
  }
  /** Find a good spot for every point in whatever the words are. */
  private spots(d: Design, top: number): Pull[] {
    const { k, placed, lines } = this,
      out: Pull[] = [],
      taken = new Set<Placed>()
    const lastLine = lines.length - 1
    const above = lines[0].base - top * k - 26,
      deepest = placed.some((p) => p.line === lastLine && /[gjpqyQ,;]/.test(p.ch))
    const below = lines[lastLine].base + (deepest ? -studio.draw('p', d).metrics.desc * k : 0) + 30
    const X = (p: Placed, x: number) => p.x + x * k,
      Y = (p: Placed, y: number) => p.y - y * k
    const edge = this.left + this.w
    const add = (key: string, at: Pull['at'], guide: string, up: boolean, by: Pull['by']) => {
      const side = at[0] > edge - 130 ? 'end' : 'start'
      const y = up ? above : below
      const lead = `M${half(at[0])} ${n1(at[1])}V${n1(up ? y + 8 : y - 10)}`
      out.push({ key, at, guide: guide + lead, by, label: [half(at[0]), y], side })
    }
    // The name of the x-height sits beside the words if there is room, otherwise above them.
    // A tail that hangs down from the line before would run into it.
    const roomy = lines
      .map((l, i) => ({ i, end: l.end }))
      .filter(
        ({ i, end }) =>
          end < edge - 150 &&
          !placed.some(
            (p) => p.line === i - 1 && /[gjpqyQ,;]/.test(p.ch) && X(p, p.g.advance) > edge - 130,
          ),
      )
      .sort((a, b) => a.end - b.end)
    const beside = roomy.length > 0,
      free = roomy[0]?.i ?? 0
    // Weight: a stem, measured across.
    const stemmed = placed.filter((p) => p.line === 0 && 'MNHIlLEFTPRBDKkhbpnmriU1'.includes(p.ch))
    for (const p of stemmed) {
      const y = p.g.metrics.xh * 0.42,
        e = this.wall(p, y)
      if (!e || e[1] - e[0] > p.g.metrics.stem * 1.9) continue
      taken.add(p)
      const [a, b] = [X(p, e[0]), X(p, e[1])],
        q = half(Y(p, y))
      const factor = 700 / Math.max(40, 190 * k)
      add(
        'weight',
        [b, q],
        `M${n1(a)} ${q}H${n1(b)}M${half(a)} ${q - 7}V${q + 7}`,
        true,
        (dx) => dx * factor,
      )
      break
    }
    // Ink traps: the deepest corner where two strokes meet.
    const joined = [...placed]
      .filter((p) => !taken.has(p) && 'nmhurabdgpqRMNWVwvkyAK'.includes(p.ch) && p.g.joins.length)
      .filter((p) => beside || X(p, p.g.advance) < edge - 270)
      .sort((a, b) => a.line - b.line || b.x - a.x)
    if (joined[0]) {
      const p = joined[0]
      taken.add(p)
      const j = [...p.g.joins].sort((a, b) => b.bend - a.bend)[0]
      const [x, y] = [X(p, j.x), Y(p, j.y)],
        r = 34
      add(
        'traps',
        [x, y],
        `M${n1(x - j.dx * r)} ${n1(y + j.dy * r)}L${n1(x + j.dx * r)} ${n1(y - j.dy * r)}`,
        true,
        (dx, dy) => ((dx * j.dx - dy * j.dy) * 100) / Math.max(20, p.g.metrics.stem * k),
      )
    }
    // Width: a round letter between two plumb lines.
    const round = placed.filter((p) => !taken.has(p) && p.line === lastLine)
    const o = [...'oOceCDQGdbpqagnu0'].map((c) => round.find((p) => p.ch === c)).find(Boolean)
    if (o) {
      taken.add(o)
      const [x0, , x1] = bounds(o.g.contours) as number[],
        y = half(o.y - (o.g.metrics.xh * k) / 2)
      const [a, b] = [X(o, x0), X(o, x1)]
      add(
        'width',
        [b, y],
        `M${n1(a)} ${y}H${n1(b)}M${half(a)} ${y - 7}V${y + 7}`,
        false,
        (dx) => (dx * 50) / Math.max(20, 210 * k),
      )
    }
    // Round ends: the outer corner of a foot.
    const footed = placed
      .filter((p) => !taken.has(p) && p.line === lastLine && 'nmhriIlHNMUkKAxXRTFEdau1'.includes(p.ch))
      .reverse()
    for (const p of footed) {
      const e = this.wall(p, 90, true),
        size = p.g.metrics.stem
      if (!e || e[1] - e[0] > size * 1.8) continue
      const b = this.wall(p, Math.max(3, size * 0.5 * (d.roundness / 100)), true) ?? e
      const r = (size / 2) * (d.roundness / 100) * k
      const [x, y] = [X(p, b[1]), p.y]
      const ring = r > 3 ? `M${n1(x - 2 * r)} ${n1(y - r)}a${n1(r)} ${n1(r)} 0 1 1 0 .01` : ''
      add(
        'roundness',
        [x - r * 0.29, y - r * 0.29],
        ring,
        false,
        (dx, dy) => ((-dx - dy) * 100) / Math.max(24, size * k * 1.3),
      )
      break
    }
    // Height of small letters: the dashed line itself.
    const y = half(lines[beside ? free : 0].base - studio.draw('x', d).metrics.xh * k)
    out.push({
      key: 'xHeight',
      at: [edge, y],
      by: (_, dy) => -dy / k,
      guide: beside ? '' : `M${half(edge)} ${y}V${n1(above + 8)}`,
      label: beside ? [edge - 14, y - 11] : [half(edge), above],
      side: 'end',
    })
    return out
  }
  /** Names on one row keep their distance. A point whose name finds no room is left out. */
  private apart(list: Pull[]) {
    const kept: Pull[] = []
    const span = (p: Pull, side: string) => {
      const size = p.key === 'roundness' ? 132 : 112
      return side === 'start' ? [p.label[0], p.label[0] + size] : [p.label[0] - size, p.label[0]]
    }
    const right = this.box.clientWidth
    for (const key of ['weight', 'xHeight', 'width', 'roundness', 'traps']) {
      const p = list.find((q) => q.key === key)
      if (!p) continue
      const sides = p.side === 'start' ? (['start', 'end'] as const) : (['end', 'start'] as const)
      const side = sides.find((side) => {
        const [a, b] = span(p, side)
        return (
          a >= 0 &&
          b <= right &&
          kept.every((q) => {
            const [c, d] = span(q, q.side)
            return Math.abs(q.label[1] - p.label[1]) > 26 || a >= d || c >= b
          })
        )
      })
      if (side) kept.push({ ...p, side })
    }
    return kept
  }
  private current = new Map<string, Pull>()
  private place(d: Design, top: number) {
    let list = this.placed.length ? this.spots(d, top) : []
    // A narrow sheet has room for three names.
    if (this.w < 560) list = list.filter((p) => p.key !== 'traps' && p.key !== 'width')
    list = this.apart(list)
    this.current = new Map(list.map((p) => [p.key, p]))
    let guide = ''
    for (const key of pulls) {
      const node = $('#pull-' + key),
        p = this.current.get(key)
      node.hidden = !p
      $('#name-' + key).hidden = !p
      if (!p) continue
      guide += p.guide
      const value = Math.round(d[key])
      const point = node.firstElementChild as HTMLElement,
        name = $('#name-' + key)
      point.style.transform = `translate(${n1(p.at[0])}px,${n1(p.at[1])}px)`
      name.style.transform = `translate(${n1(p.label[0])}px,${n1(p.label[1])}px)`
      name.dataset.side = p.side
      const b = $('b', name),
        text = value + (controls[key].unit === '%' ? '%' : '')
      if (b.textContent !== text) {
        b.textContent = text
        point.setAttribute('aria-valuenow', String(value))
      }
    }
    this.guides.setAttribute('d', guide)
  }
  private handle(key: string) {
    const c = controls[key]
    const node = document.createElement('div')
    node.id = 'pull-' + key
    node.className = 'pull'
    node.innerHTML = `<button type="button" role="slider" aria-label="${c.label}" aria-valuemin="${c.min}" aria-valuemax="${c.max}" aria-valuenow="${c.base}"><i></i></button>`
    $('#names').insertAdjacentHTML('beforeend', `<span id="name-${key}">${c.label} <b></b></span>`)
    $('#pulls').append(node)
    const point = node.firstElementChild as HTMLButtonElement
    point.addEventListener('pointerdown', (e) => {
      if (e.button) return
      e.preventDefault()
      point.focus({ preventScroll: true })
      this.halt()
      const from = Math.round(doc.shown[key])
      set({ ...doc.shown, ...whole(doc.shown), name: doc.design.name })
      const by = this.current.get(key)!.by
      node.classList.add('held')
      document.documentElement.classList.add('pulling')
      track(
        e,
        point,
        (dx, dy) => set({ [key]: Math.round(clamp(from + by(dx, dy), c.min, c.max)) }),
        () => {
          node.classList.remove('held')
          document.documentElement.classList.remove('pulling')
          settle()
        },
      )
    })
    point.addEventListener('keydown', (e) => {
      const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
      if (!dir) return
      e.preventDefault()
      this.halt()
      const by = ((c.max - c.min) / 40) * (e.shiftKey ? 3 : 1)
      set({ ...whole(doc.shown), [key]: Math.round(clamp(doc.shown[key] + dir * by, c.min, c.max)) })
      settle()
    })
  }
  private typing() {
    const { field, box } = this
    field.value = firstWords
    const map = () => charmap(studio.m, doc.design.features) as Map<number, number>
    field.addEventListener('focus', () => {
      this.halt()
      field.select()
      sync()
    })
    const sync = () => {
      const all =
        document.activeElement === field &&
        field.value.length > 0 &&
        field.selectionStart === 0 &&
        field.selectionEnd === field.value.length
      box.classList.toggle('typing', document.activeElement === field)
      box.classList.toggle('chosen', all)
      this.moveCaret()
    }
    field.addEventListener('input', () => {
      const known = map()
      const clean = [...field.value].filter((c) => known.has(c.codePointAt(0)!)).join('')
      if (clean !== field.value) field.value = clean
      doc.words = clean
      this.arrange()
      sync()
      repaint()
      settle()
    })
    field.addEventListener('blur', () => {
      if (!field.value.trim()) {
        field.value = doc.words = firstWords
        this.arrange()
        repaint()
        settle()
      }
      sync()
    })
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') field.blur()
    })
    document.addEventListener('selectionchange', sync)
    for (const type of ['keyup', 'pointerup', 'select']) field.addEventListener(type, sync)
  }
  private moveCaret() {
    const i = this.field.selectionStart ?? 0,
      { placed, lines, caret, k } = this
    let x = this.left,
      y = lines[0]?.base ?? 0
    for (const p of placed)
      if (p.index < i) {
        x = p.x + p.g.advance * k
        y = p.y
      }
    const size = Math.max(40, 900 * k)
    caret.style.height = size + 'px'
    caret.style.transform = `translate(${Math.round(x)}px,${Math.round(y - size * 0.8)}px)`
  }
}
/** Values in between two designs, rounded so they can be edited. */
function whole(d: Design) {
  return Object.fromEntries(Object.keys(controls).map((k) => [k, Math.round(d[k])]))
}
