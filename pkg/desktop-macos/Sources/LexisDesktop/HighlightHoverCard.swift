import AppKit
import LexisCore
import LexisSelection
import SwiftUI

/// Only the card receives input. The highlight overlay remains completely mouse-through.
@MainActor final class HighlightHoverCard {
  private final class Panel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
  }
  private final class Hosting: NSHostingView<HighlightHoverView> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  }
  let model: HighlightHoverModel
  private weak var lookup: LookupModel?
  private let panel: NSPanel
  var onClose: (() -> Void)?
  var frame: CGRect? { panel.isVisible ? panel.frame : nil }
  init(lookup: LookupModel) {
    self.lookup = lookup
    model = HighlightHoverModel(
      load: { [weak lookup] key in
        guard let lookup else { throw CancellationError() }
        return try await lookup.highlightDetail(key: key)
      }, errorMessage: LookupModel.errorMessage)
    panel = Panel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    panel.level = .popUpMenu
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = true
    panel.hidesOnDeactivate = false
    panel.isReleasedWhenClosed = false
    panel.collectionBehavior = [.fullScreenAuxiliary, .canJoinAllSpaces, .ignoresCycle]
  }
  func owns(_ event: NSEvent) -> Bool {
    event.window === panel || (event.type == .keyDown && panel.isKeyWindow)
      || (event.type != .keyDown && frame?.contains(NSEvent.mouseLocation) == true)
  }
  func show(key: String, anchor: CGRect) {
    guard let lookup, let screen = NSScreen.screens.first(where: { $0.frame.intersects(anchor) }) else { return }
    model.show(key: key)
    panel.contentView = Hosting(
      rootView: HighlightHoverView(
        model: model, appearance: lookup.appearance,
        style: lookup.styleConfig
      ) { [weak self] in
        self?.hide()
        self?.onClose?()
      })
    panel.setFrame(HighlightHoverState.frame(anchor: anchor, screen: screen.visibleFrame), display: true)
    panel.orderFrontRegardless()  // Do not activate Lexis or make the panel key on hover.
  }
  func hide() {
    panel.orderOut(nil)
    panel.contentView = nil
    model.hide()
  }
}
