/** Glyph overview and running text. */
import { $, all, escape, on } from './dom'
import { doc, onPaint, repaint, save } from './model'
import { glyphName, studio } from './live'
import { live } from './specimen'
import { reshaped, stem } from '../engine/outline.js'
import type { Design } from './types'

let list: string[] = [],
  proof = 'read',
  shown: Design | null = null
const edited = (d: Design, ch: string) => {
  const name = glyphName(d, ch)
  return Boolean(name && (reshaped(d.points, name).length || d.glyphs[stem(name)]))
}
function choose() {
  const kind = $<HTMLSelectElement>('#category').selectedIndex
  list = Object.keys(studio.m.cmap)
    .map((cp) => String.fromCodePoint(+cp))
    .filter((c) => {
      if (/[\s\p{C}\p{M}]/u.test(c)) return false
      return [
        /[a-zA-Z0-9]/.test(c),
        /\p{L}/u.test(c) && !/[a-zA-Z]/.test(c),
        /\p{N}/u.test(c),
        /[\p{P}\p{S}]/u.test(c),
        true,
        edited(doc.design, c),
      ][kind]
    })
  if (kind === 0)
    list.sort(
      (a, b) =>
        Number(/\d/.test(a)) - Number(/\d/.test(b)) || Number(/[a-z]/.test(a)) - Number(/[a-z]/.test(b)),
    )
}
function drawGrid(open: (ch: string) => void) {
  choose()
  $('#grid').innerHTML = list.length
    ? list
        .map(
          (c) =>
            `<button data-char="${escape(c)}" aria-label="${escape(c)}" title="U+${c.codePointAt(0)!.toString(16).padStart(4, '0').toUpperCase()}"><span>${escape(c)}</span></button>`,
        )
        .join('')
    : '<p>No letter has its own edits yet. Open one in the letter view and move a point or a slider.</p>'
  for (const b of all('#grid button')) b.onclick = () => open(b.dataset.char!)
  $('#tally').textContent = list.length + (list.length === 1 ? ' character' : ' characters')
  shown = null
  repaint()
}
/** Only cells on screen are drawn while a slider moves. The rest follows when it rests. */
function onScreen() {
  const box = $('#glyphs').getBoundingClientRect(),
    cells = all('#grid button')
  if (!cells.length) return ''
  const first = cells[0].getBoundingClientRect(),
    grid = $('#grid').getBoundingClientRect()
  const columns = Math.max(1, Math.round(grid.width / first.width))
  const from = Math.max(0, Math.floor((box.top - first.top) / first.height) - 1) * columns,
    to = (Math.ceil((box.bottom - first.top) / first.height) + 1) * columns
  return list.slice(from, to).join('')
}
export function startSheets(view: () => string, open: (ch: string) => void) {
  $('#category').onchange = () => drawGrid(open)
  $('#glyphs').addEventListener('scroll', () => repaint(), { passive: true })
  onPaint((d) => {
    if (view() !== 'glyphs') return
    live.cover(d, onScreen(), list.join(''))
    if (d === shown) return
    shown = d
    for (const b of all('#grid button')) b.classList.toggle('edited', edited(d, b.dataset.char!))
  })
  const drawSizes = () => {
    $('#cascade').innerHTML = [120, 88, 64, 48, 36, 28, 24, 20, 16, 14, 12, 10]
      .map(
        (v) =>
          `<div style="--px:${v}px"><small>${v}</small><p contenteditable="plaintext-only" spellcheck="false" aria-label="Sample at ${v} pixels">${escape(doc.phrase)}</p></div>`,
      )
      .join('')
    for (const p of all('#cascade p')) {
      p.oninput = () => {
        doc.phrase = (p.textContent ?? '').replace(/\n/g, ' ').slice(0, 400)
        for (const other of all('#cascade p')) if (other !== p) other.textContent = doc.phrase
        repaint()
        save()
      }
      p.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault()
          p.blur()
        }
      }
    }
  }
  const setProof = (which: string) => {
    proof = which
    for (const b of all('[data-proof]'))
      b.setAttribute('aria-pressed', String(b.dataset.proof === which))
    $('#read').hidden = which !== 'read'
    $('#cascade').hidden = which !== 'sizes'
    repaint()
  }
  for (const b of all('[data-proof]'))
    on(`[data-proof="${b.dataset.proof}"]`, () => setProof(b.dataset.proof!))
  $('#read').oninput = () => repaint()
  drawSizes()
  onPaint((d) => {
    if (view() === 'text') live.cover(d, proof === 'read' ? ($('#read').textContent ?? '') : doc.phrase)
  })
  return () => drawGrid(open)
}
