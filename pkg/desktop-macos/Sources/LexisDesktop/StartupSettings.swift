import Foundation
import ServiceManagement

// Login items belong to macOS. Only window visibility is a Lexis preference.
struct StartupSettings {
  private static let hiddenKey = "hideMainWindowOnLaunch"
  private(set) var status: SMAppService.Status
  var launchAtLogin: Bool
  var hideMainWindow: Bool

  init(defaults: UserDefaults, status: SMAppService.Status = SMAppService.mainApp.status) {
    self.status = status
    launchAtLogin = status == .enabled || status == .requiresApproval
    hideMainWindow = Self.startsHidden(defaults)
  }

  static func startsHidden(_ defaults: UserDefaults) -> Bool {
    defaults.object(forKey: hiddenKey) as? Bool ?? true
  }

  private var changed: Bool {
    launchAtLogin != (status == .enabled || status == .requiresApproval)
  }

  mutating func refresh(_ current: SMAppService.Status = SMAppService.mainApp.status) {
    if !changed { launchAtLogin = current == .enabled || current == .requiresApproval }
    status = current
  }

  func applyLoginItem(
    current: () -> SMAppService.Status = { SMAppService.mainApp.status },
    register: () throws -> Void = { try SMAppService.mainApp.register() },
    unregister: () throws -> Void = { try SMAppService.mainApp.unregister() }
  ) throws {
    guard changed else { return }
    let before = current()
    do {
      if launchAtLogin {
        if before == .enabled { return }
        if before != .requiresApproval { try register() }
      } else {
        if before == .notRegistered { return }
        try unregister()
      }
    } catch {
      if current() == .requiresApproval && launchAtLogin { throw LoginError.approval }
      throw LoginError.failed(error.localizedDescription)
    }
    let after = current()
    if after == .requiresApproval && launchAtLogin { throw LoginError.approval }
    guard after == (launchAtLogin ? .enabled : .notRegistered) else {
      throw LoginError.failed("请检查系统设置中的登录项。")
    }
  }

  func saveVisibility(_ defaults: UserDefaults) {
    defaults.set(hideMainWindow, forKey: Self.hiddenKey)
  }

  enum LoginError: LocalizedError {
    case approval, failed(String)
    var errorDescription: String? {
      switch self {
      case .approval: return "请在系统登录项中允许 Lexis Desktop，然后再保存。"
      case .failed(let reason): return "无法更改开机自启动：\(reason)"
      }
    }
  }
}
