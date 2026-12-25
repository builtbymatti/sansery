import Compiler from './worker?worker&inline'
import woffPath from 'woff2-encode-wasm/encoder.wasm?url'
import license from '../engine/OFL.txt?raw'
import { licenseOf } from '../engine/sources.js'
import { packed } from './live'
import type { Design } from './types'

export function download(data: BlobPart, filename: string, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
export const saveLicense = (d: Design) => download(licenseOf(d, license), 'OFL.txt', 'text/plain')
async function encoder() {
  const response = await fetch(woffPath)
  if (!response.ok) throw Error('The web font encoder could not be loaded.')
  return new Uint8Array(await response.arrayBuffer())
}
export async function exportFiles(design: Design, format: string, options = {}) {
  const woff = ['ttf', 'json', 'svg'].includes(format) ? new Uint8Array() : await encoder()
  const job = new Compiler()
  try {
    const result = await new Promise<{ data: Uint8Array<ArrayBuffer>; filename: string }>(
      (resolve, reject) => {
        job.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data))
        job.onerror = () => reject(Error('The export could not start. Try a current browser.'))
        job.postMessage({ design, format, options, assets: { ...packed, woff, license } })
      },
    )
    download(result.data, result.filename, format === 'svg' ? 'image/svg+xml' : undefined)
  } finally {
    job.terminate()
  }
}
