import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

const extensionRoot = "pkg/browser-extension";

test("toolbar and extension icons use the shared vector or its current RGBA renders", async () => {
  const logo = await readFile("pkg/zotero-extension/icons/lexis.svg");
  const stamp = "lexis-svg:" + createHash("sha256").update(logo).digest("hex");
  const firefox = JSON.parse(await readFile(`${extensionRoot}/manifest.firefox.json`, "utf8"));
  for (const icons of [firefox.icons, firefox.action.default_icon]) {
    assert.deepEqual([...new Set(Object.values(icons))], ["icons/lexis.svg"]);
  }
  const chrome = JSON.parse(await readFile(`${extensionRoot}/manifest.json`, "utf8"));
  for (const [size, path] of Object.entries(chrome.action.default_icon)) assert.equal(path, chrome.icons[size]);
  for (const [size, path] of Object.entries(chrome.icons)) {
    const png = await readFile(`${extensionRoot}/${path}`);
    assert.equal(png.readUInt32BE(16), Number(size));
    assert.equal(png.readUInt32BE(20), Number(size));
    assert.equal(png[25], 6, "expected RGBA: " + path);
    assert.ok(png.includes(stamp), "regenerate " + path + " with build-icons.mjs");
  }
});

test("keeps Chrome and Firefox packages on one version", async () => {
  const chromeManifest = JSON.parse(await readFile(`${extensionRoot}/manifest.json`, "utf8"));
  const firefoxManifest = JSON.parse(await readFile(`${extensionRoot}/manifest.firefox.json`, "utf8"));
  assert.equal(firefoxManifest.version, chromeManifest.version);
  assert.deepEqual(firefoxManifest.optional_host_permissions, ["http://127.0.0.1/*", "http://localhost/*"]);
  assert.equal("host_permissions" in firefoxManifest, false);
  assert.deepEqual(firefoxManifest.background.scripts, ["config.js", "background.js"]);
  assert.deepEqual(chromeManifest.content_scripts[0].js, ["config.js", "i18n.js", "alias-search.js", "curve-controls.js", "pill-position.js", "term-matcher.js", "content-cache.js", "content-dom.js", "content-source.js", "content-math.js", "content-core.js", "content-scan.js", "content-popover.js", "content.js"]);
  assert.deepEqual(firefoxManifest.content_scripts[0].js, chromeManifest.content_scripts[0].js);
  assert.deepEqual(chromeManifest.content_scripts[1], firefoxManifest.content_scripts[1]);
  assert.equal(chromeManifest.content_scripts[1].world, "MAIN");
  assert.deepEqual(chromeManifest.content_scripts[1].js, ["math-source-page.js"]);
  const build = await readFile(`${extensionRoot}/scripts/build.sh`, "utf8");
  const popup = await readFile(`${extensionRoot}/popup.html`, "utf8");
  const popupScripts = [...popup.matchAll(/<script src="([^"]+)"/g)].map(match=>match[1]);
  for (const file of [...chromeManifest.content_scripts.flatMap((script) => script.js), ...chromeManifest.content_scripts[0].css, ...popupScripts]) {
    assert.ok(build.includes(file), `missing package file: ${file}`);
    await readFile(`${extensionRoot}/${file}`);
  }
});

test("local iframe support uses shared scripts once per document on Chrome and Firefox", async () => {
  const hosts = ["*://127.0.0.1/*", "*://localhost/*", "*://[::1]/*"];
  for (const file of ["manifest.json", "manifest.firefox.json"]) {
    const { content_scripts: scripts } = JSON.parse(await readFile(`${extensionRoot}/${file}`, "utf8"));
    assert.equal(scripts.length, 4);
    for (let i = 0; i < 2; i++) {
      const { matches, exclude_matches, all_frames, ...resources } = scripts[i];
      assert.deepEqual(matches, ["<all_urls>"]);
      assert.deepEqual(exclude_matches, hosts, "the outer page should not get two copies");
      assert.equal(all_frames, false);
      assert.deepEqual(scripts[i + 2], { ...resources, matches: hosts, all_frames: true });
    }
  }
});

test("bounds browser detail requests and delays the loading label", async () => {
  const background = await readFile(`${extensionRoot}/background.js`, "utf8");
  const content = await Promise.all(["content-core.js", "content-popover.js", "content.js"]
    .map((name) => readFile(`${extensionRoot}/${name}`, "utf8")))
    .then((parts) => parts.join("\n"));
  assert.match(background, /AbortController/);
  assert.match(background, /request-timeout/);
  assert.match(background, /request-cancelled/);
  assert.doesNotMatch(background, /activeDetailController/);
  assert.match(background, /sharedRequest\(msg.type, JSON.stringify\(query\)/);
  assert.match(background, /occurrences \? OCCURRENCE_TIMEOUT_MS : REQUEST_TIMEOUT_MS/);
  assert.match(content, /Math\.max\(120,/);
  assert.match(content, /}, 180\);/);
  assert.match(content, /webT\("retryOccurrences"\)/);
  assert.match(content, /lexis-preload-visible/);
  assert.doesNotMatch(content, /lexis-web-pop-body">加载中/);
});

test("highlights static code blocks without touching code editors", async () => {
  const source = await readFile(`${extensionRoot}/content-dom.js`, "utf8");
  const tags = JSON.parse(/SKIP_TAGS = new Set\((\[[^;]+\])\)/.exec(source)?.[1] || "[]");
  assert.equal(tags.includes("CODE"), false);
  assert.equal(tags.includes("PRE"), false);
  assert.match(source, /CODE_EDITOR_SELECTOR/);
  assert.match(source, /elementProto\.matches\.call\(element, selector\)/);
  assert.match(source, /matches\(p, blocked\)/);
});
