import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

async function factory() {
  const context = {};
  vm.runInNewContext(await readFile("pkg/browser-extension/content-cache.js", "utf8"), context);
  return context.LexisWebCache.create;
}

test("detail cache evicts least recently used cards and bounds estimated payload bytes", async () => {
  const cache = (await factory())({ maxEntries: 2, maxBytes: 300 });
  cache.set("a", { html: "x".repeat(25) }).set("b", { html: "y".repeat(25) });
  assert.equal(cache.get("a").html.length, 25);
  cache.set("c", { html: "z".repeat(25) });
  assert.equal(cache.has("b"), false);
  assert.equal(cache.has("a"), true);
  assert.equal(cache.size, 2);
  assert.ok(cache.retainedBytes <= 300);
  cache.set("d", { html: "f".repeat(100) });
  assert.equal(cache.size, 1);
  assert.ok(cache.retainedBytes <= 300);
});

test("oversized formulas can be displayed but are not cached or allowed to evict useful cards", async () => {
  const cache = (await factory())({ maxBytes: 200 });
  cache.set("a", { html: "small" });
  const large = { html: "formula", mathCss: "x".repeat(200) };
  cache.set("large", large);
  assert.equal(cache.get("large"), undefined);
  assert.equal(large.html, "formula");
  assert.equal(cache.has("a"), true);
});

test("cache expiration is based on response age, not repeated reads", async () => {
  let time = 0;
  const cache = (await factory())({ ttl: 100, now: () => time });
  cache.set("a", { html: "a" });
  time = 99;
  assert.equal(cache.has("a"), true);
  time = 100;
  assert.equal(cache.has("a"), false);
  assert.equal(cache.retainedBytes, 0);
  cache.set("a", { html: "old" });
  time = 150;
  cache.set("a", { html: "new" });
  time = 200;
  assert.equal(cache.get("a").html, "new");
});

test("replacing, deleting and clearing entries releases their budget", async () => {
  const cache = (await factory())();
  cache.set("a", { html: "x".repeat(100) });
  const before = cache.retainedBytes;
  cache.set("a", { html: "x" });
  assert.ok(cache.retainedBytes < before);
  assert.equal(cache.delete("a"), true);
  assert.equal(cache.delete("a"), false);
  assert.equal(cache.retainedBytes, 0);
  for (let i = 0; i < 500; i++) cache.set(String(i), { html: "x".repeat(1000) });
  assert.equal(cache.size, 32);
  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(cache.retainedBytes, 0);
});
