# Working on Sansery

You need Node.js 22.13 or newer.

```sh
npm ci
npm run dev          # the editor
npm run dev:site     # the front page
npm run build        # dist/, with the whole editor in dist/Sansery.html
npm start            # the editor from dist/, like npx sansery-mcp
```

To let an agent use this folder instead of the package, give it the command `node` with the path to `agent/cli.js`. Links lead to www.sansery.com. With `SANSERY_EDITOR=local` they open the editor you just built. An agent that starts `npx -y sansery-mcp` in here gets nothing, because npm takes this folder for the package.

## Where things are

| Path                   | What it is                                                                        |
| ---------------------- | --------------------------------------------------------------------------------- |
| `engine/design.js`     | The design format: controls, ranges, presets, mixing                              |
| `engine/link.js`       | A design as one line, for links                                                   |
| `engine/sources.js`    | The 13 typefaces that letters come from, their makers and their licenses          |
| `engine/masters.js`    | Blends the base typeface for weight, width, optical size and italics              |
| `engine/skeleton.js`   | Blends letters from all typefaces and keeps their stems even                      |
| `engine/alphabet.js`   | Completes a mixture to a whole alphabet, with `derive.js` and `strokes.js`        |
| `engine/match.js`      | Finds the same places on two drawings of a letter, for `skeletons.bin`            |
| `engine/abreast.mjs`   | Slides those places to where every mixture bends most evenly, for `skeletons.bin` |
| `engine/ends.js`       | Draws the ends of strokes in a mixture as one curve, such as the ends of a C      |
| `engine/geometry.js`   | Curves: crossings, merging, offsets                                               |
| `engine/outline.js`    | Turns a design into outlines, step by step                                        |
| `engine/square.js`     | Makes the curves of a mixture square or pointed as a whole                        |
| `engine/spacing.js`    | Gives letters their room back when feet, flares or tall shapes bring them close   |
| `engine/positions.js`  | Kerning and the places where accents hold on                                      |
| `engine/characters.js` | From text to drawings: alternates, ligatures and typed arrows                     |
| `engine/font.js`       | Writes the TrueType file: outlines, kerning, features, names                      |
| `engine/variable.js`   | Writes the variable font, with `follow.js`, `changes.js` and `moves.js`           |
| `engine/check.js`      | Finds mistakes in a finished design and tries changes that remove them            |
| `engine/random.js`     | Shuffle and variations: good starting points, moves that belong together          |
| `engine/files.js`      | Kits, families and licenses                                                       |
| `engine/picture.js`    | The posters of a typeface, for the editor and for agents                          |
| `agent/`               | What `npx sansery-mcp` runs: MCP server, local editor, build command              |
| `guide/`               | What `read_guide` tells agents about taste. Its links are tested                  |
| `src/`                 | The editor, in plain TypeScript                                                   |
| `site/`                | The front page. Its headline runs on the same engine                              |
| `scripts/`             | Builds the single file, the website, the logo files, the page fonts, the pictures |

The engine has no dependencies and knows no point numbers of the source font. It finds stroke ends and joins by their shape, which is why a control reaches every letter that has the feature.

To add a control, describe it in `design.js`, use it in `outline.js` and give it a picture in `src/cuts.ts`. The editor, its search, the MCP server and the tests pick it up from there. Leave the defaults of existing controls alone, because links only hold what differs from them.

`engine/masters.bin` comes from `engine/Source.ttf` through `uv run engine/extract.py`.

`engine/skeletons.bin` comes from the other twelve typefaces through `npm run skeletons`. It loads them once from the Google Fonts repository, checks their checksums, finds the same points on every letter of all of them, and needs [uv](https://docs.astral.sh/uv/) and about two minutes. Two typefaces share a form of a letter only if every blend of them is clean. To add one, describe it in `engine/skeletons.py`, `engine/sources.js` and `engine/design.js`, and give it a place on the map in `src/atlas.ts`.

## Tests

```sh
npm test                          # engine, font files, links, MCP server, build command
npx playwright install chromium   # once, for the next two
npm run test:ui                   # every control, view and export of the editor, 17 screen sizes
npm run build:site && npm run test:site
npm run test:stress               # random designs against every glyph
npm run test:font                 # reads the fonts with fontTools, HarfBuzz and the sanitizer of browsers, needs uv
npm run test:speed                # frame times while a slider moves
```

## Publishing

- **Package:** raise `version` in `package.json`, then `npm publish`. It builds first.
- **Website:** `npm run build:site`, then upload `www/` to any static host, for example with `npm run deploy:site` once the folder is linked to a Vercel project. The editor is in `www/editor`.
- **Imprint and privacy page:** the build writes them if there is a `site/operator.json` with `name`, `street`, `city`, `phone`, `email`, `taxId` and `host` (`vercel` or `cloudflare`). Git ignores that file. The texts are in `scripts/legal.mjs`. Change them whenever the site stores, loads or sends something new.
- **Pictures** of the README and the front page: `npm run pictures`, then build the site again.
- **Logo files** in `brand/` and the tab icons come from one drawing in `scripts/brand.mjs`.
- **Agents** get the website as Markdown. `site/agents.js` holds the install file, the commands and the example prompts, for the page as well. `scripts/agents.mjs` writes the files, and `site/public/vercel.json` decides who gets which. A new page has to be added there, or agents see a 404. Check the live site with `npx @vercel/agent-readability audit https://www.sansery.com`.
- **Fonts** of the front page are drawn by Sansery. After a change in `site/fonts.js`, run `node scripts/site-fonts.mjs`.
