/**
 * Writes a design as a variable font: one file with every weight from 200 to 900.
 *
 * The design is drawn at a few weights, and `follow` finds out how the points travel between them. The
 * file holds the letters at one weight together with these moves. Everything else that depends on the
 * weight goes the same way: the width of a letter, the places of accents, kerning and heights.
 */
import { strToU8 } from 'fflate'
import { Bytes, SCALE, pack } from './bytes.js'
import { Changes, ONE } from './changes.js'
import { slug, weights } from './design.js'
import { follow, pace } from './follow.js'
import { box, nameTable, tablesOf, toPoints, widthOf } from './font.js'
import { movesTable } from './moves.js'
import { positions } from './positions.js'

const LOW = 200,
  HIGH = 900
/** The weight that the file shows by itself. */
const HOME = 400
/** The weights of the source bend here. A font that passes through them is right in between as well. */
const STOPS = [200, 300, 500, 700, 900]
/** Kerning changes in steps of this size, in units of the font. Finer ones only make the file bigger. */
const UNSEEN = 3
/** Where a weight sits on the axis of the file. */
const place = (w) => Math.round(((w - HOME) / (w < HOME ? HOME - LOW : HIGH - HOME)) * ONE)

/**
 * All places where a glyph is drawn anew, home first, with the weight that it shows there. Both ends of
 * the axis are always among them.
 *
 * Where one chain ends and the next one starts, a letter switches from one step of the axis to the next.
 * Apps round an axis in different ways, and between the two steps both drawings would show. So this
 * never happens at a weight that somebody uses, but at a half one like 703.5.
 */
function stationsOf(chains) {
  const list = chains.flatMap(({ after, weights }, chain) => {
    const own = weights.map((w, k) => ({ w, chain, k, at: place(w) }))
    if (after === undefined) return own
    const last = chains.findIndex((c) => c.weights.includes(after)),
      gap = place(Math.floor((after + weights[0]) / 2) + 0.5)
    own[0].at = gap + Math.sign(weights[0] - after)
    return [{ w: after, chain: last, k: chains[last].weights.indexOf(after), at: gap }, ...own]
  })
  list.sort((a, b) => a.at - b.at)
  if (list[0].at > -ONE) list.unshift({ ...list[0], at: -ONE })
  if (list.at(-1).at < ONE) list.push({ ...list.at(-1), at: ONE })
  return [list.find((s) => !s.at), ...list.filter((s) => s.at)]
}

/** One glyph through all weights. `cut` returns the drawing board for a weight. */
function travel(name, cut, ids) {
  const draw = (w) => cut(w).studio.draw(name, cut(w).d),
    width = (w) => widthOf(name, draw(w), cut(w).d),
    { parts } = draw(HOME)
  const same = (w) => {
    const other = draw(w).parts
    return (
      other?.length === parts.length &&
      other.every(
        (p, i) =>
          p.name === parts[i].name && p.matrix.every((v, k) => Math.abs(v - parts[i].matrix[k]) < 1e-4),
      )
    )
  }
  if (parts && STOPS.every(same)) {
    const read = (w) => [draw(w).advance, ...draw(w).parts.flatMap((p) => [p.x, p.y])],
      stations = stationsOf(pace(read, HOME, STOPS))
    if (stations.every(({ w }) => same(w)))
      return {
        places: stations.map((s) => s.at),
        widths: stations.map((s) => width(s.w)),
        parts: parts.map(({ name, matrix }, i) => {
          const spots = stations.map(({ w }) => {
            const { x, y } = draw(w).parts[i]
            return [Math.round(x * SCALE), Math.round(y * SCALE)]
          })
          return { id: ids.get(name), matrix, x: spots[0][0], y: spots[0][1], spots }
        }),
      }
  }
  // Letters that are put together in some weights only are drawn in all of them.
  const flat = (w) => ({
      contours: cut(w).studio.flatten(name, cut(w).d),
      advance: draw(w).advance,
    }),
    chains = follow(flat, HOME, STOPS),
    stations = stationsOf(chains)
  return {
    places: stations.map((s) => s.at),
    widths: stations.map((s) => width(s.w)),
    contours: chains
      .flatMap(({ tracks }, chain) =>
        tracks.map((rings) => {
          // While another chain is on, all points of this one rest in one spot and show nothing.
          const [{ x0, y0 }] = rings[0],
            rest = rings[0].map(() => ({ x0, y0, x1: x0, y1: y0, x2: x0, y2: y0, q: false }))
          return toPoints(...stations.map((s) => (s.chain === chain ? rings[s.k] : rest)))
        }),
      )
      .filter(Boolean),
  }
}

/** How the widths change, so apps can set a line without looking at the outlines. */
function widthsTable(glyphs) {
  const changes = new Changes(),
    rows = glyphs.map(({ places, widths }) => changes.add(widths, places)),
    b = new Bytes(4096)
  b.u16(1, 0)
  b.u32(20, 0, 0, 0)
  b.bytes(changes.write())
  b.pad(4)
  b.view.setUint32(8, b.length)
  // Four bytes for every glyph, the group in the high two.
  b.u8(0, 0x3f)
  b.u16(rows.length)
  b.u32(...rows)
  return b.done()
}
/** Heights and lines that change with the weight. Null if none of them does. */
function measuresTable(cuts) {
  const all = cuts.map(({ studio, d }) => {
      const { xh, cap, hair } = studio.draw('x', d).metrics
      return { cpht: cap, stro: xh / 2 + hair / 2, strs: hair, unds: hair, xhgt: xh }
    }),
    changes = new Changes(cuts.map((c) => c.at)),
    rows = Object.keys(all[0])
      .map((tag) => [tag, all.map((m) => m[tag] * SCALE)])
      .filter(([, list]) => list.some((v) => Math.round(v) !== Math.round(list[0])))
      .map(([tag, list]) => [tag, changes.add(list)])
  if (!rows.length) return null
  const b = new Bytes(256)
  b.u16(1, 0, 0, 8, rows.length, 12 + rows.length * 8)
  for (const [tag, row] of rows) {
    b.bytes(strToU8(tag))
    b.u16(Math.floor(row / 0x10000), row % 0x10000)
  }
  b.bytes(changes.write())
  return b.done()
}
/** The classes of all glyphs, as in the source, with the store that kerning and accents point into. */
function classesTable(old, changes) {
  const v = new DataView(old.buffer, old.byteOffset, old.byteLength),
    b = new Bytes(old.length + 4096),
    head = v.getUint16(2) >= 2 ? 14 : 12,
    more = 18 - head
  b.u16(1, 3)
  for (let i = 4; i < 14; i += 2) {
    const at = i < head ? v.getUint16(i) : 0
    b.u16(at && at + more)
  }
  b.u32(0)
  b.bytes(old.subarray(head))
  if (changes.groups.length) {
    b.pad(4)
    b.view.setUint32(14, b.length)
    b.bytes(changes.write())
  }
  return b.done()
}

/** Weights by name, as menus list them, and what these names are in the file. */
function namesOf(d, italic) {
  const names = {},
    prefix = slug(d),
    style = (label) => (!italic ? label : label === 'Regular' ? 'Italic' : label + ' Italic')
  let next = 256
  const id = (text) => {
    names[next] = text
    return next++
  }
  const axis = id('Weight'),
    slope = italic === null ? 0 : id('Italic'),
    list = Object.entries(weights).map(([w, label]) => {
      const file = style(label).replace(/ /g, '')
      return {
        w: +w,
        label,
        plain: id(label),
        name: id(style(label)),
        // Names for printers end after 63 letters.
        script: id(prefix.slice(0, 62 - file.length) + '-' + file),
      }
    })
  names[25] = prefix + (italic ? 'Italic' : '')
  return { names, axis, slope, list }
}
const fixed = (v) => (v * 0x10000) >>> 0
function axisTable({ axis, list }) {
  const b = new Bytes(256)
  b.u16(1, 0, 16, 2, 1, 20, list.length, 10)
  b.bytes(strToU8('wght'))
  b.u32(fixed(LOW), fixed(HOME), fixed(HIGH))
  b.u16(0, axis)
  for (const { w, name, script } of list) {
    b.u16(name, 0)
    b.u32(fixed(w))
    b.u16(script)
  }
  return b.done()
}
/** How a family is sorted: by weight and, if it has an italic, by slope. */
function styleTable({ axis, slope, list }, italic) {
  const b = new Bytes(512),
    axes = [['wght', axis], ...(slope ? [['ital', slope]] : [])],
    values = list.map(({ w, plain }) =>
      // Bold is what an app picks for bold text in the regular weight. Its own name says nothing.
      w === HOME ? [3, 0, 2, plain, fixed(w), fixed(700)] : [1, 0, 0, plain, fixed(w)],
    )
  if (slope) values.push(italic ? [1, 1, 0, slope, fixed(1)] : [3, 1, 2, 2, 0, fixed(1)])
  const at = 20 + axes.length * 8
  b.u16(1, 1, 8, axes.length)
  b.u32(20)
  b.u16(values.length)
  b.u32(at)
  b.u16(2)
  axes.forEach(([tag, name], i) => {
    b.bytes(strToU8(tag))
    b.u16(name, i)
  })
  let next = values.length * 2
  for (const v of values) {
    b.u16(next)
    next += 8 + (v.length - 4) * 4
  }
  for (const [format, index, flags, name, ...numbers] of values) {
    b.u16(format, index, flags, name)
    b.u32(...numbers)
  }
  return b.done()
}

/** The lowest and highest ink in any weight, so no app cuts off what only a heavy weight has. */
function reachOf(glyphs, m) {
  const boxes = new Map()
  const heights = (id) => {
    if (boxes.has(id)) return boxes.get(id)
    const { places, contours, parts } = glyphs[id],
      out = [0, 0]
    boxes.set(id, out)
    const add = (low, high) => {
      out[0] = Math.min(out[0], low)
      out[1] = Math.max(out[1], high)
    }
    if (contours?.length)
      places.forEach((_, k) => {
        const [, low, , high] = box(contours, 1 + k * 2)
        add(low, high)
      })
    for (const { id, matrix, spots } of parts ?? []) {
      const [low, high] = heights(id).map((v) => v * matrix[3])
      for (const [, y] of spots) add(Math.min(low, high) + y, Math.max(low, high) + y)
    }
    return out
  }
  const all = m.glyphs.map((_, id) => heights(id))
  return [Math.min(...all.map((h) => h[0])), Math.max(...all.map((h) => h[1]))]
}

/**
 * The font file for all weights of a design. `italic` says whether it is the italic of a family. Without
 * a value, the family has only one slope.
 */
export function writeVariable(studio, d, { italic = null } = {}) {
  const { m } = studio,
    boards = new Map(),
    cut = (w) => {
      if (!boards.has(w)) boards.set(w, { studio: studio.desk(), d: { ...d, weight: w }, at: place(w) })
      return boards.get(w)
    },
    cuts = [HOME, ...STOPS].map(cut),
    glyphs = m.glyphs.map((name) => travel(name, cut, m.ids)),
    shapes = glyphs.map(({ widths, contours, parts }) => ({ advance: widths[0], contours, parts })),
    home = cuts[0].d,
    family = { ...d, name: d.name + ' Variable' },
    names = namesOf(family, italic)
  for (const c of cuts) c.glyphs = m.glyphs.map((name) => c.studio.draw(name, c.d))
  const changes = new Changes(
      cuts.map((c) => c.at),
      UNSEEN,
    ),
    style = italic ? 'Italic' : 'Regular',
    tables = tablesOf(cuts[0].studio, home, shapes, { style, reach: reachOf(glyphs, m) }),
    gpos = positions(cuts, { changes }),
    measures = measuresTable(cuts)
  if (gpos) tables.GPOS = gpos
  if (measures) tables.MVAR = measures
  tables.GDEF = classesTable(tables.GDEF, changes)
  tables.fvar = axisTable(names)
  tables.gvar = movesTable(glyphs, STOPS.map(place))
  tables.HVAR = widthsTable(glyphs)
  tables.STAT = styleTable(names, italic)
  tables.name = nameTable(family, style, names.names)
  return pack(tables)
}
