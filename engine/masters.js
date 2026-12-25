/** Reads engine/masters.bin and blends its drawings at any point of the design space. */
import { gunzipSync, strFromU8 } from 'fflate'
import { openSkeletons } from './skeleton.js'

/** `skeletons` holds the other typefaces. Without them, only the base can be drawn. */
export function openMasters(packed, skeletons) {
  const raw = packed[0] === 0x1f && packed[1] === 0x8b ? gunzipSync(packed) : packed
  const size = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true)
  const head = JSON.parse(strFromU8(raw.subarray(4, 4 + size)))
  const body = raw.slice(4 + size)
  const data = new Int16Array(body.buffer, 0, body.byteLength >> 1)
  const ids = new Map(head.glyphs.map((n, i) => [n, i]))
  const blob = (tag) => {
    const [start, bytes] = head.blobs[tag]
    return body.slice(start * 2, start * 2 + bytes)
  }
  return {
    ...head,
    data,
    ids,
    blob,
    glyphCache: new Map(),
    skeletons: skeletons && openSkeletons(skeletons),
  }
}

function normal([, min, base, max, curve], value) {
  const v = Math.max(min, Math.min(max, value))
  const n = v < base ? (v - base) / (base - min) : v > base ? (v - base) / (max - base) : 0
  for (let i = 1; i < curve.length; i++) {
    const [x0, y0] = curve[i - 1],
      [x1, y1] = curve[i]
    if (n <= x1) return y0 + ((n - x0) / (x1 - x0)) * (y1 - y0)
  }
  return n
}
/** How strongly each variation region applies at a location. */
export function scalars(m, location) {
  const at = m.axes.map((a) => normal(a, location[a[0]] ?? a[2]))
  return m.regions.map((r) => {
    let s = 1
    for (const [axis, lo, peak, hi] of r) {
      const n = at[axis]
      if (n === peak) continue
      if (n <= lo || n >= hi) return 0
      s *= n < peak ? (n - lo) / (peak - lo) : (hi - n) / (hi - peak)
    }
    return s
  })
}
/** Static parts of a glyph record, decoded once. */
function record(m, id) {
  let r = m.glyphCache.get(id)
  if (r) return r
  const d = m.data
  let p = m.index[id]
  const kind = d[p++]
  r = { kind, advance: d[p++], count: 0, ends: [], on: [], parts: [], hooks: [] }
  if (kind === 1) {
    r.count = d[p++]
    const n = d[p++]
    for (let i = 0; i < n; i++) r.ends.push(d[p++])
    for (let i = 0; i < r.count; i++) r.on.push(d[p++])
  } else if (kind === 2) {
    r.count = d[p++]
    for (let i = 0; i < r.count; i++) {
      r.parts.push({ id: d[p], matrix: [d[p + 1], d[p + 2], d[p + 3], d[p + 4]].map((v) => v / 8192) })
      p += 5
    }
  }
  r.at = p
  p += r.count * 2
  const hooks = d[p++]
  r.hookAt = p
  for (let i = 0; i < hooks; i++, p += 4) r.hooks.push({ mark: d[p] === 1, cls: d[p + 1] })
  r.layers = d[p++]
  r.layerAt = p
  m.glyphCache.set(id, r)
  return r
}
export function instance(m, id, weights) {
  const r = record(m, id),
    d = m.data,
    n = r.count,
    total = n + r.hooks.length
  const xs = new Float64Array(total),
    ys = new Float64Array(total)
  for (let i = 0; i < n; i++) {
    xs[i] = d[r.at + i * 2]
    ys[i] = d[r.at + i * 2 + 1]
  }
  for (let i = 0; i < r.hooks.length; i++) {
    xs[n + i] = d[r.hookAt + i * 4 + 2]
    ys[n + i] = d[r.hookAt + i * 4 + 3]
  }
  let advance = r.advance
  for (let l = 0, p = r.layerAt; l < r.layers; l++, p += 2 + total * 2) {
    const s = weights[d[p]]
    if (!s) continue
    advance += s * d[p + 1]
    for (let i = 0, q = p + 2; i < total; i++, q += 2) {
      xs[i] += s * d[q]
      ys[i] += s * d[q + 1]
    }
  }
  plumb(r, xs, ys)
  return { ...r, xs, ys, advance }
}
/** Between the masters, bars and stems end up a hair off level. That shows as a step in large letters. */
function plumb({ on, ends }, xs, ys) {
  const rounder = (a, b) => (Math.abs(a - Math.round(a)) <= Math.abs(b - Math.round(b)) ? a : b)
  let start = 0
  for (const end of ends) {
    // Twice around, as two lines in a row share a point.
    const count = end - start + 1
    for (let turn = 0; turn < 2 * count; turn++) {
      const i = start + (turn % count),
        j = start + ((turn + 1) % count)
      if (!on[i] || !on[j]) continue
      const w = Math.abs(xs[i] - xs[j]),
        h = Math.abs(ys[i] - ys[j])
      if (w > 60 && h && h < 1.6) ys[i] = ys[j] = rounder(ys[i], ys[j])
      else if (h > 60 && w && w < 1.6) xs[i] = xs[j] = rounder(xs[i], xs[j])
    }
    start = end + 1
  }
}
/** Advance width alone, used to search for the closest drawn width. */
export function advanceOf(m, id, weights) {
  const r = record(m, id),
    d = m.data,
    step = 2 + (r.count + r.hooks.length) * 2
  let advance = r.advance
  for (let l = 0, p = r.layerAt; l < r.layers; l++, p += step) advance += weights[d[p]] * d[p + 1]
  return advance
}
export function kerningRows(m, weights) {
  const { at, regions, rows } = m.kern,
    step = regions.length + 1,
    s = regions.map((r) => weights[r]),
    out = new Float64Array(rows + 1)
  for (let i = 0, p = at; i < rows; i++, p += step) {
    let v = m.data[p]
    for (let k = 1; k < step; k++) if (s[k - 1]) v += s[k - 1] * m.data[p + k]
    out[i + 1] = v
  }
  return out
}
