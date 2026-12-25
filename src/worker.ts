import { openMasters } from '../engine/masters.js'
import { Studio } from '../engine/outline.js'
import { makeFile } from '../engine/files.js'
self.onmessage = async ({ data }) => {
  try {
    const { masters, skeletons, woff, license } = data.assets
    const studio = new Studio(openMasters(masters, skeletons))
    const result = await makeFile(data.design, data.format, { studio, woff, license }, data.options)
    self.postMessage(result, { transfer: [result.data.buffer as ArrayBuffer] })
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : 'The export failed.' })
  }
}
