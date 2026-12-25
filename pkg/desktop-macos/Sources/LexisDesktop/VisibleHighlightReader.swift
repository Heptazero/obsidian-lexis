import AppKit
import ApplicationServices
import LexisCore

/// Foreground, read-only text only. Never estimates substring positions from paragraph bounds.
enum VisibleHighlightReader {
  struct Result: Sendable {
    let rectangles: [HighlightRectangle]
    let diagnostics: HighlightDiagnostics
    var pending = false
    var readable: Bool { diagnostics.textNodes > 0 }
  }
  enum Work {
    case node(AXUIElement, CGRect, Int)
    case children(AXUIElement, CGRect, Int, String, Int)
  }
  final class Session {
    let id: UUID
    let window: AXUIElement
    let frame: CGRect
    var queue: HighlightScanQueue<Work>
    var visited: [AXUIElement] = []
    var rectangles: [HighlightRectangle] = []
    var report = HighlightDiagnostics()
    var characters = 16_000
    var slices = 0
    init(id: UUID, window: AXUIElement, frame: CGRect, viewport: CGRect) {
      self.id = id
      self.window = window
      self.frame = frame
      queue = HighlightScanQueue(root: .node(window, viewport, 0))
    }
  }
  private final class Probe {
    let deadline = Date().addingTimeInterval(0.75)
    var calls = 600
    var characters = 16_000
    var live: Bool { !Task.isCancelled && calls > 0 && Date() < deadline }
    func value(_ node: AXUIElement, _ name: String) -> CFTypeRef? {
      guard live else { return nil }
      calls -= 1
      var value: CFTypeRef?
      guard AXUIElementCopyAttributeValue(node, name as CFString, &value) == .success else { return nil }
      return value
    }
    func parameter(_ node: AXUIElement, _ name: String, range: CFRange) -> CFTypeRef? {
      guard live else { return nil }
      calls -= 1
      var range = range
      guard let parameter = AXValueCreate(.cfRange, &range) else { return nil }
      var result: CFTypeRef?
      guard AXUIElementCopyParameterizedAttributeValue(node, name as CFString, parameter, &result) == .success else {
        return nil
      }
      return result
    }
    func element(_ node: AXUIElement, _ name: String) -> AXUIElement? {
      guard let value = value(node, name), CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
      return unsafeBitCast(value, to: AXUIElement.self)
    }
    func frame(_ node: AXUIElement) -> CGRect? {
      guard let p = value(node, kAXPositionAttribute), let s = value(node, kAXSizeAttribute),
        CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID()
      else { return nil }
      var point = CGPoint.zero
      var size = CGSize.zero
      guard AXValueGetValue(unsafeBitCast(p, to: AXValue.self), .cgPoint, &point),
        AXValueGetValue(unsafeBitCast(s, to: AXValue.self), .cgSize, &size),
        [point.x, point.y, size.width, size.height].allSatisfy(\.isFinite), size.width > 0, size.height > 0
      else { return nil }
      return CGRect(origin: point, size: size)
    }
    func children(_ node: AXUIElement, name: String? = nil, offset: Int = 0)
      -> (nodes: [AXUIElement], next: (String, Int)?)
    {
      for name in name.map({ [$0] }) ?? ["AXVisibleChildren", kAXChildrenAttribute] {
        guard live else { return ([], nil) }
        calls -= 2
        var count: CFIndex = 0
        var values: CFArray?
        if AXUIElementGetAttributeValueCount(node, name as CFString, &count) == .success,
          count > offset,
          AXUIElementCopyAttributeValues(node, name as CFString, offset, min(count - offset, 64), &values) == .success,
          let values
        {
          let children = HighlightAXTree.decode(values)
          if !children.isEmpty { return (children, count > offset + 64 ? (name, offset + 64) : nil) }
        } else if let raw = value(node, name), CFGetTypeID(raw) == CFArrayGetTypeID() {
          let array = unsafeBitCast(raw, to: CFArray.self)
          let children = HighlightAXTree.decode(array, offset: offset)
          if !children.isEmpty {
            return (children, CFArrayGetCount(array) > offset + 64 ? (name, offset + 64) : nil)
          }
        }
      }
      return ([], nil)
    }
    func text(_ node: AXUIElement, role: String) -> (String, Int)? {
      guard characters > 0 else { return nil }
      if let value = value(node, "AXVisibleCharacterRange"), CFGetTypeID(value) == AXValueGetTypeID() {
        var visible = CFRange()
        if AXValueGetValue(unsafeBitCast(value, to: AXValue.self), .cfRange, &visible),
          visible.location >= 0, visible.length > 0, visible.location < Int.max - 16_000
        {
          visible.length = min(visible.length, characters)
          if let text = parameter(node, "AXStringForRange", range: visible) as? String,
            !text.isEmpty, text.utf16.count <= characters
          {
            characters -= text.utf16.count
            return (text, visible.location)
          }
        }
      }
      // Without a visible range, never fetch the full value of a document/text area.
      guard role == "AXStaticText" else { return nil }
      if let count = value(node, "AXNumberOfCharacters") as? Int, count > characters { return nil }
      let plain = value(node, kAXValueAttribute) as? String
      let candidate = plain?.isEmpty == false ? plain : (value(node, kAXTitleAttribute) as? String)
      guard let text = candidate,
        !text.isEmpty, text.utf16.count <= characters
      else { return nil }
      characters -= text.utf16.count
      return (text, 0)
    }
    func bounds(_ node: AXUIElement, _ range: NSRange) -> CGRect? {
      guard
        let value = parameter(node, "AXBoundsForRange", range: CFRange(location: range.location, length: range.length)),
        CFGetTypeID(value) == AXValueGetTypeID()
      else { return nil }
      var rect = CGRect.zero
      return AXValueGetValue(unsafeBitCast(value, to: AXValue.self), .cgRect, &rect) ? rect : nil
    }
  }
  static func read(pid: pid_t, matcher: HighlightMatcher, screens: CGRect, id: UUID, session: inout Session?) -> Result
  {
    guard AXIsProcessTrusted(), !Task.isCancelled else {
      return Result(rectangles: [], diagnostics: HighlightDiagnostics(reason: .permission))
    }
    let probe = Probe()
    let application = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(application, 0.04)
    guard let window = probe.element(application, kAXFocusedWindowAttribute) else {
      return Result(rectangles: [], diagnostics: HighlightDiagnostics(reason: .window))
    }
    AXUIElementSetMessagingTimeout(window, 0.04)
    guard let frame = probe.frame(window) else {
      return Result(rectangles: [], diagnostics: HighlightDiagnostics(reason: .windowFrame))
    }
    guard !frame.intersection(screens).isNull else {
      return Result(rectangles: [], diagnostics: HighlightDiagnostics(reason: .offscreen))
    }
    let viewport = frame.intersection(screens)
    if let prior = session, prior.id == id,
      !CFEqual(prior.window, window) || prior.frame != frame
    {
      session = nil
      return Result(rectangles: [], diagnostics: HighlightDiagnostics(reason: .changed))
    }
    let state =
      session.flatMap { $0.id == id ? $0 : nil }
      ?? Session(id: id, window: window, frame: frame, viewport: viewport)
    state.slices += 1
    probe.characters = state.characters
    var rectangles = state.rectangles
    var report = state.report
    func enqueue(_ node: AXUIElement, _ clip: CGRect, _ depth: Int, name: String? = nil, offset: Int = 0) {
      let page = probe.children(node, name: name, offset: offset)
      guard probe.live else { return }
      var tasks = page.nodes.map { Work.node($0, clip, depth + 1) }
      if let (name, next) = page.next { tasks.append(.children(node, clip, depth, name, next)) }
      state.queue.push(tasks)
    }
    while probe.live, rectangles.count < 80, probe.characters > 0, let work = state.queue.pop() {
      if case .children(let node, let clip, let depth, let name, let offset) = work {
        enqueue(node, clip, depth, name: name, offset: offset)
        if !probe.live { state.queue.push([work]) }
        continue
      }
      guard case .node(let node, let parentClip, let depth) = work else { continue }
      guard !HighlightAXTree.contains(node, in: state.visited) else { continue }
      let priorReport = report
      let priorRectangles = rectangles.count
      let priorCharacters = probe.characters
      // If a slice ends halfway through a node, retry it, not the entire root window.
      defer {
        if !probe.live && !Task.isCancelled {
          report = priorReport
          rectangles = Array(rectangles.prefix(priorRectangles))
          probe.characters = priorCharacters
          state.queue.push([work])
        } else {
          state.visited.append(node)
        }
      }
      report.nodes += 1
      AXUIElementSetMessagingTimeout(node, 0.04)
      let role = probe.value(node, kAXRoleAttribute) as? String ?? ""
      let subrole = probe.value(node, kAXSubroleAttribute) as? String
      if subrole == "AXSecureTextField" || role == "AXTextField" || role == "AXComboBox" {
        report.skippedInputs += 1
        continue
      }
      let nodeFrame = probe.frame(node)
      let clip = nodeFrame.map { parentClip.intersection($0) } ?? parentClip
      if clip.isNull || clip.isEmpty { continue }
      var editable = (probe.value(node, "AXEditable") as? Bool) == true
      if role == "AXTextArea", probe.live {
        var writable: DarwinBoolean = false
        probe.calls -= 1
        let known = AXUIElementIsAttributeSettable(node, kAXValueAttribute as CFString, &writable) == .success
        editable = editable || !known || writable.boolValue
      }
      if editable {
        report.skippedInputs += 1
        continue
      }
      if HighlightGeometry.readable(role: role, subrole: subrole, editable: editable),
        let (text, base) = probe.text(node, role: role)
      {
        report.textNodes += 1
        let priorCount = rectangles.count
        for match in matcher.matches(text, limit: 80 - rectangles.count) {
          report.matches += 1
          guard probe.live else { break }
          let range = NSRange(location: base + match.range.location, length: match.range.length)
          var boxes: [CGRect] = []
          if let exact = probe.bounds(node, range), let rect = HighlightGeometry.clipped(exact, to: clip) {
            boxes = [rect]
          } else if HighlightGeometry.wholeElement(
            role: role, base: base, match: match.range, textLength: text.utf16.count),
            let nodeFrame, let rect = HighlightGeometry.clipped(nodeFrame, to: clip)
          {
            boxes = [rect]  // Whole-element bounds are only valid for an exact whole-element match.
          } else if match.range.length <= 32 {
            let source = text as NSString
            var offset = match.range.location
            while offset < NSMaxRange(match.range), boxes.count < 32, probe.live {
              let character = source.rangeOfComposedCharacterSequence(at: offset)
              guard
                let box = probe.bounds(node, NSRange(location: base + character.location, length: character.length)),
                let rect = HighlightGeometry.clipped(box, to: clip)
              else {
                boxes = []
                break
              }
              boxes.append(rect)
              offset = NSMaxRange(character)
            }
          }
          for box in boxes.prefix(80 - rectangles.count) {
            rectangles.append(HighlightRectangle(rect: box, color: match.color, opacity: match.opacity, key: match.key))
          }
        }
        // Reading a parent text area already covers its visible static-text descendants.
        if role == "AXStaticText" || (role == "AXTextArea" && rectangles.count > priorCount) { continue }
      }
      if depth < 32 {
        enqueue(node, clip, depth)
      }
    }
    // A bounded partial pass is useful; don't discard it merely because its budget ran out.
    // Recheck focused-window identity as well as its position before publishing geometry.
    let pending =
      !state.queue.isEmpty && state.slices < 8 && state.queue.visited < 900
      && probe.characters > 0 && rectangles.count < 80
    report.limited = !state.queue.isEmpty || state.queue.truncated || probe.characters == 0 || rectangles.count >= 80
    let verification = Probe()
    guard !Task.isCancelled,
      let currentWindow = verification.element(application, kAXFocusedWindowAttribute),
      CFEqual(currentWindow, window), verification.frame(window) == frame, AXIsProcessTrusted()
    else {
      session = nil
      report.reason = .changed
      return Result(rectangles: [], diagnostics: report)
    }
    report.rectangles = rectangles.count
    if pending {
      report.reason = .scanning
    } else if !rectangles.isEmpty {
      report.reason = .ready
    } else if report.limited {
      report.reason = .budget
    } else if report.textNodes == 0 {
      report.reason = .noText
    } else {
      report.reason = report.matches == 0 ? .noMatch : .noBounds
    }
    state.rectangles = rectangles
    state.report = report
    state.characters = probe.characters
    session = pending ? state : nil
    return Result(rectangles: rectangles, diagnostics: report, pending: pending)
  }
}

/// AX references and the traversal frontier never leave this serialized worker.
actor HighlightScanner {
  private var session: VisibleHighlightReader.Session?
  func read(pid: pid_t, matcher: HighlightMatcher, screens: CGRect, id: UUID) -> VisibleHighlightReader.Result {
    VisibleHighlightReader.read(pid: pid, matcher: matcher, screens: screens, id: id, session: &session)
  }
  func clear() { session = nil }
}
