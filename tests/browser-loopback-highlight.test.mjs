import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const scanSource = await readFile("pkg/browser-extension/content-scan.js", "utf8");

function fixture(href, native = true) {
  const parent = { isConnected: true, child: null };
  const text = { nodeType: 3, nodeValue: "An issue and a fork.", isConnected: true, parentElement: parent };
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
    regex: /issue|fork/gi,
    resolveMatchKey: (word) => word.toLowerCase(),
    keySet: new Set(["issue", "fork"]),
    inlineStyleFor: (key) => key === "fork" ? "text-decoration-line:none;background:none" : "text-decoration-line:underline",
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

test("loopback highlighting keeps the exact text node that the page renderer owns", () => {
  for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
    const f = fixture(`http://${host}:5173/`);
    f.scan();
    f.scan();
    const ranges = [...f.registry.get("lexis-loopback-term")];
    assert.equal(f.parent.child, f.text);
    assert.equal(f.replacements(), 0);
    assert.equal(ranges.length, 1, "hidden entries and duplicate scans must not add ranges");
    assert.equal(ranges[0].startContainer, f.text);
    assert.equal(f.text.nodeValue.slice(ranges[0].startOffset, ranges[0].endOffset), "issue");
  }
});

test("Bilibili uses the same non-mutating mode without matching unrelated domains", () => {
  for (const href of ["https://www.bilibili.com/video/1", "https://bilibili.com/video/1"]) {
    const f = fixture(href);
    f.scan();
    assert.equal(f.parent.child, f.text);
    assert.equal(f.registry.get("lexis-loopback-term").size, 1);
  }
  const unrelated = fixture("https://notbilibili.com/");
  unrelated.scan();
  assert.equal(unrelated.replacements(), 1);
});

test("Gemini keeps renderer-owned text with or without native highlights", () => {
  for (const native of [true, false]) {
    const f = fixture("https://gemini.google.com/app", native);
    f.scan();
    assert.equal(f.parent.child, f.text);
    assert.equal(f.replacements(), 0);
    assert.equal(f.registry.get("lexis-loopback-term")?.size ?? 0, native ? 1 : 0);
  }
  for (const href of ["https://www.google.com/search", "https://gemini.google.com.example.test/"]) {
    const f = fixture(href);
    f.scan();
    assert.equal(f.replacements(), 1);
  }
});

test("loopback updates discard obsolete ranges after changing, hiding, or removing a node", () => {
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

test("loopback never falls back to DOM replacement; clearing only removes Lexis ranges", () => {
  const unsupported = fixture("http://localhost:3000/", false);
  unsupported.scan();
  assert.equal(unsupported.parent.child, unsupported.text);
  assert.equal(unsupported.replacements(), 0);
  const f = fixture("http://localhost:3000/");
  f.registry.set("page-owned-highlight", new Set());
  f.scan();
  f.context.unwrapAll();
  assert.deepEqual([...f.registry.keys()], ["page-owned-highlight"]);
  const remote = fixture("https://localhost.example.test/");
  remote.scan();
  assert.equal(remote.replacements(), 1);
});
