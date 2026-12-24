/** The pages in guide/: how to get from a request to a typeface worth using. */
import { readFile } from 'node:fs/promises'

export const topics = {
  brief: 'from a request, a logo or a mood to settings, when to ask, one idea per typeface',
  recipes: 'seven tested starting points, each as a link',
  controls: 'how strong is too strong, what goes together and what fights',
  proof: 'how to judge a proof and what to fix first',
  project: 'files, CSS, sizes and pairing, once the font is done',
}
export const guide = (topic) => readFile(new URL(`../guide/${topic}.md`, import.meta.url), 'utf8')
