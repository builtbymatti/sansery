/**
 * The open typefaces that letters are made from, and the people behind them. All of them are under the
 * SIL Open Font License, which asks for these lines in every font that uses them.
 */
export const sources = {
  base: {
    name: 'Mona Sans',
    by: 'GitHub and Degarism',
    copyright:
      'Copyright 2022 The Mona Sans Project Authors (https://github.com/github/mona-sans), with Reserved Font Name "Mona".',
  },
  geometric: {
    name: 'Jost',
    by: 'Owen Earl',
    copyright: 'Copyright 2020 The Jost Project Authors (https://github.com/indestructible-type/Jost)',
  },
  deco: {
    name: 'Josefin Sans',
    by: 'Santiago Orozco',
    copyright:
      'Copyright 2010 The Josefin Sans Project Authors (https://github.com/ThomasJockin/JosefinSansFont-master), with Reserved Font Name "Josefin Sans".',
  },
  classic: {
    name: 'Ysabeau Office',
    by: 'Christian Thalmann',
    copyright: 'Copyright 2023 The Ysabeau Project Authors (https://github.com/CatharsisFonts/Ysabeau)',
  },
  humanist: {
    name: 'Commissioner',
    by: 'Kostas Bartsokas',
    copyright:
      'Copyright 2019 The Commissioner Project Authors (https://github.com/kosbarts/Commissioner)',
  },
  soft: {
    name: 'Afacad Flux',
    by: 'Kristian Moeller',
    copyright: 'Copyright 2023 The Afacad Project Authors (https://github.com/Dicotype/Afacad)',
  },
  gothic: {
    name: 'Public Sans',
    by: 'the U.S. Web Design System, after Libre Franklin by Pablo Impallari and Rodrigo Fuenzalida',
    copyright: 'Copyright 2015 The Public Sans Project Authors (https://github.com/uswds/public-sans)',
  },
  grotesque: {
    name: 'Epilogue',
    by: 'Tyler Finck',
    copyright:
      'Copyright 2020 The Epilogue Project Authors (https://github.com/Etcetera-Type-Co/Epilogue)',
  },
  quirky: {
    name: 'Bricolage Grotesque',
    by: 'Mathieu Triay',
    copyright:
      'Copyright 2022 The Bricolage Grotesque Project Authors (https://github.com/ateliertriay/bricolage)',
  },
  highway: {
    name: 'Overpass',
    by: 'Delve Withrington, Dave Bailey and Thomas Jockin',
    copyright:
      'Copyright 2021 The Overpass Project Authors (https://github.com/RedHatOfficial/Overpass)',
  },
  square: {
    name: 'Saira',
    by: 'Hector Gatti and Omnibus-Type',
    copyright: 'Copyright 2020 The Saira Project Authors (https://github.com/Omnibus-Type/Saira)',
  },
  poster: {
    name: 'Big Shoulders',
    by: 'Patric King',
    copyright:
      'Copyright 2019 The Big Shoulders Project Authors (https://github.com/xotypeco/big_shoulders)',
  },
  wide: {
    name: 'TikTok Sans',
    by: 'TikTok',
    copyright: 'Copyright 2024 TikTok Inc. (https://github.com/tiktok/TikTokSans)',
  },
}

/** The sources that a design uses. Mona Sans draws the signs of every font, so it is always one of them. */
export const sourcesOf = (d) =>
  Object.entries(sources)
    .filter(([k]) => k === 'base' || d[k] > 0 || Object.values(d.glyphs ?? {}).some((own) => own[k] > 0))
    .map(([, source]) => source)
/** The license that goes with a font. It names the people behind the typefaces that are in it. */
export const licenseOf = (d, text) =>
  sourcesOf(d)
    .map((source) => source.copyright + '\n')
    .join('') + text.slice(text.indexOf('\nThis Font Software is licensed'))
