# Tested starting points

Each one was drawn, set as a headline, as text at 18 pixels and as a caption at 12, and corrected until it worked. Pass a link to `design_typeface` as `base`, then change the name and what the person needs. The first link is for headlines, the second one for text next to it. Each one has a skeleton of its own. Another one makes another typeface out of the same recipe.

## Software startup

A clean sans. Its one idea: the tall letters are cut at an angle.

- Headline: https://www.sansery.com/editor/#name=Startup+Sans&geometric=35&grotesque=65&weight=560&width=99&optical=72&terminal=40&traps=0&spacing=-8&features=liga&b:stemCut=20&d:stemCut=20&h:stemCut=20&k:stemCut=20&l:stemCut=20&t:stemCut=20
- Text: https://www.sansery.com/editor/#name=Startup+Text&geometric=35&grotesque=65&weight=410&width=99&optical=10&terminal=40&traps=0&spacing=2&features=liga&b:stemCut=20&d:stemCut=20&h:stemCut=20&k:stemCut=20&l:stemCut=20&t:stemCut=20

Quieter: `stemCut` 12. Stronger: 30. Setting `stemCut` for the whole typeface also cuts i, n and u, which looks more like a pen.

## Product interface

Open shapes, a curved l and a tall x-height, so 1, l and I stay apart at 12 pixels.

- Text: https://www.sansery.com/editor/#name=Interface+Sans&humanist=70&gothic=30&weight=430&width=99&optical=8&xHeight=6&aperture=24&terminal=50&traps=0&spacing=2&features=liga,ss03,ss05
- Titles: https://www.sansery.com/editor/#name=Interface+Title&humanist=70&gothic=30&weight=600&width=99&optical=30&xHeight=6&aperture=24&terminal=50&traps=0&spacing=-6&features=liga,ss03,ss05

Export the text design as `variable`, or as a family with 400, 500 and 600. For tables, add `tnum`: every figure gets the same width, the 1 a foot and the 0 a slash. Leave it out for prices in running text.

## Editorial

The proportions of a book typeface, thinner crossbars and a double-storey g. Enough character for a masthead without playing a serif.

- Headline: https://www.sansery.com/editor/#name=Editorial+Sans&classic=70&humanist=30&weight=430&width=94&optical=88&contrast=24&traps=0&spacing=-8&features=liga,ss05,ss06
- Text: https://www.sansery.com/editor/#name=Editorial+Text&classic=70&humanist=30&weight=400&width=98&optical=10&contrast=8&traps=0&spacing=2&features=liga,ss05,ss06

Keep `contrast` under 30, and under 10 for text. The skeleton has some of its own, and the thin parts disappear first.

## Sport

Heavy, narrow and leaning, with squared curves.

- Headline: https://www.sansery.com/editor/#name=Sport+Sans&square=65&poster=35&weight=860&width=84&slant=11&optical=90&traps=0&spacing=0&features=liga,ss01,ss05,ss07
- Text: https://www.sansery.com/editor/#name=Sport+Text&square=65&poster=35&weight=470&width=104&optical=10&traps=0&spacing=4&features=liga,ss01,ss05,ss07

Leave `spacing` at 0 or above. Heavy, narrow letters stand too close at the normal -20. For a wide version: `square` 70 with `wide` 30, `width` 112 and `spacing` -6.

## Friendly and rounded

Soft corners on a sturdy sans. Warm, but an adult can sign with it.

- Headline: https://www.sansery.com/editor/#name=Friendly+Sans&geometric=30&soft=70&weight=640&width=103&optical=44&aperture=10&terminal=50&traps=0&inner=40&corner=46&spacing=-2&features=liga
- Text: https://www.sansery.com/editor/#name=Friendly+Text&geometric=30&soft=70&weight=450&width=103&optical=10&aperture=10&terminal=50&traps=0&inner=40&corner=46&spacing=3&features=liga

For children or sweets go to full pills: `roundness` 100, `corner` 70. Keep `inner` at 40, or the outside is round and the inside sharp.

## Technical

Squared curves, square dots and an I with bars. Precise without pretending to be code.

- Headline: https://www.sansery.com/editor/#name=Technical+Sans&highway=35&square=65&weight=480&width=100&optical=40&traps=0&spacing=-2&features=liga,ss01,ss02,ss07
- Text: https://www.sansery.com/editor/#name=Technical+Text&highway=35&square=65&weight=430&width=100&optical=10&traps=0&spacing=3&features=liga,ss01,ss02,ss07,tnum

`ss08` puts a bar into the zero instead of the slash. In round letters it is level and can read as a Greek theta. From `squareness` 20 on it leans.

## Luxury without the clichés

Light, wide and calm, with low small letters. No thin serifs, no letters spaced far apart.

- Headline: https://www.sansery.com/editor/#name=Quiet+Sans&deco=65&classic=35&weight=310&width=108&optical=92&terminal=40&traps=0&spacing=6&features=liga
- Text: https://www.sansery.com/editor/#name=Quiet+Text&deco=65&classic=35&weight=370&width=106&optical=10&xHeight=10&terminal=40&traps=0&spacing=6&features=liga

It lives from white space. Below 40 pixels use the text design, or the strokes get too thin. Skip `flare` at this weight, it turns into small feet.
