import AppKit
import ApplicationServices
import Combine

/// Observe trust without asking for it. Only the explicit settings button navigates away.
@MainActor final class AccessibilityPermission: ObservableObject {
  @Published private(set) var authorized: Bool
  private let check: () -> Bool
  private var timer: Timer?
  var onChange: ((Bool) -> Void)?

  init(check: @escaping () -> Bool = { AXIsProcessTrusted() }) {
    self.check = check
    authorized = check()
  }
  func start() {
    guard timer == nil else { return }
    refresh()
    timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.refresh() }
    }
  }
  func refresh() {
    let value = check()
    guard value != authorized else { return }
    authorized = value
    onChange?(value)
  }
  func stop() {
    timer?.invalidate()
    timer = nil
  }
  func openSettings() {
    refresh()
    if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
      NSWorkspace.shared.open(url)
    }
  }
}
