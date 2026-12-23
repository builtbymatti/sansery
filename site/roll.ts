/** Text that turns over letter by letter, like the wheels of a counter, and icons that go round. */
import { all, calm, escape } from '../src/dom'

const curve = 'cubic-bezier(0.2, 0.9, 0.25, 1)'
const sans = Promise.all(['16px Sans', '600 16px Sans'].map((f) => document.fonts.load(f)))

/** Letters on their own would lose their kerning, so each one keeps the width it has inside the word. */
function widths(text: string, weight: string) {
  const probe = document.createElement('span')
  probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${weight} 100px Sans`
  probe.textContent = text
  document.body.append(probe)
  const range = document.createRange()
  const left = Array.from(text, (_, i) => {
    range.setStart(probe.firstChild!, i)
    range.setEnd(probe.firstChild!, i + 1)
    return range.getBoundingClientRect().left
  })
  const end = probe.getBoundingClientRect().right
  probe.remove()
  return left.map((x, i) => ((left[i + 1] ?? end) - x) / 100)
}

/** A label. It turns once under the pointer, and it turns into the next text when that changes. */
class Roll {
  private reel?: HTMLElement
  private running: Animation[] = []
  text: string
  constructor(private node: HTMLElement) {
    this.text = node.textContent!.trim().replace(/\s+/g, ' ')
    // Without motion it stays the plain text it was.
    sans.then(() => calm.matches || this.build())
  }
  private build() {
    this.reel = document.createElement('span')
    this.reel.className = 'reel'
    this.node.replaceChildren(this.reel)
    this.fill(this.text, this.text)
  }
  /** Two rows: what stands there, and what comes from below. The second one is only painted. */
  private fill(now: string, next: string) {
    const weight = getComputedStyle(this.node).fontWeight
    const row = (text: string, real: boolean) => {
      const wide = widths(text, weight)
      const letters = Array.from(text, (c, i) => {
        const at = `style="--n:${i};width:${wide[i].toFixed(4)}em"`
        return real ? `<i ${at}>${escape(c)}</i>` : `<i ${at} data-c="${escape(c)}"></i>`
      })
      return `<span${real ? '' : ' aria-hidden="true"'}>${letters.join('')}</span>`
    }
    this.reel!.innerHTML = row(now, true) + row(next, false)
    // Screen readers get the word instead of its letters.
    this.node.closest('a, button, summary')?.setAttribute('aria-label', next)
  }
  private stop() {
    for (const a of this.running) a.cancel()
    this.running = []
  }
  set(text: string) {
    if (text === this.text) return
    const before = this.text
    this.text = text
    if (!this.reel) return void (this.node.textContent = text)
    this.stop()
    if (calm.matches) return this.fill(text, text)
    const from = this.reel.offsetWidth
    this.fill(text, text)
    const to = this.reel.offsetWidth
    this.fill(before, text)
    // What stands next to the label moves along instead of jumping.
    this.turn(
      () => this.fill(text, text),
      this.reel.animate([{ width: from + 'px' }, { width: to + 'px' }], {
        duration: 200,
        easing: curve,
        fill: 'both',
      }),
    )
  }
  /** One turn without anybody pointing at it. */
  turn(done = () => {}, ...more: Animation[]) {
    if (calm.matches || !this.reel || this.running.length) return
    const go = (row: Element, from: string, to: string) =>
      Array.from(row.children, (n, i) =>
        n.animate([{ transform: `translateY(${from})` }, { transform: `translateY(${to})` }], {
          duration: 240,
          easing: curve,
          fill: 'both',
          delay: i * 9,
        }),
      )
    const [one, two] = this.reel.children
    this.running = [...go(one, '0', '-100%'), ...go(two, '100%', '0'), ...more]
    Promise.all(this.running.map((a) => a.finished)).then(
      () => {
        this.stop()
        done()
      },
      () => {},
    )
  }
}

export const rolls = new Map<Element, Roll>()
export const roll = (node: HTMLElement) => {
  const one = rolls.get(node) ?? new Roll(node)
  rolls.set(node, one)
  return one
}

/** A line of code. Only the letters that change turn over, and the line never breaks inside a word. */
export function flip(node: HTMLElement, text: string) {
  if (node.dataset.line === text) return
  node.dataset.line = text
  const before = node.textContent!
  const parts = text.match(/npx -y sansery-mcp|\S+|\s+/g)!
  const plain = () =>
    (node.innerHTML = parts.map((p) => (p.trim() ? `<span>${escape(p)}</span>` : p)).join(''))
  for (const a of node.getAnimations({ subtree: true })) a.cancel()
  plain()
  if (calm.matches || !before || before === text) return
  let at = 0
  node.innerHTML = parts
    .map((part) => {
      const letters = Array.from(part, (c) => {
        const old = before[at++] ?? ' '
        return old === c ? escape(c) : `<i><b data-c="${escape(old)}">${escape(c)}</b></i>`
      })
      return part.trim() ? `<span>${letters.join('')}</span>` : part
    })
    .join('')
  const runs = all('b', node).map((b, i) =>
    b.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], {
      duration: 220,
      easing: curve,
      fill: 'backwards',
      delay: Math.min(i * 6, 180),
    }),
  )
  Promise.all(runs.map((a) => a.finished)).then(plain, () => {})
}

const ways: Record<string, [string, string]> = {
  right: ['100%, 0', '-100%, 0'],
  corner: ['100%, -100%', '-100%, 100%'],
  down: ['0, 100%', '0, -100%'],
  up: ['0, -100%', '0, 100%'],
}
/** An icon leaves on one side of its square and comes back on the other. */
function fly(g: SVGGElement) {
  const [out, back] = ways[g.dataset.fly!].map((v) => `translate(${v})`)
  g.animate(
    [
      { transform: 'none', easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
      { transform: out, offset: 0.36, easing: 'step-end' },
      { transform: back, offset: 0.36, easing: curve },
      { transform: 'none' },
    ],
    340,
  )
}
/** The front sheet goes back to the one behind it and is dealt again. */
const deal = (sheet: Element) =>
  sheet.animate(
    [
      { transform: 'none', easing: 'ease-in' },
      { transform: 'translate(-3.4px, -3.4px)', offset: 0.32, easing: curve },
      { transform: 'none' },
    ],
    340,
  )
/** The two cuts of the mark close and are made again. */
export function cutMark(first = false) {
  if (calm.matches) return
  all<SVGPathElement>('.brand .plug').forEach((plug, i) => {
    const open = `translate(${plug.dataset.out})`
    plug.animate(
      [
        ...(first ? [] : [{ transform: open, easing: 'ease-in' }]),
        { transform: 'none', offset: first ? 0 : 0.3, easing: curve },
        { transform: open },
      ],
      { duration: first ? 380 : 480, delay: i * 80, fill: 'backwards' },
    )
  })
}
/** Everything in a control that can go round, once. An icon in motion finishes before it starts again. */
export function spin(control: Element) {
  if (calm.matches) return
  const idle = (n: Element) => !n.getAnimations().some((a) => !(a instanceof CSSTransition))
  all<SVGGElement>('[data-fly]', control).filter(idle).forEach(fly)
  all('.front', control).filter(idle).forEach(deal)
}
export function startIcons() {
  for (const n of all('a, button'))
    if (n.querySelector('[data-fly], .front'))
      n.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') spin(n)
      })
  all('.brand').forEach((n) =>
    n.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && !n.querySelector('.plug')!.getAnimations().length) cutMark()
    }),
  )
}
