// Lexis Web —— 后台服务工作者:唯一与本机 Lexis 桥接通信的地方(有 host 权限,绕过页面 CORS/混合内容限制)
// Chrome: service worker 用 importScripts;Firefox: 事件页按 manifest 里的 scripts 顺序先加载 config.js
if (typeof importScripts === "function") importScripts("config.js");
const { defaultConnection, normalizePort } = globalThis.LexisWebConfig;
const DEFAULT_CFG = { ...defaultConnection, token: "", highlight: true, showMemoryCurve: true, color: "#7c5cff", style: "wavy" };
const REQUEST_TIMEOUT_MS = 15000;
const OCCURRENCE_TIMEOUT_MS = 30000;
const inFlight = new Map();
const lowPriorityQueue = [];
const pendingPromotions = new Map();
let activeHighPriority = 0;
let activeLowPriority = 0;

function drainLowPriority() {
  while (activeHighPriority === 0 && activeLowPriority < 1 && lowPriorityQueue.length) {
    const next = lowPriorityQueue.shift();
    if (!next || next.started) continue;
    next.started = true;
    activeLowPriority++;
    next.run().finally(() => {
      activeLowPriority--;
      drainLowPriority();
    });
  }
}

function schedulePriority(id, priority, task) {
  if (priority !== "low") {
    activeHighPriority++;
    return Promise.resolve().then(task).finally(() => {
      activeHighPriority--;
      drainLowPriority();
    });
  }
  return new Promise((resolve, reject) => {
    const item = {
      started: false,
      run: () => {
        pendingPromotions.delete(id);
        return Promise.resolve().then(task).then(resolve, reject);
      },
    };
    pendingPromotions.set(id, () => {
      if (item.started) return;
      item.started = true;
      const idx = lowPriorityQueue.indexOf(item);
      if (idx >= 0) lowPriorityQueue.splice(idx, 1);
      activeHighPriority++;
      item.run().finally(() => {
        activeHighPriority--;
        drainLowPriority();
      });
    });
    lowPriorityQueue.push(item);
    drainLowPriority();
  });
}

async function getCfg() {
  const { cfg } = await chrome.storage.local.get("cfg");
  const loaded = Object.assign({}, DEFAULT_CFG, cfg || {});
  loaded.port = normalizePort(loaded.port);
  return loaded;
}
function base(cfg) { return `http://${cfg.host}:${cfg.port}`; }

async function fetchJson(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    return await response.json();
  } catch (error) {
    if (error && error.name === "AbortError") throw new Error(timedOut ? "request-timeout" : "request-cancelled");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function api(cfg, path, { query, method = "GET", body, timeoutMs } = {}) {
  const u = new URL(base(cfg) + path);
  if (query) for (const k in query) u.searchParams.set(k, query[k]);
  const headers = {};
  if (cfg.token) headers["X-Lexis-Token"] = cfg.token;
  if (body != null) headers["Content-Type"] = "application/json";
  return fetchJson(u.toString(), {
    method,
    headers,
    body: body == null ? undefined : JSON.stringify(body),
    cache: "no-store",
  }, timeoutMs);
}

function sharedRequest(type, key, request) {
  const id = `${type}:${key}`;
  if (!inFlight.has(id)) {
    const pending = request().finally(() => inFlight.delete(id));
    inFlight.set(id, pending);
  }
  return inFlight.get(id);
}

async function flushPending(cfg) {
  const { pendingAdds } = await chrome.storage.local.get("pendingAdds");
  if (!pendingAdds || !pendingAdds.length) return 0;
  const remaining = [];
  for (const p of pendingAdds) {
    try { await api(cfg, "/add", { method: "POST", body: p }); }
    catch (e) { remaining.push(p); }
  }
  await chrome.storage.local.set({ pendingAdds: remaining });
  return remaining.length;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    let cfg;
    try { cfg = await getCfg(); } catch (e) { sendResponse({ ok: false, error: "no-config" }); return; }
    try {
      if (msg.type === "ping") {
        sendResponse(await fetchJson(`${base(cfg)}/ping`, { cache: "no-store" }));
        return;
      }
      if (msg.type === "sync") {
        const data = await api(cfg, "/words");
        if (data && data.ok) {
          const folderOf = (p) => { if (!p) return ""; const i = p.lastIndexOf("/"); return i > 0 ? p.slice(0, i) : ""; };
          const words = (data.words || []).map((x) => ({ k: x.key, w: x.word, a: !!x.alias, i: !!x.inline, p: x.file || "", t: x.tags || [], f: folderOf(x.file), d: x.dictionaries, c: x.color, o: x.opacity, v: x.visible !== false, s: x.wstyle }));
          const meta = { count: words.length, syncedAt: Date.now(), version: data.version, schema: 2 };
          const styleConfig = data.styleConfig || null;
          await chrome.storage.local.set({ words, meta, styleConfig });
          // 同步成功后重放离线队列
          meta.pending = await flushPending(cfg);
          sendResponse({ ok: true, meta });
        } else sendResponse(data || { ok: false, error: "no-data" });
        return;
      }
      if (msg.type === "detail" || msg.type === "occurrences") {
        const query = { key: msg.key };
        if (msg.language === "en" || msg.language === "zh") query.lang = msg.language;
        const occurrences = msg.type === "occurrences";
        const isLow = msg.priority === "low";
        const flightId = `${msg.type}:${JSON.stringify(query)}`;
        if (!isLow) pendingPromotions.get(flightId)?.();
        const requestQuery = isLow && !occurrences ? { ...query, preload: "1" } : query;
        sendResponse(await sharedRequest(msg.type, JSON.stringify(query), () => schedulePriority(flightId, isLow ? "low" : "high", () => api(cfg, occurrences ? "/occurrences" : "/word",
          { query: requestQuery, timeoutMs: occurrences ? OCCURRENCE_TIMEOUT_MS : REQUEST_TIMEOUT_MS }))));
        return;
      }
      if (msg.type === "delete") {
        sendResponse(await api(cfg, "/word", { method: "DELETE", query: { key: msg.key || "" } }));
        return;
      }
      if (msg.type === "tag") {
        sendResponse(await api(cfg, "/tag", { method: "POST", body: msg.payload || {} }));
        return;
      }
      if (msg.type === "note") {
        sendResponse(await api(cfg, "/note", { method: "POST", body: msg.payload || {} }));
        return;
      }
      if (msg.type === "move") {
        sendResponse(await api(cfg, "/move", { method: "POST", body: msg.payload || {} }));
        return;
      }
      if (msg.type === "encounter") {
        // 被动相遇:低价值信号,离线就静默丢弃,不排队重试(跟 add 不一样,这个不算真数据丢失)
        try {
          sendResponse(await api(cfg, "/encounter", { method: "POST", body: msg.payload || {} }));
        } catch (e) { sendResponse({ ok: false, error: "offline" }); }
        return;
      }
      if (msg.type === "manual-add") {
        const query = msg.language === "en" || msg.language === "zh" ? { lang: msg.language } : undefined;
        sendResponse(await api(cfg, "/manual-add", { method: "POST", body: msg.payload || {}, query }));
        return;
      }
      if (msg.type === "add") {
        try {
          sendResponse(await api(cfg, "/add", { method: "POST", body: msg.payload || {} }));
        } catch (e) {
          // 网络不通(Obsidian 没开):排队,下次同步时自动重放
          const { pendingAdds } = await chrome.storage.local.get("pendingAdds");
          const queue = pendingAdds || [];
          queue.push(msg.payload || {});
          await chrome.storage.local.set({ pendingAdds: queue });
          sendResponse({ ok: true, queued: true, pending: queue.length });
        }
        return;
      }
    } catch (e) {
      sendResponse({ ok: false, error: String((e && e.message) || e), offline: true });
    }
  })();
  return true; // 异步响应
});
