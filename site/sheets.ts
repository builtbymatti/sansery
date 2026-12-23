/** One letter taken apart into the sheets it is made of, drawn in parallel projection. */
import { bounds } from '../engine/geometry.js'
import { pathData } from '../engine/text.js'
import { $, all, calm } from '../src/dom'
import { glyphName, sketch } from '../src/live'
import { clamp, parse, type Design, type Glyph } from '../src/types'
import { doc, onSettle, toward } from './state'

const names = [
  'Source drawing',
  'Weight and width',
  'Ends and corners found',
  'Your changes',
  'The font',
]
const letters = ['a', 'g', 'k', 'R', 'S', '&', '5']
const W = 640,
  H = 780
const f = (v: number) => Math.round(v * 10) / 10

export function startSheets() {
  const svg = $<SVGSVGElement>('#sheets')
  document.querySelector('.picks')?.remove()
  const picker = document.createElement('div')
  picker.className = 'picks'
  picker.setAttribute('role', 'group')
  picker.setAttribute('aria-label', 'Letter to take apart')
  picker.innerHTML = letters
    .map((l, i) => `<button type="button" aria-pressed="${!i}">${l.replace('&', '&amp;')}</button>`)
    .join('')
  $('.layers .say').append(picker)
  svg.innerHTML =
    '<path class="threads"/><path class="stems"/>' +
    names
      .map((n, i) => `<g class="sheet" data-i="${i}"><g class="plane"></g><text>${n}</text></g>`)
      .join('')
  const stems = $<SVGPathElement>('.stems', svg),
    threads = $<SVGPathElement>('.threads', svg),
    sheets = all<SVGGElement>('.sheet', svg),
    planes = all<SVGGElement>('.plane', svg),
    labels = all<SVGTextElement>('text', svg)
  let ch = letters[0],
    ties: [number, number][] = [],
    spread = calm.matches ? 1 : 0.2,
    goal = spread,
    turn = 0,
    turnGoal = 0,
    raised = -1
  const lift = names.map(() => 0)

  function build() {
    const d = doc.design,
      name = glyphName(d, ch) ?? 'a',
      wide = Number(d.width)
    const bare = parse({
      ...d,
      traps: 0,
      inner: 0,
      corner: 0,
      roundness: 0,
      flare: 0,
      serif: 0,
      stencil: 0,
      stemCut: 0,
      terminal: 0,
      aperture: 0,
      contrast: 0,
      squareness: 0,
      glyphs: {},
      points: {},
      bracket: 0,
    })
    const source = sketch.draw(name, parse({ ...bare, weight: 400, width: 100, optical: 40, grade: 0 }))
    const plain = sketch.draw(name, bare),
      base = sketch.flatten(name, bare),
      done = sketch.flatten(name, d)
    const b = bounds(done) as number[],
      tall = Math.max(560, b[3] - b[1]),
      k = Math.min((W - 120) / Math.max(420, b[2] - b[0]), (H - 170) / tall)
    const cy = (b[1] + b[3]) / 2
    const place = (c: Glyph['contours']) => {
      const q = bounds(c) as number[]
      return pathData(c, W / 2 - ((q[0] + q[2]) / 2) * k, H / 2 + cy * k, k)
    }
    const X = (g: Glyph['contours']) => {
      const q = bounds(g) as number[]
      return (x: number) => W / 2 + (x - (q[0] + q[2]) / 2) * k
    }
    const Y = (y: number) => H / 2 - (y - cy) * k
    const frame = `<path class="page" d="M0 0H${W}V${H}H0Z"/>`
    // 1. Points and handles of the source.
    let one = `<path class="fine" d="${place(source.contours)}"/>`
    if (source.points) {
      const { xs, ys, on } = source.points,
        x = X(source.contours)
      for (let i = 0; i < xs.length; i++) {
        const [px, py] = [x(xs[i]), Y(ys[i])]
        one += on[i]
          ? `<rect class="node" x="${f(px - 6)}" y="${f(py - 6)}" width="12" height="12"/>`
          : `<circle class="off" cx="${f(px)}" cy="${f(py)}" r="5.5"/>`
      }
    }
    // 2. The same letter from thin to black.
    let two = ''
    for (const w of [200, 300, 400, 500, 600, 700, 800, 900])
      two += `<path class="faint" d="${place(sketch.flatten(name, parse({ ...bare, weight: w, width: wide })))}"/>`
    two += `<path class="fine" d="${place(base)}"/>`
    // 3. What the engine recognised.
    let three = `<path class="faint" d="${place(base)}"/>`
    const x = X(base)
    for (const c of plain.caps) {
      const [cx, py] = [x(c.x), Y(c.y)],
        [nx, ny] = [c.dir[1], c.dir[0]],
        r = (c.L / 2) * k + 14
      three += `<path class="fine" d="M${f(cx - nx * r)} ${f(py - ny * r)}L${f(cx + nx * r)} ${f(py + ny * r)}"/><rect class="node" x="${f(cx - 6)}" y="${f(py - 6)}" width="12" height="12"/>`
    }
    for (const j of plain.joins)
      three += `<circle class="fine" cx="${f(x(j.x))}" cy="${f(Y(j.y))}" r="21"/><circle class="dot" cx="${f(x(j.x))}" cy="${f(Y(j.y))}" r="5"/>`
    // 4. Before and after.
    const four = `<path class="dash" d="${place(base)}"/><path class="bold" d="${place(done)}"/>`
    const five = `<path class="solid" d="${place(done)}"/>`
    ;[one, two, three, four, five].forEach((art, i) => (planes[i].innerHTML = frame + art))
    const marks = [
      ...plain.caps.map((c) => [x(c.x), Y(c.y)]),
      ...plain.joins.map((j) => [x(j.x), Y(j.y)]),
    ] as [number, number][]
    ties = [[0, 0], [W, 0], [W, H], [0, H], ...marks.slice(0, 5)]
  }
  function layout() {
    const w = svg.clientWidth,
      h = svg.clientHeight
    if (!w || !h) return
    const narrow = w < 700
    const n = names.length
    // The sheet's own axes on screen. Height stays upright.
    const s = narrow
      ? Math.min(0.46, (h - 150) / (H + W * 0.35))
      : Math.min((h * 0.68) / H, (w * 0.29) / W)
    const ax = s * (0.7 + turn * 0.12),
      ay = s * (0.3 - turn * 0.05)
    const sheetW = W * ax,
      drop = W * ay,
      sheetH = H * s
    const pad = Math.min(28, Math.max(16, innerWidth * 0.018))
    const room = w - sheetW - 2 * pad,
      gap = (room / (n - 1)) * (0.32 + 0.68 * spread),
      rise = narrow ? 0 : 6
    const x0 = (w - (sheetW + gap * (n - 1))) / 2,
      y0 = (h - (sheetH + drop) - (narrow ? 118 : 44) + rise * (n - 1)) * 0.4
    const at = (i: number): [number, number] => [x0 + gap * i, y0 - rise * i - lift[i] * 22]
    // Names that would touch step down in turns.
    const wide = labels.map((l) => l.getComputedTextLength?.() ?? 0)
    const need = Math.max(...wide.slice(1).map((v, i) => (v + wide[i]) / 2)) + 18
    const step = clamp((need - gap) / 16, 0, 1) * 26
    let drops = ''
    planes.forEach((p, i) => {
      const [x, y] = at(i)
      p.setAttribute('transform', `matrix(${ax} ${ay} 0 ${s} ${f(x)} ${f(y)})`)
      const l = labels[i]
      const foot = y + sheetH + drop,
        down = narrow ? 20 + i * 24 : 30 + (i % 2) * step
      const end = w - pad - wide[i] / 2
      l.setAttribute('x', String(f(narrow ? x + sheetW - 7 : Math.min(end, x + sheetW))))
      l.setAttribute('y', String(f(foot + down)))
      l.setAttribute('text-anchor', narrow ? 'end' : 'middle')
      drops += narrow ? `M${f(x + sheetW)} ${f(foot)}V${f(foot + down)}` : ''
    })
    let d = ''
    for (const [u, v] of ties) {
      const [xa, ya] = at(0),
        [xb, yb] = at(n - 1)
      d += `M${f(xa + u * ax)} ${f(ya + u * ay + v * s)}L${f(xb + u * ax)} ${f(yb + u * ay + v * s)}`
    }
    threads.setAttribute('d', d)
    stems.setAttribute('d', drops)
  }
  let raf = 0,
    last = 0
  const wake = () => (raf ||= requestAnimationFrame(tick))
  function tick(now: number) {
    raf = 0
    const dt = last ? Math.min(50, now - last) : 16
    last = 0
    let busy = false
    const near = (v: number, to: number, pace: number) => {
      const next = v + (to - v) * toward(dt, pace)
      if (Math.abs(to - next) < 0.001) return to
      busy = true
      return next
    }
    spread = near(spread, goal, 45)
    turn = near(turn, turnGoal, 60)
    lift.forEach((v, i) => (lift[i] = near(v, i === raised ? 1 : 0, 35)))
    layout()
    if (busy) {
      last = now
      wake()
    }
  }
  const scroll = () => {
    const b = svg.getBoundingClientRect()
    if (b.bottom < 0 || b.top > innerHeight) return
    if (!calm.matches) goal = clamp((innerHeight * 1.02 - b.top) / (innerHeight * 0.78), 0, 1)
    wake()
  }
  addEventListener('scroll', scroll, { passive: true })
  svg.addEventListener('pointermove', (e) => {
    const b = svg.getBoundingClientRect()
    if (!calm.matches) turnGoal = ((e.clientX - b.left) / b.width) * 2 - 1
    wake()
  })
  const raise = (i: number) => {
    raised = i
    sheets.forEach((s, j) => s.classList.toggle('on', j === i))
    wake()
  }
  sheets.forEach((s, i) => s.addEventListener('pointerenter', () => raise(i)))
  svg.addEventListener('pointerleave', () => {
    raise(-1)
    turnGoal = 0
  })
  const picks = all('button', picker)
  picks.forEach((b, i) => {
    b.onclick = () => {
      ch = letters[i]
      picks.forEach((q, j) => q.setAttribute('aria-pressed', String(i === j)))
      build()
      layout()
    }
  })
  const fresh = () => {
    build()
    layout()
  }
  new ResizeObserver(() => {
    layout()
    scroll()
  }).observe(svg)
  onSettle(fresh)
  fresh()
  scroll()
}
export type { Design }
