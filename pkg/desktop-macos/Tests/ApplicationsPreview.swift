import AppKit
import LexisCore
import SwiftUI

private struct Preview: View {
  @State var rules: SelectionApplications
  var body: some View {
    SelectionApplicationsView(rules: $rules).padding(24)
      .frame(width: 540, height: 330, alignment: .topLeading)
      .background(Color(nsColor: .windowBackgroundColor))
  }
}

@main struct ApplicationsPreview {
  @MainActor static func main() async throws {
    guard CommandLine.arguments.count == 2 else { return }
    NSApplication.shared.setActivationPolicy(.prohibited)
    let output = URL(fileURLWithPath: CommandLine.arguments[1])
    try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
    for dark in [false, true] {
      for mode in SelectionApplications.Mode.allCases {
        let rules = SelectionApplications(
          mode: mode,
          blacklist: [
            SelectionApplication(bundleID: "fixture.obsidian", name: "Obsidian"),
            SelectionApplication(bundleID: "fixture.chrome", name: "Google Chrome", enabled: false),
          ],
          whitelist: [
            SelectionApplication(bundleID: "fixture.chat", name: "ChatGPT"),
            SelectionApplication(bundleID: "fixture.other", name: "这是一个很长的示例应用名称", enabled: false),
          ])
        let window = NSWindow(
          contentRect: NSRect(x: 0, y: 0, width: 540, height: 330),
          styleMask: [.borderless], backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        let host = NSHostingView(rootView: Preview(rules: rules).environment(\.colorScheme, dark ? .dark : .light))
        host.frame = window.contentLayoutRect
        window.contentView = host
        host.layoutSubtreeIfNeeded()
        try await Task.sleep(nanoseconds: 50_000_000)
        host.layoutSubtreeIfNeeded()
        guard let bitmap = host.bitmapImageRepForCachingDisplay(in: host.bounds) else { fatalError("Missing bitmap") }
        host.cacheDisplay(in: host.bounds, to: bitmap)
        guard let png = bitmap.representation(using: .png, properties: [:]) else { fatalError("Missing PNG") }
        try png.write(to: output.appendingPathComponent("\(mode.rawValue)-\(dark ? "dark" : "light").png"))
      }
    }
  }
}
