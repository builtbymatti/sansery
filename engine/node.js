import { readFile } from 'node:fs/promises'
import { openMasters } from './masters.js'
import { Studio } from './outline.js'
import { makeFile } from './files.js'
let resources
async function load() {
  const [masters, skeletons, woff, license] = await Promise.all([
    readFile(new URL('./masters.bin', import.meta.url)),
    readFile(new URL('./skeletons.bin', import.meta.url)),
    readFile(new URL(import.meta.resolve('woff2-encode-wasm/encoder.wasm'))),
    readFile(new URL('./OFL.txt', import.meta.url), 'utf8'),
  ])
  const m = openMasters(new Uint8Array(masters), new Uint8Array(skeletons))
  return { studio: new Studio(m), woff, license }
}
export async function build(design, format = 'kit', options) {
  resources ??= load()
  return makeFile(design, format, await resources, options)
}
export async function engine() {
  resources ??= load()
  return (await resources).studio
}
