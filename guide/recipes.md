# Tested starting points

Each one was drawn, set as a headline, as text at 18 pixels and as a caption at 12, and corrected until it worked. Pass a link to `design_typeface` as `base`, then change the name and what the person needs. The first link is for headlines, the second one for text next to it.

## Software startup

A clean sans. Its one idea: the tall letters are cut at an angle.

- Headline: https://www.sansery.com/editor/#name=Startup+Sans&weight=560&width=99&optical=72&terminal=40&traps=0&spacing=-8&b:stemCut=20&d:stemCut=20&h:stemCut=20&k:stemCut=20&l:stemCut=20&t:stemCut=20
- Text: https://www.sansery.com/editor/#name=Startup+Text&weight=410&width=99&optical=10&terminal=40&traps=0&spacing=2&b:stemCut=20&d:stemCut=20&h:stemCut=20&k:stemCut=20&l:stemCut=20&t:stemCut=20

Quieter: `stemCut` 12. Stronger: 30. Setting `stemCut` for the whole typeface also cuts i, n and u, which looks more like a pen.

## Product interface

Open shapes, a curved l and a tall x-height, so 1, l and I stay apart at 12 pixels.

- Text: https://www.sansery.com/editor/#name=Interface+Sans&weight=430&width=99&optical=8&xHeight=6&aperture=34&terminal=50&traps=0&spacing=2&features=ss03,ss05
- Titles: https://www.sansery.com/editor/#name=Interface+Title&weight=600&width=99&optical=30&xHeight=6&aperture=34&terminal=50&traps=0&spacing=-6&features=ss03,ss05

Export the text design as a family with 400, 500 and 600. For tables, add `tnum`: every figure gets the same width, the 1 a foot and the 0 a slash. Leave it out for prices in running text.

## Editorial

Narrow, with thinner crossbars and a double-storey g. Enough character for a masthead without playing a serif.

- Headline: https://www.sansery.com/editor/#name=Editorial+Sans&weight=420&width=92&optical=88&xHeight=-10&aperture=14&contrast=34&terminal=30&traps=0&spacing=-10&features=ss05,ss06
- Text: https://www.sansery.com/editor/#name=Editorial+Text&weight=400&width=97&optical=10&xHeight=-10&aperture=14&contrast=14&terminal=30&traps=0&spacing=2&features=ss05,ss06

Keep `contrast` under 40, and under 15 for text. The thin parts disappear first.

## Sport

Heavy, narrow and leaning, with squared curves.

- Headline: https://www.sansery.com/editor/#name=Sport+Sans&weight=860&width=80&slant=11&optical=90&squareness=34&traps=0&spacing=0&features=ss01,ss05,ss07
- Text: https://www.sansery.com/editor/#name=Sport+Text&weight=480&width=94&optical=10&squareness=14&traps=0&spacing=3&features=ss01,ss05,ss07

Leave `spacing` at 0 or above. Heavy, narrow letters stand too close at the normal -20. For a wide version: `width` 120, `weight` 800, `spacing` -8.

## Friendly and rounded

Soft corners on a sturdy sans. Warm, but an adult can sign with it.

- Headline: https://www.sansery.com/editor/#name=Friendly+Sans&weight=640&width=103&optical=44&aperture=10&terminal=50&traps=0&inner=40&corner=46&spacing=-2
- Text: https://www.sansery.com/editor/#name=Friendly+Text&weight=450&width=103&optical=10&aperture=10&terminal=50&traps=0&inner=40&corner=46&spacing=3

For children or sweets go to full pills: `roundness` 100, `corner` 70. Keep `inner` at 40, or the outside is round and the inside sharp.

## Technical

Squared curves, square dots and an I with bars. Precise without pretending to be code.

- Headline: https://www.sansery.com/editor/#name=Technical+Sans&weight=480&optical=40&squareness=40&traps=0&spacing=-2&features=ss01,ss02,ss07
- Text: https://www.sansery.com/editor/#name=Technical+Text&weight=430&optical=10&squareness=26&traps=0&spacing=3&features=ss01,ss02,ss07,tnum

`ss08` puts a bar into the zero instead of the slash. In round letters it is level and can read as a Greek theta. From `squareness` 20 on it leans.

## Luxury without the clichés

Light, wide and calm, with low small letters. No thin serifs, no letters spaced far apart.

- Headline: https://www.sansery.com/editor/#name=Quiet+Sans&weight=310&width=112&optical=92&xHeight=-26&terminal=40&traps=0&spacing=6&features=ss09
- Text: https://www.sansery.com/editor/#name=Quiet+Text&weight=370&width=104&optical=10&xHeight=-12&terminal=40&traps=0&spacing=6&features=ss09

It lives from white space. Below 40 pixels use the text design, or the strokes get too thin. Skip `flare` at this weight, it turns into small feet.
