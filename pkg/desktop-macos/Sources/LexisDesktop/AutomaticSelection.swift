import AppKit
import LexisCore
import LexisSelection

/// One AX read at a time. Mouse gestures coalesce; late replies never reopen a pill.
@MainActor final class AutomaticSelection {
  private let preferences: Preferences
  private let pill: SelectionPill
  private var globalMonitor: Any?, keyMonitor: Any?, localMonitor: Any?, activation: NSObjectProtocol?
  private var gesture = SelectionGesture()
  private var revision = UUID()
  private var debounce: Task<Void, Never>?
  private var reading = false
  private var pending: Request?
  private struct Request {
    let pid: pid_t
    let point: CGPoint
    let axPoint: CGPoint
    let revision: UUID
    let options: SelectionReader.Options
  }
  var onLookup: ((String, SelectionSource?) -> Void)? {
    didSet { pill.onLookup = onLookup }
  }
  var onStatus: ((String) -> Void)?
  init(preferences: Preferences, service: SelectionService) {
    self.preferences = preferences
    pill = SelectionPill(service: service)
  }
  func start() {
    guard globalMonitor == nil else { return }
    guard SelectionReader.authorized else {
      onStatus?("等待辅助功能授权；授权后自动恢复划词")
      return
    }
    // Mouse observation must not depend on keyboard-monitor authorization.
    globalMonitor = NSEvent.addGlobalMonitorForEvents(matching: [
      .leftMouseDown, .leftMouseUp, .rightMouseDown, .scrollWheel,
    ]) { [weak self] event in
      self?.receive(event)
    }
    if SelectionReader.authorized {
      keyMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.keyDown]) { [weak self] _ in
        guard let self, !pill.isTyping else { return }
        invalidate()
      }
    }
    onStatus?(globalMonitor == nil ? "无法建立鼠标监听：请重新启动 Lexis" : "鼠标监听已开启 · 等待拖选或双击")
    localMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .scrollWheel, .keyDown])
    { [weak self] event in
      guard let self else { return event }
      if pill.handleKey(event) { return nil }
      if !pill.owns(event) { invalidate() }
      return event  // Never swallow source-app events or pill clicks.
    }
    activation = NSWorkspace.shared.notificationCenter.addObserver(
      forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main
    ) { [weak self] notification in
      MainActor.assumeIsolated {
        guard let self else { return }
        let app = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
        if app?.processIdentifier == ProcessInfo.processInfo.processIdentifier && self.pill.isEditing { return }
        self.invalidate()
      }
    }
  }
  func invalidate() {
    revision = UUID()
    pending = nil
    debounce?.cancel()
    debounce = nil
    gesture.reset()
    pill.hide()
  }
  private func allowed(_ app: NSRunningApplication) -> Bool {
    SelectionReader.authorized
      && SelectionPolicy.allows(
        enabled: preferences.automaticSelection,
        sourcePID: app.processIdentifier, ownPID: ProcessInfo.processInfo.processIdentifier,
        bundleID: app.bundleIdentifier, applications: preferences.selectionApplications, preferWeb: preferences.preferWeb)
  }
  private func receive(_ event: NSEvent) {
    if pill.owns(event) { return }
    guard event.type != .scrollWheel, event.type != .rightMouseDown, event.type != .keyDown else {
      invalidate()
      return
    }
    guard let app = NSWorkspace.shared.frontmostApplication, allowed(app) else {
      invalidate()
      if !SelectionReader.authorized { onStatus?("等待辅助功能授权；授权后自动恢复划词") }
      return
    }
    let point = NSEvent.mouseLocation
    if event.type == .leftMouseDown {
      invalidate()
      gesture.begin(point: point, pid: app.processIdentifier)
      onStatus?("已收到鼠标操作 · 等待选词结束")
    } else if gesture.finish(point: point, pid: app.processIdentifier, clicks: event.clickCount) {
      let top = NSScreen.screens.first?.frame.maxY ?? 0
      pending = Request(
        pid: app.processIdentifier, point: point,
        axPoint: CGPoint(x: point.x, y: top - point.y), revision: revision,
        options: SelectionReader.Options(app, preferences))
      schedule()
    }
  }
  private func schedule() {
    debounce?.cancel()
    debounce = Task { [weak self] in
      do { try await Task.sleep(nanoseconds: 180_000_000) } catch { return }
      self?.readPending()
    }
  }
  private func readPending() {
    guard !reading, let request = pending else { return }
    pending = nil
    reading = true
    onStatus?("已检测划词 · 正在读取选区")
    Task { [weak self] in
      let capture = await Task.detached(priority: .userInitiated) {
        await SelectionReader.captureCompatible(pid: request.pid, at: request.axPoint, options: request.options)
      }.value
      guard let self else { return }
      reading = false
      if revision == request.revision, let app = NSWorkspace.shared.frontmostApplication,
        app.processIdentifier == request.pid, allowed(app), NSEvent.pressedMouseButtons == 0
      {
        if let capture {
          let anchor = SelectionPolicy.pillAnchor(
            selection: capture.bounds, fallback: request.point,
            primaryTop: NSScreen.screens.first?.frame.maxY ?? 0)
          if pill.show(text: capture.text, point: anchor, source: capture.source) {
            onStatus?("已读到选区 · 已显示药丸")
          } else {
            onStatus?("正在保存，完成后可继续划词")
          }
        } else {
          onStatus?("未读到选区：该文字层未提供可读取选区，可尝试快捷键或手动粘贴")
        }
      }
      if pending != nil { schedule() }
    }
  }
  func stop() {
    invalidate()
    if let globalMonitor { NSEvent.removeMonitor(globalMonitor) }
    if let keyMonitor { NSEvent.removeMonitor(keyMonitor) }
    if let localMonitor { NSEvent.removeMonitor(localMonitor) }
    if let activation { NSWorkspace.shared.notificationCenter.removeObserver(activation) }
    globalMonitor = nil
    keyMonitor = nil
    localMonitor = nil
    activation = nil
    onStatus?("自动划词已暂停")
  }
}
