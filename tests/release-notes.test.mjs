import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createArgs, releaseNotes, renderRelease } from "../scripts/release-notes.mjs";

test("release notes use consistent names, order and optional sections", () => {
  const entry = { title: "PDF lookup", fixes: ["Keep page links."], improvements: [], features: ["Search PDFs."] };
  assert.deepEqual(renderRelease("1.2.3", entry), {
    name: "Lexis for Obsidian 1.2.3: PDF lookup",
    body: "## What's New\n\n- Search PDFs.\n\n## Bug Fixes\n\n- Keep page links.",
  });
  for (const invalid of [{}, {title: "Only a title"}, {...entry, fix: []}, {...entry, fixes: [""]},
    {...entry, title: "One\nTwo"}, {...entry, title: "\u4e2d\u6587"}]) {
    assert.throws(() => renderRelease("1.2.3", invalid));
  }
  assert.throws(() => releaseNotes("main"));
  assert.throws(() => releaseNotes("999.999.999"), /Missing release notes/);
});

test("each entry is in the right catalog and linked releases exist", () => {
  for (const client of ["obsidian", "web", "zotero", "desktop"]) {
    const entries = JSON.parse(readFileSync("releases/" + client + ".json", "utf8"));
    for (const [tag, entry] of Object.entries(entries)) {
      const notes = releaseNotes(tag);
      assert.deepEqual(notes, renderRelease(tag, entry));
      for (const [, target] of notes.body.matchAll(/obsidian-lexis\/releases\/tag\/([\w.-]+)/g)) releaseNotes(target);
    }
  }
});

test("only the tagged Obsidian build can become Latest", () => {
  const version = JSON.parse(readFileSync("manifest.json", "utf8")).version;
  const args = createArgs(version, []);
  assert.ok(args.includes("--verify-tag"));
  assert.deepEqual(args.slice(-3), ["main.js", "manifest.json", "styles.css"]);
  assert.throws(() => createArgs(version, ["extra.zip"]));
  assert.throws(() => createArgs("browser-v1.2.9", []));
  assert.throws(() => createArgs("browser-v1.2.9", ["lexis-web-1.2.8.zip"]));
  for (const [tag, file] of [
    ["browser-v1.2.9", "lexis-web-firefox-1.2.9.zip"],
    ["zotero-v0.2.2", "lexis-zotero-0.2.2.xpi"],
    ["desktop-v0.1.2", "lexis-desktop-macos-arm64-0.1.2.zip"],
  ]) {
    const companion = createArgs(tag, [file]);
    assert.ok(companion.includes("--latest=false"));
    assert.equal(companion.includes("--prerelease"), tag.startsWith("desktop-"));
  }
});
