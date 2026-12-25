import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { build } from "esbuild";

const liveBundle = await build({
  entryPoints: ["src/live-highlight-extension.ts"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const { computeExcludedBlockMask, inlineExcludedSpans } = await import(
  `data:text/javascript;base64,${Buffer.from(liveBundle.outputFiles[0].text).toString("base64")}`
);

function fakeDoc(content) {
  const lines = content.split("\n");
  return {
    lines: lines.length,
    line(n) { return { number: n, text: lines[n - 1] }; },
  };
}

test("excludes YAML frontmatter, fenced code blocks, and display math blocks", () => {
  const doc = fakeDoc([
    "---",
    "title: Alpha",
    "tags: [beta]",
    "---",
    "Normal prose with Alpha.",
    "```ts",
    "const Alpha = 1;",
    "```",
    "Between blocks Alpha.",
    "$$",
    "\\alpha + \\beta",
    "$$",
    "After math Alpha.",
  ].join("\n"));
  const mask = computeExcludedBlockMask(doc);
  assert.deepEqual(
    Array.from({ length: doc.lines }, (_, i) => mask.excludedLines[i + 1]),
    [1, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0],
  );
});

test("excludes inline code, inline math, links, wikilinks, URLs, HTML tags, and hashtags", () => {
  const line = "Alpha `code Alpha` $Alpha+1$ [Alpha](https://example.com/Alpha) [[Alpha]] https://a.com/Alpha <span>Alpha</span> #Alpha tail";
  const spans = inlineExcludedSpans(line);
  const covered = (idx) => spans.some((s) => idx >= s.from && idx < s.to);

  assert.equal(covered(0), false, "plain leading word is highlighted");
  assert.equal(covered(line.indexOf("code Alpha")), true, "inline code excluded");
  assert.equal(covered(line.indexOf("Alpha+1")), true, "inline math excluded");
  assert.equal(covered(line.indexOf("[Alpha]")), true, "markdown link excluded");
  assert.equal(covered(line.indexOf("[[Alpha]]")), true, "wikilink excluded");
  assert.equal(covered(line.indexOf("https://a.com/Alpha")), true, "bare URL excluded");
  assert.equal(covered(line.indexOf("<span>")), true, "HTML tag excluded");
  assert.equal(covered(line.indexOf("#Alpha") + 1), true, "hashtag excluded");
  assert.equal(covered(line.lastIndexOf("tail")), false, "plain trailing word is highlighted");
});
