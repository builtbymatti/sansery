# Using the font in a project

## Which files

- One cut for headlines: `export_typeface` with `kit`.
- Text and interfaces: `family` with 400, 500 and 600, or 400 and 700. Add `italics` for long texts.
- Headline and text designs are two typefaces. Give them different names, such as Tideline and Tideline Text, or the browser mixes them up.

Copy the WOFF2 files, `font.css` and `OFL.txt` into the project. TTF is for desktop apps such as Figma or Word, install it with a double click. Exported fonts are static: one file per style.

## Put it on a page

Plain CSS or any bundler: keep `font.css` next to the WOFF2 files and load it.

```css
@import './fonts/tideline/font.css';

h1 {
  font-family: 'Tideline', system-ui, sans-serif;
  line-height: 1.05;
}
body {
  font-family: 'Tideline Text', system-ui, sans-serif;
  line-height: 1.5;
}
```

Next.js:

```js
import localFont from 'next/font/local'
export const tideline = localFont({ src: './fonts/Tideline.woff2', variable: '--font-tideline' })
```

Tailwind 4: `@theme { --font-display: 'Tideline', system-ui, sans-serif; }`, then the class `font-display`.

- Use the family name from `font.css` exactly as it is written there.
- Don't add `letter-spacing`. Spacing is part of the design. If it looks wrong, change `spacing` and export again.
- A `kit` stands in for every weight. With a family, ask only for weights it has, or the browser draws the missing ones itself and that looks smeared.
- Next.js needs the same hint for one cut: add `weight: '100 900'` to `localFont`.
- Preload the one file the first screen needs.
- Then open the page and look at it. Check that the font really loads and that headings are not in the fallback font.

## Sizes and pairing

- Big steps: 72 and 18 look decided, 32 and 24 don't.
- Headlines get a `line-height` of 1 to 1.1, text 1.45 to 1.6, with 45 to 75 characters per line.
- The text design of the same recipe is the safest partner. A system font works too. A second display font doesn't.
- Not next to another sans that is nearly the same. Take the same font or a clearly different one.
- The special typeface is for headlines, the name and large numbers. Buttons, labels and tables get the text design.

## Not possible

No scripts besides Latin, no serif or script faces, no variable font, no hinting. Text in other scripts needs a fallback font, so name one in `font-family`.
