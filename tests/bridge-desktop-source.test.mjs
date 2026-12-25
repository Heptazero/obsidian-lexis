import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import vm from "node:vm";

const bundle = await build({ entryPoints: ["src/bridge-api.ts"], bundle: true, write: false, format: "cjs", platform: "node", external: ["obsidian"] });
const sandbox = { module: { exports: {} }, require: () => ({}) };
vm.runInNewContext(bundle.outputFiles[0].text, sandbox);
const { createBridgeApi } = sandbox.module.exports;

test("desktop labels fill custom source fields without fake links or tags", async () => {
  class TFile { path = "Dictionary/term.md"; basename = "term"; }
  const file = new TFile();
  let content = "term";
  const api = Object.create(null, createBridgeApi({
    TFile, Component: class {}, todayStr: () => "fixture", escapeRe: String, DEFAULT_SETTINGS: {},
  }));
  Object.assign(api, {
    settings: { dicts: [], occurrenceTemplate: "> {{sentence}} / {{source}}" },
    app: { vault: { getAbstractFileByPath: () => file, cachedRead: () => content,
      process: (_f, update) => { content = update(content); } } },
    sanitizeName: String, normalizeFolder: String, primaryVocabFolder: () => "Dictionary",
    scheduleRebuild() {}, recordEncounter() {}, getTags: () => new Set(),
    appendBeforeLexisBlock: (data, item) => data + "\n" + item,
  });
  const payload = { word: "term", sentence: "term", desktopSource: "Reader · #1\n[[topic]]" };
  assert.equal((await api.bridgeAddWord(payload)).ok, true);
  assert.equal(content, "term\n> term / Reader · \\#1 \\[\\[topic\\]\\]");
  assert.equal((await api.bridgeAddWord(payload)).dup, true);
  await api.bridgeAddWord({ word: "term", sentence: "web example", url: "https://example.org", title: "Example" });
  assert.ok(content.endsWith("> web example / [Example](https://example.org)"));
});
