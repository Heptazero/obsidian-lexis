import AppKit
import LexisCore

@MainActor final class HighlightOverlay {
  private final class Panel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
  }
  final class Canvas: NSView {
    var rectangles: [HighlightRectangle] = []
    override func draw(_ dirtyRect: NSRect) {
      for entry in rectangles {
        let hex = entry.color.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        let full = hex.count == 3 ? hex.map { "\($0)\($0)" }.joined() : hex
        let value = (full.count == 6 ? UInt64(full, radix: 16) : nil) ?? 0x8b5cf6
        let color = NSColor(
          srgbRed: Double((value >> 16) & 255) / 255,
          green: Double((value >> 8) & 255) / 255, blue: Double(value & 255) / 255, alpha: entry.opacity)
        color.setFill()
        NSBezierPath(roundedRect: entry.rect, xRadius: 2, yRadius: 2).fill()
      }
    }
  }
  private var panels: [NSPanel] = []
  private var previous: [HighlightRectangle] = []
  private var previousScreens: [CGRect] = []
  private var showing = false
  static func makePanel() -> NSPanel {
    let panel = Panel(
      contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    panel.level = .floating
    panel.backgroundColor = .clear
    panel.isOpaque = false
    panel.hasShadow = false
    panel.ignoresMouseEvents = true
    panel.hidesOnDeactivate = false
    panel.isReleasedWhenClosed = false
    panel.collectionBehavior = [.fullScreenAuxiliary, .canJoinAllSpaces, .ignoresCycle]
    let canvas = Canvas()
    canvas.setAccessibilityElement(false)
    panel.contentView = canvas
    return panel
  }
  func hide() {
    guard showing else { return }
    for panel in panels { panel.orderOut(nil) }
    showing = false
  }
  func clear() {
    for panel in panels { panel.close() }
    panels.removeAll()
    previous.removeAll()
    showing = false
  }
  func show(_ rectangles: [HighlightRectangle], primaryTop: CGFloat) {
    let frames = NSScreen.screens.map(\.frame)
    if showing && previous == rectangles && previousScreens == frames { return }
    if rectangles.isEmpty { hide(); return }
    previous = rectangles
    previousScreens = frames
    showing = true
    let screens = NSScreen.screens
    for panel in panels.dropFirst(screens.count) { panel.orderOut(nil) }
    while panels.count < screens.count {
      panels.append(Self.makePanel())
    }
    for (index, screen) in screens.enumerated() {
      guard let canvas = panels[index].contentView as? Canvas else { continue }
      let visible = rectangles.compactMap { entry -> HighlightRectangle? in
        let rect = HighlightGeometry.cocoa(entry.rect, primaryTop: primaryTop).intersection(screen.frame)
        guard !rect.isNull, !rect.isEmpty else { return nil }
        return HighlightRectangle(rect: rect, color: entry.color, opacity: entry.opacity)
      }
      guard let first = visible.first else {
        panels[index].orderOut(nil)
        continue
      }
      let extent = visible.dropFirst().reduce(first.rect) { $0.union($1.rect) }.insetBy(dx: -1, dy: -1)
      canvas.rectangles = visible.map {
        HighlightRectangle(
          rect: $0.rect.offsetBy(dx: -extent.minX, dy: -extent.minY), color: $0.color, opacity: $0.opacity)
      }
      panels[index].setFrame(extent, display: false)
      canvas.needsDisplay = true
      if !panels[index].isVisible { panels[index].orderFrontRegardless() }
    }
  }
}
