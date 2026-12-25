import './style.css'
import { startTips } from './tips'
import { layout, legal } from './layout'
import { $, all, calm, hush, input, notify, on } from './dom'
import { icon } from './icons'
import { canRedo, canUndo, change, commit, doc, onPaint, onSave, repaint, restore, step } from './model'
import { load, packed } from './live'
import { closeCardMenu, startDock } from './dock'
import { compare, cycle, selectText, setSample, sizeMenu, startSpecimen } from './specimen'
import { enter, leave, letterKey, letterKeyUp, openLetter, startLetter } from './letter'
import { startSheets } from './sheets'
import { railHandlers, startRails, surprise } from './rails'
import * as dialogs from './dialogs'
import { closeMenus } from './modal'
import { copyLink, copyMessage, copySettings } from './handoff'
import { pictureDialog } from './picture'

type View = 'editor' | 'letter' | 'glyphs' | 'text'
const root = document.documentElement
let view: View = 'editor'

/** Your agent, or anyone else, sent a link with a design inside. */
function fromLink() {
  if (!location.hash.includes('=')) return
  try {
    dialogs.arrive(location.hash)
  } catch {
    // The address stays as it is, so the link is not lost.
    return dialogs.unreadable()
  }
  history.replaceState(null, '', location.pathname + location.search)
}
function start() {
  $('#app').innerHTML = layout
  try {
    const missing = restore()
    if (missing.length) dialogs.incomplete(missing)
  } catch {
    notify('The last session could not be restored')
  }
  fromLink()
  // A second link pasted into the same tab only changes the part after #.
  window.addEventListener('hashchange', fromLink)
  startTips()
  startRails()
  startDock(railHandlers)
  startSpecimen(
    () => view === 'editor',
    (ch) => openAny(ch),
  )
  startLetter(() => view === 'letter')
  const drawGlyphs = startSheets(
    () => view,
    (ch) => {
      show('letter')
      openLetter(ch)
    },
  )

  function show(next: View) {
    if (view === 'letter' && next !== 'letter') leave()
    view = next
    for (const b of all('[data-view]')) {
      const current = b.dataset.view === next
      b.setAttribute('aria-pressed', String(current))
      $('#' + b.dataset.view!).hidden = !current
    }
    slideNav()
    if (next === 'letter') enter()
    if (next === 'glyphs') drawGlyphs()
    repaint()
  }
  /** The bar below the views travels to the current one. */
  function slideNav() {
    const b = $('nav [aria-pressed="true"]')
    if (!b) return
    $('#here').style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`
  }
  for (const b of all('[data-view]')) b.onclick = () => show(b.dataset.view as View)
  new ResizeObserver(slideNav).observe($('nav'))
  document.fonts.ready.then(slideNav)

  const openAny = (ch: string) => {
    show('letter')
    openLetter(ch)
  }
  const finder = () => dialogs.find(openAny)
  const reset = () => {
    change({ ...doc.start, name: doc.design.name, locks: doc.design.locks })
    notify('Back to where you started', step)
  }
  function theme() {
    const light = root.dataset.theme !== 'light'
    root.dataset.theme = light ? 'light' : 'dark'
    paintTheme()
    try {
      localStorage.setItem('sansery.theme', root.dataset.theme)
    } catch {}
    repaint()
  }
  const paintTheme = () =>
    $('meta[name="theme-color"]').setAttribute(
      'content',
      getComputedStyle(root).getPropertyValue('--panel').trim(),
    )
  paintTheme()
  function expand() {
    const active = root.classList.toggle('focus')
    const b = $('#expand')
    b.innerHTML = icon(active ? 'unfocus' : 'focus')
    b.title = active ? 'Leave full screen (Esc)' : 'Full screen canvas (F)'
    b.setAttribute('aria-label', b.title)
    b.setAttribute('aria-pressed', String(active))
  }
  function menu(id: string) {
    const panel = $(id + '-menu'),
      opening = panel.hidden
    closeMenus()
    if (!opening) return
    hush()
    if (id === '#project') dialogs.drawRecent()
    panel.hidden = false
    $(id).setAttribute('aria-expanded', 'true')
    $('button', panel).focus({ preventScroll: true })
  }

  on('#undo', () => step())
  on('#redo', () => step(true))
  on('#theme', theme)
  on('#swap', () => {
    closeMenus()
    theme()
  })
  on('#expand', expand)
  on('#shuffle', surprise)
  on('#reset', reset)
  on('#find', finder)
  on('#project', () => menu('#project'))
  on('#size', () => ($('#size-menu').hidden ? sizeMenu(() => menu('#size')) : closeMenus()))
  on('#rename', dialogs.rename)
  const create = () =>
    dialogs.create((name) => {
      setSample(name.split(' ')[0])
      show('editor')
    })
  on('#new', create)
  on('#open', () => input('#upload').click())
  input('#upload').onchange = async () => {
    const file = input('#upload').files?.[0]
    if (file) await dialogs.openFile(file)
    input('#upload').value = ''
  }
  on('#save', dialogs.saveDesign)
  on('#recipe', dialogs.editText)
  on('#save-picture', pictureDialog)
  on('#picture', pictureDialog)
  on('#hand', () => menu('#hand'))
  on('#hand-message', () => copyMessage())
  on('#hand-link', copyLink)
  on('#hand-settings', copySettings)
  on('#help', dialogs.shortcuts)
  on('#about', dialogs.about)
  if (legal) on('#legal', () => window.open(legal, '_blank', 'noopener'))
  on('#brand', dialogs.about)
  on('#export', dialogs.exportDialog)
  on('#save-preset', dialogs.savePreset)
  dialogs.setActions([
    [
      'Export',
      'upload',
      'export download font family web desktop svg logo save',
      dialogs.exportDialog,
      '⌘E',
    ],
    ['Copy for agent', 'message', 'copy message agent build share', () => copyMessage()],
    ['Copy link', 'link', 'copy link share url agent', copyLink],
    ['Copy settings', 'sliders', 'copy settings parameters json agent', copySettings],
    ['Rename', 'rename', 'rename name title typeface', dialogs.rename],
    ['New typeface', 'fresh', 'new typeface create blank', create],
    ['Open file', 'folder', 'open file design json load', () => $('#open').click(), '⌘O'],
    ['Save as file', 'download', 'save as file design json backup', dialogs.saveDesign, '⌘S'],
    [
      'Save as picture',
      'picture',
      'save as picture image png poster post share x twitter before after',
      pictureDialog,
      'P',
    ],
    ['Edit as text', 'braces', 'edit as text json code agent paste', dialogs.editText],
    ['Save as preset', 'presets', 'save as preset keep', dialogs.savePreset],
    ['Surprise me', 'shuffle', 'surprise random shuffle idea', surprise, 'R'],
    ['Back to where you started', 'reset', 'back start reset original', reset],
    ['Swap black and white', 'invert', 'swap black white theme dark light mode invert', theme, 'D'],
    ['Word', 'rename', 'word view canvas', () => show('editor'), '1'],
    ['Letter', 'points', 'letter view points nodes outline edit glyph', () => show('letter'), '2'],
    ['Glyphs', 'presets', 'glyphs view all letters characters', () => show('glyphs'), '3'],
    ['Text', 'alignLeft', 'text view paragraph reading sizes', () => show('text'), '4'],
    ['Keyboard shortcuts', 'keyboard', 'keyboard shortcuts keys help', dialogs.shortcuts, '?'],
  ])
  const box = $<HTMLDialogElement>('#dialog')
  box.addEventListener('pointerdown', (e) => {
    if (e.target === box) box.close()
  })
  document.addEventListener('pointerdown', (e) => {
    const node = e.target as Element
    if (!node.closest('[aria-haspopup], .menu')) closeMenus()
    if (!node.closest('#card-menu, .grip')) closeCardMenu()
  })
  for (const m of ['#project-menu', '#size-menu', '#hand-menu'])
    $(m).addEventListener('click', closeMenus)
  window.addEventListener('pagehide', commit)
  // Designs can be dropped anywhere.
  document.addEventListener('dragover', (e) => e.preventDefault())
  document.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files[0]
    if (!file) return
    e.preventDefault()
    dialogs.openFile(file)
  })

  // A link or a message from the agent opens wherever it is pasted.
  document.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text/plain') ?? '',
      at = e.target as Element
    if (box.open || at.closest?.('input, textarea') || !/name=|"name"\s*:|#design=/.test(text)) return
    try {
      dialogs.arrive(text)
      e.preventDefault()
    } catch {
      if (!at.closest?.('[contenteditable]')) dialogs.unreadable()
    }
  })

  const history_ = () => {
    $<HTMLButtonElement>('#undo').disabled = !canUndo()
    $<HTMLButtonElement>('#redo').disabled = !canRedo()
  }
  onSave(history_)
  history_()
  let named = ''
  onPaint(() => {
    if (doc.design.name === named) return
    named = doc.design.name
    $('#name').textContent = named
    document.title = named + ' · Sansery'
  })

  document.addEventListener('keydown', (e) => {
    if (box.open || e.isComposing) return
    if (e.key === 'Escape') {
      if ($('.menu:not([hidden])')) {
        const from =
          $('[aria-expanded="true"]') ?? $(`[data-key="${$('#card-menu').dataset.key}"] .grip`)
        closeMenus()
        closeCardMenu()
        from?.focus({ preventScroll: true })
        return
      }
      if (root.classList.contains('focus')) return expand()
    }
    const el = e.target as HTMLElement,
      k = e.key.toLowerCase()
    if ((e.metaKey || e.ctrlKey) && !e.altKey) {
      const typing = el.isContentEditable || el.matches('input:not([type=range]), textarea')
      if (k === 'z' && typing && !el.closest('#sample')) return
      const run = {
        z: () => step(e.shiftKey),
        y: () => step(true),
        s: dialogs.saveDesign,
        o: () => $('#open').click(),
        e: dialogs.exportDialog,
        k: finder,
      }[k]
      if (!run) return
      e.preventDefault()
      return run()
    }
    if (el.isContentEditable || el.matches('input:not([type=range]), textarea, select')) return
    const list = el.closest('.menu')
    if (list && (k === 'arrowdown' || k === 'arrowup')) {
      e.preventDefault()
      const items = all<HTMLButtonElement>('button:not([hidden]):not(:disabled)', list)
      items[
        (items.indexOf(el as HTMLButtonElement) + (k === 'arrowdown' ? 1 : -1) + items.length) %
          items.length
      ].focus()
      return
    }
    // Sliders and buttons keep their own keys.
    const plain = !el.matches('input') && !el.closest('.menu')
    if (
      view === 'letter' &&
      plain &&
      !(el.closest('button') && (k === ' ' || k === 'enter')) &&
      !el.closest('#dock') &&
      letterKey(e)
    )
      return e.preventDefault()
    if (e.altKey) return
    const views: Record<string, View> = { '1': 'editor', '2': 'letter', '3': 'glyphs', '4': 'text' }
    if (views[k]) return show(views[k])
    if (k === '/') {
      e.preventDefault()
      return finder()
    }
    if (k === '?') return dialogs.shortcuts()
    if (k === 'm') return $('#loupe').click()
    if (k === 'd') return theme()
    if (k === 'r') return surprise()
    if (view !== 'editor') return
    if (k === '\\' && !e.repeat) compare(true)
    if (k === 'g') $('#metrics').click()
    if (k === 'f') expand()
    if (k === 'o') $('#outline').click()
    if (k === 'p') pictureDialog()
    if (!plain || el.closest('.rail, .tools')) return
    if (k === 'arrowleft' || k === 'arrowright') {
      e.preventDefault()
      cycle(k === 'arrowleft' ? -1 : 1)
    }
    if (k === 'enter' && !el.closest('button')) {
      e.preventDefault()
      selectText()
    }
  })
  document.addEventListener('keyup', (e) => {
    letterKeyUp(e)
    if (e.key === '\\' && doc.shown !== doc.design && view === 'editor') compare(false)
  })
  show('editor')
  // The bar appears in place, it only travels between views.
  requestAnimationFrame(() => $('#here').classList.add('ready'))
}
load()
  .then(start)
  .catch((err) => {
    console.error(err)
    $('#app').innerHTML =
      '<p class="failed">Sansery could not start. Reload the page, or try a current browser.</p>'
  })
export { calm, packed }
