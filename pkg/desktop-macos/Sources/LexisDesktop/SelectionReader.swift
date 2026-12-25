import AppKit
import ApplicationServices
import LexisCore

enum SelectionReader {
  struct Capture: Sendable {
    let text: String
    let bounds: CGRect?
    var source: SelectionSource?
  }
  struct Options: Sendable {
    let name: String?
    let context: Bool
    init(_ app: NSRunningApplication, _ preferences: Preferences) {
      name = preferences.includeSource ? (app.localizedName ?? app.bundleIdentifier ?? "Mac") : nil
      context = preferences.includeSource && preferences.includeContext
    }
  }
  static var authorized: Bool { AXIsProcessTrusted() }
  // Called after a selection gesture or hotkey. No copy simulation or full-tree scan.
  // `point` uses Accessibility's top-left screen coordinates.
  static func capture(pid: pid_t, at point: CGPoint?, options: Options) -> Capture? {
    guard authorized else { return nil }
    let application = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(application, 0.2)
    func snapshot(_ node: AXUIElement, _ text: String, _ bounds: CGRect?) -> Capture {
      var result = Capture(text: text, bounds: bounds)
      guard let app = options.name else { return result }
      var title: String?
      var sentence = text
      if options.context {
        if let window = element(application, kAXFocusedWindowAttribute) {
          AXUIElementSetMessagingTimeout(window, 0.1)
          title = attribute(window, kAXTitleAttribute) as? String
        }
        sentence = excerpt(node, text)
      }
      result.source = SelectionSource(sentence: sentence, app: app, title: title)
      return result
    }
    func containerSelection() -> Capture? {
      if let window = element(application, kAXFocusedWindowAttribute), let text = selected(window) {
        return snapshot(window, text, selectionBounds(window))
      }
      return selected(application).map { snapshot(application, $0, nil) }
    }
    let focused = element(application, kAXFocusedUIElementAttribute)
    if let focused {
      AXUIElementSetMessagingTimeout(focused, 0.15)
      if secure(focused) { return nil }
    }
    if let point {
      var hit: AXUIElement?
      if AXUIElementCopyElementAtPosition(application, Float(point.x), Float(point.y), &hit) == .success {
        var current = hit
        let deadline = Date().addingTimeInterval(0.8)
        // A text hit may expose its selection on a parent text area.
        for _ in 0..<16 {
          guard let node = current, Date() < deadline else { break }
          AXUIElementSetMessagingTimeout(node, 0.15)
          if secure(node) { return nil }
          if let text = selected(node) {
            let bounds = selectionBounds(node)
            if SelectionPolicy.nearPointer(point, bounds: bounds) { return snapshot(node, text, bounds) }
          }
          current = element(node, kAXParentAttribute)
        }
      }
      // A fresh selection gesture is required by the caller. Missing bounds
      // are not evidence that a web renderer's current selection is invalid.
      if let focused {
        let bounds = selectionBounds(focused)
        if SelectionPolicy.nearPointer(point, bounds: bounds), let text = selected(focused) {
          return snapshot(focused, text, bounds)
        }
      }
      return containerSelection()
    }
    if let focused, let text = selected(focused) { return snapshot(focused, text, selectionBounds(focused)) }
    // Some read-only web views keep the marker selection on their window,
    // rather than the focused input or the static text under the pointer.
    return containerSelection()
  }
  private static func excerpt(_ node: AXUIElement, _ text: String) -> String {
    guard text.utf16.count <= 256, let role = attribute(node, kAXRoleAttribute) as? String else { return text }
    if role != "AXStaticText" {
      var writable = DarwinBoolean(false)
      guard role == "AXTextArea",
        AXUIElementIsAttributeSettable(node, kAXValueAttribute as CFString, &writable) == .success,
        !writable.boolValue else { return text }
    }
    var selected = CFRange()
    guard let raw = attribute(node, kAXSelectedTextRangeAttribute), CFGetTypeID(raw) == AXValueGetTypeID(),
      AXValueGetValue(unsafeBitCast(raw, to: AXValue.self), .cfRange, &selected),
      selected.location >= 0, selected.length > 0, selected.length <= 256,
      let count = attribute(node, kAXNumberOfCharactersAttribute) as? Int,
      count >= selected.length, selected.location <= count - selected.length
    else { return text }
    let left = min(120, selected.location)
    let right = min(120, count - selected.location - selected.length)
    var span = CFRange(location: selected.location - left, length: left + selected.length + right)
    var result: CFTypeRef?
    guard let range = AXValueCreate(.cfRange, &span),
      AXUIElementCopyParameterizedAttributeValue(node, kAXStringForRangeParameterizedAttribute as CFString, range, &result) == .success,
      let snippet = result as? String, snippet.utf16.count == span.length else { return text }
    return SelectionSource.excerpt(snippet, selection: NSRange(location: left, length: selected.length), word: text)
  }
  private static func element(_ parent: AXUIElement, _ attribute: String) -> AXUIElement? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(parent, attribute as CFString, &value) == .success,
      let value, CFGetTypeID(value) == AXUIElementGetTypeID()
    else { return nil }
    return unsafeBitCast(value, to: AXUIElement.self)
  }
  private static func secure(_ element: AXUIElement) -> Bool {
    var role: CFTypeRef?
    AXUIElementCopyAttributeValue(element, kAXSubroleAttribute as CFString, &role)
    return (role as? String) == (kAXSecureTextFieldSubrole as String)
  }
  private static func selected(_ element: AXUIElement) -> String? {
    let plain = attribute(element, kAXSelectedTextAttribute) as? String
    return SelectionPolicy.selectedText(plain: plain) {
      guard let range = attribute(element, "AXSelectedTextMarkerRange") else { return nil }
      var text: CFTypeRef?
      guard
        AXUIElementCopyParameterizedAttributeValue(
          element, "AXStringForTextMarkerRange" as CFString,
          range, &text) == .success
      else { return nil }
      return text as? String
    }
  }
  private static func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
    return value
  }
  private static func selectionBounds(_ element: AXUIElement) -> CGRect? {
    AXUIElementSetMessagingTimeout(element, 0.15)
    var range: CFTypeRef?
    var bounds: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, &range) == .success,
      let range,
      AXUIElementCopyParameterizedAttributeValue(
        element, kAXBoundsForRangeParameterizedAttribute as CFString, range, &bounds) == .success,
      let bounds, CFGetTypeID(bounds) == AXValueGetTypeID()
    else { return nil }
    var rect = CGRect.zero
    guard AXValueGetValue(unsafeBitCast(bounds, to: AXValue.self), .cgRect, &rect), !rect.isEmpty,
      [rect.minX, rect.minY, rect.width, rect.height].allSatisfy(\.isFinite)
    else { return nil }
    return rect
  }
  static func captureCompatible(pid: pid_t, at point: CGPoint? = nil, options: Options) async -> Capture? {
    if let value = capture(pid: pid, at: point, options: options) { return value }
    // Electron explicitly exposes this opt-in. Never poke EnhancedUserInterface
    // on arbitrary apps: it can change window-management behavior.
    guard WebAccessibility.requestIfSupported(pid: pid) else { return nil }
    do { try await Task.sleep(nanoseconds: 2_200_000_000) } catch { return nil }
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { return nil }
    return capture(pid: pid, at: point, options: options)
  }
}
