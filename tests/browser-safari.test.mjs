import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { safariManifest } from "../pkg/browser-extension/scripts/safari-manifest.mjs";

const root = "pkg/browser-extension";
const source = JSON.parse(await readFile(`${root}/manifest.json`, "utf8"));
const safari = safariManifest(source);

test("Safari inherits shared features and version without changing Chrome", () => {
  assert.equal(safari.version, source.version);
  assert.equal(safari.manifest_version, 3);
  assert.deepEqual(safari.action, source.action);
  assert.deepEqual(safari.permissions, ["storage"]);
  assert.deepEqual(safari.background, { scripts: ["config.js", "background.js"], persistent: false });
  assert.deepEqual(source.background, { service_worker: "background.js" });
  assert.deepEqual(safari.browser_specific_settings, { safari: { strict_min_version: "26.0" } });
  for (const [index, script] of safari.content_scripts.entries()) {
    assert.deepEqual(script.js, source.content_scripts[index].js);
    assert.deepEqual(script.css, source.content_scripts[index].css);
    assert.deepEqual(script.matches, index < 2 ? ["http://*/*", "https://*/*"] : source.content_scripts[index].matches);
    assert.deepEqual(script.exclude_matches, source.content_scripts[index].exclude_matches);
    assert.equal(script.all_frames, index >= 2);
  }
  assert.equal(safari.content_scripts[1].world, "MAIN");
  for (const origin of ["http://127.0.0.1/*", "http://localhost/*", "http://*/*", "https://*/*"]) {
    assert.ok(safari.host_permissions.includes(origin), `missing access: ${origin}`);
  }
});

test("Safari manifest references packaged files and avoids Chromium-only background loading", async () => {
  const popup = await readFile(`${root}/${safari.action.default_popup}`, "utf8");
  const files = new Set([
    ...safari.background.scripts,
    ...safari.content_scripts.flatMap(script => [...script.js, ...script.css || []]),
    ...safari.web_accessible_resources.flatMap(resource => resource.resources),
    ...Object.values(safari.icons),
    ...[...popup.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]),
  ]);
  for (const file of files) await readFile(`${root}/${file}`);
  assert.equal("service_worker" in safari.background, false);
  assert.equal(safari.background.persistent, false);
});

test("Safari event pages connect, sync, queue offline additions, and resume after unloading", async () => {
  const local = { cfg: { host: "127.0.0.1", port: 12345, token: "fixture-token" } };
  let online = true;
  const added = [];
  const fetch = async (address, options) => {
    if (!online) throw new Error("offline");
    const url = new URL(address);
    assert.equal(url.origin, "http://127.0.0.1:12345");
    if (url.pathname !== "/ping") assert.equal(options.headers["X-Lexis-Token"], "fixture-token");
    if (url.pathname === "/add") added.push(JSON.parse(options.body));
    return { json: async () => ({
      ok: true, version: "fixture", key: url.searchParams.get("key"),
      words: [{ key: "term", word: "Term", file: "Words/Term.md" }],
    }) };
  };
  async function openEventPage() {
    let listener;
    const context = vm.createContext({
      chrome: {
        storage: { local: {
          get: async key => ({ [key]: local[key] }),
          set: async values => Object.assign(local, values),
        } },
        runtime: { onMessage: { addListener: handler => { listener = handler; } } },
      },
      fetch, URL, AbortController, setTimeout, clearTimeout,
    });
    for (const name of safari.background.scripts) {
      vm.runInContext(await readFile(`${root}/${name}`, "utf8"), context, { filename: name });
    }
    return message => new Promise(resolve => {
      assert.equal(listener(message, {}, resolve), true, "keep the async reply channel open");
    });
  }
  const first = await openEventPage();
  assert.equal((await first({ type: "ping" })).ok, true);
  assert.equal((await first({ type: "sync" })).meta.count, 1);
  assert.equal(local.words[0].f, "Words");
  online = false;
  assert.equal((await first({ type: "add", payload: { word: "New term" } })).queued, true);
  assert.equal(local.pendingAdds.length, 1);
  online = true;
  const reloaded = await openEventPage();
  assert.equal((await reloaded({ type: "sync" })).meta.pending, 0);
  assert.equal(added[0].word, "New term");
  assert.equal((await reloaded({ type: "detail", key: "term" })).key, "term");
  assert.equal(local.cfg.token, "fixture-token");
});
