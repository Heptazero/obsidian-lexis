import Foundation
import LexisCore

enum ApplicationRulesChecks {
  private struct Failure: Error { let message: String }
  private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
    if !condition() { throw Failure(message: message) }
  }
  private static func stored(_ check: (UserDefaults, SelectionApplicationsStore) throws -> Void) throws {
    let suite = "lexis-fixture-application-rules-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }
    try check(defaults, SelectionApplicationsStore(defaults: defaults))
  }
  private static let row = SelectionApplication(bundleID: "fixture.app", name: "示例应用")
  static let checks: [(String, () async throws -> Void)] = [
    (
      "Blacklist rows can be paused without removing them",
      {
        var rules = SelectionApplications(blacklist: [row])
        try expect(!rules.allows(row.bundleID) && rules.allows("other.app"), "Blacklist reversed")
        rules.entries[0].enabled = false
        try expect(rules.allows(row.bundleID) && rules.entries.count == 1, "Switch deleted or still excluded app")
        rules.entries[0].enabled = true
        try expect(!rules.allows(row.bundleID), "Reenabled exclusion ignored")
      }
    ),
    (
      "Whitelist only allows enabled entries, including unknown-app protection",
      {
        var rules = SelectionApplications(mode: .whitelist)
        try expect(!rules.allows(row.bundleID) && !rules.allows(nil), "Empty whitelist allowed capture")
        rules.whitelist = [row]
        try expect(rules.allows(row.bundleID) && !rules.allows("other.app"), "Whitelist reversed")
        rules.entries[0].enabled = false
        try expect(!rules.allows(row.bundleID), "Disabled whitelist entry allowed capture")
      }
    ),
    (
      "Switching mode keeps both lists and their independent enabled states",
      {
        var rules = SelectionApplications(blacklist: [row])
        rules.add(bundleID: row.bundleID, name: row.name, to: .whitelist)
        rules.mode = .whitelist
        rules.entries[0].enabled = false
        try expect(rules.blacklist[0].enabled, "White switch altered black switch")
        rules.mode = .blacklist
        try expect(!rules.allows(row.bundleID) && !rules.whitelist[0].enabled, "Inactive list affected mode")
        rules.add(bundleID: row.bundleID, name: row.name, to: .blacklist)
        try expect(rules.blacklist.count == 1 && rules.whitelist.count == 1, "Duplicate entry")
        rules.entries.removeAll()
        try expect(rules.whitelist.count == 1, "Deleting black row deleted white row")
      }
    ),
    (
      "Global disable and own-window protection override whitelist",
      {
        let rules = SelectionApplications(mode: .whitelist, whitelist: [row])
        try expect(
          !SelectionPolicy.allows(
            enabled: false, sourcePID: 12, ownPID: 34, bundleID: row.bundleID, applications: rules),
          "Global switch bypassed")
        try expect(
          !SelectionPolicy.allows(
            enabled: true, sourcePID: 34, ownPID: 34, bundleID: row.bundleID, applications: rules), "Own app allowed")
      }
    ),
    (
      "Mode and both lists survive reload; abandoned drafts do not save",
      {
        try stored { _, store in
          let expected = SelectionApplications(
            mode: .whitelist, blacklist: [row],
            whitelist: [SelectionApplication(bundleID: row.bundleID, name: row.name, enabled: false)])
          try store.save(expected)
          var draft = store.load()
          draft.mode = .blacklist
          draft.entries.removeAll()
          try expect(store.load() == expected, "Unsaved draft mutated persistent data")
          try store.save(draft)
          try expect(store.load() == draft, "Saved rules did not round trip")
        }
      }
    ),
    (
      "Old exclusions migrate on explicit save without losing entries or retaining the old key",
      {
        try stored { defaults, store in
          let legacy = Data(#"[{"bundleID":"fixture.app","name":"示例应用"}]"#.utf8)
          defaults.set(legacy, forKey: "excludedApplications")
          var rules = store.load()
          try expect(rules.mode == .blacklist && rules.blacklist == [row], "Old exclusions lost")
          try expect(defaults.data(forKey: "excludedApplications") == legacy, "Read mutated preferences")
          rules.mode = .whitelist
          rules.whitelist = [row]
          try store.save(rules)
          try expect(defaults.object(forKey: "excludedApplications") == nil, "Legacy key retained")
          try expect(store.load() == rules, "Migration lost list or mode")
        }
      }
    ),
    (
      "Invalid stored rules fail closed and never resurrect old exclusions",
      {
        try stored { defaults, store in
          try expect(store.load() == SelectionApplications(), "Fresh defaults changed")
          defaults.set(Data("invalid".utf8), forKey: SelectionApplicationsStore.key)
          defaults.set(Data("[]".utf8), forKey: "excludedApplications")
          try expect(!store.load().allows(row.bundleID), "Broken current rules fell back to capture everywhere")
          defaults.removeObject(forKey: SelectionApplicationsStore.key)
          defaults.set(Data("invalid".utf8), forKey: "excludedApplications")
          try expect(!store.load().allows(row.bundleID), "Broken legacy rules allowed capture")
        }
      }
    ),
    (
      "Adding to the selected picker destination does not modify the other mode",
      {
        var rules = SelectionApplications(mode: .whitelist)
        rules.add(bundleID: row.bundleID, name: row.name, to: .blacklist)
        rules.add(bundleID: "", name: "invalid", to: .whitelist)
        try expect(rules.whitelist.isEmpty && rules.blacklist == [row], "Picker used changed mode or empty ID")
      }
    ),
  ]
}
