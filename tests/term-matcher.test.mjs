import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { build } from "esbuild";

const result = await build({
  entryPoints: ["src/term-matcher.ts"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const { createTermMatcher } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);

test("Aho-Corasick enforces ASCII word boundaries while matching CJK and mixed-script spacing", () => {
  const matcher = createTermMatcher(["lexis glossary", "lexis", "ql 分解", "格点群", "c++", "场"]);
  const text = "PreLexis Lexis glossary, Lexis! QL分解 and QL  分解, 讨论格点群与场, C++17.";
  const hits = matcher.findMatches(text).map((m) => ({ key: m.key, slice: text.slice(m.start, m.end) }));
  assert.deepEqual(hits, [
    { key: "lexis glossary", slice: "Lexis glossary" },
    { key: "lexis", slice: "Lexis" },
    { key: "ql 分解", slice: "QL分解" },
    { key: "ql 分解", slice: "QL  分解" },
    { key: "格点群", slice: "格点群" },
    { key: "场", slice: "场" },
    { key: "c++", slice: "C++" },
  ]);
});

test("findMatches selects leftmost-longest while findAllMatches exposes overlapping candidates", () => {
  const matcher = createTermMatcher(["abcdef", "abc", "defg", "xa"]);
  assert.deepEqual(
    matcher.findMatches("xabc defg").map((m) => m.key),
    ["defg"],
    "ASCII boundary rejects abc inside xabc and xa inside xabc",
  );
  const cjk = createTermMatcher(["量子力学", "量子", "力学基础"]);
  assert.deepEqual(cjk.findMatches("量子力学基础").map((m) => m.key), ["量子力学"]);
  assert.deepEqual(
    cjk.findAllMatches("量子力学基础").map((m) => m.key).sort(),
    ["力学基础", "量子", "量子力学"],
  );
});

test("scales cleanly to 10,000 terms with linear document scan time", () => {
  const keys = Array.from({ length: 10000 }, (_, i) => i % 2 === 0 ? `term_${i}_alpha` : `术语${i}测试`);
  keys.unshift("quantum field", "特征值分解");
  const t0 = performance.now();
  const matcher = createTermMatcher(keys);
  const buildMs = performance.now() - t0;

  const doc = "This note studies quantum field theory and 特征值分解 with term_9998_alpha and 术语9999测试. ".repeat(120);
  const t1 = performance.now();
  const matches = matcher.findMatches(doc);
  const scanMs = performance.now() - t1;

  assert.equal(matcher.size, 10002);
  assert.equal(matches.length, 4 * 120);
  assert.ok(buildMs < 2000, `build took ${buildMs}ms`);
  assert.ok(scanMs < 200, `scan took ${scanMs}ms`);
});
