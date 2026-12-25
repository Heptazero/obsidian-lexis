// Lexis Web —— popup:读写配置、测试连接、同步词库
const { defaultConnection, normalizePort } = globalThis.LexisWebConfig;
const DEFAULT_CFG = { ...defaultConnection, token: "", highlight: true, showMemoryCurve: true, color: "#7c5cff", style: "wavy", useObsidianStyle: true, opacity: 100 };
const $ = (id) => document.getElementById(id);

let cfg = DEFAULT_CFG;
let hasStyleConfig = false;
let saveTimer = null;
let styleCfg = null;
let currentSite = "";
let siteDictionaryVisibility = {};
let manualTerm = null;

function applyLanguage() {
  document.documentElement.lang = LexisWebI18n.setLanguage(cfg.language, styleCfg?.language);
  LexisWebI18n.translate(document);
}
const shortFolder = (folder) => String(folder || "").split("/").pop() || folder;

async function resolveCurrentSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  if (!tab?.id) return null;
  const context = await chrome.tabs.sendMessage(tab.id, { type: "lexis-page-context" }, { frameId: 0 }).catch(() => null);
  return context?.site ? context : null;
}

function renderDictionaries() {
  manualTerm?.update(styleCfg);
  const container = $("dictionaries");
  container.textContent = "";
  $("currentSite").textContent = currentSite || webT("noSite");
  const dictionaries = Array.isArray(styleCfg?.collections) ? styleCfg.collections : (styleCfg?.dicts || []).filter(Boolean).map(folder => ({id:folder,name:shortFolder(folder),folder}));
  if (!currentSite || !dictionaries.length) {
    const empty = document.createElement("div");
    empty.className = "dictionary-empty";
    empty.textContent = dictionaries.length ? webT("noSite") : webT("syncDictionaries");
    container.appendChild(empty);
    return;
  }
  for (const {id,name:label,folder} of dictionaries) {
    const row = document.createElement("label");
    row.className = "dictionary-row";
    row.title = label;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = (siteDictionaryVisibility[currentSite]?.[id] ?? siteDictionaryVisibility[currentSite]?.[folder]) !== false;
    const name = document.createElement("span");
    name.textContent = label;
    input.addEventListener("change", async () => {
      const siteState = { ...(siteDictionaryVisibility[currentSite] || {}) };
      siteState[id] = input.checked;
      siteDictionaryVisibility = { ...siteDictionaryVisibility };
      if (Object.keys(siteState).length) siteDictionaryVisibility[currentSite] = siteState;
      else delete siteDictionaryVisibility[currentSite];
      await chrome.storage.local.set({ siteDictionaryVisibility });
    });
    row.append(input, name);
    container.appendChild(row);
  }
}

async function load() {
  const stored = await chrome.storage.local.get(["cfg", "meta", "pendingAdds", "styleConfig", "siteDictionaryVisibility", "selectionPillOffset", "selectionPillScale", "lastSelectionFolder"]);
  const { cfg: c, meta, pendingAdds, styleConfig } = stored;
  cfg = Object.assign({}, DEFAULT_CFG, c || {});
  const storedPort = cfg.port;
  cfg.port = normalizePort(storedPort);
  if (cfg.port !== storedPort) await chrome.storage.local.set({ cfg });
  styleCfg = styleConfig || null;
  $("language").value = ["en", "zh"].includes(cfg.language) ? cfg.language : "auto";
  applyLanguage();
  hasStyleConfig = !!styleCfg;
  siteDictionaryVisibility = stored.siteDictionaryVisibility || {};
  const page = await resolveCurrentSite();
  currentSite = page?.site || "";
  $("host").value = cfg.host;
  $("port").value = cfg.port;
  $("token").value = cfg.token;
  $("highlight").checked = !!cfg.highlight;
  $("showMemoryCurve").checked = cfg.showMemoryCurve !== false;
  $("style").value = cfg.style;
  $("color").value = cfg.color;
  $("opacity").value = cfg.opacity || 100;
  $("opacityVal").textContent = (cfg.opacity || 100) + "%";
  $("useObsidianStyle").checked = !!(cfg.useObsidianStyle !== false && hasStyleConfig);
  manualTerm = LexisPopupManualTerm.mount($("manualTerm"), {
    pageUrl: page?.url,
    lastFolder: stored.lastSelectionFolder,
    async submit(payload) {
      if (!(await ensureLocalPermission())) return { ok: false, error: "permission" };
      await save();
      return chrome.runtime.sendMessage({ type: "manual-add", payload, language: LexisWebI18n.language() });
    },
    onSaved(folder) {
      void chrome.storage.local.set({ lastSelectionFolder: folder }).catch(() => {});
      void chrome.runtime.sendMessage({ type: "sync" }).then(result => {
        if (result?.ok) renderMeta(result.meta);
      }).catch(() => {});
    },
  });
  toggleObsidianStyle();
  renderDictionaries();
  LexisPillPositionEditor.mount($("pillPosition"), stored.selectionPillOffset,
    (selectionPillOffset) => chrome.storage.local.set({ selectionPillOffset }), stored.selectionPillScale,
    (selectionPillScale) => chrome.storage.local.set({ selectionPillScale }));
  renderMeta(meta, pendingAdds);
  void autoSyncIfStale(meta).then((connected) => { if (connected) void preloadCurrentPage(); });
}

async function preloadCurrentPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  if (tab?.id) await chrome.tabs.sendMessage(tab.id, { type: "lexis-preload-visible" }).catch(() => null);
}

function toggleObsidianStyle() {
  const on = $("useObsidianStyle").checked && hasStyleConfig;
  $("customStyle").style.display = on ? "none" : "";
}

async function autoSyncIfStale(meta) {
  if (!cfg.token) return false;
  let ping;
  try { ping = await chrome.runtime.sendMessage({ type: "ping" }); } catch (e) { return false; }
  if (!ping || !ping.ok) return false;
  if (meta && meta.version === ping.version && meta.count != null && meta.schema === 2) return true;
  const r = await chrome.runtime.sendMessage({ type: "sync" }).catch(() => null);
  if (r && r.ok) {
    const data = await chrome.storage.local.get(["meta", "pendingAdds", "styleConfig"]);
    styleCfg = data.styleConfig || null;
    applyLanguage();
    renderMeta(r.meta, data.pendingAdds);
    hasStyleConfig = !!styleCfg;
    toggleObsidianStyle();
    renderDictionaries();
  }
  return !!(r && r.ok);
}

function renderMeta(meta, pendingAdds) {
  const parts = [];
  if (meta && meta.count != null) {
    const t = meta.syncedAt ? new Date(meta.syncedAt).toLocaleString(LexisWebI18n.language()) : "?";
    parts.push(`${webT("count", { count: meta.count })} · ${t}`);
  } else {
    parts.push(webT("notSynced"));
  }
  if (pendingAdds && pendingAdds.length) {
    parts.push(webT("pending", { count: pendingAdds.length }));
  }
  $("meta").textContent = parts.join(" · ");
}

async function save() {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  cfg = {
    host: $("host").value.trim() || "127.0.0.1",
    port: normalizePort($("port").value),
    token: $("token").value.trim(),
    language: $("language").value,
    highlight: $("highlight").checked,
    showMemoryCurve: $("showMemoryCurve").checked,
    color: $("color").value,
    style: $("style").value,
    opacity: parseInt($("opacity").value, 10) || 100,
    useObsidianStyle: $("useObsidianStyle").checked,
  };
  $("port").value = cfg.port;
  await chrome.storage.local.set({ cfg });
}

function scheduleSave() {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void save(); }, 250);
}

function status(text, cls) {
  const el = $("status");
  el.textContent = text;
  el.className = "status " + (cls || "");
}

// Firefox MV3 安装时不自动授予 host 权限,后台 fetch 本地桥接前需用户点头;
// Chrome 下权限装完就有,此调用静默通过。必须在没有其他 await 的情况下最先调用,否则用户手势失效。
function ensureLocalPermission() {
  if (!chrome.permissions) return Promise.resolve(true);
  const origin = `http://${$("host").value.trim() || "127.0.0.1"}/*`;
  return chrome.permissions.request({ origins: [origin] }).catch(() => false);
}

$("test").addEventListener("click", async () => {
  if (!(await ensureLocalPermission())) { status(webT("localConnectPermission"), "err"); return; }
  await save();
  status(webT("connecting"));
  const r = await chrome.runtime.sendMessage({ type: "ping" }).catch(() => null);
  if (r && r.ok) status(webT("connected", { version: r.version || "?" }), "ok");
  else status(webT("connectionFailed"), "err");
});

$("sync").addEventListener("click", async () => {
  if (!(await ensureLocalPermission())) { status(webT("localSyncPermission"), "err"); return; }
  await save();
  status(webT("syncing"));
  $("sync").disabled = true;
  const r = await chrome.runtime.sendMessage({ type: "sync" }).catch(() => null);
  $("sync").disabled = false;
  if (r && r.ok) {
    const data = await chrome.storage.local.get("styleConfig");
    styleCfg = data.styleConfig || null;
    applyLanguage();
    status(webT("synced", { count: r.meta.count }), "ok");
    renderMeta(r.meta);
    hasStyleConfig = !!styleCfg;
    toggleObsidianStyle();
    renderDictionaries();
    void preloadCurrentPage();
  }
  else if (r && r.error === "bad-token") status(webT("badToken"), "err");
  else status(webT("syncFailed"), "err");
});

function bindEvents() {
  $("language").addEventListener("change", async () => {
    cfg = { ...cfg, language: $("language").value };
    const saved = chrome.storage.local.set({ cfg });
    applyLanguage();
    status("");
    manualTerm?.clearStatus();
    renderDictionaries();
    await saved;
    const { meta, pendingAdds } = await chrome.storage.local.get(["meta", "pendingAdds"]);
    renderMeta(meta, pendingAdds);
  });
  for (const id of ["highlight", "showMemoryCurve", "style", "color"]) $(id).addEventListener("change", save);
  for (const id of ["host", "token"]) $(id).addEventListener("input", scheduleSave);
  $("port").addEventListener("change", save);
  $("token").addEventListener("paste", () => setTimeout(() => { void save(); }, 0));
  $("opacity").addEventListener("input", scheduleSave);
  $("opacity").addEventListener("input", () => { $("opacityVal").textContent = $("opacity").value + "%"; });
  $("useObsidianStyle").addEventListener("change", () => { toggleObsidianStyle(); void save(); });
}

void load().then(bindEvents);
