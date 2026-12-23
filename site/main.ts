import { $, all, calm } from '../src/dom'
import { LiveFont, load } from '../src/live'
import { exportFiles } from '../src/export'
import { linePath } from '../engine/text.js'
import { bounds } from '../engine/geometry.js'
import { studio } from '../src/live'
import { normalizeName, toLine, type Design } from '../src/types'
import { Light } from './light'
import { Stage } from './stage'
import { startWall } from './wall'
import { startTalk } from './talk'
import { startSheets } from './sheets'
import { agentPrompt, clients } from './prompt'
import { logos } from './logos'
import { cutMark, flip, Roll, spin, startIcons } from './roll'
import { doc, familyName, onPaint, onSettle, quick, start, toward } from './state'

const root = document.documentElement
const say = (text: string) => {
  $('#said').textContent = ''
  requestAnimationFrame(() => ($('#said').textContent = text))
}

/* The parts that work without the drawing engine. */
const rolls = new Map<Element, Roll>()
const roll = (node: HTMLElement) => {
  const one = rolls.get(node) ?? new Roll(node)
  rolls.set(node, one)
  return one
}
/** Labels and icons answer the pointer. The large copy buttons also turn once when they come into view. */
function startLabels() {
  all('.bar nav a, .source span, .end nav a, .plain span, .take span, .clients button span').forEach(
    roll,
  )
  startIcons()
  cutMark(true)
  const watch = new IntersectionObserver(
    (list) => {
      for (const { target, isIntersecting } of list) {
        if (!isIntersecting) continue
        watch.unobserve(target)
        setTimeout(() => {
          rolls.get($('span', target))!.turn()
          spin(target)
        }, 260)
      }
    },
    { threshold: 0.9 },
  )
  for (const b of all('.copy.big')) watch.observe(b)
}
let client = clients[0]
const copyIcon = `<svg viewBox="0 0 20 20" aria-hidden="true"><path class="back" fill="none" stroke="currentColor" stroke-width="1.3" d="M12.4 4.9V3.6H3.6V12.4H4.9"/><path class="front" fill="currentColor" d="M7 7H13.8L16.4 9.6V16.4H7Z"/><path class="tick" fill="none" stroke="currentColor" stroke-width="1.8" d="M4 10.4L8 14.4L16 5.6"/></svg>`
function startCopying() {
  for (const b of all<HTMLButtonElement>('[data-copy]')) {
    b.insertAdjacentHTML('beforeend', copyIcon)
    const label = roll($('span', b)),
      rest = label.text
    let timer = 0
    b.onclick = async () => {
      const text = b.dataset.copy === 'prompt' ? agentPrompt() : client.command
      const ok = await put(text)
      const big = b.classList.contains('big')
      label.set(ok ? (big ? 'Copied. Now paste it' : 'Copied') : 'Copy it by hand')
      b.classList.toggle('done', ok)
      say(ok ? 'Copied' : 'Copying was blocked. The text is selected, so you can copy it by hand.')
      if (!ok) select($('#' + (b.dataset.copy === 'prompt' ? 'prompt' : 'command')))
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        label.set(rest)
        b.classList.remove('done')
      }, 3200)
    }
  }
}
async function put(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.style.cssText = 'position:fixed;top:0;opacity:0'
    document.body.append(box)
    box.select()
    const ok = document.execCommand('copy')
    box.remove()
    return ok
  }
}
function select(node: HTMLElement) {
  const reader = node.closest('details')
  if (reader) reader.open = true
  ;(reader ?? node).scrollIntoView({ block: reader ? 'start' : 'center' })
  getSelection()?.selectAllChildren(node)
}
function startClients() {
  const row = $('#clients')
  row.innerHTML = clients
    .map(
      (c) =>
        `<button type="button" data-id="${c.id}" aria-label="${c.name}" aria-pressed="false"><svg class="slot" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><g data-fly="up">${logos[c.id]}</g></svg><span>${c.name}</span></button>`,
    )
    .join('')
    .concat('<i></i><b></b>')
    .concat([1, 3, 5].map((c) => `<span class="post" style="--c:${c}"></span>`).join(''))
  const over = (i: number) => row.style.setProperty('--over', String(i))
  const pick = (id: string) => {
    client = clients.find((c) => c.id === id)!
    row.style.setProperty('--i', String(clients.indexOf(client)))
    over(clients.indexOf(client))
    for (const b of all('button', row)) b.setAttribute('aria-pressed', String(b.dataset.id === id))
    $('#client-title').textContent = client.name
    $('#client-note').textContent = client.note ?? ''
    flip($('#command'), client.command)
  }
  all('button', row).forEach((b, i) => {
    b.onclick = () => pick(b.dataset.id!)
    // A mouse chooses on the way down, so the answer is there before the finger is up.
    b.onpointerdown = (e) => {
      if (e.pointerType === 'mouse' && !e.button) pick(b.dataset.id!)
    }
    b.onpointerenter = (e) => {
      if (e.pointerType === 'mouse') over(i)
    }
    b.onfocus = () => over(i)
  })
  const back = () => over(clients.indexOf(client))
  row.onpointerleave = back
  row.addEventListener('focusout', back)
  pick('claude')
}
/** The changes are one long line. It may wrap between two of them, never inside one. */
function showPrompt() {
  const [text, json] = agentPrompt().split(/(?=\{"changes")/)
  const pairs = json.split(/(?<=[,{])(?=")/).map(whole)
  $('#prompt').replaceChildren(...withCommand(text), ...pairs)
}
function whole(text: string) {
  const span = document.createElement('span')
  span.textContent = text
  return span
}
/** The part you would type stays on one line. */
function withCommand(text: string) {
  return text.split(/((?:-- )?npx -y sansery-mcp)/).map((part, i) => (i % 2 ? whole(part) : part))
}

/* Lines light up near the pointer, and the crosses move to the nearest corner. */
function startLines() {
  let raf = 0,
    x = -999,
    y = -999
  const crosses = all('.rule b')
  const near = new Set<HTMLElement>()
  const light = (n: HTMLElement) => {
    n.style.setProperty('--px', x + 'px')
    n.style.setProperty('--py', y + 'px')
  }
  const watch = new IntersectionObserver((list) => {
    for (const { target, isIntersecting } of list) {
      const n = target as HTMLElement
      if (isIntersecting) {
        near.add(n)
        light(n)
      } else near.delete(n)
    }
  })
  for (const n of all('.rails i, .rule, .line, .post, .grid')) watch.observe(n)
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return
      x = e.clientX
      y = e.clientY
      raf ||= requestAnimationFrame(() => {
        raf = 0
        near.forEach(light)
        const f = $('.rails').getBoundingClientRect()
        const n = innerWidth > 900 ? 3 : 1
        const at = Math.max(0, Math.min(n, Math.round(((x - f.left) / f.width) * n)))
        for (const b of crosses) b.style.setProperty('--snap', String(at))
      })
    },
    { passive: true },
  )
}

const lights: { light: Light; host: HTMLElement; seen: boolean }[] = []
let lampX = 0.24,
  lampGoal = 0.24
function paintTheme() {
  const css = getComputedStyle(root)
  const rgb = (name: string) => css.getPropertyValue(name).trim().split(' ').map(Number)
  for (const { light } of lights) {
    light.paper = rgb('--paper-rgb')
    light.glow = rgb('--glow-rgb')
    light.bright = root.dataset.theme === 'light'
  }
  $('meta[name="theme-color"]').setAttribute('content', `rgb(${rgb('--paper-rgb').join(' ')})`)
  dirty = true
}
let dirty = true
function startTheme() {
  $('#swap').onclick = () => {
    const light = root.dataset.theme !== 'light'
    root.dataset.theme = light ? 'light' : 'dark'
    try {
      localStorage.setItem('sansery.theme', root.dataset.theme)
    } catch {}
    paintTheme()
  }
}
/** Menu links travel quickly over any distance. Scrolling by hand takes over at once. */
function startJumps() {
  let raf = 0
  const stop = () => cancelAnimationFrame(raf)
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown'])
    addEventListener(type, stop, { passive: true })
  for (const a of all<HTMLAnchorElement>('.bar a[href^="#"]'))
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || calm.matches) return
      e.preventDefault()
      stop()
      const target = $(a.hash)
      history.pushState(null, '', a.hash)
      const from = scrollY
      let begin = 0
      const step = (now: number) => {
        begin ||= now
        const t = Math.min(1, (now - begin) / 420)
        // The page can still grow on the way, so the end is measured every time.
        const to =
          a.hash === '#top' ? 0 : target.getBoundingClientRect().top + scrollY - $('#bar').offsetHeight
        scrollTo(0, from + (to - from) * quick(t))
        if (t < 1) raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    })
}
function startBar() {
  const solid = () => $('#bar').classList.toggle('solid', scrollY > 6)
  addEventListener('scroll', solid, { passive: true })
  solid()
  // The button in the bar is for the stretches where none of the large ones can be seen.
  const seen = new Set<Element>()
  const watch = new IntersectionObserver(
    (list) => {
      for (const { target, isIntersecting } of list) seen[isIntersecting ? 'add' : 'delete'](target)
      $('#bar').classList.toggle('past', !seen.size)
    },
    { rootMargin: '-68px 0px 0px' },
  )
  for (const b of all('.copy.big')) watch.observe(b)
}
/** The editor opens with the letters from this page. */
function startEditorLinks() {
  const address = () => './editor/' + (doc.own ? '#' + toLine(doc.design) : '')
  for (const a of all<HTMLAnchorElement>('[data-editor]'))
    for (const type of ['pointerdown', 'focus', 'click'])
      a.addEventListener(type, () => (a.href = address()))
  const open = () => {
    const box = $('#window')
    if ($('iframe', box)) return $<HTMLIFrameElement>('iframe', box).focus()
    const frame = document.createElement('iframe')
    frame.title = 'Sansery editor'
    frame.src = address()
    frame.onload = () => {
      box.classList.add('awake')
      frame.focus()
    }
    box.append(frame)
    const label = roll($('#wake-text span'))
    label.set('Starting')
    frame.addEventListener('load', () => label.set('It’s running. Go ahead'))
  }
  $('#wake').onclick = open
  $('#wake-text').onclick = open
}

/** Everything set in the live font, except the drawn letters. */
const headlines = () =>
  all('h2, .picks')
    .map((n) => n.textContent)
    .join('') + $<HTMLInputElement>('#name').value
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')
async function begin() {
  startClients()
  startCopying()
  startLabels()
  startLines()
  startTheme()
  startBar()
  startJumps()
  startEditorLinks()
  showPrompt()
  await load()
  // The page arrives with still drawings. From here on they are drawn to size.
  for (const s of all('svg[data-still]')) {
    s.removeAttribute('viewBox')
    s.removeAttribute('data-still')
  }
  // Wide letters are set a little smaller, so the headlines keep to two lines.
  const long = (d: Design) => linePath(studio as any, d, 'Then tell it what you’re after.').width
  const most = long(start) * 1.06
  const live = new LiveFont(
    '--live',
    undefined,
    () => root,
    (d) => root.style.setProperty('--fit', String(Math.min(1, most / long(d)))),
  )
  const stage = new Stage()
  const wordmark = $<SVGSVGElement>('#wordmark'),
    specimen = $<SVGSVGElement>('#specimen')

  /* Two lamps: one above the headline, one below the end of the page. */
  const lamp = add($<HTMLCanvasElement>('#lamp'), $('#top')),
    dawn = add($<HTMLCanvasElement>('#dawn'), $('#end'))
  dawn.light.up = true
  // The headline has to win against its own light.
  lamp.light.strength = 0.84
  function add(canvas: HTMLCanvasElement, host: HTMLElement) {
    const one = { light: new Light(canvas), host, seen: true, canvas }
    lights.push(one)
    new IntersectionObserver(([e]) => {
      one.seen = e.isIntersecting
      dirty = true
      if (host.id === 'top') stage.visible = e.isIntersecting
    }).observe(canvas)
    new ResizeObserver(() => {
      one.light.size(canvas.clientWidth, canvas.clientHeight)
      cut()
    }).observe(canvas)
    return one
  }
  function cut() {
    const box = $('#stage')
    lamp?.light.cut(stage.outline, box.offsetLeft, box.offsetTop)
    if (dawn && mark) {
      const a = wordmark.getBoundingClientRect(),
        b = $('#dawn').getBoundingClientRect()
      dawn.light.cut(mark, a.left - b.left, a.top - b.top)
    }
    dirty = true
  }
  let mark = ''
  let day = 0
  /** A line of letters as wide as the page, sitting on the lower edge. */
  function drawMark(d: Design) {
    const w = wordmark.clientWidth
    if (!w) return
    const line = linePath(studio as any, d, 'Sansery')
    const box = extent(d, 'Sansery')
    const k = w / (box[2] - box[0])
    const h = (box[3] - box[1]) * k
    wordmark.style.height = h + 'px'
    mark = linePath(studio as any, d, 'Sansery', -box[0] * k, box[3] * k, k).d
    wordmark.innerHTML = `<path d="${mark}"/>`
    void line
  }
  function extent(d: Design, text: string) {
    const out = [Infinity, Infinity, -Infinity, -Infinity]
    for (const g of (linePath as any)(studio, d, text).glyphs) {
      const c = (studio as any).flatten(g.name, d)
      if (!c.length) continue
      const b = bounds(c) as number[]
      out[0] = Math.min(out[0], b[0] + g.x)
      out[1] = Math.min(out[1], b[1])
      out[2] = Math.max(out[2], b[2] + g.x)
      out[3] = Math.max(out[3], b[3])
    }
    return out
  }
  const rows = ['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ', 'abcdefghijklmno', 'pqrstuvwxyz&?!', '0123456789@%']
  function drawSpecimen(d: Design) {
    const w = specimen.clientWidth
    if (!w) return
    let y = 0,
      art = ''
    const gap = Math.max(22, w * 0.036)
    for (const text of rows) {
      const b = extent(d, text),
        k = w / (b[2] - b[0])
      art += linePath(studio as any, d, text, -b[0] * k, y + b[3] * k, k).d
      y += (b[3] - b[1]) * k + gap
    }
    y -= gap
    specimen.setAttribute('height', String(Math.ceil(y)))
    specimen.innerHTML = `<path d="${art}"/>`
  }
  let named = false
  const name = $<HTMLInputElement>('#name')
  const redraw = () => {
    drawMark(doc.design)
    drawSpecimen(doc.design)
    cut()
  }
  stage.onDraw = () => {
    lamp.light.cut(stage.outline, $('#stage').offsetLeft, $('#stage').offsetTop)
    dirty = true
  }
  onPaint(() => (dirty = true))
  onSettle((d) => {
    if (!named && doc.design.name !== familyName())
      doc.design = { ...doc.design, name: (name.value = familyName()) }
    if (d !== start || live.family) live.cover(d, headlines(), ascii)
    redraw()
    showPrompt()
  })
  name.oninput = () => {
    named = true
    try {
      doc.design = { ...doc.design, name: normalizeName(name.value) }
      name.setCustomValidity('')
      showPrompt()
    } catch (e) {
      name.setCustomValidity((e as Error).message)
    }
  }
  const take = $<HTMLButtonElement>('#take'),
    label = roll($('span', take))
  take.onclick = async () => {
    if (!name.reportValidity()) return
    take.disabled = true
    label.set('Drawing 797 glyphs')
    try {
      await exportFiles({ ...doc.design, name: normalizeName(name.value) }, 'kit')
      label.set('Saved to your downloads')
      say('The font is in your downloads')
    } catch (e) {
      label.set('That failed. Try again')
      say((e as Error).message)
    }
    take.disabled = false
    setTimeout(() => label.set('Download the font'), 3600)
  }
  new ResizeObserver(redraw).observe($('.mark'))
  redraw()
  paintTheme()
  /* A third lamp crosses the example like a day passing. */
  const bench = $('.bench'),
    noon = add($<HTMLCanvasElement>('#noon'), bench)
  paintTheme()
  startTalk((outline, progress) => {
    if (outline !== null) noon.light.cut(outline, bench.getBoundingClientRect().left, 0)
    day = progress
    dirty = true
  })
  startSheets()
  startWall(() => stage.halt())

  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') lampGoal = e.clientX / innerWidth
    },
    { passive: true },
  )
  const born = performance.now()
  let odd = false
  let last = born
  const frame = (now: number) => {
    requestAnimationFrame(frame)
    const dt = Math.min(50, now - last)
    last = now
    const moving = Math.abs(lampGoal - lampX) > 0.0008
    lampX += (lampGoal - lampX) * toward(dt, 110)
    odd = !odd
    // Haze drifts slowly, so half the frames are enough when nothing else moves.
    if (!dirty && !moving && (calm.matches || odd)) return
    dirty = false
    const time = calm.matches ? 8 : now / 1000
    const on = calm.matches ? 1 : Math.min(1, (now - born) / 800)
    for (const { light, host, seen } of lights) {
      if (!seen) continue
      const w = host.clientWidth,
        h = host.clientHeight
      light.power = 1 - (1 - on) ** 3
      if (host === bench) light.aim(innerWidth * (0.36 + day * 0.44), -h * 0.24)
      else if (light.up) light.aim(w * (0.86 - lampX * 0.72), h * 1.42)
      else light.aim(w * (lampX * 1.16 - 0.08), -h * 0.3 + Math.sin(time * 0.23) * 14)
      light.draw(time)
    }
  }
  requestAnimationFrame(frame)
}
begin().catch((e) => {
  console.error(e)
  root.classList.add('still')
})
