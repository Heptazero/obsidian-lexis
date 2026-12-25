import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

async function load(entry) {
  const bundle = await build({ entryPoints: [`src/${entry}.ts`], bundle: true, write: false, format: "esm", platform: "node" });
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);
}
const [parser, revision, learning, notes] = await Promise.all(["flashcard-syntax", "review-revision", "learning-data", "note-review-storage"].map(load));
const templates = { inline: "{{question}}::{{answer}}", bidirectional: "{{sideA}}:::{{sideB}}", block: "{{question}}??\n{{answer}}", cloze: "=={{answer}}==" };
const path = "Reading/Note.md";
const prepare = (text, line) => revision.prepareReviewRevision(text, path,
  [parser.parseSyntaxCards(text, path, templates).find(card => card.line === line).id], templates);

test("an inline revision edits only its source range and preserves Markdown line endings", () => {
  const text = "---\r\ntags: [reading]\r\n---\r\n# Mechanism\r\n\r\n   - Q :: A\r\n\r\nAnother Q :: Another A";
  const prepared = prepare(text, 5);
  assert.equal(prepared.source, "   - Q :: A");
  const next = prepared.revise("   - Better Q :: A");
  assert.equal(next.markdown, text.replace("Q :: A", "Better Q :: A"));
  assert.equal(next.pairs.length, 1);
  assert.notEqual(next.pairs[0].newId, next.pairs[0].oldId);
  assert.equal(prepared.revise("not a flashcard"), null);
  assert.equal(prepared.revise("Q :: A\nAnother Q :: Another A"), null);
});

test("block revisions own the full question and answer; multi-card groups reject ambiguous inheritance", () => {
  const block = "What changed??\n- Old\n- State\n\nMore? :: Text";
  const prepared = prepare(block, 0);
  assert.equal(prepared.source, "What changed??\n- Old\n- State");
  assert.equal(prepared.revise("What changed??\n- New").markdown, "What changed??\n- New\n\nMore? :: Text");
  const bidirectional = prepare("A ::: B", 0);
  assert.equal(bidirectional.revise("Better A ::: B").pairs.length, 2);
  assert.equal(bidirectional.revise("B ::: A").pairs, null, "never silently swap front and reverse history");
  const cloze = prepare("The ==first== and ==second==.", 0);
  assert.equal(cloze.revise("The ==third==.").pairs, null);
  assert.equal(cloze.revise("The ==second== and ==first==.").pairs, null);
  assert.ok(cloze.revise("Remember ==first== and then ==second==.").pairs);
});

test("explicit inheritance preserves schedules, logs, practice, and metadata; target collisions are rejected", () => {
  const settings = learning.learningData({});
  settings.syntaxCardStates.old = { s: 5, reps: 4 };
  settings.reviewHistory["syntax:old"] = [{ date: "2026-11-25", s: 5, grade: 3 }];
  settings.reviewPriorities["syntax:old"] = { at: "2026-11-25", initial: 0.25 };
  settings.reviewCardMeta["syntax:old"] = { filePath: path, discoveredAt: "2026-11-20" };
  settings.reviewDailyTargets.p = { date: "2026-11-25", keys: ["syntax:old"], goal: 1 };
  settings.reviewPracticeProgress.p = { date: "2026-11-25", counts: { "syntax:old": 2 } };
  settings.reviewEvents.push({ memberKeys: ["syntax:old", "syntax:unrelated"], label: "Original question" });
  const pairs = [{ oldId: "old", newId: "new" }];
  const after = revision.rebindReviewRevision(settings, pairs, path);
  assert.deepEqual(revision.reviseSessionKeys(["syntax:old", "B.md"], pairs), ["syntax:new", "B.md"]);
  assert.equal(after.syntaxCardStates.new.reps, 4);
  assert.equal(after.reviewHistory["syntax:new"][0].s, 5);
  assert.equal(after.reviewPriorities["syntax:new"].initial, 0.25);
  assert.equal(after.reviewCardMeta["syntax:new"].discoveredAt, "2026-11-20");
  assert.deepEqual(after.reviewDailyTargets.p.keys, ["syntax:new"]);
  assert.equal(after.reviewPracticeProgress.p.counts["syntax:new"], 2);
  assert.deepEqual(after.reviewEvents[0].memberKeys, ["syntax:new", "syntax:unrelated"]);
  assert.equal(after.reviewEvents[0].label, "Original question");
  assert.equal(settings.syntaxCardStates.old.reps, 4, "planning is pure until the source has saved");
  settings.reviewHistory["syntax:new"] = [{ date: "2026-11-24", s: 3, grade: 3 }];
  assert.equal(revision.rebindReviewRevision(settings, pairs, path), null);
});

test("the legacy-note copy is idempotent, leaves YAML untouched, and cannot resurrect explicitly reset notes", async () => {
  const legacy = { "lexis-s": 9, "lexis-d": 4, "lexis-due": "2026-12-01", "lexis-reps": 3 };
  const settings = learning.learningData({});
  let saves = 0;
  const host = { settings, saveSettings: async () => { saves++; },
    app: { vault: { getMarkdownFiles: () => [{ path }, { path: "Other.md" }] },
      metadataCache: { getFileCache: () => ({ frontmatter: legacy }) },
      fileManager: { processFrontMatter: () => assert.fail("legacy copy must not modify the note") } },
  };
  assert.equal(notes.noteSchedule(settings, path, legacy).s, 9);
  assert.equal(await notes.copyLegacyNoteSchedules(host), 2);
  assert.equal(await notes.copyLegacyNoteSchedules(host), 0);
  assert.equal(saves, 1);
  await notes.saveNoteSchedule(host, path, {});
  assert.deepEqual(notes.noteSchedule(settings, path, legacy), {});
  assert.equal(legacy["lexis-s"], 9);
  assert.equal(notes.renameNoteSchedule(settings, path, "Renamed.md"), true);
  assert.deepEqual(notes.noteSchedule(settings, "Renamed.md", legacy), {});
  assert.equal(notes.renameNoteSchedule(settings, "Renamed.md", "Other.md"), false);
  assert.equal(settings.noteCardStates["Other.md"].s, 9);
});
