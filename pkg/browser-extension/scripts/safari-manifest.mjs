import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Keep Safari's assets and version in sync with the shared Chrome manifest.
export function safariManifest(source) {
  const webOrigins = ["http://*/*", "https://*/*"];
  return {
    ...source,
    host_permissions: [...new Set([...source.host_permissions, ...webOrigins])],
    // Event pages avoid keeping a worker alive and handle local bridge requests.
    background: { scripts: ["config.js", "background.js"], persistent: false },
    content_scripts: source.content_scripts.map(script => ({
      ...script, matches: script.matches.flatMap(pattern => pattern === "<all_urls>" ? webOrigins : [pattern]),
    })),
    web_accessible_resources: source.web_accessible_resources.map(resource => ({ ...resource, matches: webOrigins })),
    browser_specific_settings: { safari: { strict_min_version: "26.0" } },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = JSON.parse(await readFile(process.argv[2], "utf8"));
  process.stdout.write(JSON.stringify(safariManifest(source), null, 2) + "\n");
}
