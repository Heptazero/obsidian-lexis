import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const scanSource = await readFile("pkg/browser-extension/content-scan.js", "utf8");

function fixture(href, native = true, styles = {}) {
  const parent = { isConnected: true, child: null };
  const text = { nodeType: 3, nodeValue: "An issue and a fork and alpha.", isConnected: true, parentElement: parent };
  parent.child = text;
  const registry = new Map();
  let observer;
  let replacements = 0;
  const context = {
    location: new URL(href),
    CSS: native ? { highlights: registry } : undefined,
    Highlight: Set,
    StaticRange: class { constructor(range) { Object.assign(this, range); } },
    LexisWebDom: {
      createScope(options) {
        observer = options;
        return { discover: () => [], queryAll: () => [], roots: () => [] };
      },
      ignored: (node) => node.ignored === true,
      selection: () => null,
      parentAcross: () => null,
    },
    cfg: { highlight: true },
    regex: /issue|fork|alpha/gi,
    resolveMatchKey: (word) => word.toLowerCase(),
    keySet: new Set(["issue", "fork", "alpha"]),
    inlineStyleFor: (key) => styles[key] || (key === "fork" ? "text-decoration-line:none;background:none" : "text-decoration-line:underline;text-decoration-style:wavy;text-decoration-color:#7c5cff"),
    NodeFilter: { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 },
    document: {
      addEventListener() {},
      createTreeWalker(root, _show, filter) {
        let found = false;
        return { nextNode() {
          if (found || !root.child?.isConnected) return null;
          found = true;
          return filter.acceptNode(root.child) === 1 ? root.child : null;
        } };
      },
    },
    window: { addEventListener() {} },
    popHost: null,
    currentSpan: null,
    selectionIntersectsNode: () => false,
    selectionDeferredRoots: new Set(),
    pendingRoots: new Set(),
    scanTimer: null,
    setTimeout: () => 1,
    clearTimeout() {},
    wrap() { replacements++; parent.child = { nodeType: 1 }; },
    HL: "lexis-web-hl",
  };
  vm.runInNewContext(scanSource, context);
  return {
    parent, text, registry, observer, context,
    scan: () => context.scan(parent),
    flush: () => context.flushScan(),
    replacements: () => replacements,
  };
}

test("modern web pages use non-mutating CSS highlights and keep renderer-owned text nodes", () => {
  for (const href of ["http://127.0.0.1:5173/", "http://localhost:5173/", "http://[::1]:5173/", "https://example.com/article", "https://www.bilibili.com/video/1"]) {
    const f = fixture(href, true);
    f.scan();
    f.scan();
    const ranges = [...f.registry.get("lexis-loopback-term")];
    assert.equal(f.parent.child, f.text);
    assert.equal(f.replacements(), 0);
    assert.equal(ranges.length, 2, "hidden entries and duplicate scans must not add ranges");
    assert.equal(ranges[0].startContainer, f.text);
    assert.equal(f.text.nodeValue.slice(ranges[0].startOffset, ranges[0].endOffset), "issue");
  }
});

test("distinct highlight styles cluster into separate CSS highlight buckets", () => {
  const f = fixture("https://docs.example.com/", true, {
    issue: "text-decoration-line:underline;text-decoration-style:wavy;text-decoration-color:#ff0000",
    alpha: "background-color:rgba(0,200,100,0.3);border-radius:3px;text-decoration-line:none",
  });
  f.scan();
  assert.equal(f.replacements(), 0);
  assert.equal(f.registry.size, 2);
  assert.equal(f.registry.get("lexis-loopback-term").size, 1);
  assert.equal(f.registry.get("lexis-term-1").size, 1);
});

test("strict hosts never fall back to DOM replacement, while legacy browsers on normal sites do", () => {
  for (const href of ["http://localhost:3000/", "https://gemini.google.com/app", "https://www.bilibili.com/video/1"]) {
    const f = fixture(href, false);
    f.scan();
    assert.equal(f.parent.child, f.text);
    assert.equal(f.replacements(), 0);
  }
  for (const href of ["https://notbilibili.com/", "https://www.google.com/search", "https://localhost.example.test/"]) {
    const legacy = fixture(href, false);
    legacy.scan();
    assert.equal(legacy.replacements(), 1);
  }
});

test("native updates discard obsolete ranges after changing, hiding, or removing a node", () => {
  const f = fixture("http://127.0.0.1:5173/");
  f.scan();
  f.text.nodeValue = "Another issue";
  f.observer.onMutations([{ type: "characterData", target: f.text }]);
  f.flush();
  const ranges = f.registry.get("lexis-loopback-term");
  assert.equal(ranges.size, 1);
  assert.equal([...ranges][0].startOffset, 8);
  f.text.ignored = true;
  f.observer.onMutations([{ type: "attributes", target: f.text }]);
  f.flush();
  assert.equal(ranges.size, 0);
  f.text.ignored = false;
  f.scan();
  f.text.isConnected = false;
  f.observer.onMutations([{ type: "childList", addedNodes: [] }]);
  f.flush();
  assert.equal(ranges.size, 0);
});

test("clearing removes only Lexis highlight buckets and preserves page-owned highlights", () => {
  const f = fixture("https://example.com/page", true, {
    issue: "text-decoration-line:underline;text-decoration-style:wavy;text-decoration-color:#ff0000",
    alpha: "background-color:rgba(0,200,100,0.3);text-decoration-line:none",
  });
  f.registry.set("page-owned-highlight", new Set());
  f.scan();
  assert.equal(f.registry.size, 3);
  f.context.unwrapAll();
  assert.deepEqual([...f.registry.keys()], ["page-owned-highlight"]);
});
