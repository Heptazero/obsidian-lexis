import AppKit
import LexisCore

@main struct HighlightOverlayChecks {
  @MainActor static func main() throws {
    NSApplication.shared.setActivationPolicy(.prohibited)
    let panel = HighlightOverlay.makePanel()
    defer { panel.close() }
    let checks = [
      ("Overlay passes mouse input through", panel.ignoresMouseEvents),
      ("Overlay never becomes key or main", !panel.canBecomeKey && !panel.canBecomeMain),
      ("Overlay remains invisible until explicitly shown", !panel.isVisible),
      ("Overlay has no opaque window or shadow", !panel.isOpaque && !panel.hasShadow),
      ("Overlay cannot enter the ordinary window cycle", panel.collectionBehavior.contains(.ignoresCycle)),
    ]
    for (name, passed) in checks {
      print("\(passed ? "PASS" : "FAIL") \(name)")
    }
    guard checks.allSatisfy({ $0.1 }) else { exit(1) }
    guard CommandLine.arguments.count == 2 else { return }
    let frame = CGRect(x: 0, y: 0, width: 420, height: 115)
    let fixture = NSView(frame: frame)
    fixture.wantsLayer = true
    fixture.layer?.backgroundColor = NSColor.white.cgColor
    let label = NSTextField(labelWithString: "Slope 与斜率都是词库里的术语。")
    label.font = .systemFont(ofSize: 20)
    label.textColor = .black
    label.frame = CGRect(x: 20, y: 40, width: 380, height: 32)
    fixture.addSubview(label)
    let canvas = HighlightOverlay.Canvas(frame: frame)
    canvas.rectangles = [
      HighlightRectangle(rect: CGRect(x: 23, y: 47, width: 53, height: 24), color: "#8b5cf6", opacity: 0.15),
      HighlightRectangle(rect: CGRect(x: 101, y: 47, width: 40, height: 24), color: "#11aa33", opacity: 0.15),
    ]
    fixture.addSubview(canvas)
    panel.setFrame(frame, display: false)
    panel.contentView = fixture
    fixture.layoutSubtreeIfNeeded()
    guard let bitmap = fixture.bitmapImageRepForCachingDisplay(in: fixture.bounds) else { exit(1) }
    fixture.cacheDisplay(in: fixture.bounds, to: bitmap)
    guard let png = bitmap.representation(using: .png, properties: [:]) else { exit(1) }
    try png.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
    print("5/5 native overlay checks passed; synthetic offscreen image only")
  }
}
