import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkFeed, checkPackage, releaseManifest, updateManifest } from "../pkg/browser-extension/scripts/firefox-release.mjs";
import { createArgs } from "../scripts/release-notes.mjs";
import { checkAccess } from "../scripts/firefox-auth.mjs";

test("probe uses normalized signer credentials, never follows redirects or reports private responses", async () => {
  const env = { WEB_EXT_API_KEY: " user:1:2\n", WEB_EXT_API_SECRET: " example\r\n" };
  const normalized = { apiKey: "user:1:2", apiSecret: "example" };
  class Auth {
    constructor(values) { assert.deepEqual(values, normalized); }
    getAuthHeader() { return "JWT example"; }
  }
  assert.deepEqual(await checkAccess(env, Auth, async (url, options) => {
    assert.equal(url, "https://addons.mozilla.org/api/v5/accounts/profile/");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "JWT example");
    return new Response("private");
  }), normalized);
  const denied = await checkAccess(env, Auth, async () => new Response("private", { status: 401 }));
  assert.deepEqual(denied, { error: "Mozilla authentication returned HTTP 401." });
  assert.match((await checkAccess({}, Auth)).error, /Missing/);
  assert.match((await checkAccess({ ...env, WEB_EXT_API_KEY: "bad" }, Auth)).error, /format/);
});

const dev = JSON.parse(readFileSync("pkg/browser-extension/manifest.firefox.json"));
const tag = "browser-v" + dev.version;
const manifest = releaseManifest(tag);
const gecko = manifest.browser_specific_settings.gecko;

test("only the signed channel has the approved identity and update feed", () => {
  assert.equal(gecko.id, "{97f1546e-0a8d-4ba6-9045-0c7a45c613e7}");
  assert.notEqual(dev.browser_specific_settings.gecko.id, gecko.id);
  assert.equal(gecko.update_url, "https://raw.githubusercontent.com/Heptazero/obsidian-lexis/firefox-updates/updates.json");
  assert.deepEqual(manifest.content_scripts, dev.content_scripts);
  assert.throws(() => releaseManifest("browser-v0.0.1"));
  assert.throws(() => releaseManifest("main"));
  const workflow = readFileSync(".github/workflows/firefox.yml", "utf8");
  assert.deepEqual(workflow.match(/--channel \w+/g), ["--channel unlisted"]);
  assert.match(workflow, /--upload-source-code/);
});

test("XPI releases cannot take Latest, roll back or silently change a published version", () => {
  const asset = "lexis-web-firefox-1.2.11.xpi";
  assert(createArgs("browser-v1.2.11", [asset]).includes("--latest=false"));
  assert.throws(() => createArgs("browser-v1.2.11", ["other-1.2.11.xpi"]));
  const feed = (version, data = "abc") => updateManifest({ ...manifest, version }, Buffer.from(data));
  const latest = feed("1.2.11");
  const [update] = latest.addons[gecko.id].updates;
  assert.equal(update.update_link, "https://github.com/Heptazero/obsidian-lexis/releases/download/browser-v1.2.11/" + asset);
  assert.equal(update.update_hash, "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  checkFeed(feed("1.2.9"), latest);
  checkFeed(latest, latest);
  assert.throws(() => checkFeed(latest, feed("1.2.9")));
  assert.throws(() => checkFeed(latest, feed("1.2.11", "changed")));
});

test("reject unsigned files or a different build before publishing", t => {
  const dir = mkdtempSync(join(tmpdir(), "lexis-firefox-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const build = join(dir, "build");
  mkdirSync(build);
  const file = join(build, "manifest.json");
  const archive = join(dir, "sample.xpi");
  writeFileSync(file, JSON.stringify(manifest));
  execFileSync("zip", ["-q", archive, "manifest.json"], { cwd: build });
  assert.throws(() => checkPackage(archive, build, manifest), /signature metadata/);
  mkdirSync(join(dir, "META-INF"));
  for (const name of ["mozilla.rsa", "mozilla.sf", "manifest.mf"]) writeFileSync(join(dir, "META-INF", name), "fixture");
  execFileSync("zip", ["-qr", archive, "META-INF"], { cwd: dir });
  checkPackage(archive, build, manifest);
  writeFileSync(file, JSON.stringify(manifest) + "\n");
  checkPackage(archive, build, manifest);
  writeFileSync(file, JSON.stringify(manifest, null, 2));
  assert.throws(() => checkPackage(archive, build, manifest), /Payload mismatch/);
});
