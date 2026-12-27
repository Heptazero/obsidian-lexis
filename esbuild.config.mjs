import esbuild from "esbuild";
import process from "node:process";
import { builtinModules } from "node:module";
import { buildShared } from "./pkg/browser-extension/scripts/build-shared.mjs";

const production = process.argv[2] === "production";
await buildShared("pkg/browser-extension");
const context = await esbuild.context({
  banner: { js: "/* Generated from TypeScript source. Edit src/, not main.js. */" },
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
    ...builtinModules,
  ],
  format: "cjs",
  target: "es2021",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  treeShaking: true,
  outfile: "main.js",
});

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
