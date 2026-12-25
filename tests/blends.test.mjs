// Between two typefaces and between two weights: what is level stays level, what is straight stays
// straight, and nothing changes in leaps.
import test from 'node:test'
import assert from 'node:assert/strict'
import { designs, opening, skeletons } from '../engine/design.js'
import { area, at, bounds, heading, length } from '../engine/geometry.js'
import { box, flat, ink, moved, pieces, plain, studio } from './measure.mjs'

const faces = Object.fromEntries(skeletons.map((name) => [name, { [name]: 100 }])),
  mixed = Object.fromEntries(
    designs.map(({ label, values }) => [
      label,
      Object.fromEntries(skeletons.map((name) => [name, values[name] ?? 0])),
    ]),
  ),
  all = ['base', ...skeletons],
  pairs = all.flatMap((a, i) => all.slice(i + 1).map((b) => [a, b])),
  half = ([a, b]) => ({ ...(a !== 'base' && { [a]: 50 }), [b]: 50 })
const about = (...parts) => parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ')

test('half and half, straight letters keep level tips and straight diagonals', () => {
  for (const pair of pairs)
    for (const cut of [
      { weight: 200, width: 125 },
      { weight: 600, width: 100 },
      { weight: 900, width: 75 },
    ])
      for (const name of [...'AMNVWXYZvwxyz']) {
        const contours = flat(name, { ...half(pair), ...cut }),
          [, low, , high] = bounds(contours),
          here = about(name, pair.join(' and '), cut)
        assert.equal(pieces(name, { ...half(pair), ...cut }), name === 'A' ? '1 1' : '1 0', here)
        const edge = (y) => Math.min(Math.abs(y - low), Math.abs(y - high)) < 12
        for (const c of contours)
          c.forEach((s, i) => {
            if (s.q) return
            const [wide, tall] = [Math.abs(s.x2 - s.x0), Math.abs(s.y2 - s.y0)]
            // The edge that ends a stroke at the top or at the bottom.
            if (edge(s.y0) && edge(s.y2) && wide > 4 && wide > tall)
              assert(tall < 6, `${here}: a tip slopes by ${tall.toFixed(1)}`)
            // Two long edges in a row meet in a real corner, or they are one.
            const next = c[(i + 1) % c.length]
            if (next.q || length(s) < 60 || length(next) < 60) return
            const [a, b] = heading(s, 1),
              [x, y] = heading(next, 0),
              turn = Math.abs(Math.atan2(a * y - b * x, a * x + b * y)) * (180 / Math.PI)
            assert(turn < 2.5 || turn > 12, `${here}: a diagonal bends by ${turn.toFixed(1)} degrees`)
          })
      }
})
test('half and half, every letter has the strokes of one of its typefaces', () => {
  const letters = [...'abdegkmqrsuBDGKPQRS', 'a.ss05', 'g.ss06', 'eth', 'germandbls', 'five', 'eight'],
    signs = 'ampersand asterisk numbersign section percent at Euro dollar sterling yen cent question',
    names = [...letters, ...signs.split(' '), 'braceleft']
  const known = new Map(),
    alone = (name, face) => {
      const key = name + face
      return (
        known.get(key) ?? known.set(key, pieces(name, { [face]: 100, weight: 450, width: 100 })).get(key)
      )
    }
  for (const [i, pair] of pairs.entries())
    for (const name of names) {
      const cut = [
        { weight: 200, width: 75 },
        { weight: 900, width: 75 },
        { weight: 900, width: 125 },
      ][i % 3]
      // Edges that move by 2 units open no thin joint and close no slit.
      for (const by of [-2, 2]) {
        const now = moved(name, { ...half(pair), ...cut }, by)
        assert(
          pair.some((face) => alone(name, face) === now),
          about(name, pair.join(' and '), cut, by, now),
        )
      }
    }
})

const DEG = 180 / Math.PI
/** How far a direction turns into another one, in radians. */
const turn = ([a, b], [x, y]) => Math.atan2(a * y - b * x, a * x + b * y)
/** Places where an outline turns by more than 20 degrees at once. */
const corners = (contours) =>
  contours.flatMap((c) => {
    const lines = c.filter((s) => length(s) > 2)
    return lines.filter((s, i) => Math.abs(turn(heading(lines.at(i - 1), 1), heading(s, 0))) > 0.35)
  }).length
test('half and half, a stroke ends in a clean cut and not in three corners', () => {
  for (const cut of [
    { weight: 540, width: 125 },
    { weight: 900, width: 100 },
  ])
    for (const name of ['c', 'e', 'C', 'G', 'J', 'S', 'three', 'cent']) {
      const alone = Object.fromEntries(
        all.map((face) => [face, corners(flat(name, { ...faces[face], ...cut }))]),
      )
      for (const pair of pairs) {
        const now = corners(flat(name, { ...half(pair), ...cut })),
          most = Math.max(...pair.map((face) => alone[face]))
        assert(now <= most, about(name, pair.join(' and '), cut, `${now} corners, not ${most}`))
      }
    }
})
test('half and half, no contour gets lost', () => {
  const count = (contours) => contours.filter((c) => Math.abs(area(c)) > 200).length,
    cut = { weight: 900, width: 100 }
  for (const name of studio.alphabet.data.letters.keys()) {
    const alone = Object.fromEntries(
      all.map((face) => [face, count(flat(name, { ...faces[face], ...cut }))]),
    )
    for (const pair of pairs) {
      const now = count(flat(name, { ...half(pair), ...cut }))
      assert(now >= Math.min(...pair.map((face) => alone[face])), about(name, pair.join(' and ')))
    }
  }
})
/**
 * How restless the curves of a letter are. A curve that gets tighter once and wider once is calm. What
 * its bend goes up and down beyond that counts.
 */
function unrest(contours) {
  let sum = 0
  for (const contour of contours) {
    const parts = [],
      lines = contour.filter((s) => length(s) > 0.6),
      corner = lines.map((s, i) => Math.abs(turn(heading(lines.at(i - 1), 1), heading(s, 0))) > 0.42),
      first = Math.max(0, corner.indexOf(true))
    lines.forEach((_, i) => {
      const k = (first + i) % lines.length
      if (!i || corner[k]) parts.push([])
      parts.at(-1).push(lines[k])
    })
    for (const part of parts) {
      const long = part.reduce((sum, s) => sum + length(s), 0)
      if (long < 40) continue
      // The bend of every ten units.
      const bends = new Float64Array(Math.round(long / 10)),
        wide = long / bends.length
      let way = 0,
        last = heading(part[0], 0)
      for (const s of part) {
        const n = Math.ceil(length(s) / 2)
        for (let i = 0; i < n; i++) {
          const next = heading(s, (i + 0.5) / n),
            k = Math.floor((way + (length(s) * i) / n) / wide)
          bends[Math.min(bends.length - 1, k)] += turn(last, next) / wide
          last = next
        }
        way += length(s)
      }
      const calm = bends.map((b, i) => ((bends[i - 1] ?? b) + 2 * b + (bends[i + 1] ?? b)) / 4)
      let far = 0
      for (let i = 1; i < calm.length; i++) far += Math.abs(calm[i] - calm[i - 1])
      sum += 1000 * Math.max(0, far - 2 * (Math.max(...calm) - Math.min(...calm)))
    }
  }
  return sum
}
test('the waist keeps the curves of every skeleton calm', () => {
  const names = [...'eacsgBCGS', 'two', 'three', 'six', 'eight', 'nine'],
    looks = Object.values({ ...faces, ...mixed }).flatMap((face) =>
      [300, 540, 820].flatMap((weight) => names.map((name) => [name, { ...face, weight, width: 100 }])),
    ),
    before = looks.map((look) => unrest(flat(...look)))
  for (const waist of [-60, 60]) {
    const more = looks.map(([name, patch], i) => unrest(flat(name, { ...patch, waist })) - before[i]),
      mean = more.reduce((sum, v) => sum + v, 0) / more.length
    assert(mean < 12, `a waist of ${waist} adds ${mean.toFixed(1)}`)
  }
})
/** How often an outline swings to the other side and back, and how many slight corners it has. */
function wobbles(contours) {
  let count = 0
  for (const contour of contours) {
    const ways = contour
      .filter((s) => length(s) > 0.6)
      .flatMap((s) => [0, 1].slice(0, s.q ? 2 : 1).map((t) => [heading(s, t), t]))
    let run = 0,
      last = 0
    ways.forEach(([way, t], i) => {
      const by = turn(ways.at(i - 1)[0], way) * DEG
      // A real corner starts something new.
      if (!t && Math.abs(by) > 24) return (run = last = 0)
      if (!t && Math.abs(by) > 4) count++
      if (run * by >= 0) return (run += by)
      if (Math.abs(run) > 2.5) {
        if (last * run < 0) count++
        last = run
      }
      run = by
    })
  }
  return count
}
test('squareness gives no skeleton dents or slight corners', () => {
  const names = [...'abcgpstOQR', 'ampersand', 'question', 'section', 'nine'],
    looks = Object.values({ ...faces, ...mixed }).flatMap((face) =>
      [300, 820].flatMap((weight) => names.map((name) => [name, { ...face, weight }])),
    ),
    before = looks.map((look) => wobbles(flat(...look)))
  for (const [squareness, most] of [
    [-50, 0.01],
    [50, 0.02],
    [100, 0.025],
  ]) {
    const worse = looks.filter(
      ([name, patch], i) => wobbles(flat(name, { ...patch, squareness })) > before[i],
    )
    assert(worse.length < looks.length * most, `${squareness}: ${worse.length} of ${looks.length}`)
  }
})

/** The furthest that the outline of a letter is away from the same letter in another weight. */
function step(from, to) {
  const lines = to.flat().flatMap((s) => {
    const n = s.q ? 5 : 1,
      spots = Array.from({ length: n + 1 }, (_, i) => at(s, i / n))
    return spots.slice(1).map(([x, y], i) => [...spots[i], x - spots[i][0], y - spots[i][1]])
  })
  let most = 0
  for (const s of from.flat())
    for (const t of [0, 0.5]) {
      const [x, y] = at(s, t)
      let near = Infinity
      for (const [x0, y0, dx, dy] of lines) {
        const u = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)))
        near = Math.min(near, Math.hypot(x - x0 - u * dx, y - y0 - u * dy))
        if (near < most) break
      }
      most = Math.max(most, near)
    }
  return most
}
test('letters change evenly from weight to weight', () => {
  const names = 'g.ss06 c j s y eth C J S five yen Lcaron tcaron'.split(' '),
    weights = Array.from({ length: 24 }, (_, i) => 210 + i * 30)
  const looks = Object.entries({ neutral: {}, ...faces, ...mixed })
  for (const [i, [label, face]] of looks.entries()) {
    const width = [75, 100, 125][i % 3]
    for (const name of names) {
      const row = weights.map((weight) => flat(name, { ...face, weight, width })),
        spots = row.map((c) => bounds(c)),
        steps = row.slice(1).map((c, k) => step(row[k], c))
      steps.forEach((far, k) => {
        const around = [steps[k - 1], steps[k + 1]].filter((v) => v !== undefined),
          here = `${name} ${label} ${weights[k]} to ${weights[k + 1]} at ${width}`
        assert(far - Math.max(...around) < 26, `${here} leaps by ${far.toFixed(0)}`)
        // Its top and its bottom move even less.
        for (const side of [1, 3]) {
          const rise = (n) => spots[n + 1]?.[side] - spots[n]?.[side],
            other = [rise(k - 1), rise(k + 1)].filter((v) => !Number.isNaN(v)),
            jump = Math.min(...other.map((v) => Math.abs(rise(k) - v)))
          assert(jump < 7, `${here}: the ${side === 1 ? 'bottom' : 'top'} jumps by ${jump.toFixed(1)}`)
        }
      })
    }
  }
})
test('letters change evenly from share to share, also with square curves', () => {
  const names = ['ampersand', 'f', 'g.ss06', 'two', 'R', 's'],
    // At one half a letter may take over the strokes of the other typeface.
    sides = [2.5, 52.5].map((from) => Array.from({ length: 10 }, (_, i) => from + i * 5))
  for (const [i, [a, b]] of pairs.entries())
    for (const name of [names[i % 6], names[(i + 1) % 6]])
      for (const shares of sides) {
        const row = shares.map((share) =>
            flat(name, {
              ...(a !== 'base' && { [a]: 100 - share }),
              [b]: share,
              weight: 540,
              squareness: 100,
            }),
          ),
          steps = row.slice(1).map((c, k) => step(row[k], c))
        steps.forEach((far, k) => {
          const around = [steps[k - 1], steps[k + 1]].filter((v) => v !== undefined)
          assert(
            far - Math.max(...around) < 25,
            `${name} ${a} and ${b}, ${shares[k]} to ${shares[k + 1]}: leaps by ${far.toFixed(0)}`,
          )
        })
      }
})
test('both ends of an open letter open alike in a mixture', () => {
  /** The ink above a height. */
  const above = (contours, y) => {
    let sum = 0
    for (const c of contours) {
      const spots = c.flatMap((s) =>
          Array.from({ length: s.q ? 8 : 1 }, (_, i) => at(s, i / (s.q ? 8 : 1))),
        ),
        kept = []
      spots.forEach((p, i) => {
        const q = spots[(i + 1) % spots.length]
        if (p[1] >= y) kept.push(p)
        if (p[1] >= y !== q[1] >= y) kept.push([p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]), y])
      })
      kept.forEach(([x, y0], i) => {
        const [x1, y1] = kept[(i + 1) % kept.length]
        sum += (x1 * y0 - x * y1) / 2
      })
    }
    return sum
  }
  for (const [label, face] of Object.entries(faces))
    for (const weight of [250, 500, 800])
      for (const width of [85, 110])
        for (const name of ['c', 'C']) {
          const [shut, open] = [0, 100].map((aperture) =>
              flat(name, { ...face, weight, width, aperture }),
            ),
            [, low, , high] = bounds(shut),
            top = above(shut, (low + high) / 2) - above(open, (low + high) / 2),
            foot = ink(shut) - ink(open) - top
          assert(
            Math.abs(top - foot) < 0.42 * Math.max(8000, top, foot),
            about(
              name,
              label,
              { weight, width },
              `loses ${top.toFixed(0)} above, ${foot.toFixed(0)} below`,
            ),
          )
        }
})
test('a caron beside a letter gets no slabs and hangs at one height', () => {
  /** The piece that floats: its lower edge is the highest. */
  const caron = (name, patch) => {
    const contours = flat(name, patch).filter((c) => area(c) < 0),
      low = contours.map((c) => bounds([c])[1])
    return [contours[low.indexOf(Math.max(...low))]]
  }
  for (const [label, face] of Object.entries({ neutral: {}, ...faces }))
    for (const weight of [200, 450, 900])
      for (const width of [75, 125]) {
        const patch = { ...face, weight, width },
          [d, l] = ['dcaron', 'lcaron', 'Lcaron', 'tcaron'].map((name) => {
            const mark = caron(name, patch),
              more = ink(caron(name, { ...patch, serif: 60 })) / ink(mark)
            assert(Math.abs(more - 1) < 0.02, about(name, label, patch, 'has slabs'))
            return bounds(mark)[3]
          })
        assert(Math.abs(d - l) < 14, about(label, patch, `${d.toFixed(0)} and ${l.toFixed(0)}`))
      }
})
test('the arms of an asterisk meet in its middle', () => {
  for (const [label, face] of Object.entries({ ...faces, ...mixed }))
    // How far out from the middle the white between two arms may end, as a share of an arm.
    for (const [weight, most] of [
      [200, 0.3],
      [300, 0.4],
      [400, 0.5],
      [650, 0.7],
      [900, 0.8],
    ])
      for (const width of [75, 100, 125]) {
        const [contour] = flat('asterisk', { ...face, weight, width }).sort((a, b) => area(a) - area(b)),
          [left, low, right, high] = bounds([contour])
        // Where the white between two arms ends, seen from the middle of the star.
        const deep = contour.flatMap((s, i) => {
          const [a, b] = heading(contour[(i + contour.length - 1) % contour.length], 1),
            [x, y] = heading(s, 0)
          return Math.atan2(a * y - b * x, a * x + b * y) > 0.7 ? [[s.x0, s.y0]] : []
        })
        const x = deep.reduce((sum, p) => sum + p[0], 0) / deep.length,
          y = deep.reduce((sum, p) => sum + p[1], 0) / deep.length,
          far = Math.max(...deep.map((p) => Math.hypot(p[0] - x, p[1] - y))),
          size = Math.min(right - left, high - low) / 2,
          here = about(
            label,
            { weight, width },
            `${(far / size).toFixed(2)} with ${deep.length} notches`,
          )
        assert(deep.length >= 5 && far < size * most, here)
      }
})
test('no control cuts a 5 in two', () => {
  for (const face of [{}, ...Object.values(faces)])
    for (const weight of [200, 535, 900])
      for (const width of [75, 125])
        for (const more of [{ aperture: 100 }, { terminal: 90 }, { aperture: 100, terminal: 90 }])
          assert.equal(
            moved('five', { ...face, weight, width, ...more }, -2),
            '1 0',
            about(face, weight, more),
          )
})
test('the dot of a question mark is the one of the period, with white above it', () => {
  for (const pair of pairs)
    for (const weight of [300, 900])
      for (const set of ['', '.ss01']) {
        const patch = { ...half(pair), weight },
          size = ([left, low, right, high]) => [right - left, high - low],
          [dot, stroke] = flat('question' + set, patch)
            .map((c) => bounds([c]))
            .sort((a, b) => a[3] - b[3]),
          own = size(box('period' + set, patch)),
          here = about(pair.join(' and '), weight, set)
        size(dot).forEach((v, i) => assert(Math.abs(v - own[i]) < 2, `${here}: ${v} and not ${own[i]}`))
        assert(stroke[1] - dot[3] > 30, `${here}: ${(stroke[1] - dot[3]).toFixed(0)} units of white`)
      }
})
test('the bar of an e stays level and at its height while the letter gets wider', () => {
  let last
  for (let width = 90; width <= 120; width += 2.5) {
    // The lower edge of the bar is a long line to the left.
    const edge = flat('e', { ...opening, width })
      .flat()
      .filter((s) => heading(s, 0)[0] < -0.99 && length(s) > 3 && s.y0 > 180 && s.y0 < 290)
      .flatMap((s) => [s.y0, s.y2])
    const [low, high] = [Math.min(...edge), Math.max(...edge)]
    assert(high - low < 0.3, `${width}: ${(high - low).toFixed(2)} from one end to the other`)
    if (last) assert(Math.abs(high - last) < 0.8, `${width}: moves by ${(high - last).toFixed(2)}`)
    last = high
  }
})
/** How far both sides of a real corner bend within some units from it, in degrees. */
function hooks(contour, i, reach) {
  const get = (k) => contour[(k + contour.length) % contour.length]
  let most = 0
  for (const dir of [1, -1]) {
    const first = get(dir > 0 ? i : i - 1),
      own = heading(first, dir > 0 ? 0 : 1)
    let k = dir > 0 ? i : i - 1,
      far = length(first)
    while (far < reach) {
      const end = heading(get(k), dir > 0 ? 1 : 0)
      k += dir
      const start = heading(get(k), dir > 0 ? 0 : 1)
      if (Math.abs(turn(end, start)) * DEG > 45) break
      most = Math.max(most, Math.abs(turn(own, start)) * DEG)
      far += length(get(k))
    }
  }
  return most
}
test('the ends of an s have clean corners without hooks', () => {
  for (const [label, face] of Object.entries({ opening, ...mixed })) {
    const [contour] = flat('s', { ...face, weight: 540, traps: 0 })
    contour.forEach((s, i) => {
      if (Math.abs(turn(heading(contour.at(i - 1), 1), heading(s, 0))) * DEG < 45) return
      const far = hooks(contour, i, 14)
      assert(far < 6, `${label}: ${far.toFixed(0)} degrees at ${s.x0.toFixed(0)}, ${s.y0.toFixed(0)}`)
    })
  }
})
test('narrow notches of black letters end in a clean point', () => {
  let looks = 0,
    bent = []
  for (const face of skeletons)
    for (const name of [...'MNVWx'])
      for (const width of [75, 100])
        for (const contour of flat(name, { [face]: 50, weight: 900, width }))
          contour.forEach((s, i) => {
            if (turn(heading(contour.at(i - 1), 1), heading(s, 0)) * DEG < 100) return
            looks++
            const far = hooks(contour, i, 30)
            if (far > 5) bent.push(`${name} ${face} ${width} ${far.toFixed(0)}`)
          })
  assert(bent.length < looks * 0.05, `${bent.length} of ${looks}: ${bent.join(', ')}`)
})
