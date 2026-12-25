import AppKit
import LexisCore
import LexisSelection
import SwiftUI

@MainActor private final class PreviewService: SelectionService {
  let words = try! JSONDecoder().decode(
    [Word].self,
    from: Data(
      #"""
      [
        {"key":"slope","word":"Slope","file":"10_atom/Slope.md"},
        {"key":"斜率","word":"斜率","file":"10_atom/Slope.md","alias":true}
      ]
      """#.utf8))
  var folder = "10_atom"
  var single = false
  var accent = "#7c5cff"
  func cachedSelection() -> SelectionSnapshot {
    SelectionSnapshot(
      words: words, folders: single ? [folder] : [folder, "60_english", "40_people"], folder: folder, accent: accent)
  }
  func loadSelection() async throws -> SelectionSnapshot { cachedSelection() }
  func selectSelectionFolder(_ folder: String) { self.folder = folder }
  func saveSelection(_ payload: AddWord) async throws -> MutationResult {
    try JSONDecoder().decode(MutationResult.self, from: Data(#"{"ok":true,"created":true}"#.utf8))
  }
}

@main struct PillPreview {
  @MainActor static func main() async throws {
    guard CommandLine.arguments.count == 3 else { return }
    let app = NSApplication.shared
    app.setActivationPolicy(.prohibited)
    let source = try String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)
    let directory = URL(fileURLWithPath: CommandLine.arguments[2])
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    for dark in [false, true] {
      for state in [
        "toolbar", "saved", "single-saved", "long-folder", "single", "dictionaries", "long-dictionaries", "alias",
        "faint-accent", "small", "large", "large-alias", "large-dictionaries",
      ] {
        let service = PreviewService()
        if state == "long-folder" || state == "long-dictionaries" {
          service.folder = "小说与术语/这是一个非常非常长的文件夹名称"
        }
        if state == "single" || state == "single-saved" { service.single = true }
        if state == "faint-accent" { service.accent = "#cccccc10" }
        let model = SelectionPillModel(service: service, aliasSource: source)
        model.begin("坡度")
        if state == "saved" || state == "single-saved" { model.addOrLookup() }
        if state == "dictionaries" || state == "long-dictionaries" || state == "large-dictionaries" {
          model.open(.dictionaries)
        }
        if state == "alias" || state == "large-alias" {
          model.open(.alias)
          model.aliasQuery = "slp"
        }
        for _ in 0..<100 {
          if !model.loading && !model.saving { break }
          try await Task.sleep(nanoseconds: 1_000_000)
        }
        let scale = state == "small" ? 0.75 : state.hasPrefix("large") ? 1.5 : 1
        let size = SelectionPillAppearance(scale: scale).size(model.layout.size)
        let view = SelectionPillView(model: model, scale: scale)
          .environment(\.colorScheme, dark ? .dark : .light)
        let window = NSWindow(
          contentRect: NSRect(origin: .zero, size: size),
          styleMask: [.borderless], backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        let host = NSHostingView(rootView: view)
        host.frame = NSRect(origin: .zero, size: size)
        window.contentView = host
        host.layoutSubtreeIfNeeded()
        try await Task.sleep(nanoseconds: 50_000_000)
        host.layoutSubtreeIfNeeded()
        guard host.fittingSize == size else {
          fatalError("Preview and panel geometry disagree: \(state), actual \(host.fittingSize), expected \(size)")
        }
        guard let image = host.bitmapImageRepForCachingDisplay(in: host.bounds) else { continue }
        host.cacheDisplay(in: host.bounds, to: image)
        guard let background = image.colorAt(x: 8, y: image.pixelsHigh / 2), background.alphaComponent > 0.99 else {
          fatalError("Pill background is translucent: \(state)")
        }
        guard let png = image.representation(using: .png, properties: [:]) else { continue }
        try png.write(to: directory.appendingPathComponent("\(state)-\(dark ? "dark" : "light").png"))
      }
    }
  }
}
