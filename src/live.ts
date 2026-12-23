/** Loads the engine and keeps an installed browser font in step with the design. */
import { openMasters } from '../engine/masters.js'
import { Studio } from '../engine/outline.js'
import { charmap, writeFont } from '../engine/font.js'
import mastersPath from '../engine/masters.bin?url'
import type { Design, Glyph } from './types'

type Masters = {
  glyphs: string[]
  cmap: Record<string, number>
  ids: Map<string, number>
  features: Record<string, Record<string, number>>
}
export type Engine = {
  m: Masters
  draw: (name: string, d: Design) => Glyph
  flatten: (name: string, d: Design) => Glyph['contours']
}
export let studio: Engine
/** A second studio for previews of other designs, so the main cache stays warm. */
export let sketch: Engine
export let packed: Uint8Array

export async function load() {
  const response = await fetch(mastersPath)
  if (!response.ok) throw Error('The drawing engine could not be loaded.')
  packed = new Uint8Array(await response.arrayBuffer())
  const masters = openMasters(packed)
  studio = new Studio(masters) as unknown as Engine
  sketch = new Studio(masters) as unknown as Engine
}
export const glyphIds = (design: Design, text: Iterable<string>) => {
  const map = charmap(studio.m, design.features) as Map<number, number>
  const out = new Set<number>()
  for (const ch of text) {
    const id = map.get(ch.codePointAt(0)!)
    if (id !== undefined) out.add(id)
  }
  return out
}
export function glyphName(design: Design, ch: string) {
  const id = (charmap(studio.m, design.features) as Map<number, number>).get(ch.codePointAt(0)!)
  return id === undefined ? null : studio.m.glyphs[id]
}
let serial = 0
/** One font family that is replaced with every change. */
export class LiveFont {
  private face: FontFace | null = null
  private ticket = 0
  private design: Design | null = null
  private has = new Set<number>()
  private idle = 0
  family = ''
  constructor(
    private property: string,
    private engine: () => Engine = () => studio,
    /** The element that carries the font variable. */
    private host: () => HTMLElement = () => document.querySelector<HTMLElement>('#workspace')!,
    /** Runs as the new letters appear. */
    private after: (design: Design) => void = () => {},
  ) {}
  /**
   * Make sure these words can be shown in this design. Once things are quiet the
   * rest follows, so dragging and typing never wait for letters nobody sees.
   */
  cover(design: Design, words: string, rest = '') {
    clearTimeout(this.idle)
    const missing = (ids: Set<number>) => {
      for (const id of ids) if (!this.has.has(id)) return true
      return false
    }
    const now = glyphIds(design, words)
    if (design !== this.design || missing(now)) this.update(design, now)
    if (!rest) return
    const later = glyphIds(design, words + rest)
    if (missing(later)) this.idle = window.setTimeout(() => this.update(design, later), 170)
  }
  private update(design: Design, only: Set<number>) {
    const ticket = ++this.ticket
    this.design = design
    this.has = only
    const data = writeFont(this.engine(), design, { only } as any)
    const family = 'Live' + ++serial
    const face = new FontFace(family, data as BufferSource, { display: 'block' })
    const show = () => {
      if (ticket !== this.ticket) return
      document.fonts.add(face)
      // Only the canvases use it, so the cards keep their computed styles.
      this.host().style.setProperty(this.property, family)
      this.after(design)
      const old = this.face
      this.face = face
      this.family = family
      // Keep the old face for a moment, so no frame is left without letters.
      if (old) setTimeout(() => document.fonts.delete(old), 60)
    }
    if (face.status === 'loaded') show()
    else return face.load().then(show)
  }
}
