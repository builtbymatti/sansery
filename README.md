<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/builtbymatti/sansery/main/docs/hero-dark.webp">
  <img src="https://raw.githubusercontent.com/builtbymatti/sansery/main/docs/hero-light.webp" alt="The words Fonts by your agent, drawn as large letters with guide lines and handles">
</picture>

# Sansery

Tell your agent what kind of sans serif you need. With Sansery it draws one, looks at it, corrects it and puts the font files on your computer. Every version has a link that opens it in the editor, where you or anyone you send it to can change it by hand, down to single letters.

Sansery is 100% free and open source. It draws and builds the fonts on your own computer and needs no account. The fonts are yours to use, also commercially.

If you like it, [leave a star](https://github.com/builtbymatti/sansery). It helps other people find it.

## Add it to your agent

Paste this line to your agent. It installs Sansery for you:

```text
Install Sansery for me: https://www.sansery.com/install.md
```

Or add it yourself with one command. You need [Node.js](https://nodejs.org) 22.13 or newer.

```sh
claude mcp add --scope user sansery -- npx -y sansery-mcp    # Claude Code
codex mcp add sansery -- npx -y sansery-mcp                  # Codex
grok mcp add sansery -- npx -y sansery-mcp                   # Grok Build
agy mcp add sansery -- npx -y sansery-mcp                    # Antigravity
copilot mcp add sansery -- npx -y sansery-mcp                # GitHub Copilot
opencode mcp add sansery -- npx -y sansery-mcp               # opencode
```

Any other client needs the command `npx` with the arguments `-y` and `sansery-mcp`.

Then ask for a typeface:

> Draw a sturdy sans for my bike shop. Wide, a bit rounded, with deep notches where the strokes meet. Show me the word "Kettenöl".

## Change it by hand

Your agent sends a link along with every version. Open it, pull and slide until it looks right, then press **Copy for agent**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/builtbymatti/sansery/main/docs/copy-dark.webp">
  <img src="https://raw.githubusercontent.com/builtbymatti/sansery/main/docs/copy-light.webp" alt="The menu Copy for agent with the entries Message, Only the link and Only the settings">
</picture>

- **Message** holds the link and asks your agent to build the font.
- **Only the link** opens the same design for anyone you send it to.
- **Only the settings** is the design as JSON.

Paste any of them into the chat. Your agent continues from there and builds the files itself, so you have nothing to download. If you would rather have the files yourself, press **Export**.

## The editor

`npx sansery-mcp` opens it without an agent.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/builtbymatti/sansery/main/docs/editor-dark.webp">
  <img src="https://raw.githubusercontent.com/builtbymatti/sansery/main/docs/editor-light.webp" alt="The Sansery editor with a large word on the canvas and cards for weight, width, slant and more">
</picture>

Each card shows the exact part of a letter it changes. There are 33 of them, for strokes, heights, curves, endings, corners, serifs and spacing. Most work on a single letter too, and you can move its points. Press `/` to find anything by an everyday word such as "pointy" or "typewriter", and `?` for all keys.

Start from Signal or one of 14 presets, or mix four of them:

<img src="https://raw.githubusercontent.com/builtbymatti/sansery/main/docs/presets.svg" alt="The names of all presets, each set in its own typeface">

Export gives you TTF, WOFF2 and CSS with a test page, a family with italics, or a word as SVG.

**Save as picture** turns the typeface into a poster to share, also as a before and after.

## Without an editor or an agent

A link is enough to build the font files:

```sh
npx sansery-mcp build "https://www.sansery.com/editor/#name=Canal+Sans&weight=700&traps=80"
npx sansery-mcp build "<link>" --weights 400,700 --italics --out ./fonts
npx sansery-mcp build "<link>" --format picture --text "Canal"
```

`npx sansery-mcp --help` lists all options.

## What your agent can do

| Tool               | What it does                                                                 |
| ------------------ | ---------------------------------------------------------------------------- |
| `read_guide`       | Tells it how to get from your request to a good typeface                     |
| `describe_studio`  | Lists every control with its range, the alternates and presets               |
| `design_typeface`  | Starts or changes a design and returns its link                              |
| `proof_typeface`   | Draws a picture of the typeface with your words                              |
| `check_typeface`   | Finds mistakes and names changes that help                                   |
| `explore_typeface` | Draws up to nine relatives of a design to choose from                        |
| `inspect_letter`   | Shows one letter with numbered points, so it can be redrawn                  |
| `export_typeface`  | Writes the font files into a new folder in `~/Sansery`, or a picture to post |

The guide has starting points for a software startup, an interface, a magazine, a sports club and more, and advice on what goes together. It is plain Markdown in [guide](guide), so you can read it too. If your agent uses skills, there is [one for Sansery](https://www.sansery.com/.well-known/agent-skills/sansery/SKILL.md).

Two settings can be passed as environment variables. `SANSERY_OUT` changes the folder for fonts. `SANSERY_EDITOR` changes where links lead: `local` for the editor on your own computer, or the address of an editor you host yourself.

```sh
claude mcp add --scope user sansery --env SANSERY_EDITOR=local -- npx -y sansery-mcp
```

## Good to know

- Every design grows out of one sans serif. You cannot load other fonts.
- You get one file per style, not a variable font. The files have no hinting, so check small sizes on Windows.
- There are 797 glyphs for 568 characters, mostly Latin.
- Links lead to the editor on www.sansery.com. The part after `#` holds the whole design, and browsers do not send that part to the server.
- To work without a network, use `npx sansery-mcp` and set `SANSERY_EDITOR` to `local`. Such links open only on your computer, while an agent or that command is running.
- Your presets and recent typefaces stay in the browser, separately for each address of the editor.
- A link from a newer version still opens in an older editor. It leaves out what it does not know and tells you.

## License

The code is [MIT](LICENSE). The outlines start from [Mona Sans](https://github.com/github/mona-sans) by GitHub and Degarism, so every font you export is under the [SIL Open Font License](engine/OFL.txt). You can use, sell with a product, change and share it, but not name it Mona. Keep the license file next to the font.

The interface is set in Host Grotesk and Geist Mono. All notices are in [NOTICES.txt](public/NOTICES.txt). To work on Sansery, read [CONTRIBUTING.md](CONTRIBUTING.md).
