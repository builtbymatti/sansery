/**
 * A typeface as a poster, for showing it around. The engine draws every letter as an outline, so the
 * editor and an agent make the same picture and no font has to be installed.
 */
import { charmap } from './characters.js'
import { initial, parseDesign } from './design.js'
import { bounds } from './geometry.js'
import { linePath, setLine } from './text.js'

export const layouts = {
  word: 'The word across a black and a white half',
  letter: 'One letter as large as possible, with the word and the alphabet',
  compare: 'The word before and after the changes',
}
export const shapes = { wide: [1600, 900], square: [1200, 1200] }
/** Sizes in pixels that stay sharp where people post pictures. */
export const widths = { wide: 2400, square: 2160 }
/** The logo as scripts/brand.mjs draws it, and the typeface of the name next to it. */
export const mark = 'M0 0H48V7L12 15V22.5L48 14.5V48H0V41L36 33V25.5L0 33.5Z'
export const nameFace = {
  weight: 580,
  width: 97,
  optical: 20,
  traps: 10,
  aperture: 34,
  terminal: 50,
  stemCut: 9,
  xHeight: 4,
  spacing: -2,
  features: ['ss03', 'ss05'],
}
const ink = '#0d0d0c',
  paper = '#f4f5f1'
const capitals = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  small = 'abcdefghijklmnopqrstuvwxyz',
  figures = '0123456789'
/** Letters that say the most about a sans serif, the most telling first. */
const telling = 'agRekGStyrQ&'
const sum = (list) => list.reduce((a, b) => a + b, 0)

/** What this typeface can draw of a text. */
export function drawable(studio, design, text) {
  const map = charmap(studio.m, design.features)
  return Array.from(text.normalize('NFC'))
    .filter((ch) => map.has(ch.codePointAt(0)))
    .join('')
    .trim()
    .replace(/\s+/g, ' ')
}
/** The letters of a text this typeface has no drawing for. */
export function missing(studio, design, text) {
  const map = charmap(studio.m, design.features)
  return Array.from(new Set(text.normalize('NFC'))).filter(
    (ch) => ch.trim() && !map.has(ch.codePointAt(0)),
  )
}
/** The same as a sentence, or nothing if it has them all. */
export function lacking(studio, design, text) {
  const list = missing(studio, design, text)
  if (list.length)
    return `There is no ${list.slice(0, 8).join(' ')} in this typeface. It has Latin letters with accents, numbers, punctuation and arrows.`
}
/**
 * Returns an SVG with nothing but shapes in it. `before` is the other design for `compare`, `width`
 * the size in pixels.
 */
export function picture(studio, design, options = {}) {
  const {
    text = design.name,
    layout = 'word',
    shape = 'wide',
    light = false,
    before = initial,
  } = options
  if (!Object.hasOwn(layouts, layout))
    throw Error('Layouts are ' + Object.keys(layouts).join(', ') + '.')
  if (!Object.hasOwn(shapes, shape)) throw Error('Shapes are ' + Object.keys(shapes).join(', ') + '.')
  const words = drawable(studio, design, text) || design.name
  /** Next to one large letter, the same letter again says nothing. Its other case does. */
  const pair = () => {
    const both = words.toUpperCase() + words.toLowerCase()
    return [...words].length > 1 || [...both].length !== 2 || both[0] === both[1] ? words : both
  }
  const { width = widths[shape] } = options
  const [W, H] = shapes[shape],
    margin = 56,
    wide = W - 2 * margin,
    square = W === H
  const brand = parseDesign({ ...initial, ...nameFace, name: 'Sansery' })
  const [front, back] = light ? [ink, paper] : [paper, ink]

  /** The box around the drawn part of a line, in font units: left, bottom, right, top. */
  const known = new Map()
  function extent(d, line) {
    let box = known.get(d)?.[line]
    if (box) return box
    box = [Infinity, Infinity, -Infinity, -Infinity]
    for (const g of setLine(studio, d, line).glyphs) {
      const c = studio.flatten(g.name, d)
      if (!c.length) continue
      const b = bounds(c)
      box = [
        Math.min(box[0], b[0] + g.x),
        Math.min(box[1], b[1]),
        Math.max(box[2], b[2] + g.x),
        Math.max(box[3], b[3]),
      ]
    }
    if (!known.has(d)) known.set(d, Object.create(null))
    return (known.get(d)[line] = box)
  }
  /** Margins are measured to the ink, so large and small letters share one edge. */
  const put = (d, line, x, y, k) =>
    `<path d="${linePath(studio, d, line, x - extent(d, line)[0] * k, y, k).d}"/>`
  const length = (d, line) => extent(d, line)[2] - extent(d, line)[0]
  const metrics = (d) => studio.draw('H', d).metrics
  /** Small print. `size` is the height of its capitals, `side` 1 ends at x instead of starting there. */
  function label(d, line, x, y, size, side = 0, most = wide) {
    const k = Math.min(size / metrics(d).cap, most / length(d, line))
    return put(d, line, x - length(d, line) * k * side, y, k)
  }
  const address = 'sansery.com'
  function signature(x, y, size, side = 0) {
    const block = size * 1.62,
      gap = size * 0.62
    const k = size / metrics(brand).cap,
      left = x - side * (block + gap + length(brand, address) * k)
    return (
      `<path transform="translate(${left} ${y - (size + block) / 2}) scale(${block / 48})" d="${mark}"/>` +
      put(brand, address, left + block + gap, y, k)
    )
  }

  /** Breaks a text into n lines, with the longest one as short as possible. */
  function broken(d, line, n) {
    const list = line.split(' '),
      done = new Map()
    const best = (from, n) => {
      if (n === 1) return [length(d, list.slice(from).join(' ')), [list.length]]
      const key = from + ' ' + n
      if (done.has(key)) return done.get(key)
      let out = [Infinity, []]
      for (let to = from + 1; to <= list.length - n + 1; to++) {
        const [rest, ends] = best(to, n - 1)
        const longest = Math.max(rest, length(d, list.slice(from, to).join(' ')))
        if (longest < out[0]) out = [longest, [to, ...ends]]
      }
      done.set(key, out)
      return out
    }
    let from = 0
    return best(0, n)[1].map((to) => list.slice(from, (from = to)).join(' '))
  }
  /** A text as large as it gets in a box, on as many lines as that takes. */
  function filled(d, line, w, h, most = 6, least = 1) {
    let out = null
    for (let n = least; n <= Math.min(most, line.split(' ').length); n++) {
      const lines = broken(d, line, n),
        boxes = lines.map((l) => extent(d, l))
      const pitch = Math.max(0, ...boxes.slice(1).map((b, i) => b[3] - boxes[i][1] + 50))
      const tall = boxes[0][3] - boxes[n - 1][1] + pitch * (n - 1),
        long = Math.max(...boxes.map((b) => b[2] - b[0]))
      const k = Math.min(w / long, h / tall)
      if (!out || k > out.k * 1.02) out = { lines, pitch, tall, long, k, top: boxes[0][3] }
    }
    return out
  }
  const stack = (d, { lines, pitch }, x, y, k) =>
    lines.map((line, i) => put(d, line, x, y + i * pitch * k, k)).join('')

  /** Two halves that trade their colors. Whatever crosses the cut turns over with them. */
  const halves = (cut, across, first, second) => {
    // They reach past the edges, or a thin line of the ground shows there at some sizes.
    const [a, b] = across
      ? [`M-9-9H${W + 9}V${cut}H-9Z`, `M-9 ${cut}H${W + 9}V${H + 9}H-9Z`]
      : [`M-9-9H${cut}V${H + 9}H-9Z`, `M${cut}-9H${W + 9}V${H + 9}H${cut}Z`]
    return `<clipPath id="half-1"><path d="${a}"/></clipPath><clipPath id="half-2"><path d="${b}"/></clipPath><path d="${a}"/><g clip-path="url(#half-1)" fill="${back}">${first}</g><g clip-path="url(#half-2)">${second}</g>`
  }
  /** A height between baseline and top where no bar or foot runs along, so the cut stays clean. */
  function calm(d, line, top) {
    const flat = setLine(studio, d, line).glyphs.flatMap((g) =>
      studio
        .flatten(g.name, d)
        .flat()
        .map((s) => [(s.y0 + s.y2) / 2, Math.abs(s.x2 - s.x0)]),
    )
    let best = [Infinity, top / 2]
    for (let share = 0.22; share < 0.8; share += 0.02) {
      const y = top * share
      const near = sum(flat.map(([at, w]) => w * Math.max(0, 1 - Math.abs(at - y) / 60)))
      const cost = near + Math.abs(share - 0.5) * 400
      if (cost < best[0]) best = [cost, y]
    }
    return best[1]
  }

  function word() {
    const size = 34,
      room = margin + size + 44
    const fit = filled(design, words, wide, H - 2 * room),
      { lines, pitch, k } = fit
    const { xh, cap } = metrics(design),
      body = words === words.toUpperCase() ? cap : xh
    // One line is cut through its letters, more of them are cut in between. Letters too small for a
    // cut stay above it.
    const n = lines.length,
      over = Math.max(1, n >> 1)
    const deep =
      n > 1
        ? (over - 1) * pitch + (pitch - cap) / 2
        : body * k > 90
          ? -calm(design, words, body)
          : fit.tall - fit.top + 34 / k
    const base = (H - fit.tall * k) / 2 + fit.top * k,
      cut = base + deep * k
    const art = stack(design, fit, n === 1 ? (W - fit.long * k) / 2 : margin, base, k)
    const own = Math.min(length(design, design.name) * (size / cap), wide * 0.6)
    // A long name takes the place of the capitals.
    const left = wide - own - 70
    const sides = [
      art +
        label(design, design.name, margin, margin + size, size, 0, wide * 0.6) +
        (left > 360
          ? label(design, capitals, W - margin, margin + size, size, 1, Math.min(left, 760))
          : ''),
      art +
        signature(margin, H - margin, 27) +
        label(design, small, W - margin, H - margin, size, 1, wide - 380),
    ]
    return halves(cut, true, ...sides)
  }
  /** Rows of characters, each as wide as the column. As many as fit, so they get as large as possible. */
  function rows(line, w, h, gap) {
    const { glyphs, width } = setLine(studio, design, line)
    let best = []
    for (let n = 1; n < 12; n++) {
      const parts = Array(n).fill('')
      for (const g of glyphs)
        parts[Math.min(n - 1, Math.floor(((g.x + g.advance / 2) / width) * n))] += g.ch
      if (parts.includes('')) break
      const list = parts.map((part) => {
        const [x0, y0, x1, y1] = extent(design, part),
          k = w / (x1 - x0)
        return { line: part, k, top: y1 * k, tall: (y1 - y0) * k }
      })
      if (sum(list.map((r) => r.tall)) + (n - 1) * gap > h) break
      best = list
    }
    return best
  }
  /** Sets rows one below the other. What is left of the height goes in between, up to a limit. */
  function column(list, x, y, h, most = Infinity) {
    const gap = Math.min(most, (h - sum(list.map((r) => r.tall))) / Math.max(1, list.length - 1))
    return list
      .map((r) => {
        const out = put(design, r.line, x, y + r.top, r.k)
        y += r.tall + gap
        return out
      })
      .join('')
  }
  function letter() {
    const foot = 27,
      ground = H - margin
    const one = [...telling].find((ch) => words.includes(ch)) ?? [...words][0]
    const [x0, y0, x1, y1] = extent(design, one)
    const [w, h] = square ? [wide * 0.56, H * 0.5] : [W * 0.48, H - 2 * margin]
    const k = Math.min(w / (x1 - x0), h / (y1 - y0))
    const art = put(design, one, margin, ground + y0 * k, k)
    const beside = margin + (x1 - x0) * k + (square ? 56 : 76),
      rest = W - margin - beside
    // The word on top, then every letter once. A square has the figures next to the large letter.
    // Next to the address there is room for a short name. A long one gets a line of its own.
    const near = length(brand, design.name) * (foot / metrics(brand).cap) < rest - 300
    const [x, long, high] = square
      ? [margin, wide, ground - (y1 - y0) * k - 44 - margin]
      : [beside, rest, ground - margin - (near ? 74 : 120)]
    const fit = filled(design, pair(), long, high * (square ? 0.5 : 0.52), 3)
    const head = fit.lines.map((line) => {
      const [, low, , top] = extent(design, line)
      return { line, k: fit.k, top: top * fit.k, tall: (top - low) * fit.k }
    })
    const gap = 30,
      free = high - sum(head.map((r) => r.tall)) - head.length * gap
    const set = square ? capitals + small : capitals + small + figures
    const print =
      art +
      column([...head, ...rows(set, long, free, gap)], x, margin, high) +
      signature(beside, ground, foot)
    if (!square)
      return (
        print +
        (near
          ? label(brand, design.name, W - margin, ground, foot, 1)
          : label(brand, design.name, beside, ground - 56, foot, 0, rest))
      )
    const top = ground - (y1 - y0) * k,
      name = ground - 74
    return (
      print +
      label(design, design.name, beside, name, 34, 0, rest) +
      column(
        rows(figures + '&?!@', rest, name - 34 - 50 - top, 24),
        beside,
        top,
        name - 34 - 50 - top,
        40,
      )
    )
  }
  function compare() {
    const size = 27,
      room = margin + size + 50,
      sides = [before, design]
    const both = drawable(studio, before, words) || words
    /** Both designs at one size, or the difference would be a trick. */
    const measure = (w, h) => {
      const now = filled(design, both, w, h, 3),
        n = now.lines.length
      const was = filled(before, both, w, h, n, n)
      return { fits: [was, now], k: Math.min(was.k, now.k) }
    }
    const over = measure(wide, H / 2 - room - margin),
      next = measure(W / 2 - 2 * margin, H - 2 * room)
    const across = square || over.k >= next.k,
      { fits, k } = across ? over : next
    const half = sides.map((d, i) => {
      const x = margin + (across ? 0 : (i * W) / 2),
        y = across ? (i * H) / 2 : 0
      const tall = fits[i].tall * k,
        deep = across ? H / 2 : H
      const base = across ? y + deep - margin - tall : (H - tall) / 2
      const most = (across ? wide : W / 2 - 2 * margin) - 146 - (across ? 260 : 0)
      return (
        stack(d, fits[i], x, base + fits[i].top * k, k) +
        label(brand, ['Before', 'After'][i], x, y + margin + size, size) +
        label(brand, d.name, x + 146, y + margin + size, size, 0, most)
      )
    })
    half[1] += across
      ? signature(W - margin, H / 2 + margin + size, size, 1)
      : signature(W - margin, H - margin, size, 1)
    return halves(across ? H / 2 : W / 2, across, ...half)
  }
  const art = { word, letter, compare }[layout]()
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${(width * H) / W}" viewBox="0 0 ${W} ${H}"><path fill="${back}" d="M0 0H${W}V${H}H0Z"/><g fill="${front}">${art}</g></svg>`
}
