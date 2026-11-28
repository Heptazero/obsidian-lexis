import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

async function loadIndex(words, style = {}, config = {}) {
  const context = vm.createContext({
    location: { origin: "https://example.com" }, LexisAliasSearch: {},
    words, style, config,
  });
  for (const name of ["config.js", "content-cache.js", "content-core.js"]) {
    vm.runInContext(await readFile(`pkg/browser-extension/${name}`, "utf8"), context);
  }
  vm.runInContext('cfg={...DEFAULT_CFG,...config};styleCfg=style;build(words)', context);
  return context;
}

test("one metadata index preserves global, dictionary, tag and per-entry styles", async () => {
  const context = await loadIndex([
    {k:"global"}, {k:"folder",f:"notes/people"}, {k:"tagged",f:"notes",t:["PERSON"]},
    {k:"computed",c:"#abcdef",s:"background",o:0.25,t:["PERSON"]}, {k:"hidden",v:false},
  ], {
    highlightColor:"#111111",highlightStyle:"wavy",highlightOpacity:0.5,
    dictColors:{notes:"#222222","notes/people":"#333333"},
    tagRules:[{tag:"person",color:"#444444",style:"underline"}],
  });
  const styleFor = key => vm.runInContext(`inlineStyleFor(${JSON.stringify(key)})`, context);
  assert.match(styleFor("global"), /#111111 50%/);
  assert.match(styleFor("folder"), /#333333 50%/);
  assert.match(styleFor("tagged"), /text-decoration-style:solid/);
  assert.match(styleFor("tagged"), /#444444 50%/);
  assert.match(styleFor("computed"), /background-color:color-mix\(in srgb, #abcdef 25%/);
  assert.equal(styleFor("hidden"), "text-decoration-line:none;background:none");
  assert.equal(vm.runInContext('keyMeta.size', context), 5);
});

test("duplicate entry keys keep the same sparse style merging and zero opacity", async () => {
  const context = await loadIndex([
    {k:"term",f:"notes",c:"#123456",s:"background",o:0},
    {k:"TERM",t:["PERSON"]},
  ]);
  assert.match(vm.runInContext('inlineStyleFor("term")', context), /#123456 0%/);
  assert.equal(vm.runInContext('keyMeta.get("term").folder', context), "notes");
  assert.equal(vm.runInContext('keyMeta.get("term").tags[0]', context), "person");
  assert.equal(vm.runInContext('keyMeta.size', context), 1);
});

test("local styles, excluded terms and mixed-language matching are unchanged", async () => {
  const context = await loadIndex([
    {k:"QL 分解",c:"#abcdef"}, {k:"ignored",t:["skip"]},
  ], {excludeTags:["skip"]}, {useObsidianStyle:false,style:"underline",color:"#987654",opacity:60});
  assert.match(vm.runInContext('inlineStyleFor("ql 分解")', context), /#987654 60%/);
  assert.equal(vm.runInContext('regex.test("QL分解")', context), true);
  assert.equal(vm.runInContext('keySet.has("ignored")', context), false);
  assert.equal(vm.runInContext('knownKeys.has("ignored")', context), true);
});
