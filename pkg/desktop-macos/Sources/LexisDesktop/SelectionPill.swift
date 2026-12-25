import AppKit
import Combine
import LexisCore
import LexisSelection
import SwiftUI

@MainActor final class SelectionPill {
  private final class Panel: NSPanel {
    var acceptsTyping = false
    override var canBecomeKey: Bool { acceptsTyping }
    override var canBecomeMain: Bool { false }
  }
  private final class Hosting: NSHostingView<SelectionPillView> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  }
  private let panel: Panel
  private let model: SelectionPillModel
  private var appearance = SelectionPillAppearance()
  private var changes: AnyCancellable?
  private var anchor = CGPoint.zero
  var onLookup: ((String, SelectionSource?) -> Void)?
  var frame: CGRect? { panel.isVisible ? panel.frame : nil }
  var isEditing: Bool { panel.isVisible && model.mode != .toolbar }
  var isTyping: Bool { panel.isVisible && panel.isKeyWindow && model.mode == .alias }

  init(service: SelectionService) {
    let source =
      Bundle.main.url(forResource: "lexis-alias-search", withExtension: "js")
      .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
    model = SelectionPillModel(service: service, aliasSource: source)
    panel = Panel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    panel.level = .popUpMenu
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = true
    panel.hidesOnDeactivate = false
    panel.isReleasedWhenClosed = false
    panel.collectionBehavior = [.fullScreenAuxiliary, .canJoinAllSpaces]
    panel.contentView = Hosting(rootView: SelectionPillView(model: model))
    model.onClose = { [weak self] in self?.hide() }
    model.onLookup = { [weak self] text, source in self?.onLookup?(text, source) }
    changes = model.objectWillChange.sink { [weak self] _ in
      Task { @MainActor [weak self] in self?.layout() }
    }
  }
  func owns(_ event: NSEvent) -> Bool {
    event.window === panel || (event.type == .keyDown && panel.isKeyWindow)
      || (event.type != .keyDown && frame?.contains(NSEvent.mouseLocation) == true)
  }
  func handleKey(_ event: NSEvent) -> Bool {
    guard event.type == .keyDown, isTyping,
      event.modifierFlags.intersection([.command, .control, .option, .shift]).isEmpty,
      (panel.firstResponder as? NSTextView)?.hasMarkedText() != true
    else { return false }
    switch event.keyCode {
    case 125: model.move(1)
    case 126: model.move(-1)
    case 36, 76: model.chooseActive()
    case 53: model.close()
    default: return false
    }
    return true  // Only the pill's own combobox keys, never source-app events.
  }
  @discardableResult func show(text: String, point: CGPoint, source: SelectionSource?) -> Bool {
    guard model.begin(text, source: source) else { return false }
    appearance = Preferences().selectionPillAppearance
    panel.contentView = Hosting(rootView: SelectionPillView(model: model, scale: appearance.scale))
    anchor = point
    layout()
    panel.orderFrontRegardless()
    return true
  }
  private func layout() {
    guard let screen = NSScreen.screens.first(where: { $0.frame.contains(anchor) }) else { return }
    let scale = appearance.effectiveScale(baseSize: model.layout.size, screen: screen.visibleFrame)
    if let host = panel.contentView as? Hosting, host.rootView.scale != scale {
      host.rootView = SelectionPillView(model: model, scale: scale)
    }
    panel.setFrame(
      appearance.frame(point: anchor, screen: screen.visibleFrame, baseSize: model.layout.size), display: true)
    panel.acceptsTyping = model.mode == .alias
    if panel.isVisible, panel.acceptsTyping, !panel.isKeyWindow { panel.makeKey() }
  }
  func hide() {
    model.end()
    panel.orderOut(nil)
    panel.acceptsTyping = false
  }
}
