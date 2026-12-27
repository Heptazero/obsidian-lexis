import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { build } from "esbuild";

async function loadTs(entry, external = []) {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", platform: "node", external });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}

test("OccurrenceInvertedIndex filters ASCII, CJK bigrams, single Han chars, and updates incrementally", async () => {
  const { OccurrenceInvertedIndex } = await loadTs("src/occurrence-index.ts");
  const idx = new OccurrenceInvertedIndex();
  idx.upsert("a.md", "a.md", "We study quantum field theory and QL 分解 in detail.", "1:50");
  idx.upsert("b.md", "b.md", "QL分解用于数值线性代数中的矩阵特征值。", "1:30");
  idx.upsert("c.md", "c.md", "量子场论与群表示。", "1:20");

  assert.deepEqual(idx.candidates("quantum field").sort(), ["a.md"]);
  assert.deepEqual(idx.candidates("QL 分解").sort(), ["a.md", "b.md"]);
  assert.deepEqual(idx.candidates("特征值").sort(), ["b.md"]);
  assert.deepEqual(idx.candidates("场").sort(), ["c.md"]);
  assert.deepEqual(idx.candidates("nonexistent"), []);

  // Incremental edit of b.md removes old tokens without touching a.md or c.md.
  idx.upsert("b.md", "b.md", "Updated content without matrix math.", "2:36");
  assert.deepEqual(idx.candidates("QL 分解"), ["a.md"]);
  assert.deepEqual(idx.candidates("特征值"), []);
  idx.remove("a.md");
  assert.deepEqual(idx.candidates("quantum"), []);
});

test("BridgeCardCache deduplicates concurrent renders, caches images, and invalidates by path", async () => {
  const { BridgeCardCache } = await loadTs("src/bridge-card-cache.ts");
  const cache = new BridgeCardCache(4, 1024 * 1024);
  let computes = 0;
  let release;
  const gate = new Promise((r) => { release = r; });

  const p1 = cache.getOrCompute("k1", "words/a.md", async () => { computes++; await gate; return { html: "<p>A</p>" }; });
  const p2 = cache.getOrCompute("k1", "words/a.md", async () => { computes++; return { html: "<p>B</p>" }; });
  release();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(computes, 1);
  assert.deepEqual(r1, r2);

  // Cached hit avoids recomputation until invalidated.
  await cache.getOrCompute("k1", "words/a.md", async () => { computes++; return { html: "<p>C</p>" }; });
  assert.equal(computes, 1);
  cache.invalidate("words/a.md");
  await cache.getOrCompute("k1", "words/a.md", async () => { computes++; return { html: "<p>D</p>" }; });
  assert.equal(computes, 2);

  let imgLoads = 0;
  const u1 = await cache.getOrLoadImage("img.png|1:10", async () => { imgLoads++; return "data:image/png;base64,AA=="; });
  const u2 = await cache.getOrLoadImage("img.png|1:10", async () => { imgLoads++; return "data:image/png;base64,BB=="; });
  assert.equal(imgLoads, 1);
  assert.equal(u1, u2);
});

test("pdfHighlightAt uses spatial binary search with one layer layout read", async () => {
  const { setPdfTargets, pdfHighlightAt } = await loadTs("src/pdf-highlight-targets.ts");
  let layerReads = 0;
  let anchorReads = 0;
  const hlLayer = {
    isConnected: true,
    offsetWidth: 500,
    offsetHeight: 800,
    classList: { contains: () => false },
    closest: () => null,
    getBoundingClientRect() { layerReads++; return { left: 100, top: 50, right: 1100, bottom: 1650, width: 1000, height: 1600 }; }, // 2x CSS scale
  };
  const layer = { closest: (sel) => sel === ".textLayer" ? layer : null };
  const makeAnchor = (id) => ({
    id, isConnected: true, closest: () => null,
    getBoundingClientRect() { anchorReads++; return { left: 0, top: 0, right: 0, bottom: 0 }; },
  });
  const items = Array.from({ length: 100 }, (_, i) => ({
    anchor: makeAnchor(i),
    source: {},
    left: 20, top: i * 8, right: 120, bottom: i * 8 + 6,
  }));
  setPdfTargets(layer, items, hlLayer);

  // Target anchor #50: local (20..120, 400..406) -> viewport at 2x scale (140..340, 850..862)
  const hit = pdfHighlightAt({ target: { nodeType: 1, closest: (sel) => sel === ".textLayer" ? layer : null }, clientX: 200, clientY: 856 });
  assert.equal(hit.id, 50);
  assert.equal(layerReads, 1, "must measure page overlay exactly once");
  assert.equal(anchorReads, 0, "must never call per-anchor getBoundingClientRect");
});

test("browser background priority queue lets interactive hovers jump ahead of preloads", async () => {
  const source = await readFile("pkg/browser-extension/background.js", "utf8");
  let listener;
  const order = [];
  const gates = new Map();
  const context = {
    LexisWebConfig: { defaultConnection: { host: "127.0.0.1", port: 12345 }, normalizePort: Number },
    chrome: {
      storage: { local: { get: async () => ({ cfg: { token: "test" } }) } },
      runtime: { onMessage: { addListener: (cb) => { listener = cb; } } },
    },
    fetch: async (url) => {
      const parsed = new URL(url);
      const key = parsed.searchParams.get("key");
      const preload = parsed.searchParams.get("preload") === "1";
      order.push({ key, preload });
      await new Promise((resolve) => {
        if (gates.has(key)) gates.get(key).push(resolve);
        else resolve();
      });
      return { json: async () => ({ ok: true, key, preload }) };
    },
    AbortController, URL, setTimeout, clearTimeout,
  };
  context.globalThis = context;
  vm.runInNewContext(source, context);
  const send = (msg) => new Promise((resolve) => listener(msg, null, resolve));

  // Block first low-priority preload so second sits queued, then send an interactive hover.
  gates.set("p1", []);
  const p1 = send({ type: "detail", key: "p1", priority: "low" });
  const p2 = send({ type: "detail", key: "p2", priority: "low" });
  await new Promise((r) => setTimeout(r, 10));
  const hover = await send({ type: "detail", key: "hover-now" });
  assert.equal(hover.key, "hover-now");
  assert.equal(hover.preload, false);
  assert.deepEqual(order.map((o) => o.key), ["p1", "hover-now"]);
  for (const r of gates.get("p1")) r();
  await Promise.all([p1, p2]);
  assert.deepEqual(order, [
    { key: "p1", preload: true },
    { key: "hover-now", preload: false },
    { key: "p2", preload: true },
  ]);
});
