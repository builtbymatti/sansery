/** A short session with an agent, step by step. Every answer is what these changes really do. */
import { linePath } from '../engine/text.js'
import { $, all, calm } from '../src/dom'
import { sketch } from '../src/live'
import { clamp, controls, initial, mix, parse, type Design } from '../src/types'
import { quick } from './state'

type Turn = { ask: string; did: string; tool: string; changes: Record<string, any> }
export const turns: Turn[] = [
  {
    ask: 'We fix bicycles. The shop is called Spoke. Make us a sans.',
    did: 'A sturdy start, a little narrow so it fits on a sign.',
    tool: 'design_typeface',
    changes: { weight: 640, width: 92, optical: 72, traps: 16, spacing: 6, features: ['ss05'] },
  },
  {
    ask: 'Could it feel more like machined parts?',
    did: 'Squared the curves and sliced every corner.',
    tool: 'design_typeface',
    changes: { squareness: 62, corner: 40, cornerShape: 0 },
  },
  {
    ask: 'People read the sign from across the street.',
    did: 'Taller small letters, wider openings, more air.',
    tool: 'design_typeface',
    changes: { xHeight: 48, aperture: 44, spacing: 24 },
  },
  {
    ask: 'Now give it one thing people remember.',
    did: 'Split the o, like a rim with its valve.',
    tool: 'design_typeface',
    changes: { glyphs: { o: { stencil: 52 } } },
  },
  {
    ask: 'That’s the one. Regular and bold, with italics.',
    did: 'Four styles for desktop and web, in one folder.',
    tool: 'export_typeface',
    changes: {},
  },
]
const files = [
  ['SpokeSans-Regular', 'ttf, woff2'],
  ['SpokeSans-Italic', 'ttf, woff2'],
  ['SpokeSans-Bold', 'ttf, woff2'],
  ['SpokeSans-BoldItalic', 'ttf, woff2'],
  ['font.css', ''],
  ['OFL.txt', ''],
]
export function startTalk(onLight: (outline: string | null, progress: number) => void) {
  let last = parse(initial)
  const designs: Design[] = turns.map(
    (t) => (last = parse({ ...last, ...t.changes, name: 'Spoke Sans' })),
  )
  $('#turns').innerHTML = turns
    .map((t) => `<li><blockquote>${t.ask}</blockquote><p>${t.did}</p></li>`)
    .join('')
  const items = all('#turns li'),
    svg = $<SVGSVGElement>('#bench'),
    readout = $('#readout')
  svg.innerHTML = '<g class="levels"></g><path class="was"/><path class="now"/><g class="crosses"></g>'
  const [levels, was, now] = [...svg.children]
  let progress = 0,
    active = -1,
    shown = designs[0],
    raf = 0
  /** One scale for all steps, so growth is visible as growth. */
  const scale = (w: number, h: number) => {
    const phone = innerWidth <= 900
    const k = Math.min((w * (phone ? 0.9 : 0.86)) / 2750, (h * 0.62) / 960)
    return { k, base: h * (phone ? 0.36 : 0.5) + 270 * k }
  }
  const draw = (d: Design) => {
    const w = svg.clientWidth,
      h = svg.clientHeight
    if (!w || !h) return
    const { k, base } = scale(w, h)
    const { width } = linePath(sketch as any, d, 'Spoke')
    const x = (w - width * k) / 2
    const outline = linePath(sketch as any, d, 'Spoke', x, base, k).d
    now.setAttribute('d', outline)
    onLight(outline, progress)
    const m = sketch.draw('x', d).metrics
    levels.innerHTML = [0, m.xh, m.cap, sketch.draw('p', d).metrics.desc]
      .map((y, i) => {
        const at = Math.round(base - y * k) + 0.5
        return `<path${i === 1 || i === 3 ? ' class="dash"' : ''} d="M0 ${at}H${w}"/>`
      })
      .join('')
  }
  /** The outline of the step before stays on the sheet as a revision. */
  const ghost = (d: Design | null) => {
    if (!d) return was.setAttribute('d', '')
    const w = svg.clientWidth,
      { k, base } = scale(w, svg.clientHeight)
    const { width } = linePath(sketch as any, d, 'Spoke')
    was.setAttribute('d', linePath(sketch as any, d, 'Spoke', (w - width * k) / 2, base, k).d)
  }
  const show = (i: number, jump = false) => {
    if (i === active) return
    active = i
    items.forEach((n, j) => n.classList.toggle('on', j === i))
    const before = i ? designs[i - 1] : parse(initial),
      to = designs[i]
    readout.innerHTML =
      i === turns.length - 1
        ? files
            .map(([a, b]) => `<p><span>${a.replace(/^SpokeSans-/, '<i>$&</i>')}</span><b>${b}</b></p>`)
            .join('')
        : Object.keys(turns[i].changes)
            .filter((k) => controls[k])
            .map((k) => `<p><span>${controls[k].label}</span><b>${before[k]} to ${to[k]}</b></p>`)
            .join('') || '<p><span>Letter o, stencil</span><b>0 to 52</b></p>'
    ghost(i && i < turns.length - 1 ? before : null)
    cancelAnimationFrame(raf)
    const from = shown
    if (jump || calm.matches) {
      shown = to
      return draw(to)
    }
    let begin = 0
    const step = (t: number) => {
      begin ||= t
      const p = Math.min(1, (t - begin) / 420),
        e = quick(p)
      shown = p < 1 ? ({ ...to, ...mix(from, to, e, false), glyphs: part(from, to, e) } as Design) : to
      draw(shown)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
  }
  /** Letter edits fade in as well. */
  const part = (a: Design, b: Design, t: number) => {
    const va = a.glyphs.o?.stencil ?? 0,
      vb = b.glyphs.o?.stencil ?? 0,
      v = va + (vb - va) * t
    return v ? { o: { stencil: v } } : {}
  }
  const follow = () => {
    const line = innerHeight * (innerWidth < 900 ? 0.74 : 0.5)
    let best = 0,
      near = Infinity
    items.forEach((n, i) => {
      const b = n.getBoundingClientRect(),
        d = Math.abs((b.top + b.bottom) / 2 - line)
      if (d < near) {
        near = d
        best = i
      }
    })
    show(best)
    const a = items[0].getBoundingClientRect(),
      z = items[items.length - 1].getBoundingClientRect()
    if (z.bottom < 0 || a.top > innerHeight) return
    progress = clamp((line - a.bottom) / (z.bottom - a.bottom), 0, 1)
    onLight(null, progress)
  }
  show(0, true)
  addEventListener('scroll', follow, { passive: true })
  follow()
  new ResizeObserver(() => {
    draw(shown)
    ghost(active && active < turns.length - 1 ? designs[active - 1] : null)
  }).observe(svg)
  items.forEach((n) =>
    n.addEventListener('click', () => {
      const b = n.getBoundingClientRect()
      scrollBy({
        top: (b.top + b.bottom) / 2 - innerHeight * (innerWidth < 900 ? 0.74 : 0.5),
        behavior: calm.matches ? 'auto' : 'smooth',
      })
    }),
  )
}
