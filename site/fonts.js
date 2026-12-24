/** The typefaces of the front page. All of them are Sansery designs. */
import { nameFace } from '../engine/picture.js'

export const headline = {
  weight: 700,
  width: 94,
  optical: 90,
  traps: 36,
  trapWidth: 35,
  terminal: 85,
  stemCut: 14,
  spacing: -12,
  features: ['ss05'],
}
const text = {
  weight: 420,
  width: 97,
  optical: 9,
  traps: 10,
  aperture: 34,
  terminal: 50,
  stemCut: 9,
  xHeight: 4,
  features: ['ss03', 'ss05'],
}
export const pageFonts = {
  Headline: headline,
  Text: text,
  Medium: nameFace,
  Mono: {
    weight: 420,
    optical: 8,
    traps: 10,
    mono: 100,
    aperture: 20,
    terminal: 40,
    stemCut: 6,
    features: ['ss03', 'ss05', 'tnum'],
  },
}
