// Lexis Web —— 内容脚本:在网页上高亮词库里的词,悬停显示释义
"use strict";

const { isDictionaryVisible, hasExpandedSelection, selectionIntersectsNode } = globalThis.LexisWebConfig;
const { collectAliasTargets, findExactAliasTarget, rankAliasTargets } = globalThis.LexisAliasSearch;
const HL = "lexis-web-hl";
const DEFAULT_CFG = { highlight: true, showMemoryCurve: true, color: "#7c5cff", style: "wavy", useObsidianStyle: true, opacity: 100 };

let cfg = null;
let allWords = [];
let siteDictionaryVisibility = {};
const currentSite = location.origin && location.origin !== "null" ? location.origin : `${location.protocol}//${location.host}`;
let keySet = null;
let knownKeys = null;
let keyMeta = null;
let excludedKeys = null;
let knownKeyByCompact = null;
let matchKeyByCompact = null;
let regex = null;
let scanTimer = null;
let selTimer = null;
let lastSelectionFolder = "";
let popoverSize = null;
let selectionPillOffset = { x: 0, y: 0 };
let selectionPillScale = 1;
let pendingRoots = new Set();
const selectionDeferredRoots = new Set();
let pointerSelecting = false;
let styleCfg = null;
const detailCache = LexisWebCache.create();
let pop = null, popHost = null, hideTimer = null, currentSpan = null;
let popoverSheetPromise = null;
let mathCssInstalled = "", mathSheet = null;
const mathFonts = new Map();

function releaseMathResources() {
  for (const { face } of mathFonts.values()) document.fonts.delete(face);
  mathFonts.clear();
  mathSheet = null;
  mathCssInstalled = "";
}

function popoverSheet() {
  if (!popoverSheetPromise) popoverSheetPromise = loadExtensionSheet("popover.css").catch((error) => {
    popoverSheetPromise = null;
    throw error;
  });
  return popoverSheetPromise;
}

function loadExtensionSheet(name) {
  return Promise.resolve().then(() => fetch(chrome.runtime.getURL(name)))
    .then((response) => response.text())
    .then((css) => { const sheet = new CSSStyleSheet(); sheet.replaceSync(css); return sheet; });
}

function installMathCss(root, css) {
  if (!css) return Promise.resolve();
  if (!mathSheet) {
    mathSheet = new CSSStyleSheet();
  }
  if (css !== mathCssInstalled) {
    mathSheet.replaceSync(css);
    // Font-face rules in an adopted shadow stylesheet do not register document
    // fonts. Register embedded font data explicitly, with names private to Lexis.
    const families = new Map();
    for (const rule of mathSheet.cssRules) {
      if (rule.type !== CSSRule.FONT_FACE_RULE) continue;
      const family = rule.style.fontFamily.replace(/["']/g, "");
      families.set(family, `Lexis-${family}`);
      const source = rule.style.getPropertyValue("src");
      if (!/^url\(["']?data:font\//.test(source)) continue;
      const previous = mathFonts.get(family);
      if (previous?.source === source) continue;
      if (previous) document.fonts.delete(previous.face);
      const face = new FontFace(`Lexis-${family}`, source, {
        style: rule.style.fontStyle || "normal", weight: rule.style.fontWeight || "normal",
      });
      document.fonts.add(face);
      const ready = face.load().catch(() => null);
      mathFonts.set(family, { source, face, ready });
    }
    const rename = (rules) => {
      for (const rule of rules) {
        if (rule.style?.fontFamily) rule.style.fontFamily = rule.style.fontFamily.split(",")
          .map((family) => families.get(family.trim().replace(/["']/g, "")) || family).join(",");
        if (rule.cssRules) rename(rule.cssRules);
      }
    };
    rename(mathSheet.cssRules);
    mathCssInstalled = css;
  }
  if (!root.adoptedStyleSheets.includes(mathSheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, mathSheet];
  return Promise.all([...mathFonts.values()].map((font) => font.ready));
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ASCII_WORD = /[A-Za-z0-9_]/;
const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const HSPACE = /[ \t\u00a0\u3000]/;
const isMixedBoundary = (left, right) => (ASCII_WORD.test(left) && EAST_ASIAN.test(right)) || (EAST_ASIAN.test(left) && ASCII_WORD.test(right));
function compactMixedSpacing(value) {
  const chars = [...String(value || "")];
  let result = "", previous = "";
  for (let i = 0; i < chars.length;) {
    if (!HSPACE.test(chars[i])) { result += chars[i]; previous = chars[i]; i++; continue; }
    let end = i + 1;
    while (end < chars.length && HSPACE.test(chars[end])) end++;
    if (!isMixedBoundary(previous, chars[end] || "")) result += chars.slice(i, end).join("");
    i = end;
  }
  return result;
}
function flexibleMixedSource(value) {
  const chars = [...String(value || "")];
  let source = "", previous = "", boundaryAdded = false;
  for (let i = 0; i < chars.length;) {
    if (HSPACE.test(chars[i])) {
      let end = i + 1;
      while (end < chars.length && HSPACE.test(chars[end])) end++;
      boundaryAdded = isMixedBoundary(previous, chars[end] || "");
      source += boundaryAdded ? "[ \\t\\u00a0\\u3000]*" : esc(chars.slice(i, end).join(""));
      i = end;
      continue;
    }
    if (!boundaryAdded && previous && isMixedBoundary(previous, chars[i])) source += "[ \\t\\u00a0\\u3000]*";
    source += esc(chars[i]);
    previous = chars[i]; boundaryAdded = false; i++;
  }
  return source;
}
// 词边界(支持中文):仅当词以英文字母/数字/下划线开头或结尾时加 ASCII 边界;中文不加,否则 \b 永不命中
const boundedSrc = (w) => (/^[A-Za-z0-9_]/.test(w) ? "(?<![A-Za-z0-9_])" : "") + flexibleMixedSource(w) + (/[A-Za-z0-9_]$/.test(w) ? "(?![A-Za-z0-9_])" : "");
const buildRe = (keys) => (keys.length ? new RegExp(keys.map(boundedSrc).join("|"), "gi") : null);
function buildMatcher(keys) {
  if (!keys || !keys.length) return null;
  if (globalThis.LexisTermMatcher?.createTermMatcher) return globalThis.LexisTermMatcher.createTermMatcher(keys);
  return buildRe(keys);
}
function matcherTest(active, text) {
  if (!active || !text) return false;
  if (typeof active.findMatches === "function") return active.test(text);
  active.lastIndex = 0;
  return active.test(text);
}
function matcherFind(active, text) {
  if (!active || !text) return [];
  if (typeof active.findMatches === "function") return active.findMatches(text);
  const found = [];
  active.lastIndex = 0;
  let match;
  while ((match = active.exec(text))) {
    found.push({ start: match.index, end: match.index + match[0].length, key: resolveMatchKey(match[0]) });
    if (!match[0].length) active.lastIndex++;
  }
  return found;
}
function isFlexOrGridParent(element) {
  if (!element || element.nodeType !== 1 || typeof getComputedStyle !== "function") return false;
  const display = getComputedStyle(element).display || "";
  return display === "flex" || display === "inline-flex" || display === "grid" || display === "inline-grid";
}
const resolveFrom = (map, value) => {
  const key = String(value || "").toLowerCase();
  return (map && (map.get(key) || map.get(compactMixedSpacing(key)))) || key;
};
const resolveKnownKey = (value) => resolveFrom(knownKeyByCompact, value);
const resolveMatchKey = (value) => resolveFrom(matchKeyByCompact, value);

// ---- 句子抽取(按标点切,跟 Obsidian 端「出现过的地方」一致) ----
const SENT_SEP = /[.!?。!?…\n]/;
function extractSentence(text, idx) {
  if (!text) return "";
  let start = 0, end = text.length;
  for (let i = Math.min(idx, text.length - 1); i >= 0; i--) if (SENT_SEP.test(text[i])) { start = i + 1; break; }
  for (let i = idx; i < text.length; i++) if (SENT_SEP.test(text[i])) { end = i + 1; break; }
  return text.slice(start, end).trim().replace(/\s+/g, " ");
}
function blockOf(node) {
  let el = node.nodeType === 3 ? node.parentElement : node;
  while (el && el.parentElement && !/^(P|LI|TD|TH|BLOCKQUOTE|SECTION|ARTICLE|FIGCAPTION|DD|H[1-6]|DIV)$/.test(el.tagName)) el = el.parentElement;
  return el;
}
function sentenceAroundAnchor(anchor) {
  const node = anchor.node || anchor;
  const block = blockOf(node);
  const offset = anchor.startOffset || 0;
  if (globalThis.LexisWebMath) return LexisWebMath.sentence(block || node, node, offset);
  const text = (block ? block.textContent : node.textContent) || "";
  const idx = anchor.node ? offset + (block ? Math.max(0, text.indexOf(node.textContent)) : 0) : text.indexOf(anchor.textContent);
  return extractSentence(text, idx < 0 ? 0 : idx);
}
function sentenceFromSelection(sel) {
  try {
    const node = sel.anchorNode;
    const block = blockOf(node);
    if (globalThis.LexisWebMath) return LexisWebMath.sentence(block || node, node, sel.anchorOffset || 0);
    const text = (block ? block.textContent : (node && node.textContent)) || "";
    const probe = (sel.toString() || "").trim();
    const idx = probe ? text.indexOf(probe) : (sel.anchorOffset || 0);
    return extractSentence(text, idx < 0 ? (sel.anchorOffset || 0) : idx);
  } catch (e) { return (sel.toString() || "").trim(); }
}

// ---- 提示条 ----
function toast(text, ok) {
  const t = document.createElement("div");
  t.lang = LexisWebI18n.language();
  t.className = "lexis-web-toast" + (ok === false ? " err" : "");
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => { t.style.opacity = "0"; setTimeout(() => t.remove(), 300); }, 1600);
}

async function doAdd(word, sentence, alias, folder, source = { url: location.href, title: document.title }) {
  const payload = { word, sentence, url: source.url, title: source.title };
  if (alias) payload.alias = alias;
  if (folder) payload.folder = folder;
  let r;
  try { r = await chrome.runtime.sendMessage({ type: "add", payload }); }
  catch {
    // No response from the extension itself (e.g. a tab left open across a reload).
    // If its worker reached the bridge but Obsidian was offline, it queues the add separately.
    toast(webT("refreshPage"), false);
    return null;
  }
  if (r && r.ok) {
    if (r.queued) {
      toast(webT("queued", { count: r.pending }), true);
    } else {
      detailCache.delete((word || "").toLowerCase());
      if (alias) detailCache.delete(alias.toLowerCase());
      toast(r.dup ? webT("duplicate") : r.created ? alias ? webT("aliasAdded", { alias, entry: r.word }) : webT("entryCreated", { entry: r.word }) : webT("sourceAdded", { entry: r.word }), true);
      if (r.created || alias) {
        // Optimistically paint just the newly visible word; sync will reconcile metadata.
        const immediateKey = String(alias || r.word || word).toLowerCase();
        knownKeys.add(immediateKey);
        const responseFile = String(r.file || "");
        const slash = responseFile.lastIndexOf("/");
        const responseFolder = slash > 0 ? responseFile.slice(0, slash) : folder;
        if (isDictionaryVisible(currentSite, responseFolder, styleCfg?.dicts || [], siteDictionaryVisibility, r.dictionaries, styleCfg?.collections) && !keySet.has(immediateKey)) {
          keySet.add(immediateKey);
          knownKeyByCompact.set(immediateKey, immediateKey);
          matchKeyByCompact.set(immediateKey, immediateKey);
          const compact = compactMixedSpacing(immediateKey);
          if (!knownKeyByCompact.has(compact)) knownKeyByCompact.set(compact, immediateKey);
          if (!matchKeyByCompact.has(compact)) matchKeyByCompact.set(compact, immediateKey);
          regex = buildMatcher([...keySet].sort((a, b) => b.length - a.length));
          if (cfg?.highlight) updateNewHighlights([immediateKey]);
        }
      }
      if (r.created || alias) { try { await chrome.runtime.sendMessage({ type: "sync" }); } catch (e) {} }
    }
  } else {
    toast(r && r.error === "bad-token" ? webT("badToken") : webT("addFailed"), false);
  }
  return r;
}

function applyTheme() {
  const root = document.documentElement;
  const color = (styleCfg && styleCfg.highlightColor) || cfg.color || "#7c5cff";
  root.style.setProperty("--lexis-web-color", color);
  root.setAttribute("data-lexis-style", (styleCfg && styleCfg.highlightStyle) || cfg.style || "wavy");
}

// 根据颜色亮度返回黑/白文字色
function textColorFor(bg) {
  let hex = bg;
  if (hex.startsWith("color-mix")) { const m = /#([0-9a-fA-F]{6})/.exec(hex); hex = m ? "#" + m[1] : "#7c5cff"; }
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return "#fff";
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return (r * 0.299 + g * 0.587 + b * 0.114) > 160 ? "#1f2328" : "#fff";
}

// 多标签排除集合(兼容旧的单字段 excludeTag)
function excludeSet() {
  const arr = (styleCfg && styleCfg.excludeTags) || (styleCfg && styleCfg.excludeTag ? [styleCfg.excludeTag] : []);
  return new Set(arr.map((t) => String(t).toLowerCase()));
}

function build(words) {
  allWords = Array.isArray(words) ? words : [];
  keySet = new Set();
  knownKeys = new Set();
  keyMeta = new Map();
  excludedKeys = new Set();
  knownKeyByCompact = new Map();
  matchKeyByCompact = new Map();
  const exSet = excludeSet();
  const keys = [];
  for (const x of allWords) {
    const k = (x.k || "").toLowerCase();
    if (k.length < 2 && !/[^\x00-\x7f]/.test(k)) continue; // 英文单字母跳过,单个汉字保留
    knownKeys.add(k);
    knownKeyByCompact.set(k, k);
    const compact = compactMixedSpacing(k);
    if (!knownKeyByCompact.has(compact)) knownKeyByCompact.set(compact, k);
    const tags = (x.t || []).map((t) => String(t).toLowerCase());
    const meta = keyMeta.get(k) || {};
    meta.tags = tags;
    if (x.f) meta.folder = x.f;
    if (x.c) meta.color = x.c;
    if (Number.isFinite(Number(x.o))) meta.opacity = Number(x.o);
    meta.visible = x.v !== false;
    if (x.s) meta.style = x.s;
    keyMeta.set(k, meta);
    if (exSet.size && tags.some((t) => exSet.has(t))) { excludedKeys.add(k); continue; }
    if (!isDictionaryVisible(currentSite, x.f, styleCfg?.dicts || [], siteDictionaryVisibility, x.d, styleCfg?.collections)) continue;
    keySet.add(k);
    matchKeyByCompact.set(k, k);
    if (!matchKeyByCompact.has(compact)) matchKeyByCompact.set(compact, k);
    keys.push(k);
  }
  keys.sort((a, b) => b.length - a.length);
  regex = buildMatcher(keys);
}

// 某个词所属词典(文件夹)的专属高亮色;支持子文件夹归入父词典,取最长匹配
function dictColorFor(key) {
  if (!styleCfg || !styleCfg.dictColors || !keyMeta) return null;
  const wf = keyMeta.get(key)?.folder;
  if (!wf) return null;
  const map = styleCfg.dictColors;
  if (map[wf]) return map[wf];
  let best = null, bestLen = -1;
  for (const df in map) {
    if (df && (wf === df || wf.startsWith(df + "/")) && df.length > bestLen) { best = map[df]; bestLen = df.length; }
  }
  return best;
}

// 对标 Obsidian 的 inlineStyleForEntry:词典色/标签规则 → 颜色/线型,带透明度
function inlineStyleFor(key) {
  const meta = keyMeta?.get(key);
  if (meta?.visible === false) return "text-decoration-line:none;background:none";
  // 用户关了「使用 Obsidian 标签着色」→ 只用全局色
  if (cfg.useObsidianStyle === false || !styleCfg) {
    let c = cfg.color || "#7c5cff";
    const s = cfg.style || "wavy";
    const a = (cfg.opacity != null ? cfg.opacity : 100) / 100;
    if (a < 1) c = `color-mix(in srgb, ${c} ${Math.round(a * 100)}%, transparent)`;
    if (s === "background") return `background-color:${c};border-radius:3px;text-decoration-line:none`;
    const line = s === "underline" ? "solid" : "wavy";
    return `text-decoration-line:underline;text-decoration-style:${line};text-decoration-color:${c};text-underline-offset:2px`;
  }
  // 颜色/线型优先用服务端按「标签规则 > 词典色 > 全局」算好的值(与 ob 完全一致);没有则客户端兜底解析
  let color = meta?.color;
  let styleKind = meta?.style;
  if (!color) {
    const tags = meta?.tags || [];
    color = dictColorFor(key) || styleCfg.highlightColor || cfg.color || "#7c5cff";
    const rules = styleCfg.tagRules || [];
    if (tags.length && rules.length) {
      const rule = rules.find((r) => r.tag && tags.includes(r.tag.toLowerCase()));
      if (rule) { if (rule.color) color = rule.color; if (rule.style && !styleKind) styleKind = rule.style; }
    }
  }
  if (!styleKind) styleKind = styleCfg.highlightStyle || cfg.style || "wavy";
  const alpha = meta?.opacity ?? styleCfg.highlightOpacity ?? 1;
  if (alpha < 1) color = `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
  if (styleKind === "background") return `background-color:${color};border-radius:3px;text-decoration-line:none`;
  const line = styleKind === "underline" ? "solid" : "wavy";
  return `text-decoration-line:underline;text-decoration-style:${line};text-decoration-color:${color};text-underline-offset:2px`;
}

function wrap(textNode) {
  if (!textNode?.parentNode || isFlexOrGridParent(textNode.parentElement)) return;
  const text = textNode.nodeValue;
  const matches = matcherFind(regex, text);
  if (!matches.length) return;
  let last = 0, found = false;
  const frag = document.createDocumentFragment();
  for (const match of matches) {
    const key = keySet.has(match.key) ? match.key : resolveMatchKey(text.slice(match.start, match.end));
    if (!keySet.has(key)) continue;
    found = true;
    if (match.start > last) frag.appendChild(document.createTextNode(text.slice(last, match.start)));
    // Use a custom inline tag so host-page `span` CSS rules never alter typography or layout.
    const mark = document.createElement("lexis-hl");
    mark.className = HL;
    mark.dataset.k = key;
    mark.textContent = text.slice(match.start, match.end);
    mark.setAttribute("style", inlineStyleFor(key));
    frag.appendChild(mark);
    last = match.end;
  }
  if (!found) return;
  if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
  Node.prototype.replaceChild.call(textNode.parentNode, frag, textNode);
}
