import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { delay, withChromeFixture } from "./helpers/chrome-fixture.mjs";

const root = "pkg/browser-extension";
const manifest = JSON.parse(await readFile(`${root}/manifest.json`, "utf8"));
const { js, css } = manifest.content_scripts[0];
const styles = Object.fromEntries(await Promise.all([...css, "popover.css"].map(async (file) =>
  [file, await readFile(`${root}/${file}`, "utf8")])));
const setup = await readFile("tests/fixtures/browser-shadow-setup.js", "utf8");
const scripts = [
  `const fixtureCss = ${JSON.stringify(styles)};`, setup,
  `document.title = "Local app";
   document.querySelector("#outside").textContent = "First sentence. Lexis outside. Newterm follows.";
   const original = document.querySelector("#outside").firstChild;
   const lastOriginal = original.parentElement.appendChild(document.createTextNode(" Renderer sibling."));`,
  ...await Promise.all(js.map((file) => readFile(`${root}/${file}`, "utf8"))),
];
const html = `<!doctype html><head><style>${css.map((file) => styles[file]).join("\n")}</style></head><body>${scripts.map((script) =>
  `<script>${script.replaceAll("</script", "<\\/script")}</script>`).join("\n")}</body>`;

const server = createServer((_req, res) => res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html));
await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
try {
  await withChromeFixture("", async (cdp) => {
    const url = `http://127.0.0.1:${server.address().port}/app`;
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
    const wordPoint = (word, node = "original") => evalPage(`(() => {
      const n = ${node}, term = ${JSON.stringify(word)}, i = n.data.indexOf(term), r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + term.length);
      const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    })()`);
    const move = (point) => cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    const realClick = async (point) => {
      await cdp("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
      await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
    };
    await cdp("Page.navigate", { url });
    await waitFor('!!CSS.highlights.get("lexis-loopback-term")');
    const point = await wordPoint("Lexis");
    await move(point);
    await move(await wordPoint("sentence"));
    await delay(260);
    assert.equal(await evalPage('fixtureRequests.some((r) => r.type === "detail")'), false, "moving off a word cancels hover");
    await move(point);
    await waitFor('pop?.querySelector(".lexis-web-pop-body")?.textContent.includes("Lexis definition")');
    const add = await evalPage(`(() => {
      const r = pop.querySelector(".lexis-web-pop-meta .lexis-web-addbtn").getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await move(add);
    await delay(260);
    assert.equal(await evalPage('pop?.dataset.k'), "lexis", "card stays open when moving into its controls");
    await realClick(add);
    await waitFor('fixtureRequests.some((r) => r.type === "add")');
    assert.deepEqual(await evalPage('fixtureRequests.find((r) => r.type === "add").payload'),
      { word: "lexis", sentence: "Lexis outside.", url, title: "Local app" });
    assert.equal(await evalPage('original.parentElement?.firstChild === original && !document.querySelector(".lexis-web-hl")'), true);

    await move(point);
    await waitFor('pop?.dataset.k === "lexis"');
    await evalPage('original.data = "First sentence. Newterm follows."; original.parentElement.insertBefore(document.createTextNode("!"), lastOriginal);');
    await waitFor("!pop");
    assert.equal(await evalPage("lastOriginal.isConnected && original.isConnected"), true, "renderer can still update using original nodes");
    await evalPage(`(() => {
      const start = original.data.indexOf("Newterm"), range = document.createRange();
      range.setStart(original, start); range.setEnd(original, start + "Newterm".length);
      window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
    })()`);
    await waitFor('selBtn?.dataset.word === "Newterm"');
    await evalPage('selBtn.querySelector(".lexis-web-selbtn-pill").click()');
    await waitFor('fixtureRequests.some((r) => r.type === "add" && r.payload.word === "Newterm")');
    await evalPage("window.getSelection().removeAllRanges()");
    await waitFor("!selBtn");
    const insideShadow = await wordPoint("Lexis", 'fixturePanel.root.querySelector(".cue-text").firstChild');
    await move(insideShadow);
    await waitFor('pop?.dataset.k === "lexis"');
    await move({ x: 10, y: 500 });
    await waitFor("!pop");
    await evalPage('chrome.storage.local.set({ cfg: { ...fixtureStore.cfg, language: "en" } })');
    await move(insideShadow);
    await waitFor('pop?.querySelector(".lexis-web-pop-meta .lexis-web-addbtn")?.textContent === "+ Source"');
    assert.equal(await evalPage('pop.querySelector(".lexis-web-resize").getAttribute("aria-label")'), "Drag to resize card");
    assert.equal(await evalPage('fixtureRequests.filter((r) => r.type === "detail").at(-1).language'), "en");
    await evalPage('window.getSelection().setBaseAndExtent(original, 0, original, 5)');
    await waitFor('selBtn?.querySelector(".lexis-web-selbtn-pill")?.title === "Create an entry from the selected text"');
    assert.equal(await evalPage('document.documentElement.hasAttribute("lang")'), false, "injected UI does not change the host page language");
    console.log("Loopback hover, editable card actions, selection add, shadow text and renderer-owned nodes passed.");
  });
} finally {
  await new Promise((resolve) => server.close(resolve));
}
