import AppKit
import Combine
import LexisCore

/// At most one bounded AX pass is running, even across stop/restart and permission changes.
@MainActor final class GlobalHighlighting {
  private let model: LookupModel
  private let preferences: Preferences
  private let overlay = HighlightOverlay()
  private let scanner = HighlightScanner()
  private let hover: HighlightHoverCard
  private var hoverState = HighlightHoverState()
  private var hoverTargets: [HighlightRectangle] = []
  private var hoverTimer: Timer?
  private var scanID = UUID()
  private let windowChanges = HighlightWindowObserver()
  private var wordsChanged: AnyCancellable?
  private var timer: Timer?
  private var monitor: Any?, localMonitor: Any?
  private var activation: NSObjectProtocol?, displays: NSObjectProtocol?
  private var matcher: HighlightMatcher?
  private var buildTask: Task<Void, Never>?, loadTask: Task<Void, Never>?, scanTask: Task<Void, Never>?
  private var catalog = UUID()
  private var epoch = HighlightEpoch()
  private var idleAfter = Date.distantPast
  private var nextScan = Date.distantPast
  private var scanning = false
  private var active = false
  var onStatus: ((String) -> Void)?
  var onReport: ((String) -> Void)?

  init(model: LookupModel) {
    self.model = model
    hover = HighlightHoverCard(lookup: model)
    preferences = model.preferences
    wordsChanged = model.$words.sink { [weak self] words in self?.update(words) }
    hover.onClose = { [weak self] in self?.hoverState.reset() }
  }
  func restart() {
    stop()
    guard preferences.globalHighlighting else {
      onStatus?("全局高亮已关闭")
      return
    }
    guard SelectionReader.authorized else {
      onStatus?("全局高亮：等待辅助功能授权")
      return
    }
    active = true
    onReport?("")
    windowChanges.onChange = { [weak self] in self?.invalidate() }
    onStatus?("全局高亮：正在准备词库")
    update(model.words)
    if !model.connected {
      loadTask = Task { [weak self] in
        guard let self else { return }
        do { _ = try await model.loadSelection() } catch {
          if active && !Task.isCancelled { onStatus?("全局高亮：请连接词库后刷新") }
        }
      }
    }
    let events: NSEvent.EventTypeMask = [
      .scrollWheel, .leftMouseDown, .leftMouseUp, .leftMouseDragged,
      .rightMouseDown, .keyDown, .magnify, .swipe, .rotate,
    ]
    monitor = NSEvent.addGlobalMonitorForEvents(matching: events) { [weak self] _ in self?.invalidate() }
    localMonitor = NSEvent.addLocalMonitorForEvents(matching: events) { [weak self] event in
      if let self, hover.owns(event) {
        if event.type == .keyDown, event.keyCode == 53 {
          hover.hide()
          hoverState.reset()
          return nil
        }
        return event
      }
      self?.invalidate()
      return event  // Never captures, rewrites or swallows another application's input.
    }
    activation = NSWorkspace.shared.notificationCenter.addObserver(
      forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated {
        self?.windowChanges.stop()
        self?.invalidate()
      }
    }
    displays = NotificationCenter.default.addObserver(
      forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main
    ) { [weak self] _ in MainActor.assumeIsolated { self?.invalidate() } }
    timer = Timer.scheduledTimer(withTimeInterval: 0.45, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.tick() }
    }
    hoverTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.tickHover() }
    }
  }
  func invalidate() {
    epoch.invalidate()
    scanID = UUID()
    hoverState.reset()
    hoverTargets = []
    hover.hide()
    idleAfter = Date().addingTimeInterval(0.65)
    nextScan = idleAfter
    overlay.hide()
    scanTask?.cancel()
  }
  private func update(_ words: [Word]) {
    guard active else { return }
    catalog = UUID()
    let id = catalog
    buildTask?.cancel()
    invalidate()
    matcher = nil
    guard !words.isEmpty else {
      onStatus?("全局高亮：等待词库，请点击刷新")
      return
    }
    let job = Task.detached(priority: .utility) { HighlightMatcher(words: words) }
    buildTask = Task { [weak self] in
      let value = await withTaskCancellationHandler(operation: { await job.value }, onCancel: { job.cancel() })
      guard let self, active, catalog == id, !Task.isCancelled else { return }
      matcher = value
      onStatus?(value.isEmpty ? "全局高亮：没有启用高亮的词条" : "全局高亮：等待前台可读文字")
    }
  }
  private func allowed(_ app: NSRunningApplication) -> Bool {
    active && preferences.globalHighlighting && SelectionReader.authorized && !app.isHidden && !app.isTerminated
      && SelectionPolicy.allows(
        enabled: true, sourcePID: app.processIdentifier,
        ownPID: ProcessInfo.processInfo.processIdentifier, bundleID: app.bundleIdentifier,
        applications: preferences.selectionApplications, preferWeb: preferences.preferWeb)
  }
  private func tick() {
    guard active else { return }
    guard let app = NSWorkspace.shared.frontmostApplication else {
      overlay.hide()
      return
    }
    guard allowed(app) else {
      overlay.hide()
      if SelectionPolicy.usesWebExtension(app.bundleIdentifier, preferred: preferences.preferWeb) {
        onStatus?("全局高亮：浏览器交由 Lexis Web 处理")
        return
      }
      onStatus?(
        !SelectionReader.authorized
          ? "全局高亮：等待辅助功能授权"
          : app.processIdentifier == ProcessInfo.processInfo.processIdentifier
            ? "全局高亮：等待切回其它 App" : "全局高亮：当前 App 已按名单跳过")
      return
    }
    guard hover.frame == nil, !scanning, Date() >= idleAfter, Date() >= nextScan, NSEvent.pressedMouseButtons == 0,
      let matcher, !matcher.isEmpty, let primary = NSScreen.screens.first
    else { return }
    let top = primary.frame.maxY
    let screens = NSScreen.screens.reduce(CGRect.null) {
      $0.union(HighlightGeometry.cocoa($1.visibleFrame, primaryTop: top))
    }
    let pid = app.processIdentifier
    windowChanges.observe(pid: pid)
    let ticket = epoch.ticket(pid: pid)
    scanning = true
    let id = scanID
    scanTask = Task { [weak self] in
      guard let self else { return }
      let result = await scanner.read(pid: pid, matcher: matcher, screens: screens, id: id)
      defer { scanning = false }
      guard !Task.isCancelled, let current = NSWorkspace.shared.frontmostApplication,
        epoch.accepts(ticket, pid: current.processIdentifier, allowed: allowed(current)), Date() >= idleAfter
      else { return }
      onReport?("\(current.localizedName ?? "当前 App")：\(result.diagnostics.summary)")
      if !result.pending && result.rectangles.isEmpty {
        let compatibility = Task.detached(priority: .utility) {
          guard !Task.isCancelled, NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else {
            return false
          }
          return WebAccessibility.requestIfSupported(pid: pid)
        }
        let requested = await withTaskCancellationHandler(
          operation: { await compatibility.value }, onCancel: { compatibility.cancel() })
        guard !Task.isCancelled, let front = NSWorkspace.shared.frontmostApplication,
          epoch.accepts(ticket, pid: front.processIdentifier, allowed: allowed(front))
        else { return }
        if requested {
          overlay.hide()
          hoverTargets = []
          hover.hide()
          hoverState.reset()
          nextScan = Date().addingTimeInterval(2.3)
          onStatus?("全局高亮：等待应用提供文字层")
          return
        }
      }
      // A periodic refresh starts at the root again. Do not replace a complete
      // frame with a temporary empty/partial slice. Gestures still clear it immediately.
      if result.pending && !hoverTargets.isEmpty {
        nextScan = Date().addingTimeInterval(0.15)
        return
      }
      overlay.show(result.rectangles, primaryTop: top)
      hoverTargets = result.rectangles.map {
        HighlightRectangle(
          rect: HighlightGeometry.cocoa($0.rect, primaryTop: top), color: $0.color,
          opacity: $0.opacity, key: $0.key)
      }
      if !result.pending { scanID = UUID() }
      nextScan = Date().addingTimeInterval(result.pending ? 0.15 : result.rectangles.isEmpty ? 6 : 3)
      onStatus?(
        !result.rectangles.isEmpty
          ? "全局高亮：\(result.rectangles.count) 处" : "全局高亮：\(result.diagnostics.summary)")
    }
  }
  private func tickHover() {
    guard !hoverTargets.isEmpty || hover.frame != nil else { return }
    guard active, let app = NSWorkspace.shared.frontmostApplication, allowed(app),
      Date() >= idleAfter, NSEvent.pressedMouseButtons == 0
    else {
      hover.hide()
      hoverState.reset()
      return
    }
    switch hoverState.update(
      point: NSEvent.mouseLocation, targets: hoverTargets,
      card: hover.frame, time: Date.timeIntervalSinceReferenceDate)
    {
    case .none: break
    case .hide: hover.hide()
    case .show(let key, let anchor): hover.show(key: key, anchor: anchor)
    }
  }
  func stop() {
    active = false
    catalog = UUID()
    invalidate()
    timer?.invalidate()
    timer = nil
    hoverTimer?.invalidate()
    hoverTimer = nil
    if let monitor { NSEvent.removeMonitor(monitor) }
    if let localMonitor { NSEvent.removeMonitor(localMonitor) }
    if let activation { NSWorkspace.shared.notificationCenter.removeObserver(activation) }
    if let displays { NotificationCenter.default.removeObserver(displays) }
    monitor = nil
    localMonitor = nil
    activation = nil
    displays = nil
    buildTask?.cancel()
    loadTask?.cancel()
    matcher = nil
    windowChanges.stop()
    overlay.clear()
    Task { await scanner.clear() }
  }
}
