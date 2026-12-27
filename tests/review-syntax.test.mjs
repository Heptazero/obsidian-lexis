import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { build } from "esbuild";

async function loadTypeScript(entry) {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", platform: "node" });
  const source = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
}

const templates = {
  inline: "{{question}}::{{answer}}",
  bidirectional: "{{sideA}}:::{{sideB}}",
  block: "{{question}}??\n{{answer}}",
  cloze: "=={{answer}}==",
};

test("parses configurable inline, bidirectional, block and cloze cards", async () => {
  const { parseSyntaxCards } = await loadTypeScript("src/flashcard-syntax.ts");
  const markdown = [
    "术语::解释",
    "A:::B",
    "问题一??",
    "- 答案一",
    "- 答案二",
    "",
    "光合作用发生在 ==叶绿体==，需要 ==光==。",
    "",
    "```js",
    "fake::card",
    "```",
  ].join("\n");
  const cards = parseSyntaxCards(markdown, "note.md", templates);
  assert.deepEqual(cards.map((card) => card.kind), ["block", "inline", "bidirectional", "bidirectional", "cloze", "cloze"]);
  assert.equal(cards[0].back, "- 答案一\n- 答案二");
  assert.equal(cards[4].combinedFront, "光合作用发生在 […]，需要 […]。");
});

test("supports a custom separator on its own line", async () => {
  const { parseSyntaxCards } = await loadTypeScript("src/flashcard-syntax.ts");
  const cards = parseSyntaxCards("多行问题\n?\n- A\n- B", "note.md", { ...templates, block: "{{question}}\n?\n{{answer}}" });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].front, "多行问题");
  assert.equal(cards[0].back, "- A\n- B");
});

test("masks configured answers while preserving the note around them", async () => {
  const { maskSyntaxAnswers } = await loadTypeScript("src/flashcard-syntax.ts");
  const markdown = [
    "术语::解释",
    "问题一??",
    "- 答案一",
    "- 答案二",
    "",
    "光合作用发生在 ==叶绿体==。",
    "",
    "```js",
    "fake::card",
    "```",
  ].join("\n");
  const masked = maskSyntaxAnswers(markdown, templates);
  assert.match(masked, /术语::<span class="lexis-rv-answer-mask">解释<\/span>/);
  assert.match(masked, /- <span class="lexis-rv-answer-mask">答案一<\/span>/);
  assert.match(masked, /==<span class="lexis-rv-answer-mask">叶绿体<\/span>==/);
  assert.match(masked, /```js\nfake::card\n```/);
});

test("masks cloze answers inline and reveals only the selected range", async () => {
  const { findClozeAnswerRanges, maskClozeAnswers } = await loadTypeScript("src/flashcard-syntax.ts");
  const source = "能量 ==高== 时，速度 ==快==。";
  assert.deepEqual(findClozeAnswerRanges(source, templates).map((range) => range.answer), ["高", "快"]);
  const masked = maskClozeAnswers(source, templates);
  assert.equal((masked.match(/lexis-rv-answer-mask/g) || []).length, 2);
  const one = maskClozeAnswers(source, templates, new Set([0]));
  assert.match(one, /==高==/);
  assert.match(one, /lexis-rv-answer-mask/);
});

test("groups multiple clozes so reveal mode can be chosen on the card", async () => {
  const { createReviewQueue } = await loadTypeScript("src/review-queue.ts");
  const { chooseClozeRevealMode } = await loadTypeScript("src/review-item.ts");
  const files = [{ path: "A/a.md", extension: "md" }, { path: "B/b.md", extension: "md" }];
  const markdown = {
    "A/a.md": "问题??\n- 答案一\n- 答案二\n\n一共有 ==甲== 和 ==乙==。",
    "B/b.md": "B::answer",
  };
  const host = {
    app: { vault: { getMarkdownFiles: () => files, cachedRead: async (file) => markdown[file.path] } },
    settings: {
      flashcardInlineTemplate: templates.inline,
      flashcardBidirectionalTemplate: templates.bidirectional,
      flashcardBlockTemplate: templates.block,
      flashcardClozeTemplate: templates.cloze,
      syntaxCardStates: {}, reviewHistory: {}, newPerDay: 20, maxReviewsPerSession: 200,
    },
    inVocabFolder: () => false,
    readLifecycle: () => ({ archived: false, retired: false }),
    normalizeFolder: (value) => value,
    inScope: (path, folders) => folders.some((folder) => path === folder || path.startsWith(`${folder}/`)),
    getTags: () => new Set(),
    readCard: () => ({}),
    readSyntaxCardState: () => ({}),
    freqVal: () => 1,
    saveSettings: async () => {},
  };
  Object.defineProperties(host, createReviewQueue({ todayStr: () => "2026-08-31" }));
  const queue = await host.buildQueue({ scope: "folder", folder: "A", content: "syntax" });
  assert.equal(queue.length, 2);
  const cloze = queue.find((item) => item.syntax.kind === "cloze");
  assert.equal(cloze.syntax.memberIds.length, 2);
  assert.equal(cloze.syntax.front, "一共有 […] 和 ==乙==。");
  assert.equal(cloze.syntax.combinedFront, "一共有 […] 和 […]。");
  const one = chooseClozeRevealMode(cloze, "one");
  assert.equal(one.current.syntax.memberIds.length, 1);
  assert.equal(one.remaining.length, 1);
  const all = chooseClozeRevealMode(cloze, "all");
  assert.equal(all.current.syntax.memberIds.length, 2);
  assert.equal(all.remaining.length, 0);
  assert.equal(all.current.syntax.front, "一共有 […] 和 […]。");
});

test("reviews notes or syntax cards directly linked by one selected file", async () => {
  const { createReviewQueue } = await loadTypeScript("src/review-queue.ts");
  const hub = { path: "00_hub/数学.md", extension: "md" };
  const linkedA = { path: "10_atom/群.md", extension: "md" };
  const linkedB = { path: "10_atom/环.md", extension: "md" };
  const outside = { path: "10_atom/域.md", extension: "md" };
  const pdf = { path: "30_resource/代数.pdf", extension: "pdf" };
  const files = [hub, linkedA, linkedB, outside];
  const byPath = new Map([...files, pdf].map((file) => [file.path, file]));
  const destinations = new Map([["群", linkedA], ["群#定义", linkedA], ["环别名", linkedB], ["代数.pdf", pdf]]);
  const markdown = {
    [hub.path]: "[[群]] [[群#定义]] [[环别名|环]] [[代数.pdf]] [[不存在]]",
    [linkedA.path]: "群的单位元::幺元",
    [linkedB.path]: "环是否要求乘法交换??\n不要求",
    [outside.path]: "域::field",
  };
  const host = {
    app: {
      vault: {
        getMarkdownFiles: () => files,
        getFileByPath: (path) => byPath.get(path) || null,
        cachedRead: async (file) => markdown[file.path] || "",
      },
      metadataCache: {
        getFileCache: (file) => file === hub ? { links: [...destinations.keys(), "不存在"].map((link) => ({ link })) } : null,
        getFirstLinkpathDest: (link) => destinations.get(link) || null,
      },
    },
    settings: {
      flashcardInlineTemplate: templates.inline,
      flashcardBidirectionalTemplate: templates.bidirectional,
      flashcardBlockTemplate: templates.block,
      flashcardClozeTemplate: templates.cloze,
      syntaxCardStates: {}, reviewHistory: {}, newPerDay: 20, maxReviewsPerSession: 200,
    },
    inVocabFolder: () => false,
    readLifecycle: () => ({ archived: false, retired: false }),
    normalizeFolder: (value) => value,
    inScope: () => true,
    getTags: () => new Set(),
    readCard: () => ({}),
    readSyntaxCardState: () => ({}),
    freqVal: () => 1,
    saveSettings: async () => {},
  };
  Object.defineProperties(host, createReviewQueue({ todayStr: () => "2026-09-09" }));
  const linkedNotes = await host.buildQueue({ scope: "links", linkSource: hub.path, content: "notes" });
  assert.deepEqual(new Set(linkedNotes.map((item) => item.file.path)), new Set([linkedA.path, linkedB.path]));
  assert.ok(linkedNotes.every((item) => item.type === "note"));

  const linkedSyntax = await host.buildQueue({ scope: "links", linkSource: hub.path, content: "syntax" });
  assert.deepEqual(new Set(linkedSyntax.map((item) => item.file.path)), new Set([linkedA.path, linkedB.path]));
  assert.ok(linkedSyntax.every((item) => item.type === "syntax"));

  host.settings.suspendedReviewItems = { [`note:${linkedA.path}`]: true };
  const unsuspended = await host.buildQueue({ scope: "links", linkSource: hub.path, content: "notes" });
  assert.deepEqual(unsuspended.map((item) => item.file.path), [linkedB.path]);
});

test("lists suspended notes and syntax cards for the home view", async () => {
  const { createReviewQueue } = await loadTypeScript("src/review-queue.ts");
  const { parseSyntaxCards } = await loadTypeScript("src/flashcard-syntax.ts");
  const note = { path: "notes/a.md", extension: "md" };
  const syntaxFile = { path: "notes/b.md", extension: "md" };
  const markdown = { [note.path]: "普通笔记", [syntaxFile.path]: "问题::答案" };
  const syntax = parseSyntaxCards(markdown[syntaxFile.path], syntaxFile.path, templates)[0];
  const byPath = new Map([note, syntaxFile].map((file) => [file.path, file]));
  const host = {
    app: {
      vault: {
        getMarkdownFiles: () => [note, syntaxFile],
        getFileByPath: (path) => byPath.get(path) || null,
        cachedRead: async (file) => markdown[file.path],
      },
    },
    settings: {
      flashcardInlineTemplate: templates.inline,
      flashcardBidirectionalTemplate: templates.bidirectional,
      flashcardBlockTemplate: templates.block,
      flashcardClozeTemplate: templates.cloze,
      suspendedReviewItems: { [`note:${note.path}`]: true, [`syntax:${syntax.id}`]: true, "note:missing.md": true },
    },
  };
  Object.defineProperties(host, createReviewQueue({ todayStr: () => "2026-09-20" }));
  const entries = await host.collectSuspendedReviewItems();
  assert.deepEqual(entries.map((entry) => [entry.type, entry.file.path]), [
    ["note", note.path],
    ["syntax", syntaxFile.path],
  ]);
  assert.equal(entries[1].line, 0);
});

test("limits dictionary review to the selected configured folder", async () => {
  const { createReviewQueue } = await loadTypeScript("src/review-queue.ts");
  const files = [
    { path: "10_atom/a.md", extension: "md", stat: { ctime: 1, mtime: 1 } },
    { path: "20_people/b.md", extension: "md", stat: { ctime: 1, mtime: 1 } },
  ];
  const host = {
    app: { vault: { getMarkdownFiles: () => files, cachedRead: async () => "" } },
    settings: { syntaxCardStates: {}, suspendedReviewItems: {}, reviewHistory: {}, newPerDay: 20, maxReviewsPerSession: 200 },
    inVocabFolder: () => true,
    readLifecycle: () => ({ archived: false, retired: false }),
    normalizeFolder: (value) => value,
    inScope: (path, folders) => folders.some((folder) => path === folder || path.startsWith(`${folder}/`)),
    getTags: () => new Set(),
    readCard: () => ({}),
    readSyntaxCardState: () => ({}),
    freqVal: () => 1,
    saveSettings: async () => {},
  };
  Object.defineProperties(host, createReviewQueue({ todayStr: () => "2026-09-20" }));
  const queue = await host.buildQueue({ scope: "vocab", folder: "20_people", content: "context" });
  assert.deepEqual(queue.map((item) => item.file.path), ["20_people/b.md"]);
  assert.ok(queue.every((item) => item.type === "note"));
});

test("does not rebuild a card already reviewed today unless it was graded again", async () => {
  const { createReviewQueue } = await loadTypeScript("src/review-queue.ts");
  const file = { path: "notes/a.md", extension: "md", stat: { ctime: 1, mtime: 1 } };
  let grade = 3;
  const host = {
    app: { vault: { getMarkdownFiles: () => [file], cachedRead: async () => "" } },
    settings: { syntaxCardStates: {}, suspendedReviewItems: {}, reviewHistory: {}, newPerDay: 20, maxReviewsPerSession: 200 },
    inVocabFolder: () => true,
    readLifecycle: () => ({ archived: false, retired: false }),
    normalizeFolder: (value) => value,
    inScope: () => true,
    getTags: () => new Set(),
    readCard: () => ({ s: 2, due: "2026-09-13", last: "2026-09-12", history: [{ date: "2026-09-13", grade }] }),
    readSyntaxCardState: () => ({}),
    freqVal: () => 1,
    saveSettings: async () => {},
  };
  Object.defineProperties(host, createReviewQueue({ todayStr: () => "2026-09-13" }));
  assert.equal((await host.buildQueue({ content: "notes" })).length, 0);
  grade = 1;
  assert.equal((await host.buildQueue({ content: "notes" })).length, 1);
});

test("counts note text and sorts eligible notes by field and direction", async () => {
  const { countNoteWords, createReviewQueue } = await loadTypeScript("src/review-queue.ts");
  assert.equal(countNoteWords("---\ntitle: ignored words\n---\nQL 分解 is useful"), 5);
  const files = [
    { path: "notes/long.md", extension: "md", stat: { ctime: 10, mtime: 20 } },
    { path: "notes/short.md", extension: "md", stat: { ctime: 30, mtime: 40 } },
  ];
  const markdown = {
    "notes/long.md": "这是更长的笔记 with several words",
    "notes/short.md": "短笔记",
  };
  const host = {
    app: { vault: { getMarkdownFiles: () => files, cachedRead: async (file) => markdown[file.path] } },
    settings: { syntaxCardStates: {}, reviewHistory: {}, newPerDay: 20, maxReviewsPerSession: 200 },
    inVocabFolder: () => true,
    readLifecycle: () => ({ archived: false, retired: false }),
    normalizeFolder: (value) => value,
    inScope: () => true,
    getTags: () => new Set(),
    readCard: () => ({}),
    readSyntaxCardState: () => ({}),
    freqVal: () => 1,
    saveSettings: async () => {},
  };
  Object.defineProperties(host, createReviewQueue({ todayStr: () => "2026-08-31" }));
  const longest = await host.buildQueue({ content: "notes", sortBy: "wordCount", sortDirection: "desc" });
  assert.deepEqual(longest.map((item) => item.file.path), ["notes/long.md", "notes/short.md"]);
  const shortest = await host.buildQueue({ content: "notes", sortBy: "wordCount", sortDirection: "asc" });
  assert.deepEqual(shortest.map((item) => item.file.path), ["notes/short.md", "notes/long.md"]);
  const latest = await host.buildQueue({ content: "notes", sortBy: "modified", sortDirection: "desc" });
  assert.deepEqual(latest.map((item) => item.file.path), ["notes/short.md", "notes/long.md"]);
});

test("applies, suspends, and undoes one combined action across member clozes", async () => {
  const { createReviewState } = await loadTypeScript("src/review-state.ts");
  const settings = { syntaxCardStates: {}, suspendedReviewItems: {}, reviewHistory: {}, reviewLog: {}, reviewEvents: [] };
  const host = {
    app: { fileManager: { processFrontMatter: async () => {} } },
    settings,
    saveSettings: async () => {},
  };
  Object.defineProperties(host, createReviewState({ todayStr: () => "2026-08-31", round2: (value) => Math.round(value * 100) / 100 }));
  const item = { type: "syntax", file: { path: "a.md", basename: "a" }, card: {}, syntax: { memberIds: ["a", "b"] } };
  const snapshot = host.snapshotReviewItem(item);
  const schedule = { s: 1.234, d: 4.567, due: "2026-09-01", reps: 1, lapses: 0 };
  await host.applyReviewItemSchedule(item, schedule);
  const eventId = await host.logReviewItem(item, schedule, 3, 0.8);
  assert.equal(settings.syntaxCardStates.a.s, 1.23);
  assert.equal(settings.syntaxCardStates.b.d, 4.57);
  assert.equal(settings.reviewLog["2026-08-31"], 1);
  assert.equal(settings.reviewEvents.length, 1);
  assert.deepEqual(settings.reviewEvents[0].memberKeys, ["syntax:a", "syntax:b"]);
  await host.suspendReviewItem(item);
  assert.equal(settings.suspendedReviewItems["syntax:a"], true);
  assert.equal(settings.suspendedReviewItems["syntax:b"], true);
  await host.restoreReviewItem(item, snapshot);
  await host.undoReviewItemLog(item, eventId);
  assert.equal(settings.syntaxCardStates.a, undefined);
  assert.equal(settings.reviewLog["2026-08-31"], undefined);
  assert.equal(settings.reviewEvents.length, 0);
});

test("restores a whole-note schedule in the learning store without touching Markdown attributes", async () => {
  const { createReviewState } = await loadTypeScript("src/review-state.ts");
  const host = {
    app: { fileManager: { processFrontMatter: async () => assert.fail("must not write Markdown") } },
    settings: { syntaxCardStates: {}, reviewHistory: {}, reviewLog: {} },
    saveSettings: async () => {},
  };
  Object.defineProperties(host, createReviewState({ todayStr: () => "2026-08-31", round2: (value) => value }));
  const item = { type: "note", file: { path: "a.md" }, card: {} };
  await host.restoreReviewItem(item, { note: { s: 0, d: 5, due: "2026-09-01", last: "2026-08-31", reps: 1, lapses: 0 } });
  assert.equal(host.settings.noteCardStates["a.md"].s, 0);
  assert.equal(host.settings.noteCardStates["a.md"].reps, 1);
  await host.applyReviewItemSchedule(item, { s: 3.6, d: 5, due: "2026-09-01", reps: 2, lapses: 0 });
  assert.equal(host.settings.noteCardStates["a.md"].s, 3.6);
  await host.restoreReviewItem(item, { note: null });
  assert.equal(Object.keys(host.settings.noteCardStates["a.md"]).length, 0);
});

test("rejects an invalid schedule before writing frontmatter or history", async () => {
  const { createReviewState } = await loadTypeScript("src/review-state.ts");
  let writes = 0;
  const settings = { syntaxCardStates: {}, suspendedReviewItems: {}, reviewHistory: {}, reviewLog: {} };
  const host = {
    app: { fileManager: { processFrontMatter: async () => { writes++; } } },
    settings,
    saveSettings: async () => {},
  };
  Object.defineProperties(host, createReviewState({ todayStr: () => "2026-09-15", round2: (value) => Math.round(value * 100) / 100 }));
  const item = { type: "note", file: { path: "a.md" }, card: {} };
  const invalid = { s: Number.NaN, d: 5, due: "NaN-NaN-NaN", reps: 1, lapses: 0 };
  await assert.rejects(host.applyReviewItemSchedule(item, invalid), /Invalid review schedule/);
  await assert.rejects(host.logReviewItem(item, invalid, 3, 0), /Invalid review schedule/);
  assert.equal(writes, 0);
  assert.deepEqual(settings.reviewHistory, {});
});
