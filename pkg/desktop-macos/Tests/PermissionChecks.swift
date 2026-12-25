import Foundation

@main struct PermissionChecks {
  @MainActor static func main() {
    var trusted = false
    let permission = AccessibilityPermission(check: { trusted })
    var changes: [Bool] = []
    permission.onChange = { changes.append($0) }
    precondition(!permission.authorized)
    permission.refresh()
    precondition(changes.isEmpty, "Unchanged checks must not restart monitors")
    trusted = true
    permission.refresh()
    precondition(permission.authorized && changes == [true], "Grant must publish and restart monitoring")
    permission.refresh()
    precondition(changes == [true], "Stable authorization must not restart monitoring")
    trusted = false
    permission.refresh()
    precondition(!permission.authorized && changes == [true, false], "Revocation must stop monitoring")
    trusted = true
    permission.start()
    precondition(permission.authorized && changes == [true, false, true], "Restart must refresh authorization")
    permission.start()
    precondition(changes.count == 3, "Start must be idempotent")
    permission.stop()
    print("PASS permission: initial, unchanged, grant, revoke, restart, idempotent start (6 checks)")
  }
}
