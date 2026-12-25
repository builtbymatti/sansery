/** The typeface as a poster: a preview, and ways to save, copy or share it. */
import { $, all, btn, escape, input, notify, on } from './dom'
import { download } from './export'
import { sketch } from './live'
import { modal } from './modal'
import { doc } from './model'
import { initial, opening, same, slug } from './types'
import { picture } from '../engine/picture.js'

const choice = { layout: 'word', shape: 'wide' as 'wide' | 'square', swapped: false }
const layouts = { word: 'Word', letter: 'Letter', compare: 'Before and after' }
const shapes = { wide: 'Wide', square: 'Square' }

/** Safari draws long curves with too few corners. Cut into quarters, they come out round there too. */
const smooth = (svg: string) =>
  svg.replace(/ d="[^"]+"/g, (path) => {
    let x = 0,
      y = 0
    return path.replace(/([MLQ])([-\d. ]+)/g, (part, kind: string, list: string) => {
      const [a, b, c, d] = list.trim().split(' ').map(Number)
      if (kind !== 'Q') {
        ;[x, y] = [a, b]
        return part
      }
      const mix = (from: number, by: number, to: number, t: number, u: number) =>
        ((1 - t) * (1 - u) * from + (t + u - 2 * t * u) * by + t * u * to).toFixed(3)
      let out = ''
      for (let t = 0; t < 1; t += 0.25) {
        const u = t + 0.25
        out += `Q${mix(x, a, c, t, u)} ${mix(y, b, d, t, u)} ${mix(x, a, c, u, u)} ${mix(y, b, d, u, u)}`
      }
      ;[x, y] = [c, d]
      return out
    })
  })
async function toPng(svg: string) {
  const image = new Image()
  await new Promise((done, fail) => {
    image.onload = done
    image.onerror = () => fail(Error('This browser could not draw the picture.'))
    image.src = 'data:image/svg+xml,' + encodeURIComponent(smooth(svg))
  })
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  return new Promise<Blob>((done, fail) =>
    canvas.toBlob(
      (blob) => (blob ? done(blob) : fail(Error('This browser could not draw the picture.'))),
      'image/png',
    ),
  )
}
const canCopy = () => typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
/** The share sheet of a phone can hand a picture to any app. */
const canShare = () =>
  matchMedia('(hover: none)').matches &&
  !!navigator.canShare?.({ files: [new File([], 'a.png', { type: 'image/png' })] })

export function pictureDialog() {
  const d = doc.design
  // Without changes since the design was opened, it is compared with the one all others grow out of.
  const before = same(doc.start, d) ? initial : doc.start,
    // The first design of the editor is nobody's change.
    changed = ![before, opening].some((other) => same({ ...other, name: '' }, { ...d, name: '' }))
  if (!changed && choice.layout === 'compare') choice.layout = 'word'
  const light = () => (document.documentElement.dataset.theme === 'light') !== choice.swapped
  const draw = () =>
    picture(sketch, d, { ...choice, before, light: light(), text: input('#words').value })
  const file = () => `${slug(d)}-${choice.layout}.png`
  const group = (name: 'layout' | 'shape', label: string, list: Record<string, string>) =>
    `<div class="switch" role="group" aria-label="${label}">${Object.entries(list)
      .map(([k, text]) => `<button data-${name}="${k}">${text}</button>`)
      .join('')}</div>`
  const { compare, ...always } = layouts
  modal(
    'Save as picture',
    `<div id="preview" role="img" aria-label="Preview of the picture"></div>
 <div class="picture-bar">${group('layout', 'Layout', changed ? layouts : always)}${group('shape', 'Shape', shapes)}${btn('turn', 'invert', 'Swap black and white')}</div>
 <label class="over" for="words">Words</label><input class="field" id="words" maxlength="80" value="${escape(doc.sample)}" autocomplete="off" spellcheck="false"/>`,
    'Save picture',
    async () => {
      download(await toPng(draw()), file(), 'image/png')
      notify('Saved to your downloads')
    },
    'wide picture',
    canShare()
      ? '<button id="pass-on" class="flat">Share picture</button>'
      : canCopy()
        ? '<button id="pass-on" class="flat">Copy picture</button>'
        : '',
  )
  let frame = 0
  const show = () => {
    for (const b of all('[data-layout], [data-shape]', $('#dialog')))
      b.setAttribute(
        'aria-pressed',
        String(b.dataset.layout === choice.layout || b.dataset.shape === choice.shape),
      )
    frame ||= requestAnimationFrame(() => {
      frame = 0
      const box = document.querySelector('#preview')
      if (box) box.innerHTML = draw()
    })
  }
  for (const b of all('[data-layout], [data-shape]', $('#dialog')))
    b.onclick = () => {
      Object.assign(choice, b.dataset)
      show()
    }
  on('#turn', () => {
    choice.swapped = !choice.swapped
    show()
  })
  input('#words').oninput = show
  show()
  const other = document.querySelector<HTMLButtonElement>('#pass-on')
  if (!other) return
  const say = (text: string) => {
    const rest = other.textContent
    other.textContent = text
    setTimeout(() => (other.textContent = rest), 2400)
  }
  other.onclick = async () => {
    try {
      if (canShare()) {
        const files = [new File([await toPng(draw())], file(), { type: 'image/png' })]
        await navigator.share({ files })
      } else {
        // Safari only accepts the promise, not a picture that comes later.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(draw()) })])
        say('Copied')
      }
    } catch (err) {
      // Closing the share sheet is no failure.
      if ((err as Error).name !== 'AbortError')
        $('#error').textContent = 'That did not work here. Save the picture instead.'
    }
  }
}
