import Foundation
import LexisCore
import LexisSelection

private struct Failure: Error { let message: String }
private func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
  if !condition() { throw Failure(message: message) }
}

@MainActor private final class MockService: SelectionService {
  var snapshot: SelectionSnapshot
  var loads = 0
  var writes: [AddWord] = []
  var readDelay: UInt64 = 0
  var writeDelay: UInt64 = 0
  var failWrite = false
  init(single: Bool = false, order: String = "add-dictionary-alias") throws {
    let words = try JSONDecoder().decode(
      [Word].self,
      from: Data(
        #"""
        [
          {"key":"slope","word":"Slope","file":"10_atom/Slope.md","alias":false},
          {"key":"斜率","word":"斜率","file":"10_atom/Slope.md","alias":true},
          {"key":"vector space","word":"Vector space","file":"10_atom/Vector space.md"},
          {"key":"inline","word":"Inline","file":"novel.md","inline":true}
        ]
        """#.utf8))
    snapshot = SelectionSnapshot(
      words: words, folders: single ? ["10_atom"] : ["10_atom", "60_english"], folder: "10_atom", order: order)
  }
  func cachedSelection() -> SelectionSnapshot { snapshot }
  func loadSelection() async throws -> SelectionSnapshot {
    loads += 1
    if readDelay > 0 { try await Task.sleep(nanoseconds: readDelay) }
    return snapshot
  }
  func selectSelectionFolder(_ folder: String) {
    snapshot = SelectionSnapshot(
      words: snapshot.words, folders: snapshot.folders, folder: folder, order: snapshot.order)
  }
  func saveSelection(_ payload: AddWord) async throws -> MutationResult {
    writes.append(payload)
    if failWrite { throw URLError(.networkConnectionLost) }
    if writeDelay > 0 { try await Task.sleep(nanoseconds: writeDelay) }
    return try JSONDecoder().decode(MutationResult.self, from: Data(#"{"ok":true,"created":true}"#.utf8))
  }
}

@main struct PillChecks {
  @MainActor static func settle(_ model: SelectionPillModel) async throws {
    for _ in 0..<1000 {
      if !model.loading && !model.saving { return }
      try await Task.sleep(nanoseconds: 1_000_000)
    }
    throw Failure(message: "Task did not settle")
  }
  @MainActor static func main() async {
    guard CommandLine.arguments.count == 2,
      let source = try? String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)
    else {
      print("Provide the canonical browser alias-search.js path")
      exit(1)
    }
    var checks: [(String, @MainActor () async throws -> Void)] = [
      (
        "Save success stays in the original toolbar and resets on the next selection",
        {
          for single in [false, true] {
            let service = try MockService(single: single)
            let model = SelectionPillModel(service: service, aliasSource: source)
            model.begin("new entry")
            let original = model.layout.size
            model.addOrLookup()
            try await settle(model)
            try expect(model.saved && !model.message.isEmpty, "Missing compact save feedback")
            try expect(model.layout.size == original && model.mode == .toolbar, "Save expanded the pill")
            model.begin("next entry")
            try expect(!model.saved && model.message.isEmpty && model.layout.size == original, "Old feedback survived")
          }
        }
      ),
      (
        "Failure messages never widen the toolbar or pretend to be saved",
        {
          let service = try MockService()
          service.failWrite = true
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("new entry")
          let width = model.layout.size.width
          model.addOrLookup()
          try await settle(model)
          try expect(!model.saved && !model.message.isEmpty, "Uncertain write shown as success")
          try expect(model.layout.size.width == width, "Error widened toolbar")
        }
      ),
      (
        "Toolbar width stays compact with long folder names and every action order",
        {
          let service = try MockService()
          for order in [
            "add-dictionary-alias", "add-alias-dictionary", "dictionary-add-alias",
            "dictionary-alias-add", "alias-add-dictionary", "alias-dictionary-add",
          ] {
            let folder = String(repeating: "很长的文件夹名称", count: 20)
            service.snapshot = SelectionSnapshot(words: [], folders: [folder, "other"], folder: folder, order: order)
            let model = SelectionPillModel(service: service, aliasSource: source)
            model.begin(String(repeating: "selected text ", count: 100))
            try expect(model.layout.size.width == 176 && model.layout.size.height == 34, "Toolbar stretched")
          }
          let single = SelectionPillModel(service: try MockService(single: true), aliasSource: source)
          single.begin("test")
          try expect(single.layout.size.width == 70, "Hidden folder left an empty slot")
        }
      ),
      (
        "Dropdown and status geometry have bounded sizes without stretching toolbar",
        {
          for count in [0, 1, 10, 1000] {
            for mode in [SelectionPillModel.Mode.alias, .dictionaries] {
              let layout = SelectionPillLayout(
                showDictionary: true, mode: mode, loading: false,
                folderCount: count, choiceCount: count, hasMessage: true)
              try expect(
                layout.size.width == (mode == .alias ? 288 : 176) && layout.toolbarWidth == 176,
                "Dictionary menu stretched or alias editor lost its input width")
              try expect(layout.listHeight >= 34 && layout.listHeight <= 216, "Unbounded list height")
              try expect(layout.size.height <= 327, "Unbounded panel height")
            }
          }
        }
      ),
      (
        "Dictionary opening, loading and errors never change the closed pill width",
        {
          for loading in [true, false] {
            for hasMessage in [true, false] {
              for count in [0, 1, 1000] {
                let closed = SelectionPillLayout(
                  showDictionary: true, mode: .toolbar, loading: false,
                  folderCount: count, choiceCount: 0, hasMessage: false)
                let opened = SelectionPillLayout(
                  showDictionary: true, mode: .dictionaries, loading: loading,
                  folderCount: count, choiceCount: 0, hasMessage: hasMessage)
                try expect(opened.size.width == closed.size.width, "Folder dropdown changed panel width")
              }
            }
          }
          let service = try MockService()
          service.readDelay = 10_000_000
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("new")
          let width = model.layout.size.width
          model.open(.dictionaries)
          try expect(model.loading && model.layout.size.width == width, "Loading stretched the pill")
          try await settle(model)
          try expect(model.layout.size.width == width, "Loaded folders stretched the pill")
          model.open(.dictionaries)
          try expect(model.layout.size.width == width, "Closing changed the width")
        }
      ),
      (
        "Browser matcher deduplicates notes and excludes inline entries",
        {
          let service = try MockService()
          let search = try AliasSearch(source: source)
          search.update(service.snapshot.words)
          try expect(search.matches("", limit: 20).count == 2, "Duplicate/inline targets")
          try expect(search.exact("斜率")?.title == "Slope", "Alias did not resolve to title")
          try expect(search.matches("slp").first?.title == "Slope", "Subsequence matching changed")
          try expect(search.same("ＱＬ", "ql") && !search.same("", ""), "Browser normalization changed")
        }
      ),
      (
        "Opening a pill does not read the bridge or write notes",
        {
          let service = try MockService()
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("选中的词")
          try expect(service.loads == 0 && service.writes.isEmpty, "Implicit request")
          try expect(model.aliasQuery == "选中的词", "Selection was not prefilled")
        }
      ),
      (
        "Dictionary visibility, order and last destination",
        {
          let single = try MockService(single: true)
          let one = SelectionPillModel(service: single, aliasSource: source)
          one.begin("test")
          try expect(!one.showDictionary, "Single dictionary should be hidden")
          let service = try MockService(order: "alias-add-dictionary")
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("test")
          model.selectFolder("60_english")
          model.begin("another")
          try expect(model.catalog.folder == "60_english", "Last folder lost")
          try expect(model.actions == ["alias", "add", "dictionary"], "Configured order lost")
        }
      ),
      (
        "Alias search keeps a create option and stays local while typing",
        {
          let service = try MockService()
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("新词")
          model.open(.alias)
          try await settle(model)
          for query in ["new title", "slp", "斜率"] {
            model.aliasQuery = query
            try expect(model.choices.first?.title == query, "Primary option disappeared")
          }
          try expect(model.choices.first?.target?.title == "Slope", "Exact alias target missing")
          try expect(service.loads == 1 && service.writes.isEmpty, "Typing requested remote data")
        }
      ),
      (
        "Choosing an existing note preserves captured selection as alias",
        {
          let service = try MockService()
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("坡度")
          model.open(.alias)
          try await settle(model)
          model.aliasQuery = "slp"
          let choice = model.choices.first { $0.target?.title == "Slope" }!
          model.choose(choice)
          model.choose(choice)
          try await settle(model)
          try expect(service.writes.count == 1, "Double click wrote twice")
          try expect(service.writes[0].word == "Slope" && service.writes[0].alias == "坡度", "Wrong alias direction")
          try expect(service.writes[0].folder == "10_atom", "Destination changed")
        }
      ),
      (
        "Primary row can create a new canonical note with alias",
        {
          let service = try MockService()
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("向量空间")
          model.open(.alias)
          try await settle(model)
          model.aliasQuery = "New vector term"
          model.choose(model.choices[0])
          try await settle(model)
          let payload = service.writes[0]
          let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(payload)) as! [String: String]
          try expect(
            json == ["word": "New vector term", "alias": "向量空间", "folder": "10_atom", "sentence": ""],
            "Payload differs from browser add protocol")
        }
      ),
      (
        "Known selection opens lookup without mutating a note",
        {
          let service = try MockService()
          let model = SelectionPillModel(service: service, aliasSource: source)
          var opened = ""
          model.onLookup = { word, source in opened = word + (source?.label ?? "") }
          model.begin("斜率", source: SelectionSource(sentence: "斜率", app: "Reader"))
          model.addOrLookup()
          try await settle(model)
          try expect(opened == "斜率Reader" && service.writes.isEmpty, "Known term should open lookup")
        }
      ),
      (
        "Selection citations follow the gesture and never leak into a later write",
        {
          let service = try MockService()
          let model = SelectionPillModel(service: service, aliasSource: source)
          let origin = SelectionSource(sentence: "认识矩阵。", app: "Reader", title: "章节\n1")
          model.begin("矩阵", source: origin)
          model.addOrLookup()
          try await settle(model)
          let first = service.writes[0]
          try expect(first.desktopSource == "Reader · 章节 1" && first.sentence == "认识矩阵。", "Wrong source")
          let fallback = first.forBridge(structuredSource: false)
          try expect(fallback.sentence == "认识矩阵。 —— Reader · 章节 1" && fallback.desktopSource == nil, "Legacy bridge")
          model.begin("next")
          model.addOrLookup()
          try await settle(model)
          try expect(service.writes[1].desktopSource == nil && service.writes[1].sentence.isEmpty, "Stale source")
        }
      ),
      (
        "Dismissal before preflight completes prevents a write",
        {
          let service = try MockService()
          service.readDelay = 20_000_000
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("new")
          model.addOrLookup()
          model.close()
          try await settle(model)
          try expect(service.writes.isEmpty, "Stale selection wrote after dismissal")
        }
      ),
      (
        "Dismissal never cancels or retries a write already sent",
        {
          let service = try MockService()
          service.writeDelay = 30_000_000
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("new")
          model.addOrLookup()
          for _ in 0..<1000 {
            if !service.writes.isEmpty { break }
            try await Task.sleep(nanoseconds: 1_000_000)
          }
          model.close()
          try expect(!model.begin("other"), "New selection stole active write")
          try await settle(model)
          try expect(service.writes.count == 1, "Mutation was retried")
        }
      ),
      (
        "New selection discards an older alias load",
        {
          let service = try MockService()
          service.readDelay = 20_000_000
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("old")
          model.open(.alias)
          model.begin("new")
          try await Task.sleep(nanoseconds: 30_000_000)
          try expect(model.text == "new" && model.mode == .toolbar && !model.loading, "Stale UI reopened")
        }
      ),
      (
        "Invalid action order falls back safely",
        {
          let service = try MockService(order: "alias-alias-add")
          let model = SelectionPillModel(service: service, aliasSource: source)
          try expect(model.actions == ["add", "dictionary", "alias"], "Invalid order used")
        }
      ),
    ]
    checks += [
      (
        "Failed writes remain uncertain and are not retried",
        {
          let service = try MockService()
          service.failWrite = true
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("new")
          model.addOrLookup()
          try await settle(model)
          try expect(service.writes.count == 1 && model.message.contains("未确认保存"), "Uncertain result hidden or retried")
        }
      ),
      (
        "Equivalent normalized title does not add a self alias",
        {
          let service = try MockService()
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("ＱＬ")
          model.open(.alias)
          try await settle(model)
          model.aliasQuery = "ql"
          model.chooseActive()
          try await settle(model)
          try expect(service.writes[0].alias == nil, "Redundant self alias")
        }
      ),
      (
        "Keyboard choice resets when the query changes",
        {
          let service = try MockService()
          let model = SelectionPillModel(service: service, aliasSource: source)
          model.begin("坡度")
          model.open(.alias)
          try await settle(model)
          model.aliasQuery = "slp"
          model.move(1)
          try expect(model.activeIndex == 1, "Down key did not move")
          model.aliasQuery = "other"
          try expect(model.activeIndex == 0, "Old active row survived query change")
        }
      ),
      (
        "Missing search resource is an explicit error",
        {
          let service = try MockService()
          let model = SelectionPillModel(service: service, aliasSource: "")
          model.begin("new")
          model.open(.alias)
          try expect(!model.message.isEmpty && service.loads == 0, "Missing component silently failed")
        }
      ),
    ]
    checks += HighlightHoverChecks.checks
    var failed = 0
    for (name, check) in checks {
      do {
        try await check()
        print("PASS \(name)")
      } catch {
        failed += 1
        print("FAIL \(name): \(error)")
      }
    }
    print("\(checks.count - failed)/\(checks.count) pill checks passed")
    if failed > 0 { exit(1) }
  }
}
