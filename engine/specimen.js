import { weights } from './design.js'

/** A single, publishable test page with the variable font inside. Never executes user-provided HTML. */
export function specimen(d, web, license) {
  let binary = ''
  for (let i = 0; i < web.length; i += 4096) binary += String.fromCharCode(...web.subarray(i, i + 4096))
  const embedded = btoa(binary)
  const escape = (str) => str.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${d.name}</title>
<style>
@font-face{font-family:Proof;src:url(data:font/woff2;base64,${embedded}) format("woff2");font-weight:200 900;font-display:block}
:root{--ink:#121212;--bg:#fbfbfa;--line:#d8d8d6;--dim:#5d5d5d;--size:14vw;--weight:${d.weight}}
:root.dark{--ink:#f6f6f4;--bg:#101010;--line:#303030;--dim:#a6a6a5;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;padding:0 clamp(20px,4vw,64px);font:14px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--ink)}
header,footer{display:flex;align-items:center;gap:16px 32px;flex-wrap:wrap;padding:20px 0}
header strong{margin-right:auto}
header label{display:flex;align-items:center;gap:12px;color:var(--dim)}
output{min-width:3ch;color:var(--ink);font-variant-numeric:tabular-nums}
input{accent-color:var(--ink);width:140px;margin:0;cursor:pointer}
button{font:inherit;color:inherit;background:none;cursor:pointer;border:1px solid var(--line);border-radius:7px;height:34px;padding:0 13px}
button:hover{border-color:var(--dim)}
:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.set{font-family:Proof,sans-serif;font-weight:var(--weight);overflow-wrap:anywhere;outline:none;border-top:1px solid var(--line)}
h1{margin:0;padding:.42em 0 .5em;font-size:var(--size);line-height:1.05}
.weights{display:grid;grid-template-columns:repeat(4,auto);justify-content:space-between;gap:.5em 1em;padding:4vw 0;font-size:clamp(20px,3.1vw,64px);line-height:1.15}
.all{padding:4vw 0;font-size:clamp(23px,4vw,85px);line-height:1.28}
.text{display:grid;grid-template-columns:1.4fr 1fr;gap:5vw;padding:4vw 0;font-size:clamp(20px,2.2vw,38px);line-height:1.32}
.text p+p{font-size:clamp(15px,1.15vw,20px);line-height:1.5}
p{margin:0}
footer{border-top:1px solid var(--line);color:var(--dim);align-items:start;justify-content:space-between}
summary{cursor:pointer}pre{white-space:pre-wrap;font:12px/1.5 ui-monospace,monospace}
details[open]{flex-basis:100%}
@media(max-width:700px){.text{grid-template-columns:1fr}.weights{grid-template-columns:repeat(2,auto)}header strong{flex-basis:100%}header label{gap:8px}header label input{width:92px}}
@media print{header label,button{display:none}}
</style>
<header><strong>${d.name}</strong><label>Weight<input id="weight" type="range" min="200" max="900" value="${d.weight}"><output>${d.weight}</output></label><label>Size<input id="size" type="range" min="3" max="25" step="0.5" value="14"></label><button>Swap black and white</button></header>
<h1 class="set" spellcheck="false" contenteditable="plaintext-only" aria-label="Sample, click to edit">${d.name}</h1>
<section class="set weights">${Object.entries(weights)
    .map(([weight, label]) => `<span style="font-weight:${weight}">${label}</span>`)
    .join('')}</section>
<section class="set all" contenteditable="plaintext-only" spellcheck="false"><p>ABCDEFGHIJKLMNOPQRSTUVWXYZ</p><p>abcdefghijklmnopqrstuvwxyz</p><p>0123456789 &amp; ?! () [] {} #@ % +−=</p></section>
<section class="set text" contenteditable="plaintext-only" spellcheck="false"><p>Every morning the first light catches the edge of the building across the street. For a few minutes the windows look like sheets of silver.</p><p>By nine the street is loud again. Vans stop at No. 27, someone props the door open with a crate, and the first 3,500 posters of the day go out still smelling of ink.</p></section>
<footer><span>Made with Sansery</span><details><summary>Font license</summary><pre>${escape(license)}</pre></details></footer>
<script>
const root=document.documentElement
document.querySelector('#weight').oninput=e=>{root.style.setProperty('--weight',e.target.value);document.querySelector('output').textContent=e.target.value}
document.querySelector('#size').oninput=e=>root.style.setProperty('--size',e.target.value+'vw')
document.querySelector('button').onclick=()=>root.classList.toggle('dark')
</script></html>`
}
