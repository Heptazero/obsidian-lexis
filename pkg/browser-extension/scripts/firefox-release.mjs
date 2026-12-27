import assert from "node:assert/strict";
import { execFileSync as exec } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { modules } from "./build-shared.mjs";

const root = resolve(import.meta.dirname, "../../..");
const web = join(root, "pkg/browser-extension");
const repo = "Heptazero/obsidian-lexis";
const id = "{97f1546e-0a8d-4ba6-9045-0c7a45c613e7}";
const feed = "https://raw.githubusercontent.com/" + repo + "/firefox-updates/updates.json";
const json = value => JSON.stringify(value, null, 2) + "\n";

export function releaseManifest(tag) {
  const manifest = JSON.parse(readFileSync(join(web, "manifest.firefox.json")));
  assert.match(tag, /^browser-v\d+\.\d+\.\d+$/);
  assert.equal(tag, "browser-v" + manifest.version);
  assert.equal(manifest.version, JSON.parse(readFileSync(join(web, "manifest.json"))).version);
  // Only the signed distribution should replace an installed release.
  manifest.browser_specific_settings = {
    gecko: {
      id, update_url: feed, strict_min_version: "140.0",
      data_collection_permissions: {
        required: ["browsingActivity", "websiteContent", "websiteActivity", "authenticationInfo"],
      },
    },
    gecko_android: { strict_min_version: "142.0" },
  };
  return manifest;
}

function prepare(manifest, files, dir) {
  // Fail on a non-clean staging directory. Never package an existing dist tree.
  mkdirSync(dir);
  const src = join(dir, "source");
  const extension = join(src, "extension");
  mkdirSync(join(extension, "icons"), { recursive: true });
  mkdirSync(join(src, "src"));
  writeFileSync(join(extension, "manifest.json"), json(manifest));
  copyFileSync(join(root, "pkg/zotero-extension/icons/lexis.svg"), join(extension, "icons/lexis.svg"));
  for (const file of files) {
    assert.match(file, /^[a-z0-9-]+\.(?:js|css|html)$/);
    assert(lstatSync(join(web, file)).isFile());
    if (!modules.some(([, out]) => file === out + ".js")) {
      copyFileSync(join(web, file), join(extension, file));
    }
  }
  for (const [name] of modules) {
    const path = "src/" + name + ".ts";
    copyFileSync(join(root, path), join(src, path));
  }
  copyFileSync(join(import.meta.dirname, "build-shared.mjs"), join(src, "build-shared.mjs"));
  const version = JSON.parse(readFileSync(join(root, "package.json"))).devDependencies.esbuild;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  writeFileSync(join(src, "build.mjs"), [
    'import { cpSync } from "node:fs";',
    'import { buildShared } from "./build-shared.mjs";',
    'cpSync("extension", "build", { recursive: true });',
    'await buildShared("build");',
  ].join("\n"));
  writeFileSync(join(src, "README.md"), [
    "# Lexis Web for Firefox", "From this directory on Linux or macOS with Node.js 24:",
    "", "    npm install --no-save esbuild@" + version, "    node build.mjs",
    "    cd build && zip -X -qr ../lexis-web.zip .", "",
    "Only the three TypeScript modules are compiled. No credentials or vault are needed.",
  ].join("\n"));
  exec("zip", ["-Xqr", "../source.zip", "README.md", "src", "build.mjs", "build-shared.mjs", "extension"], { cwd: src });
  exec(process.execPath, ["build.mjs"], { cwd: src, stdio: "inherit" });
  for (const [, out] of modules) {
    assert(readFileSync(join(src, "build", out + ".js")).equals(readFileSync(join(web, out + ".js"))),
      "Regenerate tracked scripts with npm run build: " + out);
  }
}

export function checkPackage(xpi, build, manifest) {
  const entries = exec("unzip", ["-Z1", xpi], { encoding: "utf8" }).trim().split("\n");
  const expected = readdirSync(build, { recursive: true }).filter(f => lstatSync(join(build, f)).isFile());
  for (const sig of ["META-INF/mozilla.rsa", "META-INF/mozilla.sf", "META-INF/manifest.mf"]) {
    assert(entries.includes(sig), "Missing Mozilla signature metadata: " + sig);
  }
  const payload = entries.filter(f => !f.startsWith("META-INF/") && !f.endsWith("/"));
  assert.deepEqual(payload.sort(), expected.sort());
  assert.deepEqual(JSON.parse(readFileSync(join(build, "manifest.json"))), manifest);
  for (const file of expected) {
    const actual = exec("unzip", ["-p", xpi, file]);
    const original = readFileSync(join(build, file));
    // AMO can drop the manifest's final LF when it signs the archive.
    if (file === "manifest.json" && original.at(-1) === 10 && actual.equals(original.subarray(0, -1))) continue;
    assert(actual.equals(original), "Payload mismatch: " + file);
  }
}

export function updateManifest(manifest, bytes) {
  const version = manifest.version;
  const update = {
    version,
    update_link: "https://github.com/" + repo + "/releases/download/browser-v" + version +
      "/lexis-web-firefox-" + version + ".xpi",
    update_hash: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
    applications: { gecko: { strict_min_version: manifest.browser_specific_settings.gecko.strict_min_version } },
  };
  return { addons: { [id]: { updates: [update] } } };
}

export function checkFeed(current, next) {
  const [previous] = current.addons[id].updates;
  const [candidate] = next.addons[id].updates;
  assert.match(previous.version, /^\d+\.\d+\.\d+$/);
  if (previous.version === candidate.version) {
    assert.deepEqual(previous, candidate, "Cannot replace the same version with different bytes");
  } else {
    assert(candidate.version.localeCompare(previous.version, "en", { numeric: true }) > 0, "Not advancing to an older version");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , cmd, tag, ...files] = process.argv;
  const manifest = releaseManifest(tag);
  const dir = join(web, "dist", "amo");
  if (cmd === "prepare") {
    mkdirSync(join(web, "dist"), { recursive: true });
    prepare(manifest, files, dir);
  } else if (cmd === "verify") {
    const signed = join(dir, "signed");
    const packages = readdirSync(signed).filter(f => f.endsWith(".xpi"));
    assert.equal(packages.length, 1, "Expected exactly one signed XPI");
    const xpi = join(signed, packages[0]);
    checkPackage(xpi, join(dir, "source/build"), manifest);
    copyFileSync(xpi, join(dir, "lexis-web-firefox-" + manifest.version + ".xpi"));
    writeFileSync(join(dir, "updates.json"), json(updateManifest(manifest, readFileSync(xpi))));
  } else if (cmd === "check-feed") {
    checkFeed(JSON.parse(readFileSync(files[0])), JSON.parse(readFileSync(join(dir, "updates.json"))));
  } else throw Error("Expected prepare, verify or check-feed.");
}
