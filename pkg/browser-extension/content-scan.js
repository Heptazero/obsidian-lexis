"use strict";

// Loopback apps, Gemini and Bilibili can reconcile live text nodes. Do not replace
// their content, even on browsers without native range highlights.
const loopbackHighlight = /^https?:$/.test(location.protocol)
  && (["127.0.0.1", "localhost", "[::1]", "gemini.google.com"].includes(location.hostname)
    || /(?:^|\.)bilibili\.com$/i.test(location.hostname));
const loopbackHighlightName = "lexis-loopback-term";
const loopbackRanges = new Map();
let loopbackPaint;
const pendingHighlightRuns = new Set();
const staleRangeNodes = new WeakSet();
let deferredHighlightChanges;
let clearShadowOnResume = false;

function forgetLoopbackText(node) {
  const previous = loopbackRanges.get(node);
  if (!previous) return;
  for (const { range } of previous.matches) loopbackPaint.delete(range);
  loopbackRanges.delete(node);
}

function pruneLoopbackHighlights() {
  for (const [node, { text }] of loopbackRanges) {
    if (!node.isConnected || node.nodeValue !== text || skip(node)) forgetLoopbackText(node);
  }
  if (currentSpan?.node && !currentSpan.isConnected) removePop();
}

function paintLoopbackText(node, force = false) {
  const registry = globalThis.CSS?.highlights;
  if (!registry || typeof Highlight !== "function" || typeof StaticRange !== "function") return;
  const text = node.nodeValue;
  if (!force && !staleRangeNodes.has(node) && loopbackRanges.get(node)?.text === text) return;
  staleRangeNodes.delete(node);
  forgetLoopbackText(node);
  if (!loopbackPaint) loopbackPaint = new Highlight();
  const entry = { text, matches: [] };
  regex.lastIndex = 0;
  let match;
  // Bound the text references retained on long, continuously updated pages.
  while (loopbackPaint.size < 4000 && (match = regex.exec(text))) {
    const key = resolveMatchKey(match[0]);
    if (!keySet.has(key) || inlineStyleFor(key) === "text-decoration-line:none;background:none") continue;
    const range = new StaticRange({
      startContainer: node, endContainer: node,
      startOffset: match.index, endOffset: match.index + match[0].length,
    });
    loopbackPaint.add(range);
    entry.matches.push({
      key, node, range, startOffset: range.startOffset, textContent: match[0],
      get isConnected() {
        return node.isConnected && node.nodeValue === text && loopbackRanges.get(node) === entry && !skip(node);
      },
      getBoundingClientRect() { return this.domRange().getBoundingClientRect(); },
      domRange() {
        const live = document.createRange();
        live.setStart(node, range.startOffset);
        live.setEnd(node, range.endOffset);
        return live;
      },
    });
  }
  if (!entry.matches.length) return;
  loopbackRanges.set(node, entry);
  if (registry.get(loopbackHighlightName) !== loopbackPaint) registry.set(loopbackHighlightName, loopbackPaint);
}

function clearLoopbackHighlights() {
  const registry = globalThis.CSS?.highlights;
  if (loopbackPaint && registry?.get(loopbackHighlightName) === loopbackPaint) registry.delete(loopbackHighlightName);
  loopbackPaint = undefined;
  loopbackRanges.clear();
  if (currentSpan?.node) removePop();
}

function loopbackMatchAt(event, path) {
  const { clientX: x, clientY: y } = event;
  const shadowRoots = path.filter(LexisWebDom.shadowHost);
  const caret = document.caretPositionFromPoint?.(x, y, { shadowRoots });
  const fallback = caret ? null : document.caretRangeFromPoint?.(x, y);
  const node = caret?.offsetNode || fallback?.startContainer;
  const entry = loopbackRanges.get(node);
  if (!entry) return null;
  const offset = caret?.offset ?? fallback.startOffset;
  for (const match of entry.matches) {
    if (offset < match.startOffset || offset > match.range.endOffset || !match.isConnected) continue;
    // A caret can snap to nearby text even outside the painted word.
    for (const rect of match.domRange().getClientRects()) {
      if (x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom) return match;
    }
  }
  return null;
}

if (loopbackHighlight) {
  document.addEventListener("mousemove", (event) => {
    if (!cfg?.highlight || document.hidden || pointerSelecting || (event.buttons & 1) || !loopbackRanges.size) return;
    const path = event.composedPath();
    if (popHost && path.includes(popHost)) return;
    const match = loopbackMatchAt(event, path);
    if (match && !hasExpandedSelection(pageSelection())) queueHighlightHover(match);
    else leaveLoopbackHighlight();
  }, { capture: true, passive: true });
  document.addEventListener("mouseout", (event) => {
    if (!event.relatedTarget) leaveLoopbackHighlight();
  });
}

let highlightSheetPromise;
function installHighlightStyle(root) {
  if (!highlightSheetPromise) highlightSheetPromise = loadExtensionSheet("highlight.css").catch((error) => {
    highlightSheetPromise = null;
    throw error;
  });
  void highlightSheetPromise.then((sheet) => {
    if (root.host.isConnected && !root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  }).catch(() => {});
}

const pageScope = LexisWebDom.createScope({
  onRoot(root) { installHighlightStyle(root); pendingRoots.add(root); scheduleScan(); },
  onMutations(mutations) {
    for (const mu of mutations) {
      if (mu.type === "attributes") {
        if (mu.target.isConnected && !skip(mu.target)) pendingRoots.add(mu.target);
        continue;
      }
      if (mu.type === "characterData") {
        if (mu.target.isConnected && !skip(mu.target) && mu.target.parentElement) pendingRoots.add(mu.target.parentElement);
        continue;
      }
      for (const node of mu.addedNodes) {
        if (!node.isConnected || skip(node)) continue;
        if (node.nodeType === 1) pendingRoots.add(node);
        else if (node.nodeType === 3 && node.parentElement) pendingRoots.add(node.parentElement);
      }
    }
    if (pendingRoots.size || (loopbackHighlight && loopbackRanges.size)) scheduleScan();
  },
  onSelectionChange: () => handleSelectionChange(),
  onScroll: () => { hideSelBtn(); removePop(); },
  onHover: (event) => handleHighlightHover(event),
  onLeave: (event) => handleHighlightLeave(event),
});

function handleHighlightHover(event) {
  if (document.hidden) return;
  pageScope.discoverEventRoots(event);
  const target = LexisWebDom.eventHighlight(event);
  if (!target || pointerSelecting || (event.buttons & 1) || hasExpandedSelection(pageSelection())) return;
  queueHighlightHover(target);
}
document.addEventListener("mouseover", handleHighlightHover);

function pageSelection() { return LexisWebDom.selection([...pageScope.roots(), ...(popHost?.shadowRoot ? [popHost.shadowRoot] : [])]); }
function skip(node) { return LexisWebDom.ignored(node, true); }

function scan(root, probe = regex, repaint = false) {
  if (document.hidden) return;
  const shadows = pageScope.discover(root);
  if (!regex || !probe || !cfg?.highlight) return;
  const selection = pageSelection();
  for (const tree of [root, ...shadows]) {
    const walker = document.createTreeWalker(tree, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (!n.nodeValue || (n.nodeValue.length < 2 && !/[^\x00-\x7f]/.test(n.nodeValue)) || skip(n)) return NodeFilter.FILTER_REJECT;
        if (selectionIntersectsNode(selection, n)) {
          if (n.parentNode) selectionDeferredRoots.add(n.parentNode);
          return NodeFilter.FILTER_REJECT;
        }
        probe.lastIndex = 0;
        return probe.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const targets = [];
    let node;
    while ((node = walker.nextNode())) targets.push(node);
    for (const target of targets) {
      if (loopbackHighlight) paintLoopbackText(target, repaint);
      else wrap(target);
    }
  }
}

// Rebuild only contiguous text/owned-marker runs that contain a removed word
// or where a new longer word crosses an existing marker. Leave other nodes alone.
function rebuildHighlightRuns(parent, probe, removed, selection, force = false) {
  let run = [];
  const flush = () => {
    const nodes = run; run = [];
    const spans = nodes.filter((node) => node.nodeType === 1);
    if (!spans.length) return;
    const text = nodes.map((node) => node.textContent).join("");
    let affected = force || spans.some((span) => removed.has(span.dataset.k));
    if (!affected && probe) {
      const ranges = [];
      let offset = 0;
      for (const node of nodes) {
        const end = offset + node.textContent.length;
        if (node.nodeType === 1) ranges.push([offset, end]);
        offset = end;
      }
      probe.lastIndex = 0;
      let match;
      while ((match = probe.exec(text))) {
        if (ranges.some(([start, end]) => match.index < end && match.index + match[0].length > start)) {
          affected = true;
          break;
        }
      }
    }
    if (!affected) return;
    if (nodes.some((node) => selectionIntersectsNode(selection, node))) { pendingHighlightRuns.add(parent); return; }
    const joined = document.createTextNode(text);
    nodes[0].before(joined);
    for (const node of nodes) node.remove();
    if (regex && !skip(joined)) wrap(joined);
  };
  for (const node of [...parent.childNodes]) {
    if (node.nodeType === 3 || (node.nodeType === 1 && node.classList?.contains(HL))) run.push(node);
    else flush();
  }
  flush();
}

function flushDeferredHighlightRuns() {
  if (!pendingHighlightRuns.size) return;
  const selection = pageSelection();
  if (hasExpandedSelection(selection)) return;
  const parents = [...pendingHighlightRuns];
  pendingHighlightRuns.clear();
  for (const parent of parents) if (parent.isConnected && cfg?.highlight) rebuildHighlightRuns(parent, null, new Set(), selection, true);
}

function updateNewHighlights(keys) {
  reconcileHighlights(new Set(), keys);
}

function reconcileHighlights(removed, changed) {
  if (!cfg?.highlight) return;
  if (document.hidden) {
    deferredHighlightChanges ||= new Map();
    for (const key of removed) deferredHighlightChanges.set(key, false);
    for (const key of changed) deferredHighlightChanges.set(key, true);
    return;
  }
  const probe = buildRe([...changed].sort((a, b) => b.length - a.length));
  if (loopbackHighlight) {
    for (const [node, entry] of [...loopbackRanges]) {
      if (entry.matches.some((match) => removed.has(match.key))) {
        forgetLoopbackText(node);
        if (node.isConnected && regex && !skip(node)) paintLoopbackText(node);
      } else if (probe) {
        probe.lastIndex = 0;
        if (probe.test(entry.text)) staleRangeNodes.add(node);
      }
    }
    pruneLoopbackHighlights();
    if (probe) scan(document.body, probe, true);
    return;
  }
  const selection = pageSelection(), parents = new Set();
  for (const span of pageScope.queryAll(`.${HL}`)) {
    if (span.parentNode && (probe || removed.has(span.dataset.k))) parents.add(span.parentNode);
    if (!keySet.has(span.dataset.k)) continue;
    const style = inlineStyleFor(span.dataset.k);
    if (span.getAttribute("style") !== style) span.setAttribute("style", style);
  }
  for (const parent of parents) if (parent.isConnected) rebuildHighlightRuns(parent, probe, removed, selection);
  if (probe) scan(document.body, probe);
  startObserver();
}

function unwrapAll() {
  pendingHighlightRuns.clear();
  deferredHighlightChanges = undefined;
  if (loopbackHighlight) { clearLoopbackHighlights(); return; }
  const parents = new Set();
  for (const span of pageScope.queryAll("." + HL)) {
    if (!span.parentNode) continue;
    parents.add(span.parentNode);
    span.replaceWith(document.createTextNode(span.textContent));
  }
  for (const parent of parents) if (parent.isConnected) Node.prototype.normalize.call(parent);
}

function clearDisabledHighlights() {
  unwrapAll();
  // In the background pageScope stopped observing shadow trees. Clear their
  // old markers as soon as the user returns and the roots are known again.
  if (document.hidden && !loopbackHighlight) clearShadowOnResume = true;
}

function scheduleScan() {
  if (document.hidden) { pendingRoots.clear(); return; }
  // Continuous subtitle/chat updates must not postpone this queue indefinitely.
  if (scanTimer === null) scanTimer = setTimeout(flushScan, 120);
}
function flushScan() {
  scanTimer = null;
  if (loopbackHighlight) pruneLoopbackHighlights();
  const roots = [...pendingRoots];
  pendingRoots.clear();
  const queued = new Set(roots);
  // Root discovery also runs while highlighting is disabled: selection-add still works.
  for (const root of roots) {
    if (!root.isConnected) continue;
    let parent = LexisWebDom.parentAcross(root);
    while (parent && !queued.has(parent)) parent = LexisWebDom.parentAcross(parent);
    if (!parent) scan(root);
  }
}
function startObserver() { if (!document.hidden) pageScope.start(); }

function suspendPage() {
  clearTimeout(scanTimer);
  scanTimer = null;
  clearTimeout(selTimer);
  pageScope.stop();
  pendingRoots.clear();
  selectionDeferredRoots.clear();
  pointerSelecting = false;
  hideSelBtn();
  removePop();
  detailCache.clear();
  releaseMathResources();
}
function resumePage() {
  if (!cfg || document.hidden || !document.body) return;
  startObserver();
  if (clearShadowOnResume) { clearShadowOnResume = false; unwrapAll(); }
  if (deferredHighlightChanges) {
    const changes = deferredHighlightChanges;
    deferredHighlightChanges = undefined;
    reconcileHighlights(new Set([...changes].filter(([, visible]) => !visible).map(([key]) => key)),
      [...changes].filter(([, visible]) => visible).map(([key]) => key));
  }
  flushDeferredHighlightRuns();
  pendingRoots.add(document.body);
  scheduleScan();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) suspendPage(); else resumePage(); });
window.addEventListener("pagehide", suspendPage);
window.addEventListener("pageshow", resumePage);

async function preloadVisibleDetails() {
  if (document.hidden) return;
  void popoverSheet().catch(() => null);
  const keys = new Set();
  for (const span of pageScope.queryAll(`.${HL}`)) {
    if (LexisWebDom.ignored(span)) continue;
    const rect = span.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    if (rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) continue;
    const key = span.dataset.k;
    if (!key || detailCache.has(key) || keys.has(key)) continue;
    keys.add(key);
    if (keys.size >= 4) break;
  }
  for (const key of keys) {
    if (document.hidden) break;
    const language = LexisWebI18n.language();
    const result = await requestWebCard("detail", key).catch(() => null);
    if (result?.ok && !document.hidden && language === LexisWebI18n.language()) detailCache.set(key, result);
  }
}
