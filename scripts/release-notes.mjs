import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";

const clients = {
  "": ["obsidian", "Lexis for Obsidian"],
  "browser-v": ["web", "Lexis Web"],
  "zotero-v": ["zotero", "Lexis for Zotero"],
  "desktop-v": ["desktop", "Lexis Desktop"],
};
const sections = {
  features: "What's New",
  improvements: "Improvements",
  fixes: "Bug Fixes",
  upgrade: "Upgrade Notes",
  credits: "Acknowledgments",
};

function clientFor(tag) {
  const match = /^(browser-v|zotero-v|desktop-v)?(\d+\.\d+\.\d+)$/.exec(tag);
  if (!match) throw new Error("Expected a Lexis release tag, not a branch or version range.");
  const [client, product] = clients[match[1] ?? ""];
  return { client, product, version: match[2] };
}

function line(text, tag) {
  if (typeof text !== "string" || !/^[ -~]+$/.test(text) || !text.trim()) {
    throw new Error(tag + ": use a single line of plain English text without emoji.");
  }
  return text.trim();
}

export function renderRelease(tag, entry) {
  const { product, version } = clientFor(tag);
  if (!entry) throw new Error("Missing release notes for " + tag);
  const title = product + " " + version + ": " + line(entry.title, tag);
  for (const field of Object.keys(entry)) {
    if (field !== "title" && !Object.hasOwn(sections, field)) {
      throw new Error(tag + ": unknown section " + field);
    }
  }
  const blocks = [];
  for (const [key, heading] of Object.entries(sections)) {
    if (!Object.hasOwn(entry, key)) continue;
    const items = entry[key];
    if (!Array.isArray(items)) throw new Error(tag + ": expected a list for " + key);
    if (items.length) blocks.push("## " + heading + "\n\n" + items.map(item => "- " + line(item, tag)).join("\n"));
  }
  if (!blocks.length) throw new Error("Empty release notes for " + tag);
  return { name: title, body: blocks.join("\n\n") };
}

export function releaseNotes(tag) {
  const { client } = clientFor(tag);
  const path = new URL("../releases/" + client + ".json", import.meta.url);
  return renderRelease(tag, JSON.parse(readFileSync(path, "utf8"))[tag]);
}

export function createArgs(tag, files) {
  const { client, version } = clientFor(tag);
  const { name, body } = releaseNotes(tag);
  const args = ["release", "create", tag, "--verify-tag", "--title", name, "--notes", body];
  if (client === "obsidian") {
    const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
    if (manifest.version !== version || files.length) throw new Error("Expected the manifest tag and no extra files.");
    return [...args, "main.js", "manifest.json", "styles.css"];
  }
  const suffix = client === "zotero" ? ".xpi" : ".zip";
  const isFirefox = f => client === "web" && basename(f) === "lexis-web-firefox-" + version + ".xpi";
  if (!files.length || files.some(f => f.startsWith("-") || (!isFirefox(f) && !basename(f).endsWith("-" + version + suffix)))) {
    throw new Error("Supply the versioned companion package(s) for " + tag);
  }
  // Obsidian's updater reads /releases/latest. Companions must never take that slot.
  args.push("--latest=false");
  if (client === "desktop") args.push("--prerelease");
  return [...args, ...files];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , tag, mode, ...files] = process.argv;
  if (mode === "--publish") {
    execFileSync("gh", createArgs(tag, files), { stdio: "inherit" });
  } else if (!mode) {
    const { name, body } = releaseNotes(tag);
    console.log(name + "\n\n" + body);
  } else {
    throw new Error("Usage: node scripts/release-notes.mjs TAG [--publish [PACKAGE...]]");
  }
}
