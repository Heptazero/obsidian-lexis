import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { build } from "esbuild";

async function load(path) {
  const result = await build({ entryPoints: [`src/${path}.ts`], bundle: true, write: false, format: "cjs", platform: "node", external: ["obsidian"] });
  const env = { module: { exports: {} }, require: () => ({ ItemView: class {}, Modal: class {}, Notice: class {}, Component: class { load() {} unload() {} } }) };
  vm.runInNewContext(result.outputFiles[0].text, env);
  return env.module.exports;
}
const [peek, siblings, rewrite, focus, batch, review] = await Promise.all(
  ["review-peek", "review-siblings", "review-rewrite", "review-focus", "review-batch", "review-view"].map(load));
const today = "2026-11-29";
const file = { path: "Test.md" };
const due = { s: 5, due: today };
const note = (path, card = due) => ({ type: "note", file: { path }, card });
const syntax = (id, line, kind = "bidirectional", card = due) => ({ type: "syntax", file, card,
  syntax: { id, line, kind, memberIds: [id] } });

test("peek defaults to the original note from the top, even when the card lives at the end", async () => {
  const elements = [];
  function element() {
    const node = { isConnected: true, hidden: false, open: false, listeners: {}, attrs: {},
      addEventListener(type, fn) { this.listeners[type] = fn; },
      setAttribute(key, value) { this.attrs[key] = value; },
      setText(value) { this.text = value; }, replaceChildren() {}, createSpan() {},
      createEl(tag, opts) { const child = element(); elements.push({ tag, opts, child }); return child; },
      createDiv() { return element(); },
    };
    return node;
  }
  const markdown = "---\ncustom: yes\n---\n# 主机制\n正文。\n\n## 闪卡\n问题 :: 答案";
  const rendered = [];
  let assisted = 0;
  const dispose = peek.renderReviewPeek(element(), syntax("a", 7), { vault: { cachedRead: async () => markdown } },
    key => key, async (_app, content) => { rendered.push(content); }, () => { assisted++; return true; }, () => {}, () => {});
  const details = elements.find(item => item.tag === "details").child;
  details.open = true;
  details.listeners.toggle();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(assisted, 1);
  assert.ok(rendered[0].startsWith("# 主机制"));
  assert.ok(rendered[0].endsWith("问题 :: 答案"));
  elements.find(item => item.opts.text === "review.peekNearby").child.onclick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(rendered[1], "问题 :: 答案");
  dispose();
});

test("a fresh or already answered source-assisted attempt never writes FSRS or practice grades", async () => {
  const View = review.createReviewView({ reviewViewType: "review", todayStr: () => today, renderLexisMarkdown() {} });
  let snapshot;
  const host = { t: key => key, scheduleCard() { assert.fail("must not schedule assisted recalls"); }, saveReviewSession(_leaf, state) { snapshot = state; } };
  const item = note("A.md"), view = new View({}, host);
  view.currentItem = item; view.queue = [item]; view.assisted = true; view.revealed = true; view.render = () => {};
  view.options = { mode: "cram", rounds: 2 };
  view.batch = new batch.ReviewBatch(view.queue, view.options);
  await view.grade(4);
  assert.equal(view.pos, 0);
  view.saveSession();
  assert.equal(snapshot.assisted, true);
  view.skip();
  assert.equal(view.pos, 1);
  assert.equal(view.queue.length, 1);
  assert.equal(view.batch.nextRound().length, 0);
  assert.equal(Object.keys(view.batch.counts).length, 0);
});

test("alternates due siblings without moving different questions from the same file or omitting cards", () => {
  const a = syntax("a", 1), reverse = syntax("reverse", 1), different = syntax("different", 2), fresh = syntax("fresh", 3, "inline", {});
  const normal = [a, reverse, fresh, different];
  assert.deepEqual(Array.from(siblings.spaceReviewSiblings(normal)), [a, different, reverse, fresh]);
  assert.deepEqual(Array.from(siblings.spaceReviewSiblings([a, reverse, fresh])), [a, reverse, fresh], "do not promote new cards to break a due tie");
  assert.deepEqual(normal, [a, reverse, fresh, different]);
  const cloze = syntax("cloze", 4, "cloze"), c1 = syntax("c1", 4, "cloze"), c2 = syntax("c2", 4, "cloze"), c3 = syntax("c3", 4, "cloze");
  const queue = [cloze, a, different];
  siblings.spreadSplitSiblings(queue, 0, c1, [c2, c3]);
  assert.deepEqual(queue, [c1, a, c2, different, c3]);
});

test("rewrite suggestion ignores repeated retries on one day and stops after another day's success", () => {
  const attempts = (dates, grade) => dates.map(date => ({ date, grade }));
  const fails = attempts(["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"], 1);
  assert.equal(rewrite.needsReviewRewrite(attempts(Array(6).fill(today), 1)), false);
  assert.equal(rewrite.needsReviewRewrite(fails), true);
  assert.equal(rewrite.needsReviewRewrite([...fails, { date: "2026-11-28", grade: 3 }]), true, "same-day retry does not replace the first failure");
  assert.equal(rewrite.needsReviewRewrite([...fails, { date: today, grade: 3 }]), false);
});

test("project focus promotes only eligible due cards from the chosen plan and expires after the selected date", () => {
  const baseline = note("A.md"), practice = syntax("useful", 0), sameNote = note(file.path), future = syntax("future", 2, "inline", { s: 5, due: "2026-12-01" }), fresh = syntax("fresh", 3, "inline", {});
  const queue = [baseline, fresh, sameNote, practice, future];
  const plans = [{ id: "p", content: "syntax", focusUntil: today }, { id: "expired", content: "both", focusUntil: "2026-11-28" }];
  const before = JSON.stringify(queue);
  const paths = plan => { assert.equal(plan.id, "p"); return [file.path]; };
  assert.deepEqual(Array.from(focus.prioritizeFocus(queue, plans, today, paths)), [practice, fresh, baseline, sameNote, future]);
  assert.equal(focus.prioritizeFocus(queue, plans, "2026-11-30", paths), queue);
  assert.equal(focus.activeReviewFocus({ focusUntil: "2026-11-31" }, today), false);
  assert.equal(JSON.stringify(queue), before);
});
