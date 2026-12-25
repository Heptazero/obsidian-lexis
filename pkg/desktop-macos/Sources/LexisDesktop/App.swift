import AppKit
import LexisCore
import SwiftUI

@main struct LexisDesktopApp {
  @MainActor static func main() {
    let application = NSApplication.shared
    let delegate = AppDelegate()
    application.delegate = delegate
    application.setActivationPolicy(.accessory)
    withExtendedLifetime(delegate) { application.run() }
  }
}

@MainActor final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
  let model = LookupModel()
  let shortcut = GlobalShortcut()
  let permission = AccessibilityPermission()
  private var status: NSStatusItem?
  private var panel: NSPanel?
  private var settingsPanel: NSWindow?
  private var selectionTask: Task<Void, Never>?
  private var selectionRevision = UUID()
  private var automatic: AutomaticSelection?
  private var automaticMenuItem: NSMenuItem?
  private var highlights: GlobalHighlighting?
  private var highlightMenuItem: NSMenuItem?

  func applicationDidFinishLaunching(_ notification: Notification) {
    installEditingMenu()
    status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    if let button = status?.button {
      let mark = NSImage(size: NSSize(width: 18, height: 18), flipped: false) { rect in
        NSColor.black.setFill()
        let shape = NSBezierPath(roundedRect: rect, xRadius: 4, yRadius: 4)
        shape.windingRule = .evenOdd
        shape.appendRect(NSRect(x: 4, y: 4, width: 3, height: 10))
        shape.appendRect(NSRect(x: 7, y: 4, width: 7, height: 2.5))
        shape.appendRect(NSRect(x: 9, y: 11.5, width: 5, height: 2.5))
        shape.fill()
        return true
      }
      mark.isTemplate = true
      button.image = mark
      button.toolTip = "Lexis Desktop · 正在运行"
      button.setAccessibilityLabel("Lexis Desktop")
    }
    let menu = NSMenu()
    let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
    menu.addItem(NSMenuItem(title: "Lexis \(version) · 正在运行", action: nil, keyEquivalent: ""))
    menu.addItem(.separator())
    let open = NSMenuItem(title: "打开查词", action: #selector(showLookup), keyEquivalent: "")
    open.target = self
    menu.addItem(open)
    let autoItem = NSMenuItem(title: "自动划词药丸", action: #selector(toggleAutomaticSelection), keyEquivalent: "")
    autoItem.target = self
    autoItem.state = model.preferences.automaticSelection ? .on : .off
    menu.addItem(autoItem)
    automaticMenuItem = autoItem
    let highlightItem = NSMenuItem(title: "全局高亮（实验）", action: #selector(toggleHighlighting), keyEquivalent: "")
    highlightItem.target = self
    menu.addItem(highlightItem)
    highlightMenuItem = highlightItem
    let settings = NSMenuItem(title: "设置…", action: #selector(showSettings), keyEquivalent: ",")
    settings.target = self
    menu.addItem(settings)
    menu.addItem(.separator())
    menu.addItem(NSMenuItem(title: "退出 Lexis", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
    status?.menu = menu
    shortcut.action = { [weak self] in self?.captureSelection() }
    if !shortcut.register(model.preferences.shortcut) {
      model.message = "查词快捷键被占用，请在设置中换一个。"
    }
    let automatic = AutomaticSelection(preferences: model.preferences, service: model)
    automatic.onStatus = { [weak self] status in self?.model.selectionStatus = status }
    automatic.onLookup = { [weak self] text, source in
      guard let self, !model.saving else { return }
      model.showAdd = false
      showLookup()
      model.lookup(text, source: source)
    }
    self.automatic = automatic
    let highlights = GlobalHighlighting(model: model)
    highlights.onStatus = { [weak self] status in
      if self?.model.highlightStatus != status { self?.model.highlightStatus = status }
    }
    highlights.onReport = { [weak self] report in
      if self?.model.highlightReport != report { self?.model.highlightReport = report }
    }
    self.highlights = highlights
    permission.onChange = { [weak self] _ in
      self?.applyAutomaticSelection()
      self?.applyHighlighting()
    }
    permission.start()
    applyAutomaticSelection()
    applyHighlighting()
    if !StartupSettings.startsHidden(model.preferences.defaults) { showLookup() }
  }
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    showLookup()
    return false
  }
  @objc private func toggleAutomaticSelection() {
    let enabled = !model.preferences.automaticSelection
    model.preferences.saveAutomaticSelection(enabled)
    applyAutomaticSelection()
  }
  private func applyAutomaticSelection() {
    automatic?.stop()
    automaticMenuItem?.state = model.preferences.automaticSelection ? .on : .off
    if model.preferences.automaticSelection { automatic?.start() }
  }
  @objc private func toggleHighlighting() {
    model.preferences.saveGlobalHighlighting(!model.preferences.globalHighlighting)
    applyHighlighting()
  }
  private func applyHighlighting() {
    highlightMenuItem?.state = model.preferences.globalHighlighting ? .on : .off
    highlights?.restart()
  }
  private func installEditingMenu() {
    // A programmatic menu-bar app still needs responder actions for Cmd+V/C/A.
    let main = NSMenu()
    let appItem = NSMenuItem()
    let appMenu = NSMenu()
    appMenu.addItem(NSMenuItem(title: "退出 Lexis", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
    appItem.submenu = appMenu
    main.addItem(appItem)
    let editItem = NSMenuItem()
    let editMenu = NSMenu(title: "编辑")
    for (title, action, key) in [
      ("撤销", "undo:", "z"), ("剪切", "cut:", "x"),
      ("复制", "copy:", "c"), ("粘贴", "paste:", "v"), ("全选", "selectAll:", "a"),
    ] {
      editMenu.addItem(NSMenuItem(title: title, action: Selector(action), keyEquivalent: key))
    }
    editItem.submenu = editMenu
    main.addItem(editItem)
    NSApp.mainMenu = main
  }
  @objc func showLookup() {
    if panel == nil {
      let panel = NSPanel(
        contentRect: NSRect(x: 0, y: 0, width: 640, height: 580),
        styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
      panel.title = "Lexis"
      panel.level = .normal
      panel.isFloatingPanel = false
      panel.collectionBehavior = [.fullScreenAuxiliary, .moveToActiveSpace]
      panel.isReleasedWhenClosed = false
      panel.hidesOnDeactivate = false
      panel.contentMinSize = NSSize(width: 440, height: 400)
      panel.contentView = NSHostingView(
        rootView: LookupView(model: model, permission: permission, settings: { [weak self] in self?.showSettings() }))
      panel.setFrameAutosaveName("LexisLookup")
      if !panel.setFrameUsingName("LexisLookup") { panel.center() }
      panel.delegate = self
      self.panel = panel
    }
    NSApp.activate(ignoringOtherApps: true)
    panel?.makeKeyAndOrderFront(nil)
  }
  private func captureSelection() {
    guard !model.saving else { return }
    automatic?.invalidate()
    highlights?.invalidate()
    selectionTask?.cancel()
    let revision = UUID()
    selectionRevision = revision
    guard SelectionReader.authorized else {
      permission.refresh()
      model.selectionStatus = "请点击“打开系统设置”授权；快捷键不会弹出授权请求"
      showLookup()
      return
    }
    guard let app = NSWorkspace.shared.frontmostApplication,
      app.processIdentifier != ProcessInfo.processInfo.processIdentifier
    else {
      showLookup()
      return
    }
    let pid = app.processIdentifier
    let options = SelectionReader.Options(app, model.preferences)
    selectionTask = Task { [weak self] in
      let value = await Task.detached(priority: .userInitiated) {
        await SelectionReader.captureCompatible(pid: pid, options: options)
      }.value
      guard let self, !Task.isCancelled, selectionRevision == revision else { return }
      // Do not bring a late selection from an app the user has already left.
      guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { return }
      showLookup()
      if let value { model.lookup(value.text, source: value.source) } else { model.message = "这个软件没有提供可读取的选区。请直接输入，或复制后点击粘贴。" }
    }
  }
  @objc func showSettings() {
    if model.saving { return }
    if let settingsPanel {
      settingsPanel.makeKeyAndOrderFront(nil)
      NSApp.activate(ignoringOtherApps: true)
      return
    }
    let original = DesktopSettingsDraft(preferences: model.preferences, token: TokenStore.read())
    let window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 580, height: 550),
      styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
    window.contentMinSize = NSSize(width: 540, height: 470)
    window.title = "Lexis 设置"
    window.isReleasedWhenClosed = false
    window.delegate = self
    window.level = .normal
    window.contentView = NSHostingView(
      rootView: ConnectionView(
        permission: permission, draft: original,
        save: { [weak self] draft in
          guard let self else { return }
          guard let port = Int(draft.port), (1...65535).contains(port) else { throw LexisError.invalidPort }
          let token = draft.token.trimmingCharacters(in: .whitespacesAndNewlines)
          let choice = draft.shortcut
          let connectionChanged = port != Int(original.port) || token != original.token
          guard !connectionChanged || !token.isEmpty else { throw SettingsError.emptyToken }
          let previous = model.preferences.shortcut
          if choice != previous && !shortcut.register(choice) { throw SettingsError.shortcutBusy }
          do {
            try draft.startup.applyLoginItem()
            if token != original.token { try TokenStore.save(token) }
          } catch {
            if choice != previous { _ = shortcut.register(previous) }
            throw error
          }
          draft.startup.saveVisibility(model.preferences.defaults)
          model.preferences.save(port: port, shortcut: choice)
          try model.preferences.saveSelectionApplications(draft.applications)
          model.preferences.saveAutomaticSelection(draft.automaticSelection)
          model.preferences.saveCapture(
            preferWeb: draft.preferWeb, includeSource: draft.includeSource, includeContext: draft.includeContext)
          model.preferences.saveGlobalHighlighting(draft.globalHighlighting)
          model.preferences.saveCardAppearance(draft.appearance)
          model.preferences.saveSelectionPillAppearance(draft.pill)
          model.appearance = draft.appearance
          applyAutomaticSelection()
          if connectionChanged { model.resetConnection() }
          applyHighlighting()
          if choice == previous, !shortcut.register(choice) { model.message = "连接已保存。快捷键若无响应，请换一个组合。" }
        }, close: { [weak self] in self?.settingsPanel?.close() }))
    settingsPanel = window
    window.center()
    NSApp.activate(ignoringOtherApps: true)
    window.makeKeyAndOrderFront(nil)
  }
  func windowWillClose(_ notification: Notification) {
    if let window = notification.object as? NSWindow, window === settingsPanel { settingsPanel = nil }
  }
  func applicationWillTerminate(_ notification: Notification) {
    selectionTask?.cancel()
    shortcut.stop()
    automatic?.stop()
    highlights?.stop()
    permission.stop()
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
  enum SettingsError: LocalizedError {
    case emptyToken, shortcutBusy
    var errorDescription: String? {
      self == .emptyToken ? "请填写令牌。" : "这个快捷键被占用，请换一个；原设置未更改。"
    }
  }
}
