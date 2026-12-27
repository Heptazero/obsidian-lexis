import AppKit
import Combine
import LexisCore
import LexisSelection

@MainActor final class LookupModel: ObservableObject, SelectionService {
  @Published var query = ""
  @Published private(set) var words: [Word] = []
  @Published private(set) var folders: [String] = []
  @Published var folder = "" {
    didSet {
      if !vault.isEmpty { preferences.saveFolder(folder, port: preferences.port, vault: vault) }
    }
  }
  @Published var sentence = ""
  @Published var sourceLabel: String?
  @Published private(set) var detail: WordDetail?
  @Published private(set) var loading = false
  @Published private(set) var saving = false
  @Published var message = "选中文字后按 ⌃⌥L，或直接输入查词。"
  @Published private(set) var connected = false
  @Published private(set) var vault = ""
  @Published private(set) var selectedKey: String?
  @Published var showAdd = false
  @Published var selectionStatus = "等待划词"
  @Published var highlightStatus = "全局高亮已关闭"
  @Published var highlightReport = ""
  @Published var appearance = Preferences().cardAppearance
  @Published private(set) var styleConfig: WordList.StyleConfig?
  let preferences = Preferences()
  private var client: BridgeClient?
  private var connectionWork: Task<(BridgeClient, String, WordList), Error>?
  private var connectionRevision = UUID()
  private var work: Task<Void, Never>?
  private var revision = UUID()
  var matches: [Word] { WordSearch.matches(query, in: words) }

  func resetConnection() {
    connectionWork?.cancel()
    connectionWork = nil
    connectionRevision = UUID()
    work?.cancel()
    revision = UUID()
    client = nil
    connected = false
    words = []
    folders = []
    detail = nil
    selectedKey = nil
    vault = ""
    styleConfig = nil
    loading = false
    message = "连接设置已保存。请查词或测试连接。"
  }
  func editQuery() {
    if sourceLabel != nil {
      sourceLabel = nil
      sentence = ""
    }
    work?.cancel()
    revision = UUID()
    loading = false
    selectedKey = nil
    detail = nil
    message = ""
  }
  func lookup(_ value: String? = nil, source: SelectionSource? = nil) {
    if let value {
      query = value
      sentence = source?.sentence ?? ""
      sourceLabel = source?.label
    }
    start { model, client in
      let key = WordSearch.normalize(model.query)
      guard !key.isEmpty else {
        model.message = "输入要查询的词。"
        return
      }
      if let exact = model.matches.first(where: {
        WordSearch.normalize($0.key) == key || WordSearch.normalize($0.word) == key
      }) {
        model.selectedKey = exact.key
        let detail = try await client.detail(key: exact.key)
        try Task.checkCancellation()
        model.detail = detail
      } else {
        model.message = model.matches.isEmpty ? "词库里没有这个词，可以添加。" : "选择下方词条查看解释。"
      }
    }
  }
  func choose(_ word: Word) {
    start { model, client in
      model.selectedKey = word.key
      let detail = try await client.detail(key: word.key)
      try Task.checkCancellation()
      model.detail = detail
    }
  }
  func refresh() {
    client = nil
    start { model, _ in model.message = "已连接 \(model.vault) · \(model.words.count) 个索引项" }
  }
  private func start(_ operation: @escaping @MainActor (LookupModel, BridgeClient) async throws -> Void) {
    guard !saving else { return }
    work?.cancel()
    let id = UUID()
    revision = id
    loading = true
    detail = nil
    selectedKey = nil
    message = ""
    work = Task { [weak self] in
      guard let self else { return }
      defer { if revision == id { loading = false } }
      do {
        let api = try await connection()
        try Task.checkCancellation()
        guard revision == id else { return }
        try await operation(self, api)
      } catch {
        guard revision == id, !Task.isCancelled else { return }
        message = Self.errorMessage(error)
        // A missing word or rendering error is not a lost bridge.
        // Transport/auth failures reconnect on the next explicit lookup.
        if (error as? LexisError)?.invalidatesConnection != false {
          connected = false
          client = nil
        }
      }
    }
  }
  private func connection() async throws -> BridgeClient {
    if let client { return client }
    let id = connectionRevision
    if connectionWork == nil {
      let config = try BridgeConfiguration(port: preferences.port, token: TokenStore.read())
      connectionWork = Task {
        let api = BridgeClient(configuration: config)
        let name = try await api.verify()
        let list = try await api.words()
        return (api, name, list)
      }
    }
    guard let pending = connectionWork else { throw CancellationError() }
    defer { if connectionRevision == id { connectionWork = nil } }
    let (api, name, list) = try await pending.value
    try Task.checkCancellation()
    guard connectionRevision == id else { throw CancellationError() }
    client = api
    vault = name
    words = list.words
    folders = list.styleConfig.dicts
    styleConfig = list.styleConfig
    let saved = preferences.folder(port: preferences.port, vault: name)
    folder = saved.flatMap { folders.contains($0) ? $0 : nil } ?? folders.first ?? ""
    connected = true
    return api
  }
  func cachedSelection() -> SelectionSnapshot {
    SelectionSnapshot(
      words: words, folders: folders, folder: folder, order: styleConfig?.selectionPillOrder ?? "add-dictionary-alias",
      accent: appearance.accent(styleConfig))
  }
  func loadSelection() async throws -> SelectionSnapshot {
    _ = try await connection()
    return cachedSelection()
  }
  // Independent read: hovering must not replace the main search or write encounter/review data.
  func highlightDetail(key: String) async throws -> WordDetail {
    let id = connectionRevision
    let api = try await connection()
    guard words.contains(where: { $0.key == key && $0.visible != false }) else { throw LexisError.notFound }
    let detail = try await api.detail(key: key)
    try Task.checkCancellation()
    guard connectionRevision == id else { throw CancellationError() }
    return detail
  }
  func selectSelectionFolder(_ folder: String) {
    if folders.contains(folder) { self.folder = folder }
  }
  func saveSelection(_ payload: AddWord) async throws -> MutationResult {
    guard !saving else { throw LexisError.server("正在保存，请稍候") }
    saving = true
    defer { saving = false }
    do {
      let api = try await connection()
      let result = try await api.add(payload.forBridge(structuredSource: styleConfig?.supportsDesktopSource == true))
      message = payload.alias == nil ? "已保存到 Obsidian。" : "已将划词设为别名。"
      if let list = try? await api.words() {
        words = list.words
        folders = list.styleConfig.dicts
        styleConfig = list.styleConfig
      }
      return result
    } catch {
      if (error as? LexisError)?.invalidatesConnection != false {
        connected = false
        client = nil
      }
      message = "未确认保存，请先在 Obsidian 检查。" + Self.errorMessage(error)
      throw error
    }
  }
  func add() {
    guard let client, connected, !loading, !saving, folders.contains(folder),
      !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    else { return }
    let word = query.trimmingCharacters(in: .whitespacesAndNewlines)
    if matches.contains(where: { WordSearch.normalize($0.key) == WordSearch.normalize(word) && $0.inline == true }) {
      message = "这是单文件词典内的词条，请点击右上角箭头到 Obsidian 编辑。"
      return
    }
    let payload = AddWord(word: word, folder: folder, sentence: sentence, desktopSource: sourceLabel)
      .forBridge(structuredSource: styleConfig?.supportsDesktopSource == true)
    saving = true
    message = ""
    // Mutations are never queued offline, auto-retried, or cancelled by typing.
    Task { [weak self] in
      guard let self else { return }
      defer { saving = false }
      do {
        let result = try await client.add(payload)
        message = result.created == true ? "已添加到 Obsidian。" : "词条已存在；有填写出处时已追加。"
        // Preserve success even if the subsequent read fails; do not encourage duplicate writes.
        if let list = try? await client.words() {
          words = list.words
          styleConfig = list.styleConfig
        }
        if let next = try? await client.detail(key: word) { detail = next }
      } catch {
        message = "未确认保存结果，请先在 Obsidian 检查后再试。\n" + Self.errorMessage(error)
      }
    }
  }
  func openNote() {
    guard let detail, let url = NoteLink.url(vault: detail.vault, file: detail.file) else { return }
    NSWorkspace.shared.open(url)
  }
  static func errorMessage(_ error: Error) -> String {
    if let known = error as? LexisError { return known.localizedDescription }
    if let network = error as? URLError {
      if network.code == .timedOut { return "连接超时，请确认 Obsidian 和 Lexis 桥接已开启。" }
      return "无法连接本机 Lexis。请确认 Obsidian 已打开、桥接已开启且端口一致。"
    }
    return "操作没有完成，请检查连接后重试。"
  }
}
