import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withChromeFixture } from "../../../tests/helpers/chrome-fixture.mjs";
import { obsidianMathJax } from "../../../tests/helpers/obsidian-mathjax.mjs";
import { build } from "esbuild";

const html = await readFile(process.argv[2], "utf8");
const { script, fonts } = await obsidianMathJax();
const source = new URL("../../../src/bridge-math-css.ts", import.meta.url).pathname;
const exporter = (await build({ entryPoints: [source], bundle: true, write: false, format: "iife", globalName: "MathCss" })).outputFiles[0].text;
async function insertMath(cdp) {
  await cdp("Runtime.evaluate", { expression: `window.MathJax={loader:{paths:{"mathjax-tex":"/lib/mathjax/tex-font","mathjax-mhchem-extension":"/lib/mathjax/mhchem-font-extension"}},output:{font:"mathjax-tex",fontExtensions:["mathjax-mhchem"]},tex:{packages:["base","ams","newcommand","noundefined"]},startup:{typeset:false},options:{enableMenu:false,enableEnrichment:false,enableExplorer:false}}` });
  const loaded = await cdp("Runtime.evaluate", { expression: script + "\n" + exporter });
  assert.ok(!loaded.exceptionDetails, loaded.exceptionDetails?.text);
  const inserted = await cdp("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `(async () => {
    await MathJax.startup.promise;
    const node = MathJax.tex2chtml(String.raw\`\\text{logit}(p)=\\ln\\frac{p}{1-p}\`,{display:true});
    document.querySelector('.lexis-web-pop-content').append(node);
    const generated = MathJax.chtmlStylesheet(); document.head.append(generated);
    const fonts = ${JSON.stringify(fonts)};
    const exportCss = MathCss.createMathCssExporter(async url => fonts[url.split('/').pop()]);
    const css = await exportCss({baseURI:'app://obsidian.md/index.html',getElementById:()=>generated});
    generated.remove(); const style = document.createElement('style'); style.textContent=css; document.head.append(style);
    await document.fonts.ready; return true;
  })()` });
  assert.ok(!inserted.exceptionDetails, inserted.exceptionDetails?.exception?.description);
}
await withChromeFixture(html, async (cdp, url) => {
  for (const mode of ["light", "dark"]) {
    await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: mode }] });
    for (const width of [320, 640, 1100]) {
      await cdp("Emulation.setDeviceMetricsOverride", { width, height: 250, deviceScaleFactor: 1, mobile: false });
      await cdp("Page.navigate", { url });
      let report;
      for (let attempt = 0; attempt < 50; attempt++) {
        const value = await cdp("Runtime.evaluate", { returnByValue: true, expression: `(() => {
          const card = document.querySelector('.lexis-web-pop'); if (!card) return null;
          const scroll = document.querySelector('.lexis-web-pop-scroll');
          const list = document.querySelector('ul'), item = document.querySelector('li');
          return {font: getComputedStyle(item).fontSize, list: getComputedStyle(list).listStyleType,
            marker: getComputedStyle(item).display, color:getComputedStyle(document.body).color,
            background:getComputedStyle(document.body).backgroundColor,
            width:document.documentElement.scrollWidth, viewport:innerWidth,
            overflow:getComputedStyle(scroll).overflowY,
            curve:getComputedStyle(document.querySelector('.lexis-web-curve')).display,
            curveHeading:[...document.querySelectorAll('.lexis-web-sec')].some(el=>el.textContent==='Curve'),
            height:document.documentElement.scrollHeight};
        })()` });
        report = value.result?.value;
        if (report) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.ok(report, "Card did not load");
      assert.equal(report.font, "20px");
      assert.equal(report.list, "disc");
      assert.equal(report.marker, "list-item");
      assert.equal(report.overflow, "visible", "No second nested scrolling area");
      assert.equal(report.curve, "none");
      assert.equal(report.curveHeading, false);
      assert.ok(report.width <= report.viewport + 1, "Card overflows narrow viewport");
      assert.ok(report.height > 250, "Long content must scroll with the whole document");
      assert.notEqual(report.color, report.background, "Theme contrast disappeared");
      await insertMath(cdp);
      const math = await cdp("Runtime.evaluate", { returnByValue: true, expression: `(() => {
        const container=document.querySelector('mjx-container'), bounds=container.getBoundingClientRect();
        const nodes=[...container.querySelectorAll('mjx-math,mjx-num,mjx-den')].map(el=>el.getBoundingClientRect()).filter(r=>r.height>0);
        return {fits:nodes.every(r=>r.top>=bounds.top-1 && r.bottom<=bounds.bottom+1),
          fonts:[...document.fonts].filter(face=>face.status==='loaded').length};
      })()` });
      assert.ok(math.result.value.fits && math.result.value.fonts > 0, "Formula clipped or embedded fonts missing");
      console.log(`PASS desktop card layout: ${mode}, ${width}px`);
    }
  }
});
