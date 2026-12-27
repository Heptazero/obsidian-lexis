import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const web = resolve(import.meta.dirname, "..");
const logo = join(web, "../zotero-extension/icons/lexis.svg");
const manifest = JSON.parse(readFileSync(join(web, "manifest.json")));
// Keep the source fingerprint in each PNG, so clean checkouts need no renderer.
const stamp = "lexis-svg:" + createHash("sha256").update(readFileSync(logo)).digest("hex");
assert(lstatSync(join(web, "icons")).isDirectory());
for (const [size, file] of Object.entries(manifest.icons)) {
  assert.match(size, /^\d+$/);
  assert.equal(file, `icons/${size}.png`);
  const path = join(web, file);
  const existing = lstatSync(path, { throwIfNoEntry: false });
  if (existing) {
    assert(existing.isFile(), "Expected a regular file: " + file);
    if (readFileSync(path).includes(stamp)) continue;
  }
  const png = execFileSync("magick", [
    "-background", "none", "-density", "768", logo, "-filter", "Box", "-resize", `${size}x${size}`,
    "-define", "png:exclude-chunk=date,time", "-set", "comment", stamp, "PNG32:-",
  ]);
  assert(png.includes(stamp), "Missing SVG fingerprint in " + file);
  writeFileSync(path, png);
}
