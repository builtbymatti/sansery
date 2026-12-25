/**
 * How numbers in a variable font change with the weight. The font shows one weight by itself, its home.
 * For some others it knows how far everything has moved from there, and in between it draws a line.
 */
import { Bytes } from './bytes.js'

/** Places on the axis run from −1 to 1 and home is 0. The file counts in steps of 1/16384. */
export const ONE = 16384

/** Every place rules around itself and fades out towards its neighbors. The outermost ones keep going. */
export function tents(places) {
  const sorted = [...places].sort((a, b) => a - b)
  return places.map((p) => {
    const i = sorted.indexOf(p)
    return [sorted[i - 1] ?? p, p, sorted[i + 1] ?? p]
  })
}

/** The store for single numbers. The kerning, the widths and the heights of a font point into it. */
export class Changes {
  /** `places` are the ones that most numbers use, home first. Changes are rounded to steps of `step`. */
  constructor(places = [], step = 1) {
    this.places = places
    this.step = step
    this.groups = []
    this.open = new Map()
  }
  /**
   * Takes what a number is at every place, home first, and returns where its changes are kept: the group
   * in the high half, the row in the low one.
   */
  add(values, places = this.places) {
    const home = Math.round(values[0]),
      moves = values.slice(1).map((v) => Math.round((Math.round(v) - home) / this.step) * this.step),
      // Big moves take two bytes. Those columns come first.
      wide = moves.map((v) => v < -128 || v > 127),
      key = places.join() + '/' + wide.map(Number).join('')
    let group = this.open.get(key)
    if (!group || group.rows.length === 0xffff) {
      const order = [...moves.keys()].sort((a, b) => wide[b] - wide[a] || a - b)
      group = { at: this.groups.length, places, order, wide: wide.filter(Boolean).length, rows: [] }
      group.seen = new Map()
      this.groups.push(group)
      this.open.set(key, group)
    }
    const row = moves.join()
    if (!group.seen.has(row)) group.seen.set(row, group.rows.push(moves) - 1)
    return group.at * 0x10000 + group.seen.get(row)
  }
  /** The same, or −1 if the number stays as it is. */
  find(values) {
    const home = Math.round(values[0])
    return values.every((v) => Math.abs(Math.round(v) - home) < this.step / 2) ? -1 : this.add(values)
  }
  write() {
    const { groups } = this,
      regions = new Map(),
      used = groups.map(({ places, order }) => {
        const all = tents(places).slice(1)
        return order.map((i) => {
          const key = all[i].join()
          if (!regions.has(key)) regions.set(key, [regions.size, all[i]])
          return regions.get(key)[0]
        })
      }),
      b = new Bytes(4096)
    b.u16(1)
    b.u32(8 + groups.length * 4)
    b.u16(groups.length)
    const offsets = b.length
    for (const _ of groups) b.u32(0)
    b.u16(1, regions.size)
    for (const [, region] of regions.values()) b.i16(...region)
    groups.forEach(({ rows, order, wide }, i) => {
      b.view.setUint32(offsets + i * 4, b.length)
      b.u16(rows.length, wide, order.length, ...used[i])
      for (const row of rows) order.forEach((c, k) => (k < wide ? b.i16(row[c]) : b.u8(row[c] & 255)))
    })
    return b.done()
  }
}
