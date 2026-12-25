# How strong, and what goes together

All values were compared in the same word at 118 and at 16 pixels, on several skeletons, with `traps` 0.

## How strong

| Control      | You feel it | You see it | Only for posters            |
| ------------ | ----------- | ---------- | --------------------------- |
| `stemCut`    | 8 to 12     | 18 to 25   | 35, the t gets a spike      |
| `squareness` | 15          | 30 to 45   | 80                          |
| `corner`     | 15 to 20    | 40 to 50   | 100, the same as round ends |
| `contrast`   | 15          | 30 to 40   | 60, bars vanish in text     |
| `traps`      | 10          | 40 to 50   | 80, stars in t and 4        |
| `flare`      | 30          | 60 to 100  |                             |
| `aperture`   | 15          | 30 to 40   | 80, s and e start to curl   |
| `xHeight`    | 10          | 25 to 40   | 80, letters look stretched  |
| `waist`      | 15          | 30 to 40   | 80                          |
| `stencil`    |             | 20 to 40   | 50                          |

One control in the middle column is a typeface with an idea. Two work when they say the same thing, like squared curves and square dots. Three rarely do.

Up to 36, `traps` only cut tight joins such as those of n and d. From 40 on they cut T, E and H too.

`corner`, `roundness` and `contrast` need some `weight` to show. Under 350 they do almost nothing.

## What the skeleton brings along

A skeleton changes where zero is, so some controls need less:

- `square` has straight sides. `squareness` 0 to 20 is enough.
- `classic` and `humanist` have thinner crossbars. Keep `contrast` under 30, and under 10 for text.
- `deco` and `soft` have low small letters. For text raise `xHeight` by 10 to 20, and don't lower it.
- `poster` is narrow at `width` 100, and very narrow at 75. `wide` is the other way round: at 85 it is as wide as a normal typeface.
- `quirky` has deep joins and shapes of its own. Skip `traps`.
- `highway` and `classic` cut their stems at an angle. Add `stemCut` only to make that the idea.

## Size decides more than style

`optical`, `spacing` and `weight` belong together. Set them for the size the font is used at:

| Used at             | `optical` | `spacing` | `weight`   |
| ------------------- | --------- | --------- | ---------- |
| Text, 11 to 20 px   | 5 to 15   | 0 to 6    | 380 to 450 |
| Titles, 20 to 40 px | 25 to 45  | -6 to 0   | 500 to 650 |
| Headlines, 40 px up | 70 to 95  | -14 to -4 | any        |

- Heavier and narrower means less negative `spacing`. From `weight` 800, or `width` under 85, stay at -5 or above.
- Light letters need air: from `weight` 340 down, `spacing` 4 or more.
- White text on black looks bolder. Lower `grade` by 10 to 15 and every line keeps its length.

## Goes together

- `corner` with `inner`, so outside and inside are equally soft. `inner` needs `traps` 0.
- `aperture` with `terminal` 50, for clear small text
- `squareness` with `ss07` (squared G) and `ss01` (square dots)
- `contrast` with `ss05` and `ss06`
- `slant` with `squareness`, for speed
- `serif` 40 to 60 with `spacing` 0. Add `roundness` 60 for a soft typewriter.
- `mono` 100 with `optical` 10 and `spacing` 0. Letters like i and l get feet on their own.

## Fights

- `roundness` with `stemCut`: the rounded tops lean over
- `roundness` or `corner` with `traps`: soft outside, sharp cuts inside
- `flare` with `roundness`: strokes look swollen. `flare` under `weight` 350: it looks like small feet
- `stencil` or high `traps` in small text: it looks like dirt
- `mono` with `ss03`: the curved l leaves holes
- `stress` without `contrast`, `cornerShape` without `corner`: nothing happens
- `ss03` with `ss04`: only one l is possible

## Single letters

Change a letter in `glyphs` when one letter bothers you, not the whole typeface. The values are added to those of the family. That goes for the skeleton too: with 60 `geometric` and 40 `quirky` in the family, `{"g": {"quirky": 60, "geometric": -60}}` takes the g from the second one alone. Tight pairs go into `pairs`, such as `{"T i": 20}`. Look at Ti, rt, ry and kx first, they stand closest.
