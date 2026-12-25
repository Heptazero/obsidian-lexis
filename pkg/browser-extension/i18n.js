"use strict";

// Shared by the toolbar popup and injected page UI; never change the host page's language.
globalThis.LexisWebI18n = (() => {
  const messages = {
    addEntry: ["添加词条", "Add entry"],
    term: ["词条名", "Term"],
    aliases: ["别名（选填）", "Aliases (optional)"],
    comma: ["用逗号分隔", "Separate with commas"],
    definition: ["解释（选填）", "Definition (optional)"],
    saveTo: ["保存到", "Save to"],
    includeSource: ["附上当前网页作为出处", "Include this page as a source"],
    saveEntry: ["保存词条", "Save entry"],
    host: ["主机", "Host"],
    port: ["端口", "Port"],
    token: ["令牌", "Token"],
    tokenHint: ["从 Lexis 设置复制", "Copy from Lexis settings"],
    test: ["测试", "Test"],
    sync: ["同步", "Sync"],
    highlight: ["在网页上高亮", "Highlight on webpages"],
    showCurve: ["悬浮卡显示记忆曲线", "Show memory curve on hover cards"],
    followStyle: ["跟随 Obsidian 配色", "Use Obsidian styles"],
    style: ["线型", "Highlight style"],
    wavy: ["波浪下划线", "Wavy underline"],
    underline: ["实线下划线", "Solid underline"],
    background: ["背景色", "Background"],
    color: ["颜色", "Color"],
    opacity: ["透明度", "Opacity"],
    resyncStyles: ["修改 Obsidian 样式后，重新同步词库。", "Sync again after changing styles in Obsidian."],
    pillSettings: ["划词药丸位置与大小", "Selection toolbar position and size"],
    pillHint: ["拖动预览调整；仅此浏览器，不与 Obsidian 同步。", "Drag the preview to adjust it. Changes apply only to this browser."],
    previewText: ["选中的文字", "Selected text"],
    dragPill: ["拖动调整弹丸位置，也可使用方向键", "Drag to move the toolbar, or use the arrow keys"],
    pillPreview: ["＋　词典　别名", "＋　Dictionary　Alias"],
    horizontal: ["横向", "Horizontal"],
    vertical: ["纵向", "Vertical"],
    horizontalHint: ["正数向右，负数向左（像素）", "Positive values move right; negative values move left (px)"],
    verticalHint: ["正数向下，负数向上（像素）", "Positive values move down; negative values move up (px)"],
    horizontalLabel: ["横向偏移（像素，正数向右）", "Horizontal offset (px; positive is right)"],
    verticalLabel: ["纵向偏移（像素，正数向下）", "Vertical offset (px; positive is down)"],
    resetPill: ["重置位置与大小", "Reset position and size"],
    size: ["大小", "Size"],
    pillSize: ["药丸大小", "Selection toolbar size"],
    siteDictionaries: ["当前网站词典", "Dictionaries on this site"],
    language: ["界面语言", "Interface language"],
    auto: ["自动（跟随 Obsidian）", "Auto (follow Obsidian)"],
    noSite: ["当前页面不可设置", "Site settings are unavailable on this page"],
    syncDictionaries: ["同步后显示词典", "Sync to see dictionaries"],
    notSynced: ["尚未同步", "Not synced yet"],
    count: ["{count} 个词", "Entries: {count}"],
    pending: ["{count} 条待同步", "Pending sync: {count}"],
    localConnectPermission: ["需要允许访问本地地址后才能连接", "Allow local address access to connect"],
    localSyncPermission: ["需要允许访问本地地址后才能同步", "Allow local address access to sync"],
    connecting: ["连接中…", "Connecting…"],
    connected: ["已连接 · v{version}", "Connected · v{version}"],
    connectionFailed: ["连接失败：请检查 Obsidian、桥接和端口", "Connection failed. Check Obsidian, the bridge, and the port."],
    syncing: ["同步中…", "Syncing…"],
    synced: ["已同步 · {count} 个词", "Synced · entries: {count}"],
    badToken: ["令牌错误", "Invalid token"],
    syncFailed: ["同步失败：请检查 Obsidian 和桥接", "Sync failed. Check Obsidian and the bridge."],
    noPageUrl: ["此页面无法读取网页链接", "The URL is unavailable on this page"],
    noWritableDictionary: ["先同步一个可保存新词的词典。", "Sync a dictionary that can save new entries."],
    adding: ["正在添加…", "Adding…"],
    checkToken: ["令牌错误，请检查连接设置。", "Invalid token. Check your connection settings."],
    updatePlugin: ["请先更新并重载 Obsidian 端 Lexis。", "Update and reload Lexis in Obsidian."],
    localPermission: ["需要允许访问本地地址。", "Allow access to the local address."],
    addTimeout: ["请求超时，请检查笔记是否已创建。", "Request timed out. Check whether the note was created."],
    addFailed: ["添加失败，请检查 Obsidian 和桥接连接。", "Could not add the entry. Check Obsidian and the bridge."],
    refreshPage: ["此网页与 Lexis 扩展已断开。请手动刷新当前网页后再试。", "This page lost its connection to Lexis. Refresh this page and try again."],
    addedToObsidian: ["已添加到 Obsidian。", "Added to Obsidian."],
    unexclude: ["取消排除", "Restore highlighting"],
    unexcludeHint: ["去掉排除标签,恢复高亮", "Remove exclusion tags to restore highlighting"],
    selectionAdd: ["直接以选中词为标题建新词", "Create an entry from the selected text"],
    selectionFolder: ["选择加到哪个词典(文件夹)", "Choose the destination dictionary"],
    selectionAlias: ["把选中词作为别名,归入另一个词", "Add the selection as an alias of another entry"],
    aliasPlaceholder: ["输入原形或搜索已有词条", "Enter a headword or find an existing entry"],
    aliasTarget: ["归入「{entry}」", "Add to “{entry}”"],
    newEntry: ["新建词条", "Create entry"],
    noMatches: ["没有匹配词条", "No matching entries"],
    queued: ["已加入离线队列({count}条待同步)", "Saved offline · pending sync: {count}"],
    duplicate: ["这条已经在出处里了", "This source is already saved"],
    aliasAdded: ["已将「{alias}」归入「{entry}」", "Added “{alias}” as an alias of “{entry}”"],
    entryCreated: ["已新建单词「{entry}」", "Created “{entry}”"],
    sourceAdded: ["已给「{entry}」加出处", "Added a source to “{entry}”"],
    resize: ["拖动调整卡片大小", "Drag to resize card"],
    loading: ["加载中…", "Loading…"],
    cardTimeout: ["卡片加载超时，请检查 Obsidian 连接", "Card loading timed out. Check the Obsidian connection."],
    offline: ["Obsidian 未连接(开着且桥接已启用?)", "Obsidian is disconnected. Check that it is open and the bridge is enabled."],
    notFound: ["未找到这个词", "Entry not found"],
    openObsidian: ["在 Obsidian 中打开", "Open in Obsidian"],
    rootCompact: ["(根目录)", "(Vault root)"],
    root: ["根目录", "Vault root"],
    moveHint: ["点击移到别的词典", "Move to another dictionary"],
    movedTemplate: ["已移到 {folder} 并套用该词典模板(批注保留)", "Moved to {folder} and applied its template. Notes were kept."],
    moved: ["已把「{entry}」移到 {folder}", "Moved “{entry}” to {folder}"],
    moveExists: ["那个词典里已有同名词", "That dictionary already has an entry with this name"],
    moveFailed: ["移动失败", "Could not move the entry"],
    addSource: ["+ 出处", "+ Source"],
    addSourceHint: ["把这个词在本页所在的句子加进它的出处", "Save the sentence on this page as a source"],
    addNote: ["给这个词写一条批注(纯文字,写入笔记的 #### 批注)", "Add a text note to this entry"],
    notePlaceholder: ["写批注,回车保存,Esc 取消", "Write a note. Enter to save; Esc to cancel."],
    noteAdded: ["已给「{entry}」加批注", "Added a note to “{entry}”"],
    noteFailed: ["批注失败(Obsidian 开着且桥接启用?)", "Could not save the note. Check Obsidian and the bridge."],
    noteOffline: ["批注失败(连不上?)", "Could not save the note. Check the connection."],
    deleteHint: ["从词库中删除这个词", "Delete this dictionary entry"],
    deleteConfirm: ["删除「{entry}」?", "Delete “{entry}”?"],
    deleted: ["已删除「{entry}」", "Deleted “{entry}”"],
    deleteFailed: ["删除失败", "Could not delete the entry"],
    deleteOffline: ["删除失败(连不上?)", "Could not delete the entry. Check the connection."],
    tag: ["+ 标签", "+ Tag"],
    emptyEntry: ["(这个词笔记里还没写内容)", "(This entry has no content yet)"],
    loadingOccurrences: ["出处加载中…", "Loading occurrences…"],
    retryOccurrences: ["出处暂未加载 · 点击重试", "Could not load occurrences · Click to retry"],
    mathUnavailable: ["[公式源码不可用]", "[Formula source unavailable]"],
  };
  let language = "zh";
  function setLanguage(requested, obsidian) {
    const system = globalThis.chrome?.i18n?.getUILanguage?.() || globalThis.navigator?.language || "zh";
    language = requested === "en" || requested === "zh" ? requested
      : obsidian === "en" || obsidian === "zh" ? obsidian : /^zh(?:-|$)/i.test(system) ? "zh" : "en";
    return language;
  }
  function t(key, vars = {}) {
    const pair = messages[key];
    if (!pair) return key;
    return pair[language === "en" ? 1 : 0].replace(/\{(\w+)\}/g, (match, name) => vars[name] == null ? match : String(vars[name]));
  }
  function translate(root) {
    for (const node of root.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
    for (const attr of ["placeholder", "title", "aria-label"]) {
      for (const node of root.querySelectorAll(`[data-i18n-${attr}]`)) node.setAttribute(attr, t(node.getAttribute(`data-i18n-${attr}`)));
    }
  }
  return { t, setLanguage, translate, language: () => language };
})();
const webT = LexisWebI18n.t;
function requestWebCard(type, key, priority) {
  const message = { type, key, language: LexisWebI18n.language() };
  if (priority) message.priority = priority;
  return chrome.runtime.sendMessage(message);
}
