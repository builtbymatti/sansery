/** Dialogs, the search box and file actions. */
import { $, all, escape, input, keyName, notify, on, pick, store } from './dom'
import { icon, type Icon } from './icons'
import { change, doc, open, recent, step } from './model'
import { download, exportFiles, saveLicense } from './export'
import { glyphName, sketch } from './live'
import { addPreset, applyLook, everyPreset, setFeature, word } from './rails'
import { reveal } from './dock'
import { setValue } from './values'
import { closeMenus, dialog, modal } from './modal'
import { copyMessage, onThisComputer } from './handoff'
import { pictureDialog } from './picture'
import { drawable, lacking } from '../engine/picture.js'
import { sources } from '../engine/sources.js'
import { bounds } from '../engine/geometry.js'
import { pathData, setLine } from '../engine/text.js'
import {
  alternates,
  groups,
  initial,
  normalizeName,
  parse,
  publicEditor,
  readDesign,
  slug,
  specs,
  weights,
  type Design,
  type Glyph,
} from './types'

function ask(title: string, value: string, action: string, done: (v: string) => void, more = '') {
  modal(
    title,
    `<input id="entry" class="field" aria-label="${title}" maxlength="40" value="${escape(value)}" required autofocus autocomplete="off" spellcheck="false"/>${more}`,
    action,
    () => done(input('#entry').value),
  )
  input('#entry').select()
}
const ago = (at: number) => {
  const min = Math.round((Date.now() - at) / 60000)
  return min < 1
    ? 'now'
    : min < 60
      ? min + ' min'
      : min < 1440
        ? Math.round(min / 60) + ' h'
        : Math.round(min / 1440) + ' d'
}
/** Typefaces that were open before, each with its own a. */
export function drawRecent() {
  const list = recent()
  $('#recent').innerHTML = list.length
    ? '<p>Recent</p>' +
      list
        .map(
          ({ design: d, at }, i) =>
            `<button role="menuitem" data-recent="${i}"><svg class="own" width="18" height="18" viewBox="19 22 22 22" aria-hidden="true"><path d="${word({ ...initial, ...d }, 'a', 60, 60)}"/></svg><span>${escape(d.name)}</span><small>${ago(at)}</small></button>`,
        )
        .join('') +
      '<hr>'
    : ''
  for (const b of all('[data-recent]'))
    b.onclick = () => {
      arrive(list[+b.dataset.recent!].design)
    }
}
export const rename = () =>
  ask('Rename typeface', doc.design.name, 'Rename', (s) => change({ name: normalizeName(s) }))
export const savePreset = () =>
  ask('Save as preset', doc.design.name, 'Save preset', (s) => addPreset(normalizeName(s)))
export const create = (then: (name: string) => void) =>
  ask(
    'New typeface',
    'Untitled Sans',
    'Create',
    (s) => {
      const name = normalizeName(s)
      open(
        parse({
          ...initial,
          ...everyPreset()[$<HTMLSelectElement>('#from').selectedIndex].values,
          name,
        }),
      )
      then(name)
    },
    `<label class="line" for="from"><span>Start from</span>${pick(
      'id="from"',
      everyPreset().map((p) => p.label),
    )}</label><p class="note">The current typeface stays in the menu under Recent.</p>`,
  )
export const saveDesign = () => {
  download(JSON.stringify(doc.design, null, 2) + '\n', slug(doc.design) + '.json', 'application/json')
  notify('Saved to your downloads')
}
/** A design from outside: a link, a message from the agent, a file, or an earlier visit. */
export function arrive(from: string | Design) {
  const missing: string[] = []
  open(readDesign(from, missing))
  if (missing.length) incomplete(missing, String(from))
  else notify(doc.design.name + ' is open', step)
}
export function incomplete(missing: string[], from = '') {
  const link = from.match(/#(name=[^\s"'<>)\]]+)/)?.[1]
  // An older editor on this computer, or one in a tab that was open for a while.
  const current = link && (onThisComputer || performance.now() > 60_000)
  modal(
    'Part of this design is missing',
    `<div class="about"><p>${escape(doc.design.name)} is open, but this editor could not read these parts of it:</p>
 <p><b>${missing.map((k) => escape(specs[k]?.label ?? k)).join(', ')}</b></p>
 <p>${current ? 'They may come from a newer version of Sansery, or the link is damaged.' : 'They may be damaged, or come from a newer version of Sansery.'}</p></div>`,
    current ? (onThisComputer ? 'Open it on www.sansery.com' : 'Load the newest editor') : '',
    () => {
      if (onThisComputer) window.open(publicEditor + '#' + link, '_blank', 'noopener')
      else {
        history.replaceState(null, '', location.pathname + location.search + '#' + link)
        location.reload()
      }
    },
  )
}
export const unreadable = () =>
  modal(
    'This design cannot be read',
    `<div class="about"><p>The link or text was cut off or changed on the way. Copy all of it again, or ask for a new one.</p><p>${escape(doc.design.name)} is still open.</p></div>`,
  )
export async function openFile(file: File) {
  try {
    if (file.size > 2_000_000) throw Error('This file is too large for a design.')
    arrive(await file.text())
  } catch (err) {
    notify(err instanceof SyntaxError ? 'This is not a Sansery design file.' : (err as Error).message)
  }
}
export function editText() {
  modal(
    'Edit as text',
    `<p>Every slider, alternate and letter edit in one file. You can also paste a link or a message from your agent here.</p><textarea id="json" aria-label="Design as text" class="field" rows="16" spellcheck="false">${escape(JSON.stringify(doc.design, null, 2))}</textarea><button id="copy" class="flat">Copy text</button>`,
    'Apply',
    () => change(readDesign($<HTMLTextAreaElement>('#json').value)),
  )
  on('#copy', async () => {
    const area = $<HTMLTextAreaElement>('#json')
    area.select()
    try {
      await navigator.clipboard.writeText(area.value)
      $('#copy').textContent = 'Copied'
    } catch {
      $('#copy').textContent = 'Selected, press ⌘C'
    }
  })
}
type Source = { name: string; copyright: string }
/** Every typeface with a link to the people who drew it. */
const named = (list: Source[]) =>
  list
    .map(
      ({ name, copyright }) =>
        `<a href="${copyright.match(/https:[^\s),]+/)![0]}" target="_blank" rel="noopener">${name}</a>`,
    )
    .join(', ')
    .replace(/, (?=<a[^>]*>[^<]*<\/a>$)/, ' and ')
export function about() {
  modal(
    'Sansery',
    `<div class="about"><p>A workshop for sans serifs that runs in your browser. What you draw stays there until you copy or export it.</p>
 <p>Write in the canvas, then drag the pictures on the cards. Each picture is a live cut of the letter part it changes. Open a letter to change it alone, down to single points.</p>
 <p>Letters are mixed from ${Object.keys(sources).length} open typefaces: ${named(Object.values(sources))}. Fonts you export stay under the <a href="https://openfontlicense.org" target="_blank" rel="noopener">SIL Open Font License 1.1</a>: use them anywhere, also commercially, just not under the names Mona or Josefin Sans.</p>
 <p>Agents can design here too. <code>npx -y sansery-mcp</code> gives them the same controls as an MCP server.</p></div>`,
  )
}
const mac = /Mac|iP/.test(navigator.platform)
const cmd = mac ? '⌘' : 'Ctrl '
export function shortcuts() {
  const sections: [string, [string, string][]][] = [
    [
      'Everywhere',
      [
        ['Find a control, letter or action', '/'],
        ['Word, Letter, Glyphs, Text', '1 2 3 4'],
        ['Surprise me', 'R'],
        ['Swap black and white', 'D'],
        ['Magnifier on the cards', 'M'],
        ['Undo', cmd + 'Z'],
        ['Redo', (mac ? '⇧' : 'Shift ') + cmd + 'Z'],
        ['Open a copied link', cmd + 'V'],
        ['Open file', cmd + 'O'],
        ['Save as file', cmd + 'S'],
        ['Export', cmd + 'E'],
      ],
    ],
    [
      'Word',
      [
        ['Edit the text', 'Enter'],
        ['Other sample words', '← →'],
        ['Compare with the start', 'hold \\'],
        ['Kern at the cursor', mac ? '⌥← ⌥→' : 'Alt ← →'],
        ['Height lines', 'G'],
        ['Outlines', 'O'],
        ['Save as picture', 'P'],
        ['Full screen', 'F'],
      ],
    ],
    [
      'Letter',
      [
        ['Move selected points', 'arrows'],
        ['Move by ten', 'Shift + arrows'],
        ['Next or previous point', '. ,'],
        ['Reset selected points', 'Delete'],
        ['Ignore snapping', 'hold ' + (mac ? '⌥' : 'Alt')],
        ['Show points', 'P'],
        ['Zoom', cmd + 'scroll'],
        ['Fit the letter', '0'],
      ],
    ],
  ]
  modal(
    'Keyboard shortcuts',
    `<div class="shortcuts">${sections.map(([title, list]) => `<section><h3>${title}</h3>${list.map(([label, key]) => `<p><span>${label}</span><kbd>${escape(key)}</kbd></p>`).join('')}</section>`).join('')}</div>`,
    '',
    undefined,
    'wider',
  )
}

const chosenWeights = new Set([400, 700])
/** A name that gets heavier from letter to letter, as everything between comes in one file. */
function rising(d: Design, text: string, w: number, h: number) {
  const chars = Array.from(text),
    last = Math.max(1, chars.length - 1),
    box = [Infinity, -Infinity],
    ink: [Glyph['contours'], number][] = []
  let x = 0
  chars.forEach((ch, i) => {
    const at = { ...d, weight: 200 + (700 * i) / last } as Design,
      line = setLine(sketch, at, ch)
    for (const g of line.glyphs) {
      const c = sketch.flatten(g.name, at)
      if (!c.length) continue
      const b = bounds(c)
      box[0] = Math.min(box[0], b[0] + x)
      box[1] = Math.max(box[1], b[2] + x)
      ink.push([c, x])
    }
    x += line.width
  })
  if (!ink.length) return ''
  const k = Math.min((h * 0.44) / 720, w / (box[1] - box[0])),
    { cap } = sketch.draw('H', d).metrics
  return ink
    .map(([c, at]) => pathData(c, w / 2 + (at - (box[0] + box[1]) / 2) * k, h / 2 + (cap / 2) * k, k))
    .join('')
}
export function exportDialog() {
  const d = doc.design
  const formats = [
    ['kit', 'Everything', 'This cut, the variable font and a test page'],
    ['variable', 'Variable font', 'All weights in one file, with italics if you like'],
    ['family', 'Family', 'Several weights as files of their own'],
    ['ttf', 'Desktop font', 'TTF, to install on a computer'],
    ['woff2', 'Web font', 'WOFF2, to use on a website'],
    ['svg', 'Text as vector', 'SVG outlines, for a logo'],
    ['html', 'Test page', 'One web page to try the font on'],
  ]
  modal(
    'Export',
    `<svg class="export-word" viewBox="0 0 560 110" aria-hidden="true"><path d=""/></svg>
  <label class="over" for="family">Font name</label><input class="field" id="family" maxlength="40" value="${escape(d.name)}" required autocomplete="off" spellcheck="false"/>
  <fieldset class="formats"><legend class="over">What do you need?</legend>${formats
    .map(
      ([value, label, hint], i) =>
        `<label class="choice"><input type="radio" name="format" value="${value}"${i ? '' : ' checked'}/><span>${label}<small>${hint}</small></span></label>`,
    )
    .join('')}</fieldset>
  <fieldset id="styles" hidden><div id="weights"><span class="over">Weights</span><div class="styles">${Object.entries(
    weights,
  )
    .map(([w, label]) => {
      const heavier = { ...d, weight: +w }
      return `<label><input type="checkbox" value="${w}"${chosenWeights.has(+w) ? ' checked' : ''}/><svg viewBox="0 0 60 60" aria-hidden="true"><path d="${word(heavier, 'a', 60, 60)}"/></svg><span>${label}</span></label>`
    })
    .join(
      '',
    )}</div></div><label class="line"><span>Add italics</span><input type="checkbox" class="tick" id="italics"/></label></fieldset>
  <div id="vector" hidden><label class="over" for="vector-text">Text</label><input class="field" id="vector-text" maxlength="125" value="${escape(doc.sample)}" autocomplete="off" spellcheck="false"/></div>
  <p class="note">Only want to show it? <button id="to-picture">Save a picture</button></p>
  <p class="note">Free to use and share under the SIL Open Font License. <button id="ofl">Save license</button></p>`,
    'Download',
    async () => {
      const { next, format, options } = chosen()
      $('#submit').textContent = 'Drawing the font'
      await exportFiles(next, format, options)
      if (next.name !== doc.design.name) change({ name: next.name })
      notify('Download started')
    },
    'wide',
    `<button id="hand-over" class="flat" title="Copies a message with these choices and the link">Let your agent build it instead</button>`,
  )
  function chosen() {
    const next = parse({ ...doc.design, name: input('#family').value })
    const format = input('input[name="format"]:checked').value
    const styles = all<HTMLInputElement>('.styles input:checked').map((n) => +n.value)
    if (format === 'family' && !styles.length) throw Error('Choose at least one weight.')
    const text = input('#vector-text').value.normalize('NFC')
    const reason = format === 'svg' && lacking(sketch, next, text)
    if (reason) throw Error(reason)
    const italics = ['family', 'variable'].includes(format) && input('#italics').checked
    return { next, format, options: { styles, italics, text } }
  }
  on('#hand-over', () => {
    try {
      const { next, format, options } = chosen()
      if (next.name !== doc.design.name) change({ name: next.name })
      dialog().close()
      copyMessage(next, { format, ...options })
    } catch (err) {
      $('#error').textContent = (err as Error).message
    }
  })
  const show = () => {
    const format = input('input[name="format"]:checked').value
    $('#styles').hidden = !['family', 'variable'].includes(format)
    $('#weights').hidden = format !== 'family'
    $('#vector').hidden = format !== 'svg'
    const text = drawable(sketch, d, input(format === 'svg' ? '#vector-text' : '#family').value),
      set = format === 'variable' ? rising : word
    $('.export-word path').setAttribute('d', text && set(d, text, 540, 110))
    $('.export-word path').setAttribute('transform', 'translate(10 0)')
  }
  for (const n of all<HTMLInputElement>('.formats input')) n.onchange = show
  for (const n of all<HTMLInputElement>('.styles input'))
    n.onchange = () => (n.checked ? chosenWeights.add(+n.value) : chosenWeights.delete(+n.value))
  input('#family').oninput = input('#vector-text').oninput = show
  on('#ofl', () => saveLicense(doc.design))
  on('#to-picture', pictureDialog)
  show()
}

/** Everyday words that lead to a control. */
const also: Record<string, string> = {
  geometric: 'circle round modernist bauhaus futuristic',
  deco: 'art nouveau vintage elegant low theatre',
  classic: 'roman old style book elegant literary',
  humanist: 'calligraphic pen warm friendly organic',
  soft: 'gentle calm warm quiet',
  gothic: 'american news newspaper sturdy plain',
  grotesque: 'swiss modern brutal closed',
  quirky: 'french odd character playful strange unusual',
  highway: 'road signs signage traffic',
  square: 'techno sport boxy machine rounded rectangle',
  poster: 'tall narrow condensed headline',
  wide: 'broad extended stretched',
  weight: 'bold thick thin heavy light black fat',
  width: 'narrow wide condensed extended stretch',
  grade: 'bold dark mode heavier',
  slant: 'italic oblique lean tilt angle',
  optical: 'size text display headline small print',
  xHeight: 'lowercase small letters tall',
  capHeight: 'uppercase capitals tall numbers',
  ascender: 'tall parts top b d h l',
  descender: 'tails bottom g p y',
  waist: 'middle crossbar height a e r',
  squareness: 'square boxy superellipse round curves techno',
  aperture: 'open closed mouth c e s a gap',
  contrast: 'thick thin strokes elegant',
  stress: 'axis pen angle tilt calligraphy',
  terminal: 'ends cut finish flat angled c s',
  stemCut: 'angled tops slice pen',
  roundness: 'rounded soft ends pill bubble friendly',
  flare: 'swell taper flared chisel',
  traps: 'notch cuts joins ink',
  trapWidth: 'notch wedge',
  trapShape: 'notch blunt pointed',
  inner: 'fillet inside radius soft joins',
  corner: 'rounded radius soft edges',
  cornerShape: 'chamfer bevel squircle sliced',
  serif: 'slab feet serifs',
  serifWeight: 'slab thickness feet',
  bracket: 'serif curve',
  dots: 'period i j tittle punctuation',
  stencil: 'gap bridge spray army',
  spacing: 'tracking letter spacing tight loose',
  kerning: 'pairs av to',
  wordSpace: 'space bar words',
  mono: 'code fixed width typewriter',
}
const groupIcon: Record<string, Icon> = {
  skeleton: 'skeleton',
  shape: 'outline',
  heights: 'guides',
  curves: 'curves',
  ends: 'ends',
  joins: 'joins',
  serifs: 'serifs',
  space: 'space',
}
type Entry = { label: string; note: string; words: string; run: () => void; icon: Icon; key?: string }
let actions: Entry[] = []
export const setActions = (list: [string, Icon, string, () => void, string?][]) =>
  (actions = list.map(([label, icon, words, run, key]) => ({ label, icon, words, run, key, note: '' })))
function entries(query: string, openLetter: (c: string) => void): Entry[] {
  const q = query.trim().toLowerCase(),
    found = q.match(/^(.*?)\s*(?:to\s+)?([-−]?\d+)\s*[%°]?$/)
  const text = found?.[1] ? found[1] : q,
    number = found?.[1] ? Number(found[2].replace('−', '-')) : null
  const list: Entry[] = []
  const chars = Array.from(query.trim())
  if (chars.length === 1 && glyphName(doc.design, chars[0]))
    list.push({
      label: 'Open the letter ' + chars[0],
      note: 'Letter',
      icon: 'points',
      words: '',
      run: () => openLetter(chars[0]),
    })
  const controls = Object.entries(specs)
    .filter(([k]) => k !== 'left' && k !== 'right')
    .map(([k, s]): Entry => ({
      label:
        number === null
          ? s.label
          : `Set ${s.label.toLowerCase()} to ${Math.min(s.max, Math.max(s.min, number))}${s.unit}`,
      note: number === null ? s.hint : groups[s.group],
      icon: groupIcon[s.group],
      words: `${s.label} ${s.hint} ${also[k] ?? ''} ${groups[s.group]}`,
      run: () => {
        reveal(k)
        if (number !== null) setValue(k, number)
      },
    }))
  const rest: Entry[] =
    number !== null
      ? []
      : [
          ...actions,
          ...everyPreset().map((p) => ({
            label: p.label,
            note: 'Preset',
            icon: 'presets' as Icon,
            words: p.label + ' preset style',
            run: () => applyLook(p.values),
          })),
          ...Object.entries(alternates).map(([k, [ch, label]]) => ({
            label,
            note: doc.design.features.includes(k) ? 'Turn off' : 'Turn on',
            icon: 'swap' as Icon,
            words: `${label} alternate letter ${ch}${k === 'liga' ? ' joined fl ff arrows' : ''}`,
            run: () => setFeature(k, !doc.design.features.includes(k)),
          })),
        ]
  const parts = text.split(/\s+/).filter(Boolean)
  const score = (e: Entry) => {
    const label = e.words.toLowerCase(),
      all = label.split(/[\s,-]+/)
    let total = 0
    for (const p of parts) {
      const at = all.findIndex((w) => w.startsWith(p))
      if (at < 0) return 0
      total += e.label.toLowerCase().startsWith(p) ? 100 : 40 - Math.min(at, 30)
    }
    return total
  }
  const pool = [...controls, ...rest]
  if (!parts.length) return pool.slice(0, 40)
  const ranked = pool.map((e) => [score(e), e] as const).filter(([s]) => s > 0)
  return [...list, ...ranked.sort((a, b) => b[0] - a[0]).map(([, e]) => e)].slice(0, 40)
}
export function find(openLetter: (c: string) => void) {
  closeMenus()
  const box = dialog()
  box.className = 'finder'
  box.innerHTML = `<div class="finder-head">${icon('search')}<input id="query" role="combobox" aria-expanded="true" aria-controls="results" aria-label="Find a control, letter or action" placeholder="Try rounded, narrow, or weight 700" autocomplete="off" autocapitalize="off" spellcheck="false"/></div><div id="results" role="listbox" aria-label="Results"></div>`
  let list: Entry[] = [],
    at = 0
  const query = input('#query')
  const run = (i: number) => {
    const entry = list[i]
    if (!entry) return
    box.close()
    entry.run()
  }
  const point = (i: number) => {
    at = Math.max(0, Math.min(list.length - 1, i))
    for (const [n, node] of all('[role="option"]', box).entries()) {
      node.setAttribute('aria-selected', String(n === at))
      if (n === at) {
        query.setAttribute('aria-activedescendant', node.id)
        node.scrollIntoView({ block: 'nearest' })
      }
    }
  }
  const draw = () => {
    list = entries(query.value, openLetter)
    $('#results').innerHTML = list.length
      ? list
          .map(
            (e, i) =>
              `<div role="option" id="hit-${i}" data-hit="${i}">${icon(e.icon, 18)}<span>${escape(e.label)}</span>${e.key ? `<kbd>${keyName(e.key)}</kbd>` : `<small>${escape(e.note)}</small>`}</div>`,
          )
          .join('')
      : '<p>Nothing by that name. Try thick, open, corner or space.</p>'
    for (const node of all('[data-hit]')) {
      node.onclick = () => run(+node.dataset.hit!)
      node.onpointermove = () => +node.dataset.hit! !== at && point(+node.dataset.hit!)
    }
    point(0)
  }
  query.oninput = draw
  query.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      run(at)
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      point(at + (e.key === 'ArrowDown' ? 1 : -1))
    }
  }
  if (!box.open) box.showModal()
  draw()
  query.focus()
}
export { store }
