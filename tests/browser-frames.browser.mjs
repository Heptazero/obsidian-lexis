import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { delay, withChromeFixture } from "./helpers/chrome-fixture.mjs";

const extension = await realpath("pkg/browser-extension");
const id = createHash("sha256").update(extension).digest("hex").slice(0, 32)
  .replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));
const added = [];
const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://test").pathname;
  const json = (value) => response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  if (path === "/add") {
    let body = "";
    for await (const chunk of request) body += chunk;
    const payload = JSON.parse(body);
    added.push(payload);
    return json({ ok: true, word: payload.word });
  }
  if (path === "/word") return json({ ok: true, word: "Lexis", title: "Lexis", html: "<p>Fixture definition</p>" });
  if (path === "/ping" || path === "/encounter") return json({ ok: true });
  const port = server.address().port;
  const page = {
    "/": '<p>Lexis outer</p><iframe src="/one"></iframe>',
    "/one": '<p>Lexis middle</p><iframe src="/two"></iframe>',
    "/two": '<p id="probe">Lexis welcomes FrameTerm.</p>'
      + '<iframe src="http://frame.test:' + port + '/external"></iframe>'
      + '<script>addEventListener("message",e=>{if(e.origin.startsWith("http://frame.test:"))document.body.dataset.remote=e.data})</script>',
    "/external": '<p>Lexis outside the local allowlist</p>'
      + '<script>setTimeout(()=>parent.postMessage(document.querySelector(".lexis-web-hl")?"highlighted":"untouched","*"),700)</script>',
  }[path] || "";
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(
    '<!doctype html><style>body{font:20px sans-serif;margin:10px}iframe{display:block;width:90%;height:400px;border:0}</style>' + page);
});
await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));

try {
  await withChromeFixture("", async (cdp) => {
    const evaluate = async (expression, awaitPromise = false) => {
      const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
      assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description);
      return result.result.value;
    };
    const until = async (expression) => {
      for (let step = 0; step < 100; step++) {
        if (await evaluate(expression)) return;
        await delay(40);
      }
      assert.fail("Timed out: " + expression);
    };
    const port = server.address().port;
    const url = "http://127.0.0.1:" + port;
    await cdp("Page.navigate", { url: "chrome-extension://" + id + "/popup.html" });
    await until('location.protocol === "chrome-extension:" && !!chrome.storage?.local');
    await evaluate('chrome.storage.local.set(' + JSON.stringify({
      cfg: { host: "127.0.0.1", port, language: "en", style: "background" },
      meta: { count: 1, syncedAt: Date.now(), schema: 2 },
      words: [{ k: "lexis", p: "Lexis.md" }],
    }) + ')', true);
    await cdp("Page.navigate", { url });
    await until('!!window.frames[0]?.frames[0]?.document?.querySelector("#probe")');
    await evaluate('window.child = frames[0].frames[0]; window.probe = child.document.querySelector("#probe");');
    await until('[window, frames[0], child].every(w=>w.CSS.highlights.get("lexis-loopback-term")?.size === 1)');
    await until('!!child.document.body.dataset.remote');
    assert.equal(await evaluate("child.document.body.dataset.remote"), "untouched");

    const point = await evaluate('(() => {const r=child.document.createRange(); r.setStart(probe.firstChild,0); r.setEnd(probe.firstChild,5);'
      + 'const coords=[r.getBoundingClientRect(), child.frameElement.getBoundingClientRect(), frames[0].frameElement.getBoundingClientRect()];'
      + 'return {x:coords.reduce((sum,b)=>sum+b.left,0)+6,y:coords.reduce((sum,b)=>sum+b.top,0)+8};})()');
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    await until('child.document.querySelector("lexis-web-popover")?.shadowRoot?.textContent.includes("Fixture definition")');
    assert.equal(await evaluate('document.querySelector("lexis-web-popover") === null'), true);

    await evaluate('(() => { const node=probe.firstChild, start=node.data.indexOf("FrameTerm"); child.getSelection().setBaseAndExtent(node,start,node,start+9); })()');
    await until('child.document.querySelector(".lexis-web-selpill")?.dataset.word === "FrameTerm"');
    await evaluate('child.document.querySelector(".lexis-web-selpill .lexis-web-selbtn-pill").click()');
    for (let step = 0; !added.length && step < 100; step++) await delay(40);
    assert.equal(added.length, 1);
    assert.equal(added[0].word, "FrameTerm");
    assert.equal(added[0].url, url + "/two");
    assert.equal(await evaluate('probe.firstChild.nodeType === 3 && probe.childNodes.length === 1'), true);
    console.log("Native highlight, hover, and selection-add passed in a second-level local iframe; non-local iframe left alone.");
  }, {
    browserArgs: ["--load-extension=" + extension, "--no-proxy-server", "--host-resolver-rules=MAP frame.test 127.0.0.1"],
    defaultBrowser: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  });
} finally {
  await new Promise(resolve => server.close(resolve));
}
