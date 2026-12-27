import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const bundle = await build({ entryPoints: ["src/bridge-render-api.ts"], bundle: true, write: false, format: "esm", platform: "node" });
const { createBridgeRenderApi } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);

test("bridge renders generated card sections in the browser's language without translating user content", async () => {
  const api = Object.create(null, createBridgeRenderApi({
    Component: class {}, TFile: class {}, recentReviewDates: () => ["2026-11-20"], escHtml: String,
  }));
  api.settings = { showRelated: true, showOccurrences: true };
  api.readCard = () => ({ due: "2026-11-28" });
  api.buildCurveSVG = () => "<svg></svg>";
  api.findOccurrences = async () => [];
  api.getCuratedSourcePaths = async () => new Set();
  api.findTypedRelations = async () => ({ out: { "相关": [{ path: "A.md", basename: "用户笔记" }] }, inc: {} });
  api.bridgeOlink = (_path, name) => name;
  const args = [{ path: "Words/term.md" }, "term", "all"];
  const english = await api.lexisBlockHtml(...args, false, api.bridgeTranslator("en"));
  for (const label of ["Memory curve", "Next review", "Recent reviews", "Related", "Occurrences (0)", "No new unsaved occurrences", "用户笔记"]) assert.ok(english.includes(label), label);
  const chinese = await api.lexisBlockHtml(...args, true, api.bridgeTranslator("zh"));
  for (const label of ["记忆曲线", "下次复习", "相关", "出处加载中", "用户笔记"]) assert.ok(chinese.includes(label), label);
});
