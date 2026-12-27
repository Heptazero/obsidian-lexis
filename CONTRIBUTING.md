# Contributing to Lexis

You can report issues and discuss changes in English or Chinese. Use English for commit messages and pull request titles.

## Start with the smallest useful example

- **Bug:** Search [open issues](https://github.com/Heptazero/obsidian-lexis/issues) first. Include the client, versions, steps, expected result and actual result. For example, a short sample note and the selected word are often enough to reproduce a highlighting problem.
- **Feature:** Describe the task that is hard today. Discuss new permissions, storage formats, dependencies or changes across clients before implementing them. A small fix or documentation correction can go straight to a pull request.
- **Security:** Follow [SECURITY.md](SECURITY.md) instead of opening a public issue. Never share bridge tokens, private notes, full logs or real vault data.

## Work locally

Fork the repository, branch from `main` and keep each change focused. Use Node.js 24 and npm from the repository root:

```sh
npm ci
npm run build
```

For Obsidian, copy `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/lexis/` in a **test vault**. Enable Lexis there. `npm run dev` watches the source; it does not install the plugin in a vault.

Edit TypeScript in [src/](src/), not generated JavaScript. The production build regenerates tracked `main.js`, `curve-controls.js`, `pill-position.js` and `term-matcher.js`. Include only generated changes caused by your source edits. Never submit watch-mode bundles, personal settings or installers.

For companion setup, see [Lexis Web](pkg/browser-extension/README.md), [Zotero](pkg/zotero-extension/README.md), [MarginNote](pkg/marginnote-extension/README.md) and [macOS](pkg/desktop-macos/README.md). See [Architecture](docs/architecture.md) for shared logic and reader boundaries.

## Before opening a pull request

- Keep user-facing strings available in English and Chinese. For a UI change, include a cropped screenshot or describe how to verify it.
- For a bug fix, add a regression test when practical. For storage changes, demonstrate what happens to existing data using synthetic examples.
- Run `npm run lint`, `npm test` and `npm run build` for code changes. The build includes TypeScript checks. Run relevant client checks too, such as `npm run test:browser-shadow` for nested web content or `npm run typecheck:marginnote` for MarginNote. Browser fixtures may need `CHROME_BIN`.
- Link the issue if there is one. Say what you tested, on which platform, and what remains unverified. For docs only, check the links and examples.

## Commits and pull request titles

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/): `type(scope): imperative summary`. Scope is optional. Use `!` before the colon for a breaking change and explain the migration in the body.

```text
fix(browser): keep the alias picker open while scrolling
feat(review): show session progress
docs: explain how to test in a separate vault
```

Use `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `style`, `build`, `ci`, `chore` or `revert`. Keep the subject within 72 characters, without a trailing period. Write the entire message in English using plain ASCII, without emoji. Explain the reason in a body after a blank line when useful.

Commit a coherent, reviewable change after verification. Local previews, retries and intermediate builds do not need commits. Combine private work-in-progress commits before review; do not rewrite shared history. To check messages locally, copy [the commit-msg hook](.githooks/commit-msg) to `.git/hooks/commit-msg` and make it executable if you have no existing hook.

## Releases

Leave version bumps, tags and releases to maintainers. Testing a change does not require publishing it. Batch compatible fixes into a patch, use a minor release for a complete backward-compatible feature and a major release for breaking changes. Ship urgent fixes separately when needed.

Tag only the client being released. Obsidian uses bare version numbers; Web, Zotero and macOS use `browser-v`, `zotero-v` and `desktop-v` prefixes. Push only the intended tag. A numeric tag triggers the [Obsidian release workflow](.github/workflows/release.yml).

### Write release notes before tagging

Add the full tag as a key in the corresponding [release catalog](releases/): `obsidian.json`, `web.json`, `zotero.json` or `desktop.json`. Write the user-visible change in English, not a list of commits. For example:

```json
{
  "1.2.3": {
    "title": "PDF lookup across pages",
    "features": ["Search for a term across the open PDF."],
    "improvements": ["Page numbers now appear beside matches."],
    "fixes": ["Jumping to a match keeps the current zoom level."],
    "upgrade": ["Reopen the PDF after updating."],
    "credits": ["Thanks to the reader who provided the sample file."]
  }
}
```

Use a short title without the product or version. Keep only relevant sections, with at least one bullet. Preview with `node scripts/release-notes.mjs TAG` and run `npm test`. Commit the notes with the release changes before pushing the tag.

For Obsidian, the tag workflow publishes the three tracked assets. For Zotero and macOS, push the tag first, then run `node scripts/release-notes.mjs TAG --publish PACKAGE [PACKAGE...]` from the tagged checkout. Companions stay off Latest; desktop builds are previews.

### Firefox and Zen

Run the Firefox workflow on main with a blank tag for a read-only credential check. Inspect the check summary before submitting. To resume a release, enter its existing browser tag instead: the workflow reuses a signed XPI if present, or adds the missing XPI without replacing other downloads. If Mozilla already accepted the version but its XPI is missing from GitHub, download the signed file from the developer dashboard, verify it against the tagged build, attach it under the expected name, then resume.

Only maintainers should configure `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` in Actions secrets. Push a `browser-vX.Y.Z` tag from main after updating both browser manifests and the web catalog. The [Firefox workflow](.github/workflows/firefox.yml) submits an **unlisted** build and its review sources to Mozilla, publishes only the signed XPI on GitHub, and advances the `firefox-updates` branch after verifying the download. Never delete releases referenced by the feed. Attach any additional Chrome or Safari ZIPs separately.

To preview locally, run `sh pkg/browser-extension/scripts/build.sh --firefox-release browser-vX.Y.Z` from a clean checkout. Inspect `pkg/browser-extension/dist/amo` (the script refuses to overwrite it). If approval takes over 40 minutes, wait for Mozilla to sign the submitted version. Download that XPI from the Developer Hub, rename it to `lexis-web-firefox-X.Y.Z.xpi`, publish with the release-notes command above and rerun the workflow for the tag. It checks the published package against the tagged sources before updating the feed.
