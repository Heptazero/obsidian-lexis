# Lexis: A personal dictionary for Obsidian with automatic highlighting

[简体中文](./README.zh-CN.md) · [Install in Obsidian](https://obsidian.md/plugins?id=lexis) · [Setup guide](#install)

[![Obsidian downloads — view download history](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27lexis%27%5D.downloads&label=Obsidian%20Downloads&color=7c5cff&style=flat-square)](https://www.moritzjung.dev/obsidian-stats/plugins/lexis/#downloads)
[![Latest Release](https://img.shields.io/github/v/release/Heptazero/obsidian-lexis?style=flat-square&color=5b3fd9)](https://github.com/Heptazero/obsidian-lexis/releases/latest)
[![License](https://img.shields.io/github/license/Heptazero/obsidian-lexis?style=flat-square)](./LICENSE)

**Lexis is a local-first personal dictionary and glossary plugin for Obsidian. One Markdown file is one entry.** The filename is the term, the body is your definition, and `aliases` can hold abbreviations, translations or nicknames. Choose a folder and Lexis automatically highlights matching text across your vault. Hover to read the definition or click to open the note, even without `[[wikilinks]]`.

![Select Rotary Position Embedding on a webpage, click Add to Lexis, and see the new Obsidian note with its source on the right](./docs/media/lexis-add-term.gif)

*Lexis Web saves a selected term and its sentence from a webpage. If you already have notes, you can use them without the browser extension.*

[Look up acronyms in papers](#how-do-i-look-up-an-acronym-in-a-pdf-using-my-own-notes) · [Remember characters and places](#can-i-hover-over-character-and-place-names-while-reading-a-novel) · [Learn vocabulary in context](#how-can-i-review-vocabulary-using-sentences-from-my-reading) · [Schedule flashcards with FSRS](#how-does-lexis-schedule-reviews-with-fsrs)

<a id="quick-start"></a>

## How do I look up an acronym in a PDF using my own notes?

A paper says **RoPE**, but you saved the note under its full name. Add the acronym and any translations as aliases so Lexis can show the same note for all three.

1. Open **Settings → Lexis → Vocabulary**. Add a dictionary and select an existing folder, for example `Concepts/`.
2. Open `Concepts/Rotary Position Embedding.md`. Add the abbreviation and any translations to the note's `aliases` property. Here's the entire Markdown file:

   ```md
   ---
   aliases: [RoPE, 旋转位置编码]
   ---

   Think of each position as a rotation. When two vectors are compared, the difference in their angles reflects their relative positions.
   ```

3. In another note, type “This model uses RoPE.” Hover over **RoPE** in Reading view or Live Preview to see the explanation. The full name and **旋转位置编码** lead to the same note.

Open a PDF with selectable text in Obsidian’s built-in reader and hover over **RoPE** to see the same definition. For papers in Zotero Reader, install [Lexis for Zotero](#zotero-companion) and connect it to the local Obsidian app.

Edit the definition in the original atomic note. Highlights are visual only: they do not rewrite the PDF or insert links into your notes.

## How do I save a term while reading?

| What you found | What to do |
| --- | --- |
| A new term | Select it, choose a dictionary and click **+** to create a Markdown note. A template can include the sentence and its source. |
| An abbreviation or translation of a term you know | Select **Add as alias** and search for the existing entry. Both names will bring up the same note. |
| A useful example of a familiar term | Save the passage and its source as an occurrence on the existing entry. |
| A term you can't select | Use **Add term** in Lexis Home, the Obsidian command palette or the browser extension panel. In the browser you can include the current page as a source. |

Prefer to look up words only when you need them? Switch the highlight display mode to **Manual lookup**. Double-click a known term or select a phrase to look it up without highlighting the whole page.

## Organizing a Markdown glossary

### Do all my notes have to be in the same folder?

No. A dictionary can combine folders, tags, individual notes and links in an index note. For example, tag notes with `#glossary` to include them without moving anything. An index includes only the existing notes it directly links to, not the index itself or further links.

Each dictionary has its own highlight switch. The **New-entry folder** determines where new notes go. Leave it blank to keep the dictionary out of the list of destinations when you select text.

### Which definition appears if two notes share an alias?

Drag the preferred dictionary higher in the list. Within a dictionary, an entry name takes precedence over an alias. File path and entry position break remaining ties. Both notes stay in your vault.

### Can I hover over character and place names while reading a novel?

Yes. Keep the cast, nicknames, locations and first appearances in one Markdown file, one entry per line. This **single-file glossary** also works for project terminology or acronyms.

The note on the right, `Novel Glossary.md`, contains four entries. Hovering over **Macondo** in the book on the left shows just the definition of that place.

![Four glossary entries in one Obsidian note. Hovering over Macondo in the book displays only its definition.](./docs/media/lexis-single-file.gif)

The demo uses `::`. The current default is `=>`. Paste this example into an empty note, then type `Macondo` or its Chinese alias `马孔多` in another note to look up the same entry.

```md
---
lexis-inline: true
---

## People and places
Aureliano / 奥雷里亚诺 => The second Buendía son, a colonel in the civil wars.
Macondo / 马孔多 => A secluded riverside town in the swamp.
Melquíades / 梅尔基亚德斯 => A wandering alchemist who left behind the parchments.

## Vocabulary
ephemeral => Lasting only a short time; fleeting.
```

Use `/` to separate aliases and `\/` for a literal slash. By default, `::` is for question-and-answer flashcards. Customize the glossary separators under **Vocabulary → Inline entries**.

<details>
<summary>Colors and categories for people, places and terms</summary>

Entry colors make people or concepts easier to recognize without tying meaning to a raw color. Under *Inline entries → Entry colors*, one row may contain aliases such as `captain / commander / ENTJ`; spaces around `/` are optional and every name resolves to the same color. Use the preferred name at the end of an inline entry, such as `{captain}`. Typing `{` or placing the cursor inside `{}` opens fuzzy suggestions from existing entry colors; names used in notes but missing from the rules are listed at the top of the Entry colors settings. A standalone note uses `lexis-color: captain` in frontmatter. You may also write a hex color directly, such as `{#8b5cf6}` or `lexis-color: "#8b5cf6"`. Entry colors override category, tag, dictionary, and global colors.

Inline entries can be grouped by file or heading. Heading groups may follow the nearest heading or a fixed level from H1 to H6. With H2 selected, nested headings such as H3 and H4 inherit their nearest H2 group, which is useful for global categories such as characters and settings. In an inline note, typing the configured heading marker and a space opens fuzzy suggestions collected from headings at that level across all inline notes.

</details>

## Can I use the same dictionary in PDFs, ebooks and on the web?

| Where you read | What you need |
| --- | --- |
| Obsidian Reading view, Live Preview, Canvas nodes and edge labels, Excalidraw text | Enable Lexis and turn on highlighting for the dictionary. |
| Obsidian's PDF viewer and compatible epub.js readers | Selectable text. Image-only scans need optical character recognition first. |
| Chrome, Edge, Firefox, Zen and Safari on Mac (preview) | Install [Lexis Web](#browser-companion). Choose dictionaries per site without changing Obsidian's settings. |
| Zotero Reader | Install [Lexis for Zotero](#zotero-companion) to look up the same terms in papers. |

Local lookup in Obsidian works offline without an account. The browser and Zotero extensions connect to Obsidian running on the same computer through a local bridge. Configure the port and access token in each extension.

## How can I review vocabulary using sentences from my reading?

In the sentence “The glow was ephemeral,” select **ephemeral** and save the word with its sentence in `ephemeral.md`. Set **Settings → Lexis → Review → Card front** to **Occurrence cloze**. When you review that note, Lexis hides the word in its original context:

> The glow was ______.

Reveal the note to check your definition and the source. If there is no example sentence, the front shows the term instead. You can use the dictionary without starting a review plan.

## How does Lexis schedule reviews with FSRS?

Lexis supports whole notes, question-and-answer flashcards and cloze deletions. In **Scheduled review**, the FSRS spaced repetition algorithm uses your rating and the time since your last review to update each card’s difficulty and memory stability. It uses that stability and your desired retention to set the next review date.

Want to practice one chapter twice before an exam? Write a flashcard like `What does RoPE stand for?::Rotary Position Embedding` in the chapter note. Run **Lexis: Review current file** from the command palette, choose **Practice all** and set **Rounds** to 2. The file need not belong to a dictionary, and practice leaves your long-term schedule unchanged.

<details>
<summary>Review plans, memory curves and reading encounters</summary>

- Use the [`curve` block](#note-blocks) in an entry note to view its memory curve. Predicted retention is an estimate, not a measured success rate.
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

1. **Chrome / Edge:** Extract the [Chrome ZIP](https://github.com/Heptazero/obsidian-lexis/releases/download/browser-v1.2.12/lexis-web-1.2.12.zip), enable **Developer mode** under Extensions and choose **Load unpacked**.
2. **Firefox / Zen:** Look for a signed Lexis Web XPI in [GitHub Releases](https://github.com/Heptazero/obsidian-lexis/releases). In `about:addons`, use **Install Add-on From File**. Signed builds starting at 1.2.11 support automatic updates without a store listing.
3. Enable *Local bridge* in Lexis settings, then copy its port and access token into Lexis Web.

Chrome does not auto-update unpacked extensions. Replace the extracted folder with a newer browser release when needed.

**Safari on Mac (preview):** build with `sh pkg/browser-extension/scripts/build.sh`, then load `pkg/browser-extension/dist/safari/` or `dist/lexis-web-safari-<version>.zip` using Safari 26+'s **Add Temporary Extension** option. No Xcode or paid developer account is needed for temporary loading. See the [Safari setup guide](pkg/browser-extension/INSTALL-SAFARI.md). This is a local preview pending real Safari validation, not a signed app or an iPhone/iPad installer.

### Zotero companion

1. [Download Lexis for Zotero 0.2.2 (`lexis-zotero-0.2.2.xpi`)](https://github.com/Heptazero/obsidian-lexis/releases/download/zotero-v0.2.2/lexis-zotero-0.2.2.xpi).
2. In Zotero, open *Tools → Plugins*, choose *Install Plugin From File*, and select the XPI.
3. Enter the same local bridge port and token in Lexis for Zotero.

After the first manual installation, Zotero can update the add-on from its update feed.

## Where are my definitions and review plans stored?

Definitions stay in Markdown files you can search and edit with Lexis disabled. Encounters, review schedules, plans and recent history live in the visible data folder under **Settings → Lexis → General → Data storage** (default: `Lexis-data`). Detailed history defaults to 90 days. Pruning history does not reset current schedules.

To use multiple devices, update Lexis on all of them and sync the notes, data folder and plugin preferences. Syncing the hidden `data.json` alone will not sync review plans. See [storage and migration](docs/learning-storage.md).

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

Without `plan:`, the block combines all saved plans. If none exist, it uses the dictionary.

<details>
<summary>Design notes: reading, memory and review</summary>

### Why a personal lexicon

Lexis starts from one claim: **vocabulary is infrastructure, not a study subject.** Every field brings its own terms, and the half-known ones are exactly those your eyes learn to skip.

- **A dictionary that is always present can become part of memory.** Clark and Chalmers' [extended-mind thesis](https://www.alice.id.tue.nl/references/clark-chalmers-1998.pdf) describes a trusted, constantly available external store functioning like recall. Lexis aims for those conditions: one lexicon, available by hover on every reading surface.
- **Highlighting supports noticing.** Research on textual enhancement finds that visually enhanced forms attract attention and can improve learning over unenhanced input ([eye-tracking study](https://www.cambridge.org/core/journals/applied-psycholinguistics/article/investigating-the-effects-of-prolonged-exposure-to-textual-enhancement-on-attention-and-learning-a-preposttest-measures-eyetracking-study/AC5C9DE823DEC3613B31C260393D32A8), [vocabulary and grammar study](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/investigating-textual-enhancement-and-captions-in-l2-grammar-and-vocabulary/EF080D9AC64C7E2BFFB90AC799C38C69)). It does not remove the need to retrieve a memory.
- **Words are learned through re-encounter.** A lookup is an event; a word seen repeatedly in real context becomes knowledge. Global highlighting turns ordinary reading into a source of those encounters.
- **Noticing is not retention.** Lexis therefore separates attention from review. The highlighter gets the term noticed; [FSRS](https://github.com/open-spaced-repetition/fsrs4anki/wiki/ABC-of-FSRS) schedules retrieval practice.

Lexis does not promise faster reading or learning without effort.

### Why highlights fade, reviews move, and entries retire

- **Salience is scarce.** Repeated visual cues lose force—the same family of effects behind [banner blindness](https://en.wikipedia.org/wiki/Banner_blindness). As FSRS stability `S` grows, a highlight fades toward a configurable floor: `final opacity = base opacity × [1 - S/(S+20) × (1-fade floor)]`. A support should recede when the skill is internalized.
- **A hover can reveal friction.** [Testing-effect](https://en.wikipedia.org/wiki/Testing_effect) and [desirable-difficulty](https://en.wikipedia.org/wiki/Desirable_difficulty) research make retrieval attempts informative. A hover is noisy—it may mean curiosity, not forgetting—so Lexis may move a review date closer but never counts the hover as a review or changes a difficulty score.
- **Importance appears through use.** At add time, nobody knows whether an entry will become foundational or never appear again. Lexis surfaces long-unseen entries with evidence and lets you retire, keep, or master them; it never decides automatically.
- **A personal lexicon is an OED for one reader.** The [Oxford English Dictionary](https://en.wikipedia.org/wiki/Oxford_English_Dictionary) grew from dated, sourced citation slips. Lexis applies the same pattern to one person's reading history: definitions and occurrences accumulate from actual encounters.

</details>

## Privacy and architecture

Lexis Web keeps preferences, a dictionary cache and pending selections in local browser storage. The optional bridge listens only on a loopback address and requires a token.

Settings has top-right Reload and Check for updates actions. Checks contact GitHub only on click; a newer compatible release requires confirmation before downloading. Only the three plugin code assets are replaced, with rollback on failure. Development folders can reload but cannot self-update.

See the full [Lexis Privacy Policy](./PRIVACY.md).

## Development and contributions

Start with the [contributing guide](CONTRIBUTING.md) for setup, test commands and pull request requirements. The [architecture guide](docs/architecture.md) explains how the Obsidian plugin and companion clients share behavior.

[Report a bug or suggest a feature](https://github.com/Heptazero/obsidian-lexis/issues/new/choose) · [Report a security issue privately](SECURITY.md)
