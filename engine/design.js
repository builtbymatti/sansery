/** Shared document model. The editor, the MCP server and exports use these units. */
const define = (group, list) =>
  Object.fromEntries(
    Object.entries(list).map(([key, [label, min, max, base, unit, hint, tip]]) => [
      key,
      { label, group, min, max, base, unit, hint, tip },
    ]),
  )
export const groups = {
  shape: 'Shape',
  heights: 'Heights',
  curves: 'Curves',
  ends: 'Stroke ends',
  joins: 'Corners',
  serifs: 'Serifs',
  space: 'Spacing',
}
export const controls = {
  ...define('shape', {
    weight: [
      'Weight',
      200,
      900,
      535,
      '',
      'How thick strokes are',
      'Thin to black. Letters get wider as they get heavier.',
    ],
    width: [
      'Width',
      75,
      125,
      101,
      '%',
      'How wide letters are',
      'Narrow to extended, drawn by the type designers rather than stretched.',
    ],
    grade: [
      'Grade',
      -40,
      40,
      0,
      '',
      'Bolder, same width',
      'Changes stroke thickness while every letter keeps its width. Useful for dark backgrounds.',
    ],
    slant: [
      'Slant',
      -12,
      18,
      0,
      '°',
      'Lean back or forward',
      'Up to 12° follows the drawn italic. Beyond that, and backwards, the letters are tilted.',
    ],
    optical: [
      'Optical size',
      0,
      100,
      60,
      '',
      'Small text to big titles',
      'Low values open the shapes for reading. High values tighten them for headlines.',
    ],
  }),
  ...define('heights', {
    xHeight: [
      'X-height',
      -80,
      80,
      0,
      '',
      'Height of small letters',
      'Raises or lowers letters like a, n and x next to the capitals.',
    ],
    capHeight: [
      'Cap height',
      -70,
      70,
      0,
      '',
      'Height of capitals',
      'Also moves the numbers, so both stay the same size.',
    ],
    ascender: [
      'Ascenders',
      -70,
      110,
      0,
      '',
      'Tall parts of b, d, h',
      'How far b, d, f, h, k and l rise above the other small letters.',
    ],
    descender: [
      'Descenders',
      -70,
      110,
      0,
      '',
      'Tails below the line',
      'How far g, j, p, q and y hang below the baseline.',
    ],
    waist: [
      'Waistline',
      -100,
      100,
      0,
      '',
      'Where crossbars sit',
      'Moves the middle of letters like A, H, E, R, S and e.',
    ],
  }),
  ...define('curves', {
    squareness: [
      'Squareness',
      -60,
      100,
      0,
      '%',
      'Round to boxy curves',
      'Pushes round letters towards a rounded rectangle, or pulls them towards a diamond.',
    ],
    aperture: [
      'Aperture',
      -100,
      100,
      0,
      '%',
      'How open c and e are',
      'Shortens or extends the ends of c, e, s, a and similar shapes.',
    ],
    contrast: [
      'Contrast',
      -100,
      100,
      0,
      '%',
      'Thick against thin',
      'Thins the horizontal strokes. Below zero they become the heavy ones.',
    ],
    stress: [
      'Stress',
      -45,
      45,
      0,
      '°',
      'Tilts the thin parts',
      'Rotates the contrast, as if the pen was held at an angle. Set some contrast first.',
    ],
  }),
  ...define('ends', {
    terminal: [
      'Terminals',
      0,
      100,
      0,
      '%',
      'Cut of curved strokes',
      'Flat at 0, square to the stroke at 50, upright at 100. Look at c, s, a and r.',
    ],
    stemCut: [
      'Stem cut',
      0,
      35,
      0,
      '°',
      'Slanted stroke tops',
      'Slices the top of upright strokes, like a broad pen would.',
    ],
    roundness: [
      'Round ends',
      0,
      100,
      0,
      '%',
      'Soften the stroke ends',
      'From sharp cuts to full pill shapes.',
    ],
    flare: [
      'Flare',
      -60,
      100,
      0,
      '%',
      'Swell at the ends',
      'Strokes swell where they stop. Below zero they taper.',
    ],
  }),
  ...define('joins', {
    traps: [
      'Ink traps',
      0,
      100,
      26,
      '%',
      'Cuts in tight corners',
      'Notches keep tight joins open. They were made for printing ink, now they are a look.',
    ],
    trapWidth: ['Trap width', 0, 100, 35, '%', 'How wide cuts open', 'Narrow slits or broad wedges.'],
    trapShape: [
      'Trap shape',
      0,
      100,
      0,
      '%',
      'Pointed to blunt cuts',
      'Changes the bottom of every ink trap.',
    ],
    inner: [
      'Inner radius',
      0,
      100,
      0,
      '%',
      'Fill inside corners',
      'Rounds the corners where strokes meet. Turn ink traps to 0 to see it everywhere.',
    ],
    corner: [
      'Corner radius',
      0,
      100,
      0,
      '%',
      'Round outer corners',
      'Rounds every hard outer corner, including serifs and square dots.',
    ],
    cornerShape: [
      'Corner shape',
      0,
      100,
      50,
      '%',
      'Sliced or squared',
      'A straight slice at 0, a circle at 50, close to square at 100.',
    ],
  }),
  ...define('serifs', {
    serif: [
      'Serif length',
      0,
      100,
      0,
      '%',
      'Feet on the strokes',
      'Adds slabs to the ends of straight strokes.',
    ],
    serifWeight: [
      'Serif weight',
      10,
      100,
      60,
      '%',
      'How thick the feet are',
      'A percentage of the stem thickness.',
    ],
    bracket: [
      'Bracket',
      0,
      100,
      0,
      '%',
      'Curve into the stem',
      'Softens the corner between a serif and its stroke.',
    ],
    dots: [
      'Dot size',
      60,
      150,
      100,
      '%',
      'Dots and periods',
      'Scales the dots on i and j, periods and dotted accents.',
    ],
    stencil: [
      'Stencil',
      0,
      100,
      0,
      '%',
      'Gaps in closed shapes',
      'Cuts a gap through every closed shape.',
    ],
  }),
  ...define('space', {
    spacing: [
      'Spacing',
      -80,
      200,
      -20,
      '',
      'Gap between letters',
      'Added to both sides of every letter, in 1/1000 of the font size.',
    ],
    kerning: [
      'Kerning',
      0,
      200,
      100,
      '%',
      'Fix uneven pairs',
      'Strength of pair corrections such as AV and To.',
    ],
    wordSpace: [
      'Word space',
      -120,
      300,
      0,
      '',
      'Gap between words',
      'Makes the space character narrower or wider.',
    ],
    mono: [
      'Monospace',
      0,
      100,
      0,
      '%',
      'Equal width letters',
      'At 100 every character takes the same space, like a code font.',
    ],
  }),
}
/** Extra adjustments that only make sense for one letter. */
export const bearings = {
  left: {
    label: 'Left space',
    group: 'space',
    min: -120,
    max: 200,
    base: 0,
    unit: '',
    hint: 'Room before this letter',
    tip: 'Moves this letter away from the one before it.',
  },
  right: {
    label: 'Right space',
    group: 'space',
    min: -120,
    max: 200,
    base: 0,
    unit: '',
    hint: 'Room after this letter',
    tip: 'Moves the next letter away from this one.',
  },
}
/**
 * Controls without effect until another one has a suitable value. Zero means
 * the other one has to be off, anything else is a value that shows them well.
 */
export const needs = {
  inner: ['traps', 0],
  stress: ['contrast', 55],
  trapWidth: ['traps', 60],
  trapShape: ['traps', 60],
  cornerShape: ['corner', 45],
  serifWeight: ['serif', 50],
  bracket: ['serif', 50],
}
/** Controls that describe the whole family and cannot be set per letter. */
export const familyOnly = ['kerning', 'wordSpace', 'mono', 'spacing']
export const alternates = {
  ss05: ['a', 'Double-storey a'],
  ss06: ['g', 'Double-storey g'],
  ss07: ['G', 'Squared G'],
  ss09: ['Q', 'Diagonal Q tail'],
  ss02: ['I', 'Barred I'],
  ss03: ['l', 'Curved l'],
  ss10: ['J', 'Rounded J'],
  ss01: ['i', 'Square dots'],
  ss04: ['l', 'Flagged l'],
  tnum: ['1', 'Tabular figures'],
  ss08: ['0', 'Barred tabular zero'],
}
export const weights = {
  200: 'ExtraLight',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'SemiBold',
  700: 'Bold',
  800: 'ExtraBold',
  900: 'Black',
}
const keys = Object.keys(controls)
export const defaults = {
  ...Object.fromEntries(keys.map((k) => [k, controls[k].base])),
  features: [],
}
/**
 * Fields a design file may contain besides the numbers. Letter edits in
 * `glyphs` are offsets from the family value, so they survive family changes.
 * `points` holds [dx, dy] by glyph and point number. `pairs` holds extra
 * kerning by two glyph names, such as "A V": -20.
 */
const extras = { name: 'Signal Sans', features: [], locks: [], glyphs: {}, points: {}, pairs: {} }
export const initial = { ...defaults, ...extras }
export const designs = Object.entries({
  Grotesk: {},
  Compact: {
    weight: 740,
    width: 75,
    xHeight: 20,
    optical: 85,
    traps: 22,
    spacing: -13,
    features: ['ss05', 'ss07', 'ss01'],
  },
  Extended: {
    weight: 445,
    width: 125,
    xHeight: -12,
    optical: 72,
    traps: 10,
    spacing: -5,
    features: ['ss09', 'ss02', 'ss01'],
  },
  Oblique: {
    weight: 520,
    width: 99,
    slant: 12,
    optical: 55,
    traps: 22,
    spacing: -15,
    features: ['ss05', 'ss03'],
  },
  Text: {
    weight: 380,
    width: 98,
    xHeight: -14,
    optical: 8,
    traps: 6,
    spacing: 6,
    aperture: 30,
    terminal: 28,
    features: ['ss05', 'ss06', 'ss03'],
  },
  Display: {
    weight: 885,
    width: 106,
    xHeight: 18,
    optical: 98,
    traps: 40,
    spacing: -21,
    features: ['ss07', 'ss01'],
  },
  Pill: {
    weight: 620,
    width: 100,
    optical: 30,
    traps: 0,
    inner: 45,
    roundness: 100,
    corner: 60,
    aperture: 20,
    terminal: 50,
    spacing: 4,
  },
  Slab: {
    weight: 520,
    width: 100,
    optical: 40,
    traps: 0,
    serif: 62,
    serifWeight: 78,
    aperture: 10,
    spacing: 0,
    features: ['ss05'],
  },
  Terminal: {
    weight: 460,
    width: 100,
    optical: 10,
    traps: 12,
    serif: 46,
    serifWeight: 82,
    squareness: 46,
    mono: 100,
    spacing: 0,
    features: ['ss05', 'ss01'],
  },
  Chisel: {
    weight: 470,
    width: 98,
    optical: 70,
    traps: 0,
    contrast: 62,
    stress: 14,
    flare: 46,
    terminal: 44,
    stemCut: 16,
    aperture: 24,
    spacing: -8,
    features: ['ss05', 'ss09'],
  },
  Hull: {
    weight: 780,
    width: 108,
    optical: 60,
    traps: 0,
    squareness: 96,
    corner: 26,
    cornerShape: 0,
    terminal: 0,
    spacing: -6,
    features: ['ss07', 'ss01'],
  },
  Reactor: {
    weight: 760,
    width: 104,
    optical: 70,
    traps: 100,
    trapWidth: 78,
    trapShape: 100,
    squareness: 38,
    waist: -30,
    spacing: -8,
    features: ['ss01', 'ss07'],
  },
  Crate: {
    weight: 800,
    width: 88,
    optical: 60,
    traps: 0,
    stencil: 46,
    squareness: 42,
    corner: 10,
    spacing: 0,
    features: ['ss01', 'ss07'],
  },
  Saloon: {
    weight: 420,
    width: 92,
    optical: 50,
    traps: 0,
    contrast: -100,
    serif: 34,
    serifWeight: 100,
    squareness: 34,
    spacing: 6,
  },
}).map(([label, values]) => ({
  label,
  values: { ...defaults, ...values, features: [...(values.features ?? [])].sort() },
}))

export function normalizeName(value) {
  if (typeof value !== 'string') throw Error('Enter a family name.')
  const name = value.trim().replace(/ +/g, ' ')
  if (!/^[a-zA-Z0-9][a-zA-Z0-9 -]{0,39}$/.test(name))
    throw Error('Use up to 40 letters, numbers, spaces or hyphens.')
  if (/mona/i.test(name.replace(/[ -]/g, '')))
    throw Error('Choose a different name. Mona is reserved by the source typeface.')
  return name
}
const record = (v) => v && typeof v === 'object' && !Array.isArray(v)
const glyphName = /^(?!__)[A-Za-z0-9_.]{1,40}$/
function checkNumber(label, spec, value) {
  if (!Number.isInteger(value) || value < spec.min || value > spec.max)
    throw Error(label + ' must be a whole number from ' + spec.min + ' to ' + spec.max + '.')
  // -0 and 0 are the same value.
  return value || 0
}
/** Validate a design from any source. Missing values take their defaults. */
export function parseDesign(value) {
  if (!record(value)) throw Error('Expected a design object.')
  for (const key of Object.keys(value))
    if (!Object.hasOwn(initial, key)) throw Error('Unknown attribute ' + key)
  const result = { name: normalizeName(value.name) }
  for (const k of keys)
    result[k] = checkNumber(controls[k].label, controls[k], value[k] ?? controls[k].base)
  const features = value.features ?? []
  if (
    !Array.isArray(features) ||
    features.some((f) => typeof f !== 'string' || !Object.hasOwn(alternates, f))
  )
    throw Error('Unknown alternate.')
  if (features.includes('ss04') && features.includes('ss03'))
    throw Error('Choose one lowercase l alternate.')
  result.features = [...new Set(features)].sort()
  if (result.features.includes('ss08') && !result.features.includes('tnum')) result.features.push('tnum')
  const locks = value.locks ?? []
  if (!Array.isArray(locks) || locks.some((k) => typeof k !== 'string' || !Object.hasOwn(controls, k)))
    throw Error('Unknown locked attribute.')
  result.locks = [...new Set(locks)].sort()
  const glyphs = value.glyphs ?? {},
    points = value.points ?? {}
  if (
    !record(glyphs) ||
    !record(points) ||
    Object.keys(glyphs).length > 400 ||
    Object.keys(points).length > 400
  )
    throw Error('Letter edits must be an object keyed by glyph name.')
  result.glyphs = {}
  for (const [g, edits] of Object.entries(glyphs)) {
    if (!glyphName.test(g) || !record(edits)) throw Error('Unreadable edits for letter ' + g)
    const clean = {}
    for (const [k, v] of Object.entries(edits)) {
      const spec = Object.hasOwn(bearings, k)
        ? bearings[k]
        : Object.hasOwn(controls, k)
          ? controls[k]
          : null
      if (!spec || familyOnly.includes(k)) throw Error(k + ' cannot be set for a single letter.')
      const reach = spec.max - spec.min
      const own = Object.hasOwn(bearings, k) ? spec : { min: -reach, max: reach }
      if (checkNumber(spec.label + ' for ' + g, own, v)) clean[k] = v
    }
    if (Object.keys(clean).length) result.glyphs[g] = clean
  }
  result.points = {}
  for (const [g, moves] of Object.entries(points)) {
    if (!glyphName.test(g) || !record(moves)) throw Error('Unreadable points for letter ' + g)
    const clean = {}
    for (const [i, move] of Object.entries(moves)) {
      if (
        !/^\d{1,3}$/.test(i) ||
        !Array.isArray(move) ||
        move.length !== 2 ||
        move.some((n) => !Number.isFinite(n) || Math.abs(n) > 600)
      )
        throw Error('Unreadable point ' + i + ' in letter ' + g)
      if (move[0] || move[1]) clean[i] = move.map((n) => Math.round(n * 10) / 10)
    }
    if (Object.keys(clean).length) result.points[g] = clean
  }
  const pairs = value.pairs ?? {}
  if (!record(pairs) || Object.keys(pairs).length > 2000) throw Error('Kerning pairs must be an object.')
  result.pairs = {}
  for (const [pair, v] of Object.entries(pairs)) {
    if (!/^[A-Za-z0-9_.]{1,40} [A-Za-z0-9_.]{1,40}$/.test(pair))
      throw Error('Unreadable kerning pair ' + pair)
    if (checkNumber('Kerning for ' + pair, { min: -400, max: 400 }, v)) result.pairs[pair] = v
  }
  return result
}
/** What a preset contains: the look, without the name or edits to single letters. */
export function look(design) {
  return Object.fromEntries([...keys, 'features'].map((k) => [k, design[k]]))
}
/** Apply changes while leaving locked attributes alone. */
export function withLocks(design, changes) {
  const next = { ...design }
  for (const [k, v] of Object.entries(changes)) if (!design.locks.includes(k)) next[k] = v
  return next
}
/** Mix two designs. Alternates switch at the halfway point. */
export function blend(a, b, t, whole = true) {
  const out = { ...a }
  for (const k of keys) {
    const v = a[k] + (b[k] - a[k]) * t
    out[k] = whole ? Math.round(v) : v
  }
  out.features = t < 0.5 ? a.features : b.features
  return out
}
/** How freely a control moves when variations are made. Missing ones move at full range. */
const nerve = {
  slant: 0.5,
  xHeight: 0.6,
  capHeight: 0.5,
  ascender: 0.5,
  descender: 0.5,
  waist: 0.7,
  grade: 0.3,
  dots: 0.5,
  spacing: 0.12,
  kerning: 0,
  wordSpace: 0,
  mono: 0,
}
/** Some looks only make sense as a decision: they start at zero and are switched on. */
const switched = ['traps', 'inner', 'corner', 'roundness', 'serif', 'stencil', 'bracket', 'stemCut']
/**
 * A relative of a design. Amount runs from 0 (nearly the same) to 1 (anything
 * goes). Locked controls stay, and `random` can be seeded.
 */
export function vary(design, amount, random = Math.random) {
  const next = {}
  const bell = () => (random() + random() + random()) * 0.667 - 1
  for (const k of keys) {
    const { min, max, base } = controls[k],
      reach = (max - min) * (nerve[k] ?? 1)
    if (!reach) continue
    let v = design[k]
    if (switched.includes(k) && v === 0) {
      if (random() < amount * (k === 'stencil' ? 0.07 : 0.24)) v = max * (0.25 + random() * 0.7)
    } else if (switched.includes(k) && random() < amount * 0.22) v = 0
    else if (random() < 0.45 + amount * 0.35) {
      v += bell() * reach * (0.1 + amount * 0.75)
      // Values close to neutral settle there, so shapes stay clean.
      if (min < 0 && Math.abs(v - base) < reach * 0.05) v = base
    }
    next[k] = Math.round(Math.min(max, Math.max(min, v))) || 0
  }
  // Square and sharp settings fight with these, so only one of them wins.
  if (next.traps && next.inner) next[random() < 0.5 ? 'traps' : 'inner'] = 0
  if (next.serif && next.roundness > 60) next.serif = 0
  if (next.contrast > 70 && next.weight < 320) next.contrast = 50
  const features = new Set(design.features)
  for (const f of ['ss01', 'ss02', 'ss03', 'ss05', 'ss06', 'ss07', 'ss09', 'ss10'])
    if (random() < amount * 0.24) features.has(f) ? features.delete(f) : features.add(f)
  if (features.has('ss04')) features.delete('ss03')
  return withLocks(design, { ...next, features: [...features].sort() })
}
export const slug = (d) => d.name.replace(/ /g, '')
