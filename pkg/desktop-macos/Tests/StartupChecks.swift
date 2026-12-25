import Foundation
import ServiceManagement

@main struct StartupChecks {
  static func main() throws {
    let suite = "lexis-startup-tests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }
    var state = SMAppService.Status.notRegistered
    var draft = StartupSettings(defaults: defaults, status: state)
    var writes = 0
    func apply() throws {
      try draft.applyLoginItem(
        current: { state },
        register: { writes += 1; state = .enabled },
        unregister: { writes += 1; state = .notRegistered })
    }
    precondition(!draft.launchAtLogin && draft.hideMainWindow)
    try apply()
    precondition(writes == 0)
    draft.hideMainWindow = false
    draft.launchAtLogin = true
    precondition(StartupSettings.startsHidden(defaults) && writes == 0)
    draft.refresh(state)
    try apply()
    try apply()
    precondition(writes == 1 && state == .enabled)
    draft.saveVisibility(defaults)
    precondition(!StartupSettings.startsHidden(defaults))

    draft = StartupSettings(defaults: defaults, status: state)
    draft.launchAtLogin = false
    try apply()
    precondition(state == .notRegistered && writes == 2)
    draft.refresh(state)
    draft.launchAtLogin = true
    do {
      try draft.applyLoginItem(
        current: { state }, register: { state = .requiresApproval },
        unregister: { fatalError("Unexpected unregistration") })
      fatalError("A pending login item must not be reported as enabled")
    } catch StartupSettings.LoginError.approval {}
    draft.refresh(state)
    precondition(draft.status == .requiresApproval && draft.launchAtLogin)
    draft.launchAtLogin = false
    try apply()
    precondition(state == .notRegistered && writes == 3)
    draft.refresh(state)
    state = .enabled
    try apply()
    precondition(writes == 3 && state == .enabled)
    draft.refresh(state)
    precondition(draft.launchAtLogin)
    print("PASS startup: defaults, draft, save, idempotence, approval, removal, external change")
  }
}
