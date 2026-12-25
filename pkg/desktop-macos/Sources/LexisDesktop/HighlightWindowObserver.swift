import AppKit
import ApplicationServices

@MainActor final class HighlightWindowObserver {
  private var observer: AXObserver?
  private var pid: pid_t?
  var onChange: (() -> Void)?
  func observe(pid: pid_t) {
    guard self.pid != pid, AXIsProcessTrusted() else { return }
    stop()
    var result: AXObserver?
    let callback: AXObserverCallback = { _, _, name, context in
      guard let context else { return }
      let owner = Unmanaged<HighlightWindowObserver>.fromOpaque(context).takeUnretainedValue()
      let focused =
        (name as String) == kAXFocusedWindowChangedNotification || (name as String) == kAXUIElementDestroyedNotification
      Task { @MainActor [weak owner] in
        if focused { owner?.stop() }
        owner?.onChange?()
      }
    }
    guard AXObserverCreate(pid, callback, &result) == .success, let result else { return }
    self.pid = pid
    observer = result
    let app = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(app, 0.04)
    let context = Unmanaged.passUnretained(self).toOpaque()
    AXObserverAddNotification(result, app, kAXFocusedWindowChangedNotification as CFString, context)
    var value: CFTypeRef?
    if AXUIElementCopyAttributeValue(app, kAXFocusedWindowAttribute as CFString, &value) == .success,
      let value, CFGetTypeID(value) == AXUIElementGetTypeID()
    {
      let window = unsafeBitCast(value, to: AXUIElement.self)
      AXUIElementSetMessagingTimeout(window, 0.04)
      for name in [
        kAXWindowMovedNotification, kAXWindowResizedNotification, kAXWindowMiniaturizedNotification,
        kAXUIElementDestroyedNotification, kAXTitleChangedNotification,
      ] {
        AXObserverAddNotification(result, window, name as CFString, context)
      }
    }
    CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(result), .commonModes)
  }
  func stop() {
    if let observer { CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), .commonModes) }
    observer = nil
    pid = nil
  }
}
