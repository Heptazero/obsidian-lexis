# Lexis — Atomic-note Glossary and Automatic Term Highlighter for Obsidian

[简体中文](./README.zh-CN.md)

[![Obsidian Downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27lexis%27%5D.downloads&label=Obsidian%20Downloads&color=7c5cff&style=flat-square)](https://obsidian.md/plugins?id=lexis)
[![Latest Release](https://img.shields.io/github/v/release/Heptazero/obsidian-lexis?style=flat-square&color=5b3fd9)](https://github.com/Heptazero/obsidian-lexis/releases/latest)
[![License](https://img.shields.io/github/license/Heptazero/obsidian-lexis?style=flat-square)](./LICENSE)

![Lexis demo — highlight terms across articles, papers, and books, linked to your Obsidian vault](./docs/media/lexis-demo.gif)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/stats/downloads-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./docs/stats/downloads-light.svg">
  <img alt="Lexis Obsidian Community Downloads Trend" src="./docs/stats/downloads-light.svg" width="100%">
</picture>

**Lexis turns ordinary Markdown atomic notes into a personal glossary that appears where you read.** A note title and its aliases become terms. When one of those terms appears again, Lexis highlights it automatically, shows the original note on hover, and can open that note for the full context.

The main workflow is simple: write an atomic note for a concept, person, method, or name once; recognize it everywhere afterwards. This works in Markdown, PDF, supported EPUB readers, browser pages, and Zotero. Your notes remain the source of truth.

When a term does not deserve its own note, one Markdown file can also hold many lightweight inline entries. A novel cast, abbreviations, or a small project glossary are examples of this secondary storage form.

If some entries later need deliberate memorization, the same notes can optionally become FSRS cards. Review is a secondary layer, not a requirement for using the dictionary, highlights, or hover cards.

Your vault remains the database. Lexis needs no account, hosted service, or proprietary dictionary format.

## A glossary made from your own notes

| If you want… | Lexis provides… |
| --- | --- |
| Recognize a term you have already noted | Highlight its title or alias automatically; hover to read the atomic note and click to open it |
| A pure-Markdown personal glossary | Use one atomic note per entry, with aliases, folders, tags, and index-note links |
| Several lightweight entries in one file | Keep compact lists such as novel characters, abbreviations, or project terms without creating many small notes |
| The same dictionary while reading elsewhere | PDF, EPUB, browser, Zotero, Canvas, and Excalidraw integrations use the Obsidian vault as their source of truth |
| Optional review after reading | Reuse selected entries as FSRS cards without copying them into a second database |

## Common questions

### Can Obsidian show my atomic note whenever I encounter its term again?

Yes. Lexis indexes note titles and aliases as terms. When a term appears in a supported reading surface, it is highlighted automatically; hover shows the source note, and click can open that note. The explanation stays in the Markdown atomic note instead of being copied into a separate plugin database.

### Can I build a personal dictionary in Obsidian using only Markdown?

Yes. A dictionary can be a folder of ordinary notes, a tag, an individual note, an index note's direct links, or several inline entries inside one note. Lexis does not lock definitions into JSON or a proprietary database.

### Can one Markdown file hold several glossary entries?

Yes. Inline entries are the compact alternative to atomic notes. They are useful for a novel cast, abbreviations, or other small terms that do not need separate files. Titles, aliases, categories, and entry colors remain available.

### Can Obsidian automatically highlight every occurrence of my dictionary terms?

Yes. Lexis matches titles and aliases across supported views, highlights them in context, and opens the source note in a hover card. Each dictionary can be shown or hidden independently.

### Can I use the same Obsidian dictionary in PDFs, EPUBs, websites, and Zotero?

Yes. Lexis supports Obsidian's built-in PDF viewer and compatible EPUB readers; the optional Lexis Web and Lexis for Zotero companions reuse the same local Markdown dictionary. Documents must have selectable text.

### Can a Markdown dictionary also work as a spaced-repetition deck?

Yes. Lexis includes FSRS review for whole notes, question-and-answer syntax, and cloze cards. Review is optional: automatic highlighting and hover definitions work without turning every entry into a card.

## Core workflows

### Use atomic notes as dictionary entries

Point Lexis at one or more folders, tags, individual files, or index-note links. Each atomic note title becomes an entry, frontmatter aliases become additional matching terms, and the note body remains its explanation. This is the default workflow: encounter the term, see the note, and open it when more context is needed.

When names or aliases overlap, dictionaries higher in the settings list take precedence. Within the same dictionary, entry names win over aliases; remaining ties use file path and entry position for a stable result. Drag dictionaries to change priority. Other entries are not deleted.

### Keep lightweight entries in one file

Mark a note with `lexis-inline: true`, then write `Name / Alias=> annotation`. Spaces around `/` are optional, the delimiter is configurable, and `\/` writes a literal slash. Inline entries take precedence when a legacy delimiter still matches flashcard syntax. This is useful for recurring characters, abbreviations, places, objects, and other entries that do not need separate atomic notes.

```md
---
lexis-inline: true
---

## Characters
Yalda / Yal {captain}:: A painter who appears under several names.
Otto:: Keeps the notebook everyone else forgets.
```

Entry colors make people or concepts easier to recognize without tying meaning to a raw color. Under *Inline entries → Entry colors*, one row may contain aliases such as `captain / commander / ENTJ`; spaces around `/` are optional and every name resolves to the same color. Use the preferred name at the end of an inline entry, such as `{captain}`. Typing `{` or placing the cursor inside `{}` opens fuzzy suggestions from existing entry colors; names used in notes but missing from the rules are listed at the top of the Entry colors settings. A one-file entry uses `lexis-color: captain` in frontmatter. You may also write a hex color directly, such as `{#8b5cf6}` or `lexis-color: "#8b5cf6"`. Entry colors override category, tag, dictionary, and global colors.

Inline entries can be grouped by file or heading. Heading groups may follow the nearest heading or a fixed level from H1 to H6. With H2 selected, nested headings such as H3 and H4 inherit their nearest H2 group, which is useful for global categories such as characters and settings. In an inline note, typing the configured heading marker and a space opens fuzzy suggestions collected from headings at that level across all inline notes.

### Read with the same lexicon everywhere

Lexis highlights known entries and shows their notes on hover in:

- Obsidian Markdown, Live Preview, Canvas nodes and edge labels, and the built-in PDF viewer
- compatible epub.js-based EPUB readers
- Chromium browsers through **Lexis Web**
- Zotero Reader through **Lexis for Zotero**

Selected text can be added to a dictionary, saved as an occurrence, or attached as an alias. Obsidian remains the source of truth; the browser and Zotero companions communicate with it over an authenticated loopback-only bridge.

Each Obsidian dictionary has its own highlight switch. Lexis Web keeps a separate visibility profile for each website: open the extension popup to show or hide dictionaries on the current site. Browser choices do not overwrite Obsidian settings, and the current page updates immediately.

### Optional: review selected entries

Lexis works as a complete reading glossary without review. If a few entries are worth deliberate practice, they can reuse the same Markdown notes and dictionary structure:

<details>
<summary>Review features</summary>

- FSRS spaced repetition with note and occurrence-cloze cards
- dictionaries combine folders, tags, individual files, and an index file's direct valid links; choose whole notes, syntax cards, or both
- choose one or all answers on multi-cloze cards, and suspend cards without deleting notes or highlights
- daily minimum and full goals, deduplicated completions, and a seven-day chart linked to the review log
- saved review plans select one or more dictionaries; overlapping cards share one schedule and are reviewed once
- reviewed and unreviewed lists share dictionary filters and grouping by dictionary, folder, tag, index links, source file, or heading
- session progress: green completed, red retry, and neutral remaining; undo and skip
- a collapsible long-term review heatmap
- highlights that fade as memory stability grows
- real reading encounters that can pull a distant review closer
- retirement candidates based on long absence, with the final decision always left to you

</details>

## Install

### Obsidian

Install **Lexis** from *Settings → Community plugins → Browse*. For manual installation, download `main.js`, `manifest.json`, and `styles.css` from the [latest Obsidian release](https://github.com/Heptazero/obsidian-lexis/releases/latest) into `<vault>/.obsidian/plugins/lexis/`.

### Browser companion

1. **Chrome / Edge:** Extract the [Chrome ZIP](https://github.com/Heptazero/obsidian-lexis/releases/download/browser-v1.2.7/lexis-web-1.2.7.zip), enable **Developer mode** under Extensions and choose **Load unpacked**.
2. **Firefox / Zen:** Look for a signed Lexis Web XPI in [GitHub Releases](https://github.com/Heptazero/obsidian-lexis/releases). In `about:addons`, use **Install Add-on From File**. Signed builds starting at 1.2.11 support automatic updates without a store listing.
3. Enable *Local bridge* in Lexis settings, then copy its port and access token into Lexis Web.

Chrome does not auto-update unpacked extensions. Replace the extracted folder with a newer browser release when needed.

**Safari on Mac (preview):** build with `sh pkg/browser-extension/scripts/build.sh`, then load `pkg/browser-extension/dist/safari/` or `dist/lexis-web-safari-<version>.zip` using Safari 26+'s **Add Temporary Extension** option. No Xcode or paid developer account is needed for temporary loading. See the [Safari setup guide](pkg/browser-extension/INSTALL-SAFARI.md). This is a local preview pending real Safari validation, not a signed app or an iPhone/iPad installer.

### Zotero companion

1. [Download Lexis for Zotero 0.2.2 (`lexis-zotero-0.2.2.xpi`)](https://github.com/Heptazero/obsidian-lexis/releases/download/zotero-v0.2.2/lexis-zotero-0.2.2.xpi).
2. In Zotero, open *Tools → Plugins*, choose *Install Plugin From File*, and select the XPI.
3. Enter the same local bridge port and token in Lexis for Zotero.

After the first manual installation, Zotero can update the add-on from its update feed.

## Quick start

1. In *Settings → Lexis*, add one or more dictionary folders.
2. Read a Markdown, PDF, or EPUB document. Matching entries are highlighted; hover to open the card.
3. Select unfamiliar text and add it to a dictionary. Lexis can save the surrounding sentence as an occurrence.
4. To add a term without selecting text, use **Add term** in Lexis Home, the Obsidian command palette, or the Lexis Web panel. In the browser, you can opt in to attaching the current webpage as a source.

The interface language can be switched between Chinese and English in Lexis settings. Translations are kept together by message key in `src/i18n.ts`, so adding another language does not require searching through the UI code.

### Where data lives

Dictionary notes and note-level FSRS fields stay in vault Markdown files. Encounters, review states, plans and recent history live in the visible **Data folder** under *Settings → Lexis → Data storage* (default `Lexis-data`; existing visible encounter folders are reused). Directory changes require the check button; undo discards the draft. Detailed history defaults to 90 days and can be adjusted there without resetting current schedules. The hidden `.obsidian/plugins/lexis/data.json` contains configuration only, not learning records. Browser settings and its temporary dictionary cache remain in browser extension storage. Update every device before reviewing with the [new storage format](docs/learning-storage.md); sync both the configuration and visible data folder.

## Note blocks

Use a `lexis` code block to render memory, relationship, and occurrence data inside an entry note:

- `curve` — retention curve
- `rel` — outgoing and incoming links grouped by heading
- `rel {{heading}}` — missing backlinks under that heading; replace the placeholder with the actual heading, without braces
- `occ` — unsaved occurrences
- `derived` — dictionary notes linking to this entry, regardless of heading; it does not infer word derivation
- blank — all applicable sections

Relation types come from heading text rather than a fixed list. Any Markdown heading level (`#` through `######`) works. For example:

`cold.md`:

````md
## Antonyms
[[warm]]

```lexis
rel
```
````

`warm.md`:

````md
```rel
Antonyms
```
````

The first note shows warm; the second automatically shows cold, which links to it. No reciprocal `[[cold]]` needs to be written. Antonyms is only an example for `{{heading}}`, not a reserved name. The block adds missing reverse links without repeating outgoing links already written in the note.

Use `lexis-home` for a compact home summary, or `lexis-heatmap` for the heatmap alone.

Daily goals are configured in *Settings → Lexis → Review → Review goals*. Today's target is fixed when the dashboard first opens; changes apply tomorrow. Each cloze counts separately, regardless of whether answers are shown individually or together. Only remembered cards count as completed, once per day, across review entry points.

Create saved plans on Lexis Home. A `lexis-home` block can show one plan by name:

````md
```lexis-home
plan: Mathematics
```
````

Without `plan:`, the block shows the combined plans, or the dictionary when no plans are saved. Goals, plans, and daily target snapshots are stored in the existing Lexis settings file; no extra data folder is created.

## Why a personal lexicon

Lexis starts from one claim: **vocabulary is infrastructure, not a study subject.** Every field brings its own terms, and the half-known ones are exactly those your eyes learn to skip.

- **A dictionary that is always present can become part of memory.** Clark and Chalmers' [extended-mind thesis](https://www.alice.id.tue.nl/references/clark-chalmers-1998.pdf) describes a trusted, constantly available external store functioning like recall. Lexis aims for those conditions: one lexicon, available by hover on every reading surface.
- **Highlighting supports noticing.** Research on textual enhancement finds that visually enhanced forms attract attention and can improve learning over unenhanced input ([eye-tracking study](https://www.cambridge.org/core/journals/applied-psycholinguistics/article/investigating-the-effects-of-prolonged-exposure-to-textual-enhancement-on-attention-and-learning-a-preposttest-measures-eyetracking-study/AC5C9DE823DEC3613B31C260393D32A8), [vocabulary and grammar study](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/investigating-textual-enhancement-and-captions-in-l2-grammar-and-vocabulary/EF080D9AC64C7E2BFFB90AC799C38C69)). It does not remove the need to retrieve a memory.
- **Words are learned through re-encounter.** A lookup is an event; a word seen repeatedly in real context becomes knowledge. Global highlighting turns ordinary reading into a source of those encounters.
- **Noticing is not retention.** Lexis therefore separates attention from review. The highlighter gets the term noticed; [FSRS](https://github.com/open-spaced-repetition/fsrs4anki/wiki/ABC-of-FSRS) schedules retrieval practice.

Lexis does not promise faster reading or learning without effort.

## Why highlights fade, reviews move, and entries retire

- **Salience is scarce.** Repeated visual cues lose force—the same family of effects behind [banner blindness](https://en.wikipedia.org/wiki/Banner_blindness). As FSRS stability `S` grows, a highlight fades toward a configurable floor: `final opacity = base opacity × [1 - S/(S+20) × (1-fade floor)]`. A support should recede when the skill is internalized.
- **A hover can reveal friction.** [Testing-effect](https://en.wikipedia.org/wiki/Testing_effect) and [desirable-difficulty](https://en.wikipedia.org/wiki/Desirable_difficulty) research make retrieval attempts informative. A hover is noisy—it may mean curiosity, not forgetting—so Lexis may move a review date closer but never counts the hover as a review or changes a difficulty score.
- **Importance appears through use.** At add time, nobody knows whether an entry will become foundational or never appear again. Lexis surfaces long-unseen entries with evidence and lets you retire, keep, or master them; it never decides automatically.
- **A personal lexicon is an OED for one reader.** The [Oxford English Dictionary](https://en.wikipedia.org/wiki/Oxford_English_Dictionary) grew from dated, sourced citation slips. Lexis applies the same pattern to one person's reading history: definitions and occurrences accumulate from actual encounters.

## Privacy and architecture

- Dictionary data stays in ordinary Markdown files in your vault.
- Review state is stored in `lexis-*` frontmatter fields.
- The optional bridge listens only on a configurable loopback port and requires a token.
- The browser and Zotero companions do not become separate databases.
- Scanned PDFs without a text layer cannot be highlighted.
- Settings has top-right Reload and Check for updates actions. Checks contact GitHub only on click; a newer compatible release requires confirmation before downloading. Only the three plugin code assets are replaced, with rollback on failure. Development folders can reload but cannot self-update.

See the full [Lexis Privacy Policy](./PRIVACY.md).

## Development and contributions

Start with the [contributing guide](CONTRIBUTING.md) for setup, test commands and pull request requirements. The [architecture guide](docs/architecture.md) explains how the Obsidian plugin and companion clients share behavior.

[Report a bug or suggest a feature](https://github.com/Heptazero/obsidian-lexis/issues/new/choose) · [Report a security issue privately](SECURITY.md)
