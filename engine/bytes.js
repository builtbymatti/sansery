/** Writes numbers the way font files want them: big ones first. */
import { strToU8 } from 'fflate'

/** Units of a font. Drawings count in thousandths of the font size. */
export const EM = 2000,
  SCALE = EM / 1000

/** A growing big-endian byte buffer. */
export class Bytes {
  constructor(size = 256) {
    this.data = new Uint8Array(size)
    this.view = new DataView(this.data.buffer)
    this.length = 0
  }
  room(n) {
    if (this.length + n <= this.data.length) return
    const next = new Uint8Array(Math.max(this.data.length * 2, this.length + n))
    next.set(this.data)
    this.data = next
    this.view = new DataView(next.buffer)
  }
  u8(...list) {
    this.room(list.length)
    for (const v of list) this.data[this.length++] = v
  }
  u16(...list) {
    this.room(list.length * 2)
    for (const v of list) {
      this.view.setUint16(this.length, v)
      this.length += 2
    }
  }
  i16(...list) {
    this.room(list.length * 2)
    for (const v of list) {
      this.view.setInt16(this.length, v)
      this.length += 2
    }
  }
  u32(...list) {
    this.room(list.length * 4)
    for (const v of list) {
      this.view.setUint32(this.length, v)
      this.length += 4
    }
  }
  bytes(list) {
    this.room(list.length)
    this.data.set(list, this.length)
    this.length += list.length
  }
  pad(to) {
    while (this.length % to) this.u8(0)
  }
  done() {
    return this.data.subarray(0, this.length)
  }
}

function sum(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    whole = bytes.byteLength & ~3
  let s = 0
  for (let i = 0; i < whole; i += 4) s = (s + v.getUint32(i)) >>> 0
  let tail = 0
  for (let i = 0; i < 4; i++) tail = tail * 256 + (whole + i < bytes.length ? bytes[whole + i] : 0)
  return (s + tail) >>> 0
}
/** All tables of a font as one file. */
export function pack(tables) {
  const tags = Object.keys(tables).sort(),
    n = tags.length,
    power = Math.floor(Math.log2(n))
  const total = tags.reduce((len, t) => len + ((tables[t].length + 3) & ~3), 12 + 16 * n)
  const out = new Uint8Array(total),
    v = new DataView(out.buffer)
  v.setUint32(0, 0x10000)
  ;[n, 16 << power, power, n * 16 - (16 << power)].forEach((x, i) => v.setUint16(4 + i * 2, x))
  let pos = 12 + 16 * n,
    head = 0
  tags.forEach((tag, i) => {
    const table = tables[tag],
      at = 12 + i * 16
    out.set(table, pos)
    out.set(strToU8(tag), at)
    v.setUint32(at + 4, sum(table))
    v.setUint32(at + 8, pos)
    v.setUint32(at + 12, table.length)
    if (tag === 'head') head = pos
    pos += (table.length + 3) & ~3
  })
  v.setUint32(head + 8, (0xb1b0afba - sum(out)) >>> 0)
  return out
}
