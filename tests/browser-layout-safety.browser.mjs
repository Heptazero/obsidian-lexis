import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { delay, withChromeFixture } from "./helpers/chrome-fixture.mjs";

const root = "pkg/browser-extension";
const manifest = JSON.parse(await readFile(`${root}/manifest.json`, "utf8"));
const { js, css } = manifest.content_scripts[0];
const styles = Object.fromEntries(await Promise.all([...css, "popover.css"].map(async (file) =>
  [file, await readFile(`${root}/${file}`, "utf8")])));

const baseSetup = `
  const fixtureCss = ${JSON.stringify(styles)};
  const fixtureStore = {
    cfg: { highlight: true, style: "wavy", color: "#7c5cff" },
    styleConfig: { language: "zh", dicts: ["dict"], highlightStyle: "wavy", highlightOpacity: 1 },
    words: [
      { k: "lexis", f: "dict", c: "#7c5cff", s: "wavy", o: 1 },
      { k: "photon", f: "dict", c: "#00aa66", s: "background", o: 0.3 },
    ],
  };
  globalThis.chrome = {
    runtime: {
      getURL: (name) => name,
      onMessage: { addListener() {} },
      async sendMessage(message) {
        if (message.type === "detail") return { ok: true, word: message.key, title: message.key, html: "<p>Def for " + message.key + "</p>", vault: "v", file: "dict/" + message.key + ".md", tags: [] };
        return { ok: true };
      },
    },
    storage: {
      local: { async get() { return fixtureStore; }, async set() {} },
      onChanged: { addListener() {} },
    },
  };
  globalThis.fetch = async (url) => ({ text: async () => fixtureCss[url] || "" });
`;

const pageMarkup = `
  <style>
    body { margin: 20px; font: 16px/1.5 sans-serif; color: rgb(20, 20, 20); }
    /* Hostile page CSS targeting generic span tags and flex/grid direct text nodes */
    .article span { display: block !important; font-size: 48px !important; color: rgb(255, 0, 0) !important; margin: 24px !important; }
    .flex-row { display: flex; justify-content: space-between; gap: 40px; width: 420px; }
    .grid-box { display: grid; grid-template-columns: 1fr 1fr; width: 420px; }
  </style>
  <div class="article"><p id="prose">Read Lexis and photon clearly.</p></div>
  <div class="flex-row" id="flex">Before Lexis after</div>
  <div class="grid-box" id="grid">Left photon right</div>
  <svg width="200" height="40"><text id="svgtext" x="10" y="25">Lexis SVG</text></svg>
  <span class="katex" id="math">Lexis math</span>
`;

const extScripts = await Promise.all(js.map((file) => readFile(`${root}/${file}`, "utf8")));
const renderPage = (disableNative = false) => `<!doctype html><html><head><style>${css.map((f) => styles[f]).join("\n")}</style></head><body>${pageMarkup}
<script>
  window.__before = {
    prose: document.getElementById("prose").getBoundingClientRect().toJSON(),
    flex: document.getElementById("flex").getBoundingClientRect().toJSON(),
    grid: document.getElementById("grid").getBoundingClientRect().toJSON(),
  };
  ${disableNative ? "Object.defineProperty(CSS, 'highlights', { value: undefined, configurable: true });" : ""}
  ${baseSetup}
</script>
${extScripts.map((s) => `<script>${s.replaceAll("</script", "<\\/script")}</script>`).join("\n")}
</body></html>`;

const server = createServer((req, res) => {
  const legacy = req.url?.includes("legacy=1");
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(renderPage(!!legacy));
});
await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));

try {
  await withChromeFixture("", async (cdp) => {
    const evalPage = async (expression) => {
      const result = await cdp("Runtime.evaluate", { expression, returnByValue: true });
      assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description);
      return result.result.value;
    };
    const waitFor = async (expression) => {
      for (let i = 0; i < 60; i++) {
        if (await evalPage(expression)) return;
        await delay(25);
      }
      assert.fail(`Timed out: ${expression}`);
    };

    // 1. Modern web mode: style-clustered CSS.highlights preserves exact layout & typography.
    const port = server.address().port;
    await cdp("Page.navigate", { url: `http://127.0.0.1:${port}/modern` });
    await waitFor('CSS.highlights.size === 2');
    const modern = await evalPage(`(() => {
      const after = {
        prose: document.getElementById("prose").getBoundingClientRect().toJSON(),
        flex: document.getElementById("flex").getBoundingClientRect().toJSON(),
        grid: document.getElementById("grid").getBoundingClientRect().toJSON(),
      };
      return {
        before: window.__before,
        after,
        domMarks: document.querySelectorAll(".lexis-web-hl").length,
        bucketNames: [...CSS.highlights.keys()],
        proseChildCount: document.getElementById("prose").childNodes.length,
        flexChildCount: document.getElementById("flex").childNodes.length,
        svgSkipped: !loopbackRanges.has(document.getElementById("svgtext").firstChild),
        mathSkipped: !loopbackRanges.has(document.getElementById("math").firstChild),
      };
    })()`);
    assert.equal(modern.domMarks, 0, "native mode must not inject DOM wrappers");
    assert.equal(modern.proseChildCount, 1);
    assert.equal(modern.flexChildCount, 1);
    assert.deepEqual(modern.after, modern.before, "Zero layout shift across prose, flex, and grid");
    assert.equal(modern.svgSkipped, true, "SVG text must be skipped");
    assert.equal(modern.mathSkipped, true, "Math formula nodes must be skipped");
    assert.deepEqual(modern.bucketNames.sort(), ["lexis-loopback-term", "lexis-term-1"]);

    // 2. Legacy DOM fallback (file:// without CSS.highlights): <lexis-hl> avoids span CSS and guards flex/grid.
    await cdp("Page.navigate", { url: `http://example.test:${port}/legacy?legacy=1` });
    await waitFor('document.querySelectorAll(".lexis-web-hl").length === 2');
    const legacy = await evalPage(`(() => {
      const marks = [...document.querySelectorAll(".lexis-web-hl")];
      return {
        before: window.__before,
        after: {
          prose: document.getElementById("prose").getBoundingClientRect().toJSON(),
          flex: document.getElementById("flex").getBoundingClientRect().toJSON(),
          grid: document.getElementById("grid").getBoundingClientRect().toJSON(),
        },
        tags: marks.map((m) => m.tagName),
        colors: marks.map((m) => getComputedStyle(m).color),
        fontSizes: marks.map((m) => getComputedStyle(m).fontSize),
        displays: marks.map((m) => getComputedStyle(m).display),
        flexChildCount: document.getElementById("flex").childNodes.length,
        gridChildCount: document.getElementById("grid").childNodes.length,
      };
    })()`);
    assert.deepEqual(legacy.tags, ["LEXIS-HL", "LEXIS-HL"]);
    assert.deepEqual(legacy.colors, ["rgb(20, 20, 20)", "rgb(20, 20, 20)"], "host span color rule must not affect <lexis-hl>");
    assert.deepEqual(legacy.fontSizes, ["16px", "16px"], "host span font-size rule must not affect <lexis-hl>");
    assert.deepEqual(legacy.displays, ["inline", "inline"], "host span display:block must not affect <lexis-hl>");
    assert.equal(legacy.flexChildCount, 1, "flex direct text child must not be split in fallback mode");
    assert.equal(legacy.gridChildCount, 1, "grid direct text child must not be split in fallback mode");
    assert.deepEqual(legacy.after, legacy.before, "Zero layout shift in legacy DOM fallback");
    console.log("Browser layout safety passed for both style-clustered CSS.highlights and <lexis-hl> fallback.");
  }, {
    browserArgs: ["--no-proxy-server", "--host-resolver-rules=MAP example.test 127.0.0.1"],
  });
} finally {
  await new Promise((resolve) => server.close(resolve));
}
