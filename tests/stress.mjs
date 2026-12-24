// Random designs against every drawn glyph. node tests/stress.mjs [designs] [seed]
// Splits itself over worker threads. Reports folds, lost shapes and spikes.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import { openMasters } from '../engine/masters.js'
import { Studio } from '../engine/outline.js'
import { controls, initial } from '../engine/design.js'
import { area, bounds, intersect, at } from '../engine/geometry.js'

export function faults(g, calm) {
  const out = []
  const all = g.contours
  if (!all.length) return ['empty']
  for (const c of all)
    for (const s of c) if (!Number.isFinite(s.x0 + s.y0 + s.x1 + s.y1 + s.x2 + s.y2)) return ['nan']
  const segs = all.flatMap((c, k) => c.map((s, i) => ({ s, k, i, n: c.length })))
  let folds = 0
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const a = segs[i],
        b = segs[j]
      const next = a.k === b.k && (b.i - a.i === 1 || (a.i === 0 && b.i === a.n - 1))
      for (const [t] of intersect(a.s, b.s)) {
        const [x, y] = at(a.s, t)
        const touching = [a.s, b.s].some(
          (q) => Math.hypot(q.x0 - x, q.y0 - y) < 0.6 || Math.hypot(q.x2 - x, q.y2 - y) < 0.6,
        )
        if (!(next && touching) && !touching) folds++
      }
    }
  if (folds) out.push('fold')
  const ink = -all.reduce((n, c) => n + area(c), 0)
  if (ink < calm.ink * 0.3) out.push('lost')
  if (ink > calm.ink * 2.6) out.push('flood')
  const b = bounds(all)
  if (b[3] > 1160 || b[1] < -520 || b[2] - b[0] > calm.w * 1.7 + 330) out.push('spike')
  return out
}
if (isMainThread) {
  const total = +(process.argv[2] ?? 600),
    seed = +(process.argv[3] ?? 1),
    threads = 4
  const start = performance.now()
  const tally = {}
  let drawn = 0,
    ms = 0
  await Promise.all(
    Array.from(
      { length: threads },
      (_, i) =>
        new Promise((resolve, reject) => {
          const w = new Worker(new URL(import.meta.url), {
            workerData: { count: Math.ceil(total / threads), seed: seed * 1000 + i },
          })
          w.on('message', (r) => {
            drawn += r.drawn
            ms += r.ms
            for (const f of r.found) (tally[f.fault] ??= []).push(f)
          })
          w.on('error', reject)
          w.on('exit', resolve)
        }),
    ),
  )
  console.log(
    drawn,
    'outlines,',
    (ms / drawn).toFixed(3),
    'ms each,',
    ((performance.now() - start) / 1000).toFixed(1),
    's',
  )
  for (const [fault, list] of Object.entries(tally)) {
    const by = {}
    for (const f of list) by[f.name] = (by[f.name] ?? 0) + 1
    console.log(
      fault,
      list.length,
      Object.entries(by)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 14)
        .map((e) => e.join(' '))
        .join(', '),
    )
    for (const f of list.slice(0, 2)) console.log('   ', f.name, JSON.stringify(f.patch))
  }
  const share = Object.values(tally).flat().length / drawn
  console.log('faulty share', (share * 100).toFixed(3) + '%')
  process.exitCode = share > 0.002 ? 1 : 0
} else {
  let state = workerData.seed * 7919 + 17
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647
  const studio = new Studio(
    openMasters(new Uint8Array(readFileSync(new URL('../engine/masters.bin', import.meta.url)))),
  )
  const names = studio.m.glyphs.filter((n) => {
    const g = studio.draw(n, initial)
    return !g.parts && g.contours.length && n !== '.notdef'
  })
  // The same weight and proportions without any reshaping, as a reference.
  const plain = new Studio(studio.m)
  const reference = (n, d) => {
    const keep = Object.fromEntries(
      ['weight', 'width', 'optical', 'mono', 'dots', 'grade', 'spacing'].map((k) => [k, d[k]]),
    )
    const g = plain.draw(n, { ...initial, traps: 0, ...keep }),
      b = bounds(g.contours)
    return { ink: -g.contours.reduce((s, c) => s + area(c), 0), w: b[2] - b[0] }
  }
  const found = []
  let drawn = 0,
    ms = 0
  for (let i = 0; i < workerData.count; i++) {
    const patch = {}
    for (const [k, c] of Object.entries(controls))
      if (['weight', 'width', 'optical'].includes(k) || random() < 0.3) {
        const extreme = random() < 0.25
        patch[k] = extreme
          ? random() < 0.5
            ? c.min
            : c.max
          : Math.round(c.min + (c.max - c.min) * random())
      }
    const d = { ...initial, traps: 0, ...patch }
    const t = performance.now()
    const glyphs = names.map((n) => {
      try {
        return studio.draw(n, d)
      } catch (e) {
        return { error: e, name: n }
      }
    })
    ms += performance.now() - t
    drawn += names.length
    for (const g of glyphs) {
      if (g.error) found.push({ fault: 'crash ' + g.error.message, name: g.name, patch })
      else
        for (const fault of faults(g, reference(g.name, d))) found.push({ fault, name: g.name, patch })
    }
  }
  parentPort.postMessage({ found, drawn, ms })
}
