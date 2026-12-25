// Random designs against every drawn glyph. node tests/stress.mjs [designs] [seed]
// Splits itself over worker threads. Reports folds, lost shapes, spikes and letters
// that closed up or fell apart.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import { openMasters } from '../engine/masters.js'
import { Studio } from '../engine/outline.js'
import { controls, initial, skeletons } from '../engine/design.js'
import { calmDesign, faults, weightOf } from '../engine/check.js'
import { bounds, tidy, unite } from '../engine/geometry.js'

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
    for (const f of process.env.ALL ? list : list.slice(0, 2))
      console.log('   ', f.name, JSON.stringify(f.patch))
  }
  const closed = (tally.closed?.length ?? 0) / drawn,
    share = Object.values(tally).flat().length / drawn - closed
  console.log('faulty share', (share * 100).toFixed(3) + '%, closed', (closed * 100).toFixed(3) + '%')
  // Clamped together, extreme settings may close a letter now and then. A broken outline is worse.
  process.exitCode = share > 0.0005 || closed > 0.003 ? 1 : 0
} else {
  let state = workerData.seed * 7919 + 17
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647
  const read = (name) => new Uint8Array(readFileSync(new URL('../engine/' + name, import.meta.url)))
  const studio = new Studio(openMasters(read('masters.bin'), read('skeletons.bin')))
  const names = studio.m.glyphs.filter((n) => {
    const g = studio.draw(n, initial)
    return !g.parts && g.contours.length && n !== '.notdef'
  })
  const plain = new Studio(studio.m)
  /** One drawing, also for letters that a mixture puts together from parts. Those may overlap. */
  const whole = (one, n, d) => {
    const g = one.draw(n, d)
    if (!g.parts) return g
    const parts = one.flatten(n, d)
    return { ...g, contours: tidy(unite(parts) ?? parts) }
  }
  const reference = (n, d) => {
    const { contours } = whole(plain, n, calmDesign(d)),
      b = bounds(contours)
    return { ink: weightOf(contours), w: b[2] - b[0] }
  }
  const found = []
  let drawn = 0,
    ms = 0
  for (let i = 0; i < workerData.count; i++) {
    const patch = {}
    // The base alone, one other typeface, or a mixture of two or three.
    for (let n = Math.floor(random() * 4); n > 0; n--)
      patch[skeletons[Math.floor(random() * skeletons.length)]] = Math.ceil(random() * 100)
    for (const [k, c] of Object.entries(controls))
      if (!skeletons.includes(k) && (['weight', 'width', 'optical'].includes(k) || random() < 0.3)) {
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
        return whole(studio, n, d)
      } catch (e) {
        return { error: e, name: n }
      }
    })
    ms += performance.now() - t
    drawn += names.length
    for (const g of glyphs) {
      if (g.error) found.push({ fault: 'crash ' + g.error.message, name: g.name, patch })
      else
        for (const fault of [
          ...faults(g.contours, reference(g.name, d), d.serif),
          ...(g.intact === false ? ['closed'] : []),
        ])
          found.push({ fault, name: g.name, patch })
    }
  }
  parentPort.postMessage({ found, drawn, ms })
}
