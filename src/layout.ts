import { icon } from './icons'
import { btn, item, keyName, pick } from './dom'
import { alternates, bearings, controls, groups, specs } from './types'

const rule = (cls: string, label: string, tip = '') =>
  `<div class="rule ${cls}"><span${tip ? ` title="${tip}"` : ''}>${label}</span></div>`
const card = (k: string) => {
  const { label, min, max, unit, tip, hint } = specs[k]
  return `<div class="axis" data-key="${k}">
  <div class="axis-label"><button class="grip" aria-label="Options for ${label}" title="Click for options, drag to sort">${icon('grip', 18)}</button><label for="${k}" title="${tip}">${label}</label>
    <button class="hold" aria-label="Lock ${label}" title="Lock this value" aria-pressed="false">${icon('open', 16)}</button>
    <div class="numeric"><input type="text" inputmode="numeric" id="${k}-value" aria-label="${label} value" maxlength="5" spellcheck="false" autocomplete="off"/><span>${unit}</span></div>
  </div>
  <div class="window" data-key="${k}" aria-hidden="true">
    <svg class="cut" viewBox="0 0 200 116" preserveAspectRatio="xMidYMid slice">
      <g class="cut-drawing" id="cut-${k}"></g>
      <defs><clipPath id="mask-${k}"><circle r="39" cx="100" cy="58"/></clipPath></defs>
      <g class="glass" clip-path="url(#mask-${k})"><circle class="backing" r="39" cx="100" cy="58"/><use href="#cut-${k}"/></g>
      <circle class="rim" cx="100" cy="58" r="39"/>
    </svg>
  </div>
  <div class="notes"><div class="explain" id="hint-${k}">${hint}</div><button class="back" aria-label="Reset ${label}" hidden>${icon('reset', 16)}<span></span></button></div>
  <div class="track"><input type="range" aria-describedby="hint-${k}" id="${k}" min="${min}" max="${max}" step="1" title="Double-click to reset"/></div>
</div>`
}
/** One card for all typefaces that letters are mixed from. */
const atlas = `<div class="mixer" id="atlas">
  <div class="atlas-head"><span>Skeleton</span>
    <button class="back" aria-label="Reset the skeleton" hidden>${icon('reset', 16)}</button>
    <button id="shares" aria-expanded="false"><span></span>${icon('sliders', 16)}</button>
    <button class="hold" aria-label="Lock the skeleton" aria-pressed="false">${icon('open', 16)}</button>
  </div>
  <div id="field-of-type"><button id="aim" role="slider" aria-label="Skeleton, a mix of typefaces" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"></button></div>
</div>`
/** The usual drawing of a letter, or letters that stay apart. */
const plain = (ch: string) => (ch.length > 1 ? 'Every letter apart' : 'Standard ' + ch)
const extra: Record<string, string> = { liga: 'Ligatures, and arrows typed as -> or <-' }
/** Where the imprint is. Only the editor on sansery.com has one. */
export const legal = document.querySelector<HTMLMetaElement>('meta[name=legal]')?.content
export const layout = `
<header>
  <div class="identity">
    <button id="brand" title="About Sansery" aria-label="About Sansery">
      <svg class="logo" viewBox="0 0 48 48" fill="currentColor" aria-hidden="true"><path d="M0 0H48V7L12 15V22.5L48 14.5V48H0V41L36 33V25.5L0 33.5Z"/></svg>
      <span>Sansery</span>
    </button>
    <i class="sep"></i>
    <button id="project" aria-haspopup="menu" aria-expanded="false"><span id="name"></span>${icon('chevron', 16)}</button>
    <div id="project-menu" class="menu" role="menu" aria-label="Typeface" hidden>
      ${item('id="rename"', 'rename', 'Rename')}
      ${item('id="new"', 'fresh', 'New typeface')}
      <hr>
      <div id="recent" role="group" aria-label="Recent typefaces"></div>
      ${item('id="open"', 'folder', 'Open file', { key: '⌘O' })}
      ${item('id="save"', 'download', 'Save as file', { key: '⌘S' })}
      ${item('id="save-picture"', 'picture', 'Save as picture', { key: 'P' })}
      ${item('id="recipe"', 'braces', 'Edit as text')}
      <hr>
      ${item('id="swap"', 'invert', 'Swap black and white', { key: 'D' })}
      ${item('id="help"', 'keyboard', 'Keyboard shortcuts', { key: '?' })}
      ${item('id="about"', 'mark', 'About Sansery')}
      ${legal ? item('id="legal"', 'sheet', 'Imprint and privacy') : ''}
    </div>
    <input hidden id="upload" type="file" accept=".json,application/json"/>
  </div>
  <nav aria-label="View">
    <button data-view="editor">Word</button>
    <button data-view="letter">Letter</button>
    <button data-view="glyphs">Glyphs</button>
    <button data-view="text">Text</button>
    <i id="here" aria-hidden="true"></i>
  </nav>
  <div class="actions">
    ${btn('undo', 'undo', 'Undo (⌘Z)')}${btn('redo', 'redo', 'Redo (⇧⌘Z)')}
    <i class="sep"></i>
    ${btn('theme', 'invert', 'Swap black and white (D)')}
    <button id="hand" aria-haspopup="menu" aria-expanded="false" aria-label="Copy for agent" title="Copy this design for your agent">${icon('copy')}<span>Copy for agent</span></button>
    <div id="hand-menu" class="menu" role="menu" aria-label="Copy for agent" hidden>
      ${item('id="hand-message"', 'message', 'Message', { hint: 'The link and the request to build the font' })}
      ${item('id="hand-link"', 'link', 'Only the link', { hint: 'Opens this design in the editor' })}
      ${item('id="hand-settings"', 'sliders', 'Only the settings', { hint: 'The same design as JSON' })}
    </div>
    <button class="primary" id="export" title="${keyName('Export fonts (⌘E)')}">Export</button>
  </div>
</header>
<main>
 <div id="workspace">
  <section id="editor" aria-label="Word">
    <div class="bar">
      <div class="group">
        <button id="size" aria-haspopup="menu" aria-expanded="false" title="Preview size"><span id="size-label"></span>${icon('chevron', 16)}</button>
        <div class="menu" id="size-menu" role="menu" aria-label="Preview size" hidden></div>
        <i class="sep"></i>
        ${btn('align-left', 'alignLeft', 'Align left')}${btn('align-center', 'alignCenter', 'Align center')}${btn('align-right', 'alignRight', 'Align right')}
      </div>
      <div class="group">
        <button id="compare" title="Hold to see the design you started from (\\)">${icon('compare')}<span>Hold to compare</span></button>
        <i class="sep"></i>
        ${btn('metrics', 'guides', 'Height lines (G)')}
        ${btn('outline', 'outline', 'Outlines (O)')}
        ${btn('picture', 'picture', 'Save as picture (P)')}
        ${btn('expand', 'focus', 'Full screen canvas (F)')}
      </div>
    </div>
    <div class="stage">
      <div id="paper">
        <div id="rulers">${rule('cap', 'Capitals', 'Drag to change the height of capitals')}${rule('x-height', 'x-height', 'Drag to change the height of small letters')}${rule('base', 'Baseline')}${rule('desc', 'Tails', 'Drag to change how far tails hang down')}</div>
        <div id="crop"><div id="sample" class="face" role="textbox" aria-label="Sample text" contenteditable="plaintext-only" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div></div>
      </div>
    </div>
    <div id="samples">
      <div id="pager">${btn('prev', 'left', 'Previous word (←)')}<button id="edit-text" title="Click the word or press Enter">${icon('rename', 18)}<span id="counter"></span></button>${btn('next', 'right', 'Next word (→)')}</div>
      <div id="kern" hidden><span>Space between</span><span id="kern-pair" class="face"><button id="kern-left"></button><button id="kern-right"></button></span>${btn('kern-less', 'minus', 'Closer (⌥←)')}<output id="kern-value"></output>${btn('kern-more', 'plus', 'Further apart (⌥→)')}</div>
    </div>
  </section>
  <section id="letter" aria-label="Letter" hidden>
    <div class="bar">
      <div class="group">
        <div class="switch" role="group" aria-label="What the controls change"><button id="scope-one" aria-pressed="true">Only this letter</button><button id="scope-all" aria-pressed="false">All letters</button></div>
      </div>
      <div class="group">
        <button id="clear-letter" hidden title="Undo edits to this letter">Undo edits<span> to this letter</span></button>
        ${btn('nodes', 'points', 'Points (P)')}
        ${btn('refit', 'focus', 'Fit letter (0)')}
      </div>
    </div>
    <div class="stage"><svg id="canvas" role="application" aria-label="Letter outline. Drag points to reshape the letter." tabindex="0"></svg><div id="point" hidden><label>x<input id="point-x" inputmode="decimal" aria-label="Horizontal position"/></label><label>y<input id="point-y" inputmode="decimal" aria-label="Vertical position"/></label><button id="point-reset">Reset point</button></div></div>
    <div id="strip" role="group" aria-label="Letters"></div>
  </section>
  <section id="glyphs" aria-label="Glyphs" hidden>
    <div class="sheet-head">${pick('aria-label="Which characters" id="category"', ['Letters and numbers', 'Accented letters', 'Numbers', 'Punctuation and symbols', 'Everything', 'Edited letters'])}<output id="tally"></output></div>
    <div id="grid" class="face"></div>
  </section>
  <section id="text" aria-label="Text" hidden>
    <div class="sheet-head"><div class="switch" role="group" aria-label="Kind of text"><button data-proof="read" aria-pressed="true">Reading</button><button data-proof="sizes" aria-pressed="false">Sizes</button></div></div>
    <div id="read" class="face">
      <h3 contenteditable="plaintext-only" spellcheck="false" aria-label="Headline">Night train to Zürich</h3>
      <div class="columns"><p contenteditable="plaintext-only" spellcheck="false" aria-label="Large text">The last train leaves platform 9 at 22:47. Bring a coat, the heating in coach 14 has been broken since October.</p><p contenteditable="plaintext-only" spellcheck="false" aria-label="Body text">Jakob bought two coffees, a bag of quinces and the Friday paper, then ran. The conductor checked 86 tickets before Buchs and found three that were a day old. Nobody argued. Outside, the snow had covered everything except the signal lamps, and somewhere behind Sargans the whole carriage smelled of oranges. “Is this seat taken?” asked a woman with a cello. It was, by the cello, for the next 110 kilometres.</p><p contenteditable="plaintext-only" spellcheck="false" aria-label="Small text">Seats are reserved from Vienna. Bicycles travel in coach 11 for € 12.50. Doors close 30 seconds before departure. Lost something? Ask at counter 6, daily from 7:15 to 19:45.</p></div>
    </div>
    <div id="cascade" class="face" hidden></div>
  </section>
 </div>
 <aside id="dock" aria-label="Controls">
   <div class="dock-bar">
    <div class="tools" role="group" aria-label="Control groups">
      <button data-group="pinned" hidden>Pinned</button>
      ${Object.entries(groups)
        .map(([k, label]) => `<button data-group="${k}">${label}</button>`)
        .join('')}
      <i class="sep"></i>
      <button data-rail="options">Alternates</button>
      <button data-rail="shelf">Presets</button>
      <button data-rail="variants">Variations</button>
    </div>
    <div class="group dock-actions">
      <button id="save-preset" hidden>${icon('presets', 18)}Save as preset</button>
      <button id="changed" aria-pressed="false" hidden title="Show only what differs from the default">${icon('sliders', 18)}<b></b><span>changed</span></button>
      ${btn('find', 'search', 'Find a control (/)')}
      ${btn('loupe', 'loupe', 'Magnifier on the cards (M)')}
      ${btn('shuffle', 'shuffle', 'Surprise me (R)')}
      ${btn('reset', 'reset', 'Back to where you started')}
      <i class="sep"></i>
      ${btn('earlier', 'left', 'Scroll back')}${btn('later', 'right', 'Scroll on')}
    </div>
   </div>
   <section class="rail" id="axes" aria-label="Controls">${atlas}${[...Object.keys(controls), ...Object.keys(bearings)].map(card).join('')}</section>
   <section class="rail" id="options" aria-label="Alternates" hidden>${Object.entries(alternates)
     .map(
       ([key, [ch, label]]) =>
         `<div class="variant" data-feature="${key}"><div class="pair" role="group" aria-label="${label}">${[
           0, 1,
         ]
           .map(
             (on) =>
               `<button data-on="${on}" aria-label="${on ? label : plain(ch)}" title="${on ? (extra[key] ?? label) : plain(ch)}"><svg aria-hidden="true"></svg></button>`,
           )
           .join('')}</div><span>${label}</span></div>`,
     )
     .join('')}</section>
   <section class="rail" id="shelf" aria-label="Presets" hidden></section>
   <section class="rail" id="variants" aria-label="Variations" hidden></section>
 </aside>
</main>
<div id="card-menu" class="menu" role="menu" hidden></div>
<dialog id="dialog" aria-labelledby="modal-title"></dialog>
<div id="toast" role="status"></div>
`
