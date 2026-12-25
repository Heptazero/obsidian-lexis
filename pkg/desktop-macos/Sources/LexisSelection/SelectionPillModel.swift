import Combine
import Foundation
import LexisCore

@MainActor public final class SelectionPillModel: ObservableObject {
  public enum Mode { case toolbar, dictionaries, alias }
  @Published public private(set) var mode = Mode.toolbar
  @Published public var aliasQuery = "" { didSet { activeIndex = 0 } }
  @Published public private(set) var text = ""
  @Published public private(set) var catalog: SelectionSnapshot
  @Published public private(set) var loading = false
  @Published public private(set) var saving = false
  @Published public private(set) var message = ""
  @Published public private(set) var saved = false
  @Published public private(set) var activeIndex = 0
  public var onLookup: ((String, SelectionSource?) -> Void)?
  private var source: SelectionSource?
  public var onClose: (() -> Void)?
  private let service: SelectionService
  private let search: AliasSearch?
  private var revision = UUID()
  private var readTask: Task<Void, Never>?
  private var visible = false

  public init(service: SelectionService, aliasSource: String) {
    self.service = service
    catalog = service.cachedSelection()
    search = try? AliasSearch(source: aliasSource)
  }
  public var folderLabel: String {
    (catalog.folder as NSString).lastPathComponent.isEmpty ? "词典" : (catalog.folder as NSString).lastPathComponent
  }
  public var showDictionary: Bool { catalog.folders.count != 1 }
  public var layout: SelectionPillLayout {
    SelectionPillLayout(
      showDictionary: showDictionary, mode: mode, loading: loading,
      folderCount: catalog.folders.count, choiceCount: mode == .alias ? choices.count : 0,
      hasMessage: !message.isEmpty && !saved)
  }
  public var actions: [String] {
    let values = catalog.order.components(separatedBy: "-")
    return values.count == 3 && Set(values) == Set(["add", "dictionary", "alias"])
      ? values : ["add", "dictionary", "alias"]
  }
  public var isKnown: Bool {
    catalog.words.contains { WordSearch.normalize($0.key) == WordSearch.normalize(text) }
  }
  public var choices: [AliasChoice] {
    guard let search else { return [] }
    let query = aliasQuery.trimmingCharacters(in: .whitespacesAndNewlines)
    let exact = search.exact(query)
    var result: [AliasChoice] = []
    if query.unicodeScalars.contains(where: CharacterSet.alphanumerics.contains) {
      result.append(
        AliasChoice(id: "primary", title: query, caption: exact.map { "归入「\($0.title)」" } ?? "新建词条", target: exact))
    }
    result += search.matches(query, limit: 9).filter { $0.id != exact?.id }.prefix(7).map {
      AliasChoice(
        id: $0.id, title: $0.title, caption: $0.matched != $0.title ? ($0.matched ?? "设为别名") : "设为别名", target: $0)
    }
    return result
  }
  @discardableResult public func begin(_ text: String, source: SelectionSource? = nil) -> Bool {
    guard !saving else { return false }
    end()
    self.text = text
    self.source = source
    aliasQuery = text
    visible = true
    catalog = service.cachedSelection()
    message = ""
    saved = false
    mode = .toolbar
    loading = false
    activeIndex = 0
    return true
  }
  public func end() {
    source = nil
    visible = false
    revision = UUID()
    readTask?.cancel()
    readTask = nil
  }
  public func close() {
    end()
    onClose?()
  }
  public func open(_ mode: Mode) {
    guard !saving else { return }
    self.mode = self.mode == mode ? .toolbar : mode
    message = ""
    saved = false
    activeIndex = 0
    revision = UUID()
    readTask?.cancel()
    loading = false
    guard self.mode != .toolbar else { return }
    if mode == .alias && search == nil {
      message = AliasSearch.SearchError.unavailable.localizedDescription
      return
    }
    readTask?.cancel()
    let id = revision
    loading = true
    readTask = Task { [weak self] in
      guard let self else { return }
      defer { if revision == id { loading = false } }
      do {
        let value = try await service.loadSelection()
        guard !Task.isCancelled, visible, revision == id else { return }
        catalog = value
        search?.update(value.words)
      } catch {
        guard !Task.isCancelled, visible, revision == id else { return }
        message = Self.errorText(error)
      }
    }
  }
  public func selectFolder(_ folder: String) {
    guard catalog.folders.contains(folder), !saving else { return }
    service.selectSelectionFolder(folder)
    catalog = service.cachedSelection()
    mode = .toolbar
  }
  public func move(_ delta: Int) {
    guard !choices.isEmpty else {
      activeIndex = 0
      return
    }
    activeIndex = (activeIndex + delta + choices.count) % choices.count
  }
  public func chooseActive() {
    guard !loading else { return }
    let values = choices
    guard values.indices.contains(activeIndex) else { return }
    choose(values[activeIndex])
  }
  public func choose(_ choice: AliasChoice) {
    guard !loading else { return }
    let target = choice.target?.title ?? choice.title
    let alias = search?.same(target, text) == true ? nil : text
    commit(word: target, alias: alias, lookupExisting: false)
  }
  public func addOrLookup() { commit(word: text, alias: nil, lookupExisting: true) }
  private func commit(word: String, alias: String?, lookupExisting: Bool) {
    guard !saving, visible else { return }
    readTask?.cancel()
    revision = UUID()
    loading = false
    let id = revision
    saving = true
    saved = false
    message = ""
    let requestedFolder = catalog.folder
    let origin = source
    // Deliberately not readTask: closing the UI never cancels or retries a write.
    Task { [weak self] in
      guard let self else { return }
      defer { saving = false }
      var submitted = false
      do {
        let value = try await service.loadSelection()
        guard visible, revision == id else { return }
        catalog = value
        if lookupExisting && value.words.contains(where: { WordSearch.normalize($0.key) == WordSearch.normalize(word) })
        {
          close()
          onLookup?(word, origin)
          return
        }
        let folder = value.folders.contains(requestedFolder) ? requestedFolder : value.folder
        guard !value.folders.isEmpty, value.folders.contains(folder) else {
          message = "请先在 Obsidian 设置可保存新词的文件夹。"
          return
        }
        submitted = true
        let payload = AddWord(
          word: word, folder: folder, sentence: origin?.sentence ?? "", alias: alias, desktopSource: origin?.label)
        _ = try await service.saveSelection(payload)
        guard visible, revision == id else { return }
        catalog = service.cachedSelection()
        search?.update(catalog.words)
        mode = .toolbar
        message = alias == nil ? "已保存到 Obsidian" : "已设为「\(word)」的别名"
        saved = true
      } catch {
        guard visible, revision == id else { return }
        message = (submitted ? "未确认保存，请先在 Obsidian 检查。" : "") + Self.errorText(error)
      }
    }
  }
  private static func errorText(_ error: Error) -> String {
    if let known = error as? LexisError { return known.localizedDescription }
    return "请检查 Obsidian 桥接连接。"
  }
}
