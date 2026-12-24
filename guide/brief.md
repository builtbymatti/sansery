# From a request to a typeface

## Decide, or ask

Most requests are enough to start with. Decide what is missing yourself, draw, and say in one sentence what you assumed. A picture gets a better answer than a question.

Ask one question if the answer changes everything:

- Is it for headlines, for long text or for an interface? Only if the project doesn't show it.
- Is there a logo or a brand it has to match?

Never ask about controls or numbers. People say "too stiff" or "more like us", and you turn that into settings.

Without any brief, look at the project: its name, its copy, its colors, the fonts it uses now. Draw for that, and use its real words in every proof.

Sansery draws Latin letters with their accents. If the project also needs Cyrillic, Greek or another script, say so before you start.

## One idea

A typeface people remember does one thing its own way and is plain everywhere else. Say the idea in one sentence before you set a single value: "The tops of b, d and t are cut at an angle." Everything that doesn't serve that sentence stays normal.

Most people who ask build software. They want a clean sans with one small twist, not a novelty font. When someone asks for "unique", make the one idea stronger. Don't add a second one.

Ideas that hold up large and small:

- Cut tops on the tall letters only: `stemCut` 20 for b, d, h, k, l and t in `glyphs`
- A double-storey g in a plain face: `ss06`
- Soft corners: `corner` 30 to 50 with `inner` 40
- Slightly squared curves: `squareness` 20 to 45
- Thinner crossbars: `contrast` 20 to 40
- Low small letters in wide, light capitals: `xHeight` -25, `width` 112

The start design has small ink traps (`traps` 26). They cut tight joins only, such as those of n and d. Set them to 0 unless they are the idea.

## From words to settings

| They say               | Start with                                                           |
| ---------------------- | -------------------------------------------------------------------- |
| clean, neutral, modern | `traps` 0, `terminal` 40 to 50, nothing else                         |
| friendly, warm         | `corner` 30 to 50, `inner` 40, `weight` up a little, the normal a    |
| technical, precise     | `squareness` 20 to 45, `ss02`, `ss07`, `terminal` 0                  |
| serious, trustworthy   | `ss05`, `terminal` 30 to 50, `weight` 450 to 550, no effects         |
| loud, fast             | `weight` over 800, `width` 80 or 120, `slant` 10                     |
| calm, expensive        | `weight` 300 to 340, `width` 105 to 115, `spacing` 5 to 10           |
| human, literary        | `contrast` 20 to 40, `ss05`, `ss06`, `width` 90 to 95                |
| retro                  | One detail, such as `traps` 60, or `contrast` -40. The rest is plain |

For a complete starting point, take the closest one from the topic `recipes`.

## From a logo

Look at the logo and compare it with a proof of the same word. Go through it in this order:

1. Weight. Measure an upright stroke against the height of the capitals: 9% is `weight` 300, 13% is 400, 16% is 500, 18% is 600, 20% is 700, 24% is 800.
2. Width. A round O that is about as wide as it is high is `width` 100 to 112. Three quarters as wide is 88.
3. Curves. A round o, or a squared one? That is `squareness`.
4. Ends of c, e and s. Flat is `terminal` 0, cut across the stroke is 50, upright is 100.
5. Corners. Sharp, soft or fully round: `corner` and `roundness`.
6. The shapes of a, g, l and t: `features`.

Match the proportions and one detail. Don't rebuild every quirk of the logo, or the font competes with it on the same page.

## From a mood, a picture or another font

Take weight, width, corners and rhythm from a picture and leave its decoration behind. If someone names a font they like, name what they like about it (narrow, high small letters, flat ends) and draw that. The result is related, not the same font, and it needs its own name.

## Names

Use one or two short words that fit the project. Letters, numbers, spaces and hyphens, up to 40 characters. Not the name of a font that exists, and never "Mona".
