# Judging a proof

Never show a picture you haven't looked at yourself. First run `check_typeface` with the design and what it is for (headline, text or interface). It finds letters that touch, uneven gaps, counters and strokes that vanish at small sizes, broken shapes, and I l 1 or O 0 that look the same. For most of that it names changes that were tried and help. Leave out those that go against the idea. It says nothing about style, so look next.

## Look in this order

1. The word as a shape. Is it one even gray, or are there dark spots and holes? A dark spot is usually a letter with many strokes: a, e, g, s, or a join.
2. The gaps. Squint. No two letters may touch, and no gap may be wider than the inside of the n.
3. The idea. Can you name it from the picture alone? If not, make it stronger. If it is the only thing you see, make it weaker.
4. The hard letters: a, e, g, s, R, S, G, K, 2, 4, 8, &. Cut ends, notches and thin bars go wrong there first.
5. The two small lines at the bottom of the proof. For text and interfaces they count more than the large word: is every letter clear, do 1, l and I differ, is the 0.60 even?

Use words from the project, and words that contain the changed letters. "Tideline" shows cut tops, "noon" doesn't.

## Fix in this order

1. `spacing`, then `weight`. Together they solve most of "it looks off".
2. `width` and `optical` for the size it is used at.
3. The one idea: stronger or weaker.
4. Single letters in `glyphs`, tight pairs in `pairs`.

Change one or two values per round and compare the pictures. If three rounds don't help, the idea is wrong. Go back to the version before it.

## What people mean

| They say            | Try first                                            |
| ------------------- | ---------------------------------------------------- |
| looks cheap         | Remove the second effect. `spacing` a little wider   |
| too generic         | Another skeleton, with 70 for one typeface           |
| looks like X        | Another typeface in the lead. X is in the skeleton   |
| too heavy, too loud | `weight` down 60 before you touch anything else      |
| too cold            | `corner` 20 with `inner` 20, or `squareness` down    |
| too childish        | `roundness` 0 and `corner` 40 instead, `weight` down |
| hard to read        | `optical` 10, `aperture` 30, `spacing` 3, `ss03`     |
| something is off    | Take back the last change, then look at `spacing`    |

## Showing it

Send one version, not five, unless they asked for a choice. For a choice use `explore_typeface` and say which one you would take. Send the picture and the link together with one sentence: what the idea is, and what you would try next. Stop when they say it is right. Don't keep improving.
