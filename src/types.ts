import * as engine from '../engine/design.js'
import * as links from '../engine/link.js'
export type Spec = {
  label: string
  group: string
  min: number
  max: number
  base: number
  unit: string
  hint: string
  tip: string
}
export type Move = [number, number]
export type Design = Record<string, any> & {
  name: string
  features: string[]
  locks: string[]
  glyphs: Record<string, Record<string, number>>
  points: Record<string, Record<string, Move>>
  pairs: Record<string, number>
}
/** Shares of the typefaces that letters are made from, and those that must not change. */
export type Mixture = Record<string, any> & { locks: string[] }
export type Look = Record<string, any> & { features: string[] }
export type Preset = { label: string; values: Look }
export type Segment = {
  x0: number
  y0: number
  x1: number
  y1: number
  x2: number
  y2: number
  q: boolean
}
export type Glyph = {
  name: string
  /** The drawing that points moved by hand belong to. A letter has several when typefaces build it differently. */
  places: string
  kind: string
  advance: number
  contours: Segment[][]
  points: { xs: ArrayLike<number>; ys: ArrayLike<number>; on: number[]; ends: number[] } | null
  parts?: { name: string; matrix: number[]; x: number; y: number }[]
  caps: { x: number; y: number; type: string; dir: Move; L: number }[]
  joins: { x: number; y: number; dx: number; dy: number; bend: number }[]
  counters: { x: number; y: number; w: number; h: number }[]
  metrics: { stem: number; hair: number; xh: number; cap: number; asc: number; desc: number }
}
export const controls = engine.controls as unknown as Record<string, Spec>
export const bearings = engine.bearings as unknown as Record<string, Spec>
export const specs: Record<string, Spec> = { ...controls, ...bearings }
export const groups = engine.groups as Record<string, string>
export const familyOnly = engine.familyOnly as string[]
export const needs = engine.needs as unknown as Record<string, [string, number]>
export const alternates = engine.alternates as unknown as Record<string, [string, string]>
export const presets = engine.designs as unknown as Preset[]
export const weights = engine.weights as unknown as Record<string, string>
/** The typefaces that letters can be mixed from. */
export const skeletons = engine.skeletons as string[]
export const remix = engine.remix as unknown as (
  d: Mixture,
  parts: Record<string, number>,
) => Record<string, number>
export const reshare = engine.reshare as unknown as (
  d: Mixture,
  wanted: Record<string, number>,
) => Record<string, number>
/** Parts from 0 to 1, with the base in front. */
export const shares = engine.shares as unknown as (d: Record<string, any>) => number[]
export const keys = Object.keys(controls)
export const parse = (value: unknown) => engine.parseDesign(value as any) as unknown as Design
/** From a link, settings, JSON or a message with one of them inside. */
export const readDesign = links.readDesign as unknown as (from: unknown, left?: string[]) => Design
export const { publicEditor } = links
export const toLine = links.toLine as unknown as (d: Design) => string
export const brief = links.brief as unknown as (d: Design) => Partial<Design>
export const mix = engine.blend as unknown as (a: Look, b: Look, t: number, whole?: boolean) => Look
export const withLocks = engine.withLocks as unknown as (d: Design, changes: object) => Design
export const lookOf = engine.look as unknown as (d: Design) => Look
/** What a design means that leaves something out. */
export const initial = parse(engine.initial)
/** What the editor shows first. */
export const opening = parse(engine.opening)
export const { normalizeName, slug } = engine as any as {
  normalizeName: (s: string) => string
  slug: (d: Design) => string
}
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
