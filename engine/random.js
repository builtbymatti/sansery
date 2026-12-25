/**
 * Random designs that are worth looking at. They start from a good design and change a few things that
 * belong together, the way a type designer tries out a direction. Nothing leaves here unchecked.
 */
import { sound } from './check.js'
import {
  controls,
  designs,
  initial,
  look,
  mixtures,
  remix,
  shares,
  skeletons,
  withLocks,
} from './design.js'

const limit = (k, v) => Math.round(Math.min(controls[k].max, Math.max(controls[k].min, v))) || 0
/** A list in random order. */
const shuffled = (list, random) =>
  list
    .map((item) => [random(), item])
    .sort((a, b) => a[0] - b[0])
    .map(([, item]) => item)
/** Settings that round everything off, and those that need crisp corners. They spoil each other. */
const soft = { roundness: 0, corner: 0, cornerShape: controls.cornerShape.base, inner: 0 },
  crisp = { traps: 0, stemCut: 0, flare: 0, serif: 0, stencil: 0 }
/**
 * Directions. Each one gets the design, how far to go from 0 to 1 and a random number source, and
 * returns changes that make sense together. Undefined means that it does not fit this design.
 */
const moves = {
  /** Another typeface to bend the one that leads, or a new leader. Two are enough for a character. */
  skeleton(d, far, random) {
    const [lead] = skeletons.filter((k) => d[k]).sort((a, b) => d[b] - d[a]),
      any = (list) => list[Math.floor(random() * list.length)]
    if (lead && far < 0.5) {
      const near = mixtures.filter((m) => m[lead] && !Object.keys(m).every((k) => d[k]))
      if (near.length) {
        const [other, much] = Object.entries(any(near)).find(([k]) => k !== lead),
          part = Math.round(Math.min(45, much * (0.7 + far)))
        return remix(d, { [lead]: 100 - part, [other]: part })
      }
    }
    return remix(d, any(mixtures.filter((m) => !lead || (m[lead] ?? 0) < 50)))
  },
  weight(d, far, random) {
    const up = random() < (850 - d.weight) / 600,
      by = (70 + 330 * far) * (0.7 + random() * 0.6) * (up ? 1 : -1)
    return { weight: d.weight + by, spacing: d.spacing - by / 60 }
  },
  width(d, far, random) {
    const up = random() < (125 - d.width) / 50,
      by = (7 + 34 * far) * (0.7 + random() * 0.6) * (up ? 1 : -1)
    return { width: d.width + by, spacing: d.spacing - by / 8 }
  },
  /** Large letters low on their stems, or small ones with long arms. */
  height(d, far, random) {
    const up = random() < (60 - d.xHeight) / 120,
      by = (14 + 50 * far) * (0.7 + random() * 0.6) * (up ? 1 : -1)
    return { xHeight: Math.max(-64, Math.min(64, d.xHeight + by)), ascender: d.ascender - by * 0.4 }
  },
  waist(d, far, random) {
    const by = (30 + 60 * far) * (0.7 + random() * 0.6)
    return { waist: Math.abs(d.waist) > 25 ? 0 : random() < 0.5 ? by : -by }
  },
  square(d, far, random) {
    if (d.squareness > 30 && random() < 0.6) return { squareness: 0 }
    return { squareness: d.squareness + (30 + 60 * far) * (0.7 + random() * 0.5) }
  },
  soft(d, far, random) {
    if (d.roundness > 50) return { ...soft, traps: 0 }
    const by = 0.6 + random() * 0.4
    return {
      ...crisp,
      roundness: 100,
      corner: (20 + 60 * far) * by,
      inner: (20 + 34 * far) * by,
      cornerShape: controls.cornerShape.base,
      serif: 0,
    }
  },
  /** Straight cuts across the corners. */
  chamfer(d, far, random) {
    if (d.roundness > 50 || d.serif) return
    return { corner: 24 + 44 * far * (0.6 + random() * 0.4), cornerShape: 0, inner: 0 }
  },
  openness(d, far, random) {
    const up = random() < (60 - d.aperture) / 120,
      by = (26 + 50 * far) * (0.7 + random() * 0.6)
    return up ? { aperture: d.aperture + by } : { aperture: Math.max(-66, d.aperture - by) }
  },
  /** Thick and thin, as from a broad nib. */
  contrast(d, far, random) {
    if (d.contrast > 40) return { contrast: 0, stress: 0, flare: 0 }
    const by = (36 + 50 * far) * (0.8 + random() * 0.4)
    return {
      contrast: by,
      stress: random() < 0.4 ? 14 : 0,
      flare: d.roundness > 50 || d.serif || random() < 0.5 ? d.flare : by * 0.6,
      traps: 0,
    }
  },
  /** Heavy horizontals, as on old posters. */
  reversed(d, far, random) {
    if (d.contrast > 0) return
    if (d.contrast < -40) return { contrast: 0 }
    return { contrast: -(34 + 36 * far) * (0.8 + random() * 0.4), aperture: Math.max(0, d.aperture) }
  },
  flare(d, far, random) {
    if (d.roundness > 50 || d.serif || d.stencil) return
    if (d.flare > 30) return { flare: 0 }
    return { flare: (34 + 40 * far) * (0.8 + random() * 0.4), traps: 0 }
  },
  notches(d, far, random) {
    if (d.inner || d.roundness > 50 || d.contrast > 30) return
    if (d.traps > 40) return { traps: 0 }
    return { traps: 40 + 45 * far * random(), trapWidth: 30 + random() * 40, trapShape: 0 }
  },
  /** Slanted cuts at the ends of strokes. */
  blade(d, far, random) {
    if (d.roundness > 50 || d.serif) return
    if (d.stemCut) return { stemCut: 0, terminal: 0 }
    return { stemCut: 16 + 16 * far, terminal: random() * 70 }
  },
  /** Upright or clearly slanted. A degree or two looks like an accident. */
  lean: (d, far, random) => ({ slant: d.slant ? 0 : 9 + Math.round(random() * 7) }),
  letters(d, far, random) {
    const features = new Set(d.features),
      flip = (f) => (features.has(f) ? features.delete(f) : features.add(f))
    const kinds = shuffled(['ss05', 'ss07', 'ss01', 'ss03', 'ss09', 'ss10', 'ss06'], random)
    for (const f of kinds.slice(0, 1 + Math.round(far * 2))) flip(f)
    if (features.has('ss04')) features.delete('ss03')
    // The g with two floors has no room for them in heavy weights.
    if (d.weight > 700) features.delete('ss06')
    return { features: [...features].sort() }
  },
  /** Feet and cuts through letters are for people who already chose them. */
  feet(d, far, random) {
    if (!d.serif) return
    const by = 0.8 + random() * 0.4
    return {
      serif: Math.max(36, d.serif * (random() < 0.5 ? 1 + far * 0.7 : 1 - far * 0.4) * by),
      serifWeight: 30 + random() * 70,
      bracket: random() < 0.5 ? 0 : 30 + random() * 60,
    }
  },
  gaps(d, far, random) {
    if (!d.stencil) return
    return { stencil: Math.max(20, d.stencil + (random() - 0.5) * (20 + 70 * far)) }
  },
}
const names = Object.keys(moves)
/** Changes from several moves, rounded and inside their ranges. */
function make(d, list, far, random) {
  let next = d
  for (const name of list) {
    const changes = moves[name](next, far, random)
    if (!changes) return
    const clean = Object.entries(changes).map(([k, v]) => [k, controls[k] ? limit(k, v) : v])
    next = withLocks(d, { ...next, ...Object.fromEntries(clean) })
  }
  return next
}
/** Moves that change the whole picture. The others are details and need one of them to stand out. */
const strong = ['skeleton', 'weight', 'width', 'square', 'soft', 'contrast', 'lean']
/**
 * A relative of a design. Amount runs from 0 (nearly the same) to 1 (far away). Locked controls stay,
 * and `random` can be seeded. `lead` names the move that makes it different.
 */
export function vary(design, amount, random = Math.random, lead) {
  const any = (list) => list[Math.floor(random() * list.length)],
    more = (random() < amount * 1.4) + (random() < amount - 0.3)
  for (let i = 0; i < 20; i++) {
    const list = new Set([(i < 6 && lead) || any(names)])
    if (amount > 0.25 && !strong.includes([...list][0])) list.add(any(strong))
    while (list.size < 1 + more) list.add(any(names))
    const next = make(design, list, amount, random)
    if (next && apart(design, next)) return next
  }
  return { ...design }
}
/** How far a control moves before the difference shows in a word. Details hardly count. */
const notice = {
  weight: 70,
  width: 6,
  slant: 6,
  xHeight: 24,
  squareness: 34,
  roundness: 60,
  flare: 34,
  contrast: 34,
  serif: 24,
  stencil: 24,
  stemCut: 18,
  spacing: 30,
  aperture: 80,
  corner: 80,
  waist: 90,
}
/** What happens to a stroke hardly shows on a thin one, and a square bowl hardly in a narrow letter. */
const small = ['roundness', 'flare', 'contrast', 'corner', 'inner', 'traps', 'stemCut']
/** How different two designs look. From about 1 on, anybody sees it. */
export function apart(a, b) {
  const thick = Math.min(1, (a.weight + b.weight) / 1300),
    wide = Math.min(1, (a.width + b.width) / 200)
  let sum = 0
  for (const k in controls) {
    if (skeletons.includes(k)) continue
    const scale = small.includes(k) ? thick : k === 'squareness' ? wide ** 2 : 1
    sum += Math.min((Math.abs(a[k] - b[k]) / (notice[k] ?? 200)) * scale, 6) ** 2
  }
  // Ligatures are a matter of setting, not of shape.
  const swapped = [...a.features, ...b.features].filter(
    (f) => f !== 'liga' && a.features.includes(f) !== b.features.includes(f),
  )
  const [one, two] = [a, b].map(shares),
    moved = one.reduce((all, share, i) => all + Math.abs(share - two[i]), 0) / 2
  return Math.sqrt(sum + (moved / 0.22) ** 2 + swapped.length * 0.4)
}

/**
 * Good starting points for a shuffle, chosen by eye, and the typefaces that may lead there. Presets
 * bring their own mixture, and those with feet or gaps come in on request.
 */
const plain = { ...initial, traps: 0, spacing: 0 }
const roots = [
  ...['Grotesk', 'Compact', 'Extended', 'Oblique', 'Text', 'Display', 'Pill', 'Chisel', 'Hull'].map(
    (label) => [designs.find((d) => d.label === label).values],
  ),
  [
    { weight: 720, width: 125, optical: 85, xHeight: 10, features: ['ss05'] },
    'wide grotesque geometric gothic quirky',
  ],
  [{ weight: 220, width: 125, optical: 100, xHeight: 8, spacing: 6 }, 'geometric wide deco classic'],
  [
    { weight: 290, width: 102, optical: 100, spacing: -2, features: ['ss05'] },
    'deco classic soft humanist geometric',
  ],
  [
    { weight: 330, width: 75, optical: 100, xHeight: 14, spacing: 6 },
    'poster gothic highway square deco',
  ],
  [
    { weight: 800, width: 75, optical: 100, xHeight: 26, spacing: 4, features: ['ss05'] },
    'poster gothic grotesque quirky',
  ],
  [
    { weight: 740, width: 104, slant: 12, optical: 90, spacing: 4, features: ['ss05'] },
    'highway gothic grotesque geometric humanist',
  ],
  [
    { weight: 880, width: 118, slant: 16, optical: 100, squareness: 40, features: ['ss05'] },
    'square wide grotesque',
  ],
  [
    { weight: 320, width: 92, slant: 14, optical: 90, spacing: 2, features: ['ss03', 'ss05'] },
    'humanist soft classic deco',
  ],
  [
    { weight: 560, width: 108, squareness: 64, xHeight: 16, spacing: -4, features: ['ss01'] },
    'square highway wide gothic',
  ],
  [
    { weight: 900, width: 90, squareness: 90, optical: 80, xHeight: 30, features: ['ss01'] },
    'poster square grotesque',
  ],
  [
    {
      weight: 330,
      width: 112,
      squareness: 100,
      corner: 20,
      optical: 80,
      spacing: 4,
      features: ['ss01'],
    },
    'square wide deco',
  ],
  [
    {
      weight: 720,
      width: 86,
      squareness: 80,
      corner: 60,
      cornerShape: 0,
      spacing: 4,
      features: ['ss01'],
    },
    'square poster highway gothic',
  ],
  [
    {
      weight: 880,
      width: 104,
      optical: 40,
      roundness: 100,
      corner: 80,
      inner: 46,
      xHeight: 26,
      aperture: -10,
      spacing: -4,
      features: ['ss03'],
    },
    'geometric soft quirky grotesque',
  ],
  [
    { weight: 700, width: 78, roundness: 100, corner: 60, inner: 30, xHeight: 20, spacing: 6 },
    'poster soft highway square',
  ],
  [
    {
      weight: 380,
      width: 106,
      roundness: 100,
      corner: 40,
      inner: 40,
      aperture: 30,
      optical: 30,
      spacing: 2,
      features: ['ss03'],
    },
    'soft geometric humanist deco',
  ],
  [
    { weight: 340, contrast: 80, flare: 34, optical: 100, terminal: 60, features: ['ss05', 'ss06'] },
    'classic humanist deco soft',
  ],
  [{ weight: 900, contrast: 80, optical: 100, features: ['ss05'] }, 'classic deco quirky grotesque'],
  [
    { weight: 880, width: 96, flare: 50, contrast: 40, optical: 100, xHeight: 20, spacing: 4 },
    'classic quirky humanist deco',
  ],
  [{ weight: 720, width: 84, contrast: -70, xHeight: 20, spacing: 4 }, 'poster gothic quirky deco'],
  [
    { weight: 640, stemCut: 30, terminal: 60, optical: 80, features: ['ss05'] },
    'highway humanist classic soft',
  ],
  [
    { weight: 700, width: 108, aperture: -60, optical: 90, xHeight: 16, features: ['ss05'] },
    'grotesque gothic wide quirky',
  ],
  [
    { weight: 420, width: 104, xHeight: -60, ascender: 40, optical: 80, features: ['ss05', 'ss06'] },
    'deco geometric classic soft',
  ],
].map(([values, leads]) => ({ values: { ...plain, ...values }, leads: leads?.split(' ') }))
const special = (key) =>
  designs.filter((d) => d.values[key]).map((d) => ({ values: { ...plain, ...d.values, mono: 0 } }))
const feet = special('serif'),
  gaps = special('stencil')
/**
 * Several relatives of a design, one at a time, each with a direction of its own. They pass the check,
 * unless the design itself does not, and nobody has to look for the difference between two of them.
 */
export function* relatives(studio, design, amount, count, random = Math.random) {
  const strict = sound(studio, design),
    enough = 0.3 + amount * 2.8,
    seen = [design]
  let deck = []
  for (let i = 0; i < count; i++) {
    let spare = null,
      found = null
    for (let tries = 0; tries < 40 && !found; tries++) {
      if (!deck.length) deck = shuffled(names, random)
      // Without luck so far, smaller steps are safer.
      const next = vary(design, tries < 24 ? amount : amount / 2, random, deck.pop())
      const near = Math.min(...seen.map((d) => apart(d, next)))
      if (near < enough && (spare || !near)) continue
      if (strict && !sound(studio, next)) continue
      if (near < enough) spare = next
      else found = next
    }
    seen.push(found ?? spare ?? { ...design })
    yield seen.at(-1)
  }
}
/** Something else entirely: a good starting point with a twist. Locked controls stay. */
export function surprise(studio, design, random = Math.random) {
  const pool = [...roots, ...(design.serif ? feet : []), ...(design.stencil ? gaps : [])],
    order = shuffled(pool, random)
  let next = design
  for (const { values, leads } of order.slice(0, 12)) {
    const fit = leads && mixtures.filter((m) => leads.some((k) => m[k] > 50)),
      start = fit ? { ...values, ...fit[Math.floor(random() * fit.length)] } : values,
      found = look(vary(start, 0.4, random))
    // Ligatures stay as they are.
    const features = found.features.filter((f) => f !== 'liga')
    if (design.features.includes('liga')) features.push('liga')
    next = withLocks(design, { ...found, ...remix(design, found), features: features.sort() })
    if (apart(design, next) > 2 && sound(studio, next)) return next
  }
  return next
}
