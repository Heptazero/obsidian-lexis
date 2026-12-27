"use strict";

// ---- 悬停卡 ----
let hoverTimer = null, hoverTarget = null;
function cancelHighlightHover() { clearTimeout(hoverTimer); hoverTimer = null; hoverTarget = null; }
function removePop() {
  cancelHighlightHover();
  cancelHide();
  pop?.lexisCurveCleanup?.();
  pop?.lexisMenuCleanup?.();
  if (popHost) popHost.remove();
  popHost = null; pop = null; currentSpan = null;
}
function cancelHide() { clearTimeout(hideTimer); hideTimer = null; }
function scheduleHide() {
  cancelHide();
  hideTimer = setTimeout(() => {
    hideTimer = null;
    if (pop?.dataset.lexisResizing !== "1") removePop();
  }, 220);
}

function attachPopoverResize(box, anchor) {
  if (window.matchMedia?.("(pointer: coarse)").matches) return;
  const handle = document.createElement("div");
  handle.className = "lexis-web-resize";
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-label", webT("resize"));
  handle.title = webT("resize");
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    cancelHide();
    const start = box.getBoundingClientRect();
    const startHeight = box.style.height;
    const startMaxHeight = box.style.maxHeight;
    const startX = event.clientX;
    const startY = event.clientY;
    box.dataset.lexisResizing = "1";
    try { handle.setPointerCapture(event.pointerId); } catch (_error) {}
    const resize = (move) => {
      const maxWidth = Math.max(260, window.innerWidth - start.left - 10);
      const maxHeight = Math.max(160, window.innerHeight - start.top - 10);
      const width = Math.max(260, Math.min(maxWidth, start.width + move.clientX - startX));
      const height = Math.max(160, Math.min(maxHeight, start.height + move.clientY - startY));
      box.style.width = width + "px";
      box.style.height = height + "px";
      box.style.maxHeight = height + "px";
    };
    const finish = (cancelled) => {
      handle.removeEventListener("pointermove", resize);
      handle.removeEventListener("pointerup", onPointerUp);
      handle.removeEventListener("pointercancel", onPointerCancel);
      delete box.dataset.lexisResizing;
      if (cancelled) {
        box.style.width = start.width + "px";
        box.style.height = startHeight;
        box.style.maxHeight = startMaxHeight;
      } else {
        const result = box.getBoundingClientRect();
        popoverSize = { width: Math.round(result.width), height: Math.round(result.height) };
        box.style.height = "";
        box.style.maxHeight = popoverSize.height + "px";
        void chrome.storage.local.set({ popoverSize });
      }
      position(popHost, anchor);
    };
    const onPointerUp = () => finish(false);
    const onPointerCancel = () => finish(true);
    handle.addEventListener("pointermove", resize);
    handle.addEventListener("pointerup", onPointerUp);
    handle.addEventListener("pointercancel", onPointerCancel);
  });
  box.appendChild(handle);
}

async function showPop(span) {
  const key = highlightKey(span);
  if (pop && pop.dataset.k === key && (!span.node || currentSpan === span)) { cancelHide(); return; }
  const cardSheet = await popoverSheet().catch(() => null);
  if (!cardSheet) return;
  if (hoverTarget !== span || !span.isConnected) return;
  removePop();
  if (document.hidden) return;
  currentSpan = span;
  popHost = document.createElement("lexis-web-popover");
  popHost.lang = LexisWebI18n.language();
  popHost.style.cssText = "position:absolute;z-index:2147483647;display:block;";
  const shadow = popHost.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [cardSheet];
  pop = document.createElement("div");
  pop.className = "lexis-web-pop";
  pop.lexisContext = { source: LexisWebSource.capture(span.node || span), sentence: sentenceAroundAnchor(span) };
  pop.dataset.k = key;
  pop.innerHTML = '<div class="lexis-web-pop-scroll"><div class="lexis-web-pop-title"></div><div class="lexis-web-pop-corner"></div><div class="lexis-web-pop-meta"></div><div class="lexis-web-pop-body"></div></div>';
  pop.querySelector(".lexis-web-pop-title").textContent = span.textContent;
  pop.addEventListener("mouseenter", () => { cancelHide(); cancelHighlightHover(); });
  pop.addEventListener("mouseleave", scheduleHide);
  shadow.appendChild(pop);
  document.body.appendChild(popHost);
  const width = Math.max(260, Number(popoverSize && popoverSize.width) || Number(styleCfg && styleCfg.popoverWidth) || 460);
  const height = Math.max(160, Number(popoverSize && popoverSize.height) || Number(styleCfg && styleCfg.popoverMaxHeight) || 420);
  const fontSize = Math.max(11, Number(styleCfg && styleCfg.popoverFontSize) || 14);
  pop.style.setProperty("--lexis-popover-width", width + "px");
  pop.style.setProperty("--lexis-popover-height", height + "px");
  pop.style.setProperty("--lexis-popover-font-size", fontSize + "px");
  pop.style.width = width + "px";
  pop.style.maxHeight = height + "px";
  attachPopoverResize(pop, span);
  position(popHost, span);
  const box = pop;

  let data = detailCache.get(key);
  if (data && !LexisCurveControls.curveDateIsCurrent(data.html || "")) data = null;
  const loadingTimer = data ? null : setTimeout(() => {
    if (pop === box) box.querySelector(".lexis-web-pop-body").textContent = webT("loading");
  }, 180);
  if (!data) {
    try { data = await requestWebCard("detail", key); }
    catch (e) { data = { ok: false, error: "disconnected", offline: true }; }
    if (data?.ok && pop === box && !document.hidden) detailCache.set(key, data);
  }
  if (loadingTimer !== null) clearTimeout(loadingTimer);
  if (pop !== box) return;
  renderDetail(pop, data);
  position(popHost, span);
}

function obsidianUri(data) {
  if (!data.vault || !data.file) return null;
  return `obsidian://open?vault=${encodeURIComponent(data.vault)}&file=${encodeURIComponent(data.file)}`;
}

function renderDetail(box, data) {
  box.lexisCurveCleanup?.();
  box.lexisMenuCleanup?.();
  const menuCleanups = [];
  box.lexisMenuCleanup = () => { for (const cleanup of menuCleanups) cleanup(); };
  const titleEl = box.querySelector(".lexis-web-pop-title");
  const cornerEl = box.querySelector(".lexis-web-pop-corner");
  const metaEl = box.querySelector(".lexis-web-pop-meta");
  const body = box.querySelector(".lexis-web-pop-body");
  cornerEl.textContent = "";
  metaEl.textContent = "";
  body.innerHTML = "";
  box.classList.toggle("has-corner-actions", !!(data && data.ok && !data.inline));
  if (!data || !data.ok) {
    if (data?.error === "disconnected") body.textContent = webT("refreshPage");
    else if (data?.error === "request-timeout") body.textContent = webT("cardTimeout");
    else body.textContent = data?.offline ? webT("offline") : webT("notFound");
    return;
  }
  installMathCss(box.getRootNode(), data.mathCss);
  // 标题:点击在 Obsidian 中打开该笔记
  const uri = obsidianUri(data);
  titleEl.textContent = "";
  const primary = data.title || data.base || data.word;
  const secondary = data.subtitle || (data.alias && data.word !== primary ? data.word : data.inline && data.category ? data.category : "");
  if (uri) {
    const a = document.createElement("a");
    a.className = "lexis-web-open";
    a.href = uri;
    a.title = webT("openObsidian");
    const main = document.createElement("span");
    main.className = "lexis-web-title-main";
    main.textContent = primary;
    a.appendChild(main);
    if (secondary) {
      const sub = document.createElement("span");
      sub.className = "lexis-web-title-sub";
      sub.textContent = secondary;
      a.appendChild(sub);
    }
    const pen = document.createElement("span"); pen.className = "lexis-web-pen"; pen.textContent = " ✎";
    a.appendChild(pen);
    titleEl.appendChild(a);
  } else {
    titleEl.textContent = primary;
  }
  if (data.colorName) {
    const color = document.createElement("span");
    const directColor = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(data.colorName);
    color.className = "lexis-web-entry-color" + (directColor ? " is-color-only" : "");
    color.textContent = directColor ? "" : data.colorName;
    color.title = data.colorName;
    titleEl.appendChild(color);
  }
  // 所属文件夹/词典小标;点击可把这个词移到别的词典(只移动文件,正文/批注不变)
  {
    const fp = data.file || "";
    const slash = fp.lastIndexOf("/");
    const dir = slash > 0 ? fp.slice(0, slash) : "";
    const allDicts = (styleCfg && Array.isArray(styleCfg.dicts) ? styleCfg.dicts : []).filter(Boolean);
    const dname = (f) => (String(f).split("/").pop() || f);
    const b = document.createElement("span");
    b.className = "lexis-web-dict";
    b.textContent = dir ? dname(dir) : webT("rootCompact");
    b.title = dir || webT("root");
    const moveKey = data.base || data.word;
    if (!data.inline && allDicts.length > 1) {
      b.classList.add("lexis-web-dict-click");
      b.title = (dir || webT("root")) + " — " + webT("moveHint");
      let listEl = null;
      const closeList = () => { if (listEl) { listEl.remove(); listEl = null; document.removeEventListener("mousedown", onDocDown); } };
      menuCleanups.push(closeList);
      const onDocDown = (e) => { if (listEl && !listEl.contains(e.target) && e.target !== b) closeList(); };
      b.addEventListener("mousedown", (ev) => { ev.preventDefault(); ev.stopPropagation(); });
      b.addEventListener("click", (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        if (listEl) { closeList(); return; }
        listEl = document.createElement("div");
        listEl.className = "lexis-web-tag-list lexis-web-dict-list";
        allDicts.forEach((f) => {
          const it = document.createElement("span");
          it.className = "lexis-web-tag" + (f === dir ? " lexis-web-tag-off" : "");
          it.textContent = dname(f); it.title = f;
          it.addEventListener("mousedown", (e2) => { e2.preventDefault(); e2.stopPropagation(); });
          it.addEventListener("click", async (e2) => {
            e2.stopPropagation();
            if (f === dir) { closeList(); return; }
            closeList();
            const r = await chrome.runtime.sendMessage({ type: "move", payload: { key: moveKey, folder: f } });
            if (r && r.ok) {
              toast(r.reTemplated ? webT("movedTemplate", { folder: dname(f) }) : webT("moved", { entry: data.word, folder: dname(f) }), true);
              const k = (pop && pop.dataset.k) || (data.word || "").toLowerCase();
              detailCache.delete(k);
              // 重新取最新内容(可能重套了模板),就地重渲染卡片;不调 position(),避免卡片跳走
              let fresh; try { fresh = await requestWebCard("detail", k); } catch (_e) {}
              const nd = (fresh && fresh.ok) ? fresh : Object.assign({}, data, { file: r.file });
              detailCache.set(k, nd);
              if (pop && pop.dataset.k === k) renderDetail(pop, nd);
            } else toast(r && r.error === "exists" ? webT("moveExists") : webT("moveFailed"), false);
          });
          listEl.appendChild(it);
        });
        // 挂到悬浮卡根节点(而不是小标 span)并手动定位,避免被卡片正文盖住/裁掉
        const host = pop || b;
        const br = b.getBoundingClientRect();
        const hr = host.getBoundingClientRect();
        listEl.style.left = Math.round(br.left - hr.left) + "px";
        listEl.style.top = Math.round(br.bottom - hr.top + 4) + "px";
        host.appendChild(listEl);
        document.addEventListener("mousedown", onDocDown);
      });
    }
    metaEl.appendChild(b);
  }
  // ➕ 给这个词加出处(抓页面上它所在的那句)
  const addBtn = document.createElement("button");
  addBtn.className = "lexis-web-addbtn";
  addBtn.textContent = webT("addSource");
  addBtn.title = webT("addSourceHint");
  const targetWord = data.base || data.word;
  addBtn.addEventListener("click", async (ev) => {
    ev.preventDefault();
    const sentence = box.lexisContext?.sentence || (currentSpan ? sentenceAroundAnchor(currentSpan) : "");
    addBtn.disabled = true; addBtn.textContent = "…";
    await doAdd(targetWord, sentence, undefined, undefined, box.lexisContext?.source);
    removePop();
  });
  if (!data.inline) metaEl.appendChild(addBtn);
  // ✎ 批注:纯文字写进笔记的 #### 批注 小节
  const noteBtn = document.createElement("button");
  noteBtn.className = "lexis-web-addbtn";
  noteBtn.textContent = "✎";
  noteBtn.title = webT("addNote");
  noteBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    if (body.querySelector(".lexis-web-noterow")) { body.querySelector(".lexis-web-noteinput").focus(); return; }
    const row = document.createElement("div");
    row.className = "lexis-web-noterow";
    const input = document.createElement("input");
    input.className = "lexis-web-noteinput";
    input.placeholder = webT("notePlaceholder");
    const save = async () => {
      const text = input.value.trim();
      if (!text) { row.remove(); return; }
      input.disabled = true;
      try {
        const r = await chrome.runtime.sendMessage({ type: "note", payload: { key: targetWord, note: text } });
        if (r && r.ok) { toast(webT("noteAdded", { entry: data.word }), true); detailCache.delete((data.word || data.base || "").toLowerCase()); }
        else toast(r && r.error === "not-found" ? webT("notFound") : webT("noteFailed"), false);
      } catch (e) { toast(webT("noteOffline"), false); }
      removePop();
    };
    input.addEventListener("mousedown", (e) => e.stopPropagation());
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } else if (e.key === "Escape") { e.preventDefault(); row.remove(); } });
    row.appendChild(input);
    body.insertBefore(row, body.firstChild);
    input.focus();
  });
  if (!data.inline) cornerEl.appendChild(noteBtn);
  // ✕ 删除按钮
  const delBtn = document.createElement("button");
  delBtn.className = "lexis-web-addbtn lexis-web-addbtn-del";
  delBtn.textContent = "🗑";
  delBtn.title = webT("deleteHint");
  delBtn.addEventListener("click", async (ev) => {
    ev.preventDefault();
    if (!confirm(webT("deleteConfirm", { entry: data.word }))) return;
    delBtn.disabled = true; delBtn.textContent = "…";
    try {
      const r = await chrome.runtime.sendMessage({ type: "delete", key: data.word || data.base });
      if (r && r.ok) {
        detailCache.delete((data.word || data.base || "").toLowerCase());
        await chrome.runtime.sendMessage({ type: "sync" });
        toast(webT("deleted", { entry: r.deleted }), true);
      } else toast(webT("deleteFailed"), false);
    } catch (e) { toast(webT("deleteOffline"), false); }
    removePop();
  });
  if (!data.inline) cornerEl.appendChild(delBtn);
  // ---- 标签管理 ----
  if (!data.inline) {
  const tagWrap = document.createElement("div");
  tagWrap.className = "lexis-web-pop-tags";
  body.appendChild(tagWrap);
  const exSet = excludeSet();
  let bucketEl = null;

  const syncTags = async () => { await chrome.runtime.sendMessage({ type: "sync" }).catch(() => {}); };

  const updateBucket = () => {
    if (!bucketEl) return;
    bucketEl.querySelectorAll(".lexis-web-tag").forEach((p) => {
      const t = p.textContent.replace(/^#/, "");
      p.classList.toggle("lexis-web-tag-off", (data.tags || []).includes(t));
    });
  };

  const addTagPill = (tag) => {
    const s = document.createElement("span");
    s.className = "lexis-web-tag" + (exSet.has(tag.toLowerCase()) ? " lexis-web-tag-excl" : "");
    s.textContent = "#" + tag;
    s.dataset.tag = tag;
    const x = document.createElement("span");
    x.className = "lexis-web-tag-del"; x.textContent = " ×";
    x.addEventListener("mousedown", (ev) => { ev.preventDefault(); ev.stopPropagation(); });
    x.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const r = await chrome.runtime.sendMessage({ type: "tag", payload: { key: data.word || data.base, tag: tag, action: "remove" } });
      if (r && r.ok) {
        data.tags = r.tags; detailCache.delete((data.word || data.base || "").toLowerCase());
        syncTags();
        s.remove();
        updateBucket();
      }
    });
    s.appendChild(x);
    tagWrap.insertBefore(s, tagWrap.querySelector(".lexis-web-tag-pick"));
  };

  // 现有标签
  if (data.tags) for (const t of data.tags) addTagPill(t);

  // + 选择器(始终在末尾)
  const pick = document.createElement("div");
  pick.className = "lexis-web-tag-pick";
  const header = document.createElement("span");
  header.className = "lexis-web-tag lexis-web-tag-add";
  header.textContent = (data.tags && data.tags.length > 0) ? "+" : webT("tag");
  const closeBucket = () => { bucketEl?.remove(); bucketEl = null; document.removeEventListener("mousedown", closer); };
  const closer = (e) => { if (bucketEl && !bucketEl.contains(e.target) && e.target !== header) closeBucket(); };
  menuCleanups.push(closeBucket);
  header.addEventListener("mousedown", (ev) => { ev.preventDefault(); ev.stopPropagation(); });
  header.addEventListener("click", async (ev) => {
    ev.stopPropagation();
    if (bucketEl) { closeBucket(); return; }
    const known = new Set(); for (const w of allWords) for (const t of (w.t || [])) known.add(t);
    bucketEl = document.createElement("div");
    bucketEl.className = "lexis-web-tag-list";
    for (const t of [...known].sort()) {
      const p = document.createElement("span");
      p.className = "lexis-web-tag" + ((data.tags || []).includes(t) ? " lexis-web-tag-off" : "");
      p.textContent = "#" + t;
      p.addEventListener("mousedown", (ev) => { ev.preventDefault(); ev.stopPropagation(); });
      p.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        if ((data.tags || []).includes(t)) {
          const r = await chrome.runtime.sendMessage({ type: "tag", payload: { key: data.word || data.base, tag: t, action: "remove" } });
          if (r && r.ok) {
            data.tags = r.tags; detailCache.delete((data.word || data.base || "").toLowerCase());
            syncTags();
            const pill = tagWrap.querySelector('[data-tag="'+t+'"]');
            if (pill) pill.remove();
            updateBucket();
          }
        } else {
          const r = await chrome.runtime.sendMessage({ type: "tag", payload: { key: data.word || data.base, tag: t, action: "add" } });
          if (r && r.ok) {
            data.tags = r.tags; detailCache.delete((data.word || data.base || "").toLowerCase());
            syncTags();
            addTagPill(t);
            updateBucket();
          }
        }
      });
      bucketEl.appendChild(p);
    }
    document.addEventListener("mousedown", closer);
    pick.appendChild(bucketEl);
  });
  pick.appendChild(header);
  tagWrap.appendChild(pick);
  }
  const content = document.createElement("div");
  content.className = "lexis-web-pop-content";
  if (data.html && data.html.trim()) content.innerHTML = data.html;
  else content.textContent = (data.meaning || data.markdown || "").trim() || webT("emptyEntry");
  if (cfg.showMemoryCurve === false) {
    content.querySelectorAll(".lexis-web-curve").forEach((curve) => {
      const title = curve.previousElementSibling;
      if (title?.classList.contains("lexis-web-sec")) title.remove();
      curve.remove();
    });
  }
  body.appendChild(content);
  LexisCurveControls.attachBrowserCurves(box, content, () => requestWebCard("detail", box.dataset.k), (fresh) => { if (box.isConnected) { detailCache.set(box.dataset.k, fresh); renderDetail(box, fresh); } });

  if (data.extraHtml && data.extraHtml.trim()) {
    const extra = document.createElement("div");
    extra.className = "lexis-web-pop-extra";
    extra.innerHTML = data.extraHtml;
    body.appendChild(extra);
  }
  loadOccurrences(box, box.dataset.k);
}

async function loadOccurrences(box, key) {
  const placeholders = [...box.querySelectorAll(".lexis-web-occ-pending")];
  if (!placeholders.length) return;
  const retry = async () => {
    for (const el of placeholders) { el.textContent = webT("loadingOccurrences"); el.removeAttribute("role"); el.removeAttribute("tabindex"); el.onclick = null; el.onkeydown = null; }
    let result;
    try { result = await requestWebCard("occurrences", key); }
    catch (_error) { result = { ok: false, error: "offline" }; }
    if (!box.isConnected || box.dataset.k !== key) return;
    if (result?.ok) {
      installMathCss(box.getRootNode(), result.mathCss);
      for (const el of placeholders) {
        if (!el.isConnected) continue;
        const fragment = document.createElement("div");
        fragment.innerHTML = result.html || "";
        el.replaceWith(...fragment.childNodes);
      }
      if (popHost && currentSpan) position(popHost, currentSpan);
    } else {
      for (const el of placeholders) {
        if (!el.isConnected) continue;
        el.textContent = webT("retryOccurrences");
        el.setAttribute("role", "button");
        el.setAttribute("tabindex", "0");
        el.onclick = retry;
        el.onkeydown = (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); void retry(); } };
      }
    }
  };
  await retry();
}

function position(box, span) {
  if (!span || !span.isConnected) return; // span 被重新高亮拆掉后别把卡片定位到角落
  const r = span.getBoundingClientRect();
  const bw = box.offsetWidth || 320, bh = box.offsetHeight || 80;
  let left = r.left + window.scrollX;
  let top = r.bottom + window.scrollY + 6;
  if (left + bw > window.scrollX + document.documentElement.clientWidth - 8) left = window.scrollX + document.documentElement.clientWidth - bw - 8;
  if (r.bottom + bh + 12 > document.documentElement.clientHeight) top = r.top + window.scrollY - bh - 6;
  box.style.left = Math.max(8, left) + "px";
  box.style.top = Math.max(8, top) + "px";
}

function highlightKey(target) { return target.key ?? target.dataset.k; }
function queueHighlightHover(t) {
  cancelHide();
  if (pop && pop.dataset.k === highlightKey(t) && (!t.node || currentSpan === t)) {
    cancelHighlightHover();
    return;
  }
  if (hoverTarget === t) return;
  clearTimeout(hoverTimer);
  hoverTarget = t;
  // 快速掠过高亮时不启动详情渲染；用户真正停住后再请求。
  const delay = Math.max(120, Number(styleCfg && styleCfg.hoverDelayMs) || 0);
  const open = () => { hoverTimer = null; if (hoverTarget === t && t.isConnected) showPop(t); };
  if (delay) hoverTimer = setTimeout(open, delay); else open();
}
function leaveLoopbackHighlight() {
  if (hoverTarget?.node) cancelHighlightHover();
  if (currentSpan?.node && hideTimer === null) scheduleHide();
}
function handleHighlightLeave(e) {
  const t = LexisWebDom.eventHighlight(e);
  if (!(t && t.classList && t.classList.contains(HL))) return;
  if (hoverTarget === t) cancelHighlightHover();
  if (pop && pop.dataset.k === t.dataset.k) scheduleHide();
}
document.addEventListener("mouseout", handleHighlightLeave);
