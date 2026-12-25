/**
 * Draws letters from any mixture of the typefaces in engine/skeletons.bin. Every letter comes in one or
 * more forms, and all members of a form share their points. So a mixture is an average of points, and
 * the result is a drawing, not an effect.
 *
 * Letters of one alphabet have to belong together. So the mixture decides about the shape of a letter,
 * and the whole family about its stroke weight, height and width: x and y are read at different weights
 * until stems and bars come out right after scaling, which is how type designers do it by hand.
 */
import { gunzipSync, strFromU8 } from 'fflate'
import { blend } from './ends.js'
import { HANDLE, smoothen } from './match.js'
import { align, around, clear, gaps, hold, plan, roomy, steady } from './strokes.js'
import { tips } from './tips.js'

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
/** Letters can be a little lighter and heavier than the drawings, but not much. */
const LIGHTEST = -0.45,
  HEAVIEST = 2.4
/** A family stops earlier, so its narrow cuts have something left. */
const LIGHT = -0.3,
  HEAVY = 2.25
/** How much of their thickness level strokes keep at least when they make room for each other. */
const THINNEST = 0.6
/** The letters whose width tells how wide one from another typeface has to be. */
const KIN = [
  [/^G\./, ['G']],
  [/^Q\./, ['Q']],
  [/^([A-Z]|uni1E9E)/, [...'ABCDEFHLMNOPRSTUVXYZ']],
  [/^(dollar|cent|yen|sterling|Euro)/, ['zero', 'two', 'three', 'five', 'six', 'eight', 'nine']],
  [/./, ['n']],
]
/** A value between light (0), regular (1) and black (2). */
const at = (row, level) => {
  const i = level < 1 ? 0 : 1
  return row[i] + (row[i + 1] - row[i]) * (level - i)
}
/** The level with a value, for rows that rise. */
const level = (row, value, low = LIGHTEST, high = HEAVIEST) => {
  const i = value < row[1] ? 0 : 1
  return clamp(i + (value - row[i]) / Math.max(1e-6, row[i + 1] - row[i]), low, high)
}

export function openSkeletons(packed) {
  const raw = packed[0] === 0x1f && packed[1] === 0x8b ? gunzipSync(packed) : packed
  const size = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true)
  const head = JSON.parse(strFromU8(raw.subarray(4, 4 + size))),
    body = raw.subarray(4 + size)
  let near = 0,
    far = head.large
  const next = () => {
    let z = body[near++]
    if (z === 255) {
      z = body[far] | (body[far + 1] << 8)
      far += 2
    }
    return z & 1 ? -(z + 1) / 2 : z / 2
  }
  const letters = new Map()
  for (const [name, list] of Object.entries(head.letters))
    letters.set(
      name,
      list.map(({ members, adv, flags, alone }, index) => {
        const all = Uint8Array.from(flags.join(''))
        let end = -1
        return {
          index,
          members,
          alone,
          adv: members.map((_, m) => adv.slice(m * 3, m * 3 + 3)),
          flags: all,
          count: all.length,
          ends: flags.map((f) => (end += f.length)),
          // By member, weight and axis, in half units.
          points: new Int16Array(members.length * 6 * all.length),
        }
      }),
    )
  for (const axis of [0, 1])
    for (const list of letters.values())
      for (const { members, points, ends, count } of list) {
        const row = (m, l) => ((m * 3 + l) * 2 + axis) * count
        ends.forEach((end, k) => {
          const start = k ? ends[k - 1] + 1 : 0
          for (const l of [1, 0, 2])
            for (let m = 0; m < members.length; m++) {
              let v = 0
              for (let i = start; i <= end; i++) {
                v += next()
                let own = v
                if (m) own += points[row(0, l) + i] - (l === 1 ? 0 : points[row(0, 1) + i])
                if (l !== 1) own += points[row(m, 1) + i]
                points[row(m, l) + i] = own
              }
            }
        })
      }
  const source = head.sources
  // The Q of the square typeface has the tail of this alternate anyway, and a round one would not suit it.
  const square = source.indexOf('square'),
    tail = letters.get('Q').find((f) => f.members.includes(square))
  letters
    .get('Q.ss09')
    .push({ ...tail, index: 1, members: tail.members.map((s) => (s === square ? s : -1)) })
  // Who draws a letter for each source: the source itself or the first stand-in that has it.
  /** How wide a source is at each weight, judged by letters that all of them have. */
  const wide = (names, s) =>
    [0, 1, 2].map((l) =>
      names.reduce((all, name) => {
        const form = letters.get(name).find((f) => f.members.includes(s))
        return all + form.adv[form.members.indexOf(s)][l]
      }, 0),
    )
  for (const [name, list] of letters)
    list.use = source.map((own, s) => {
      const others = own === 'poster' && /^[GQ]\./.test(name) ? ['square'] : (head.stand[own] ?? [])
      for (const who of [own, ...others]) {
        const from = source.indexOf(who),
          form = list.findIndex((f) => f.members.includes(from))
        if (form < 0) continue
        const member = list[form].members.indexOf(from),
          adv = list[form].adv[member]
        if (from === s) return { form, member, adv }
        // A letter from somebody else gets as wide as the letters around it.
        const [here, there] = [s, from].map((i) => wide(KIN.find(([is]) => is.test(name))[1], i))
        return { form, member, adv: adv.map((v, l) => (v * here[l]) / there[l]) }
      }
      throw Error('Nobody draws a letter for ' + name)
    })
  const kern = { keys: new Map(head.kern.map((k, i) => [k, i])), values: body.subarray(head.pairs) }
  return { sources: source, levels: head.levels, letters, kern, sides: [] }
}

/** Metrics of a mixture as rows of three weights. */
function metrics({ levels }, shares) {
  const row = (pick) => {
    const out = [0, 0, 0]
    shares.forEach((share, s) => {
      if (share) for (let l = 0; l < 3; l++) out[l] += share * pick(levels[s][l])
    })
    return out
  }
  return {
    stem: [row((l) => l.stem[0]), row((l) => l.stem[1])],
    hair: [row((l) => l.hair[0]), row((l) => l.hair[1])],
    ...Object.fromEntries(['xh', 'asc', 'desc', 'fig', 'en'].map((k) => [k, row((l) => l[k])])),
  }
}

/**
 * What a mixture looks like with these stems, for small letters and capitals. `ratio` says how a
 * narrower or wider cut changes it. Typefaces without such a light or heavy cut come close to it.
 */
export function family(data, shares, stems, ratio) {
  const rows = metrics(data, shares),
    side = rows.stem.map((row, i) => level(row, stems[i], LIGHT, HEAVY))
  return {
    shares,
    level: side,
    stem: rows.stem.map((r, i) => at(r, side[i]) * ratio.stem[i]),
    hair: rows.hair.map((r, i) => at(r, side[i]) * ratio.hair[i]),
    xh: at(rows.xh, side[0]),
    asc: at(rows.asc, side[0]),
    desc: at(rows.desc, side[0]),
    fig: at(rows.fig, side[1]),
    en: at(rows.en, side[0]),
  }
}

/** Two mixtures of the same typefaces. */
export const same = (a, b) => a === b || a.every((v, i) => Math.abs(v - b[i]) < 1e-6)

/** The room next to a straight side in one typeface, by weight. */
function besides({ letters, sides }, s, side) {
  const key = s * 2 + side
  if (!sides[key]) {
    const list = letters.get(side ? 'H' : 'n'),
      { form, member } = list.use[s],
      { points, count } = list[form]
    sides[key] = [0, 1, 2].map((l) => {
      const from = (member * 3 + l) * 2 * count
      return Math.max(1, Math.min(...points.subarray(from, from + count)) / 2)
    })
  }
  return sides[key]
}
/** The room of a family next to the stem of n. */
export const beside = (data, kin) =>
  kin.shares.reduce(
    (all, share, s) => (share ? all + share * at(besides(data, s, 0), kin.level[0]) : all),
    0,
  )
/**
 * How wide a letter of the mixture `shares` is in a family, before a narrower or wider cut changes it.
 * Sometimes only a few of a family draw the same shape. Then their letter gets as wide as the whole
 * family is, and `left` and `right` say how much of the room at its sides has to go again.
 */
export function measured(data, name, kin, side, shares = kin.shares) {
  const { letters, levels } = data,
    { use } = letters.get(name),
    near = kin.level[side],
    { form, parts, whose } = formOf(data, name, shares),
    sum = (list, pick) =>
      list.reduce((all, share, s) => (share ? all + share * at(pick(s), near) : all), 0),
    width = sum(whose, (s) => use[s].adv)
  if (same(whose, kin.shares)) return { width, left: 0, right: 0 }
  const en = (s) => levels[s].map((l) => l.en),
    next = (s) => besides(data, s, side),
    wide = sum(kin.shares, en) / sum(whose, en),
    less = wide - sum(kin.shares, next) / sum(whose, next)
  let low = Infinity,
    high = -Infinity
  const l = near < 1 ? 0 : 1
  for (let i = 0; i < form.count; i++) {
    if (!form.flags[i]) continue
    let x = 0
    parts.forEach((share, m) => {
      if (!share) return
      const from = (m * 3 + l) * 2 * form.count + i,
        a = form.points[from]
      x += (share / 2) * (a + (form.points[from + 2 * form.count] - a) * (near - l))
    })
    if (x < low) low = x
    if (x > high) high = x
  }
  const own = parts.reduce((all, share, m) => all + share * at(form.adv[m], near), 0)
  return {
    width: width * wide,
    left: Math.max(0, low) * (width / own) * less,
    right: Math.max(0, own - high) * (width / own) * less,
  }
}

/** What a share counts for a form that only fits its own proportions. */
const SHY = 0.2
/**
 * The form of a letter that most of a mixture agrees on. `parts` says what each of its drawings adds to
 * it, `whose` which typefaces of the mixture that is.
 */
export function formOf({ letters }, name, shares) {
  const list = letters.get(name),
    sums = list.map(() => 0)
  shares.forEach((share, s) => (sums[list.use[s].form] += share))
  const votes = sums.map((sum, i) => (list[i].alone ? sum * SHY : sum)),
    best = votes.indexOf(Math.max(...votes)),
    parts = list[best].members.map(() => 0),
    whose = shares.map((share, s) => (list.use[s].form === best ? share / sums[best] : 0))
  whose.forEach((share, s) => {
    if (share) parts[list.use[s].member] += share
  })
  return { form: list[best], parts, whose }
}

/**
 * Draws one letter. `kin` is the family it belongs to, `shares` its own mixture. `size` says how to
 * read its height: 'small', 'capital' or 'figure', and `scale` makes it lower or higher than that.
 * `dark` makes all strokes of a letter thicker or thinner, the leaning ones more than the stems. `least`
 * is the white that stays between its level strokes, or between the two lowest of them for `bars`.
 */
export function letter(
  data,
  name,
  kin,
  shares,
  { size, width, stem, hair, dark = 1, scale = 1, least = 0, bars = false },
) {
  const { form, parts } = formOf(data, name, shares),
    { points, count, flags, ends, members } = form,
    small = size === 'small',
    side = small ? 0 : 1
  const own = metrics(
      data,
      data.sources.map((_, s) => parts[members.indexOf(s)] ?? 0),
    ),
    near = kin.level[side]
  const even = clamp(dark, 0.96, 1.03)
  stem = (stem ?? kin.stem[side]) * even
  hair = (hair ?? kin.hair[side]) * even
  // Heights first. They tell how much the bars grow or shrink.
  const tall =
    scale * (small ? kin.xh / at(own.xh, near) : size === 'figure' ? kin.fig / at(own.fig, near) : 1)
  let y = level(own.hair[side], hair / tall)
  // Stems and the width depend on each other, so a few rounds settle both.
  const adv = [0, 1, 2].map((l) => parts.reduce((sum, share, m) => sum + share * form.adv[m][l], 0))
  let x = near,
    wide = 1
  for (let i = 0; i < 6; i++) {
    wide = width / at(adv, x)
    x = level(own.stem[side], stem / wide)
  }
  wide = width / at(adv, x)
  // Decided once for all weights of this letter.
  const key = parts.join()
  if (form.known?.key !== key) {
    const drawings = blend(form, parts, around(form))
    drawings.forEach((d, l) => (d.stem = at(own.stem[side], l)))
    const [light, regular, black] = drawings,
      known = plan(form, [regular, light, black])
    form.known = { key, drawings, plan: { ...known, tips: tips(form, known, regular) } }
  }
  const { drawings } = form.known
  /** One coordinate of all points at a weight. */
  const row = (level, axis, scale) => {
    const l = level < 1 ? 0 : 1,
      [a, b] = [drawings[l][axis], drawings[l + 1][axis]]
    return a.map((v, i) => (v + (b[i] - v) * (level - l)) * scale)
  }
  if (least) {
    form.known.gaps ??= gaps(form, drawings, bars)
    const thick = (y) => at(own.hair[side], y) * tall
    y = Math.max(
      roomy(form.known.gaps, least / tall, y, thick),
      Math.min(y, level(own.hair[side], (hair * THINNEST) / tall)),
    )
    hair = Math.min(hair, thick(y))
  }
  const xs = row(x, 'xs', wide),
    ys = row(y, 'ys', 1)
  if (small) {
    const xh = at(own.xh, y),
      asc = Math.max(xh + 1, at(own.asc, y)),
      desc = Math.min(-1, at(own.desc, y))
    for (let i = 0; i < count; i++) {
      const v = ys[i]
      if (v < 0) ys[i] = scale * (v / desc) * kin.desc
      else if (v <= xh) ys[i] = scale * (v / xh) * kin.xh
      else ys[i] = scale * (kin.xh + ((v - xh) / (asc - xh)) * (kin.asc - kin.xh))
    }
  } else if (tall !== 1) for (let i = 0; i < count; i++) ys[i] *= tall
  // What the drawings cannot give in very narrow or heavy cuts.
  const lack = stem - at(own.stem[side], x) * wide,
    [across, along] = [stem / at(own.stem[side], near), hair / at(own.hair[side], near)].map(
      (k) => (k * dark) / even,
    )
  steady(
    form,
    form.known.plan,
    { xs: row(near, 'xs', 1), ys: row(near, 'ys', 1) },
    { xs, ys },
    (nx, ny) => across * nx * nx + along * ny * ny,
    lack,
    at(own.stem[side], near),
    near,
  )
  hold(form, form.known.plan, { xs, ys }, stem, near, lack / 2)
  clear(form, form.known.plan, { xs, ys }, stem, lack / 2)
  align(form.known.plan, { xs, ys })
  let start = 0
  for (const end of ends) {
    smoothen(xs, ys, flags, start, end + 1)
    start = end + 1
  }
  return {
    count,
    ends,
    flags,
    on: Array.from(flags, (f) => (f === HANDLE ? 0 : 1)),
    form: form.index,
    made: { form, tips: form.known.plan.tips },
    advance: width,
    xs,
    ys,
    lack,
  }
}
