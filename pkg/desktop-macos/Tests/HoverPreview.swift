import AppKit
import LexisCore
import LexisSelection
import SwiftUI

@main struct HoverPreview {
  @MainActor static func main() async throws {
    guard CommandLine.arguments.count == 2 else { return }
    NSApplication.shared.setActivationPolicy(.prohibited)
    let directory = URL(fileURLWithPath: CommandLine.arguments[1])
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    for dark in [false, true] {
      // Error state exercises the real card layout without a WebKit process or personal data.
      let model = HighlightHoverModel(
        load: { _ in throw URLError(.timedOut) }, errorMessage: { _ in "连接超时，请检查 Obsidian 桥接。" })
      model.show(key: "斜率 Slope — 一个很长的词条标题用于验证边界")
      try await Task.sleep(nanoseconds: 20_000_000)
      let size = CGSize(width: 380, height: 320)
      let view = HighlightHoverView(model: model, appearance: CardAppearance(), style: nil, close: {})
        .frame(width: size.width, height: size.height)
        .environment(\.colorScheme, dark ? .dark : .light)
      let window = NSWindow(
        contentRect: CGRect(origin: .zero, size: size), styleMask: [.borderless], backing: .buffered, defer: false)
      window.isReleasedWhenClosed = false
      window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
      let host = NSHostingView(rootView: view)
      host.frame = CGRect(origin: .zero, size: size)
      window.contentView = host
      host.layoutSubtreeIfNeeded()
      try await Task.sleep(nanoseconds: 50_000_000)
      guard host.fittingSize == size, let bitmap = host.bitmapImageRepForCachingDisplay(in: host.bounds) else {
        fatalError("Unbounded hover card")
      }
      host.cacheDisplay(in: host.bounds, to: bitmap)
      guard let color = bitmap.colorAt(x: 20, y: 100), color.alphaComponent > 0.99 else {
        fatalError("Translucent hover background")
      }
      guard let png = bitmap.representation(using: .png, properties: [:]) else { fatalError("Preview failed") }
      try png.write(to: directory.appendingPathComponent("hover-\(dark ? "dark" : "light").png"))
      window.close()
      model.hide()
    }
    print("2/2 bounded opaque hover-card previews passed; no real App data accessed")
  }
}
