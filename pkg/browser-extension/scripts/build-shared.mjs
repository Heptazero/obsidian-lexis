import esbuild from "esbuild";

export const modules = [
  ["curve-controls", "curve-controls", "LexisCurveControls"],
  ["selection-pill-position", "pill-position", "LexisPillPosition"],
  ["term-matcher", "term-matcher", "LexisTermMatcher"],
];

export async function buildShared(outDir) {
  for (const [file, out, globalName] of modules) {
    const entry = "src/" + file + ".ts";
    await esbuild.build({
      entryPoints: [entry], bundle: true, format: "iife", globalName,
      tsconfigRaw: { compilerOptions: { alwaysStrict: true } },
      target: "es2021", minify: true, outfile: outDir + "/" + out + ".js",
      banner: { js: "/* Generated from " + entry + ". Do not edit. */" },
    });
  }
}
