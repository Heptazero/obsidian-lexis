import Foundation

public struct SelectionApplication: Codable, Identifiable, Equatable, Sendable {
  public var id: String { bundleID }
  public let bundleID: String
  public let name: String
  public var enabled: Bool
  public init(bundleID: String, name: String, enabled: Bool = true) {
    self.bundleID = bundleID
    self.name = name
    self.enabled = enabled
  }
  private enum CodingKeys: String, CodingKey { case bundleID, name, enabled }
  public init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    bundleID = try values.decode(String.self, forKey: .bundleID)
    name = try values.decode(String.self, forKey: .name)
    enabled = try values.decodeIfPresent(Bool.self, forKey: .enabled) ?? true
  }
}

public struct SelectionApplications: Codable, Equatable, Sendable {
  public enum Mode: String, Codable, CaseIterable, Sendable { case blacklist, whitelist }
  public var mode: Mode
  public var blacklist: [SelectionApplication]
  public var whitelist: [SelectionApplication]
  public init(
    mode: Mode = .blacklist, blacklist: [SelectionApplication] = [], whitelist: [SelectionApplication] = []
  ) {
    self.mode = mode
    self.blacklist = blacklist
    self.whitelist = whitelist
  }
  public var entries: [SelectionApplication] {
    get { mode == .blacklist ? blacklist : whitelist }
    set { if mode == .blacklist { blacklist = newValue } else { whitelist = newValue } }
  }
  public func allows(_ bundleID: String?) -> Bool {
    let matched = entries.contains { $0.enabled && !$0.bundleID.isEmpty && $0.bundleID == bundleID }
    return mode == .blacklist ? !matched : matched
  }
  public mutating func add(bundleID: String, name: String, to mode: Mode) {
    guard !bundleID.isEmpty else { return }
    var rows = mode == .blacklist ? blacklist : whitelist
    if let index = rows.firstIndex(where: { $0.bundleID == bundleID }) {
      rows[index].enabled = true
    } else {
      rows.append(SelectionApplication(bundleID: bundleID, name: name))
    }
    if mode == .blacklist { blacklist = rows } else { whitelist = rows }
  }
}

/// No vault access. Save both lists atomically in a single local preference value.
public struct SelectionApplicationsStore {
  public static let key = "selectionApplications"
  private let defaults: UserDefaults
  public init(defaults: UserDefaults) { self.defaults = defaults }
  public func load() -> SelectionApplications {
    if defaults.object(forKey: Self.key) != nil {
      guard let data = defaults.data(forKey: Self.key),
        let value = try? JSONDecoder().decode(SelectionApplications.self, from: data)
      else { return SelectionApplications(mode: .whitelist) }
      return value
    }
    // Adopt the existing exclusions once; the next explicit save removes the old key.
    guard defaults.object(forKey: "excludedApplications") != nil else { return SelectionApplications() }
    guard let data = defaults.data(forKey: "excludedApplications"),
      let rows = try? JSONDecoder().decode([SelectionApplication].self, from: data)
    else { return SelectionApplications(mode: .whitelist) }
    return SelectionApplications(blacklist: rows)
  }
  public func save(_ value: SelectionApplications) throws {
    let data = try JSONEncoder().encode(value)
    defaults.set(data, forKey: Self.key)
    defaults.removeObject(forKey: "excludedApplications")
  }
}
