/** All controls at once. Each cell draws the exact part of a letter that its control changes. */
import { $, all, calm } from '../src/dom'
import { paintCut } from '../src/cuts'
import { clamp, controls, keys, reshare, skeletons, type Design } from '../src/types'
import { doc, onSettle, set, settle, toward } from './state'

type Cell = {
  key: string
  node: HTMLElement
  art: Element
  range: HTMLInputElement
  value: HTMLElement
  now: number
  goal: number
  /** Start of an unattended sweep, or zero. */
  sweep: number
  held: boolean
  seen: boolean
}
/** A value of one control. The typefaces of the skeleton share a hundred percent, so more of one takes from the others. */
const change = (key: string, v: number) =>
  skeletons.includes(key) ? reshare(doc.design, { [key]: v }) : { [key]: v }
export function startWall(halt: () => void) {
  const wall = $('#wall')
  all('.cell', wall).forEach((n) => n.remove())
  const cells: Cell[] = keys.map((key) => {
    const c = controls[key],
      node = document.createElement('div')
    node.className = 'cell'
    node.innerHTML = `<svg viewBox="-28 -16.24 256 148.48" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g></g></svg><i aria-hidden="true"></i><p aria-hidden="true"><span>${c.label}</span><b></b></p><input type="range" min="${c.min}" max="${c.max}" aria-label="${c.label}. ${c.hint}" tabindex="-1"/>`
    wall.append(node)
    return {
      key,
      node,
      art: $('g', node),
      range: $<HTMLInputElement>('input', node),
      value: $('b', node),
      now: doc.design[key],
      goal: doc.design[key],
      sweep: 0,
      held: false,
      seen: false,
    }
  })
  cells[0].range.tabIndex = 0
  const paint = (c: Cell) => {
    const { min, max, unit } = controls[c.key],
      v = Math.round(c.now)
    paintCut(c.art, c.key, { ...doc.design, ...change(c.key, v) } as Design, null)
    c.value.textContent = v + unit
    c.node.style.setProperty('--at', String((v - min) / (max - min)))
  }
  let raf = 0,
    last = 0
  const wake = () => (raf ||= requestAnimationFrame(tick))
  function tick(now: number) {
    raf = 0
    const dt = last ? Math.min(50, now - last) : 16
    last = 0
    let busy = false
    for (const c of cells) {
      const { min, max } = controls[c.key],
        base = doc.design[c.key]
      if (c.sweep) {
        const t = Math.max(0, now - c.sweep) / 2400
        if (t >= 1 || c.held) {
          c.sweep = 0
          if (!c.held) c.goal = base
        } else {
          // Out to one side, across to the other and home.
          const s = Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI) ** 0.5
          c.goal = s > 0 ? base + (max - base) * s : base + (base - min) * s
        }
      }
      const step = c.goal - c.now
      if (Math.abs(step) < 0.4) {
        if (c.now !== c.goal) {
          c.now = c.goal
          paint(c)
        }
      } else {
        c.now += step * toward(dt, c.held ? 20 : 65)
        paint(c)
        busy = true
      }
      if (c.sweep) busy = true
    }
    if (busy) {
      last = now
      wake()
    }
  }
  const refresh = () => {
    for (const c of cells) {
      if (!c.held) c.now = c.goal = doc.design[c.key]
      c.range.value = String(doc.design[c.key])
      if (c.seen) paint(c)
    }
  }
  for (const [i, c] of cells.entries()) {
    const { min, max } = controls[c.key]
    const follow = (e: PointerEvent) => {
      const b = c.node.getBoundingClientRect()
      c.held = true
      c.goal = clamp(min + ((e.clientX - b.left - 12) / (b.width - 24)) * (max - min), min, max)
      c.node.classList.add('on')
      wake()
    }
    // A finger slides sideways to change a value. Up and down still scrolls the page.
    let finger: number | null = null
    c.node.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') finger = e.clientX
    })
    c.node.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || (finger !== null && Math.abs(e.clientX - finger) > 6)) follow(e)
    })
    c.node.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' || finger === null) return
      finger = null
      if (c.held) keep(Math.round(c.goal))
      else {
        // A tap shows what the control does.
        c.sweep = performance.now()
        wake()
      }
    })
    c.node.addEventListener('pointercancel', () => {
      finger = null
      drop()
    })
    const drop = () => {
      c.held = false
      c.goal = doc.design[c.key]
      c.range.value = String(c.goal)
      c.node.classList.remove('on')
      wake()
    }
    c.node.addEventListener('pointerleave', drop)
    c.range.addEventListener('blur', drop)
    c.range.addEventListener('focus', () => {
      cells.forEach((other) => (other.range.tabIndex = other === c ? 0 : -1))
    })
    c.range.addEventListener('input', () => {
      c.held = true
      c.goal = Number(c.range.value)
      c.node.classList.add('on')
      wake()
    })
    c.range.addEventListener('change', () => keep(Number(c.range.value)))
    function keep(value: number) {
      halt()
      c.goal = value
      set(change(c.key, value))
      settle()
      c.node.classList.add('kept')
      setTimeout(() => c.node.classList.remove('kept'), 500)
    }
    c.range.addEventListener('keydown', (e) => {
      const to = { ArrowDown: i + 1, ArrowUp: i - 1 }[e.key]
      if (to === undefined) return
      e.preventDefault()
      cells[clamp(to, 0, cells.length - 1)].range.focus()
    })
  }
  onSettle(refresh)
  refresh()
  let near = false
  const watch = new IntersectionObserver(
    (list) => {
      for (const e of list) {
        const c = cells.find((q) => q.node === e.target)
        if (!c) {
          near = e.isIntersecting
          continue
        }
        const fresh = e.isIntersecting && !c.seen
        c.seen = e.isIntersecting
        if (fresh) paint(c)
      }
    },
    { rootMargin: '30% 0px' },
  )
  watch.observe(wall)
  for (const c of cells) watch.observe(c.node)
  // Somewhere on the wall a control is always being tried out.
  if (!calm.matches)
    setInterval(() => {
      if (!near || document.hidden || all('.cell.on').length > 1) return
      const shown = cells.filter((c) => {
        const b = c.node.getBoundingClientRect()
        return !c.sweep && !c.held && b.top > 40 && b.bottom < innerHeight
      })
      const c = shown[Math.floor(Math.random() * shown.length)]
      if (c) c.sweep = performance.now()
      wake()
    }, 520)
}
