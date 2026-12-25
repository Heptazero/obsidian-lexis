import Foundation
import JavaScriptCore
import LexisCore

public struct AliasTarget: Decodable, Equatable, Sendable {
  public let id: String
  public let title: String
  public let matched: String?
}

/// Run the browser's canonical, local-only alias matcher. User text is passed as
/// function arguments, never interpolated into executable source.
@MainActor public final class AliasSearch {
  private let context: JSContext
  private let api: JSValue
  private var targets: JSValue?

  public init(source: String) throws {
    guard let context = JSContext() else { throw SearchError.unavailable }
    context.evaluateScript(source)
    guard context.exception == nil, let api = context.objectForKeyedSubscript("LexisAliasSearch"), !api.isUndefined
    else {
      throw SearchError.unavailable
    }
    self.context = context
    self.api = api
  }
  public func update(_ words: [Word]) {
    let rows: [[String: Any]] = words.map {
      ["k": $0.key, "w": $0.word, "p": $0.file ?? "", "a": $0.alias == true, "i": $0.inline == true]
    }
    targets = api.invokeMethod("collectAliasTargets", withArguments: [rows])
  }
  public func exact(_ query: String) -> AliasTarget? {
    guard let targets else { return nil }
    return decode(api.invokeMethod("findExactAliasTarget", withArguments: [targets, query]), as: AliasTarget.self)
  }
  public func matches(_ query: String, limit: Int = 8) -> [AliasTarget] {
    guard let targets else { return [] }
    return decode(api.invokeMethod("rankAliasTargets", withArguments: [targets, query, limit]), as: [AliasTarget].self)
      ?? []
  }
  public func same(_ left: String, _ right: String) -> Bool {
    !left.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      && api.invokeMethod("fuzzyScore", withArguments: [left, right])?.toDouble() == 0
  }
  private func decode<T: Decodable>(_ value: JSValue?, as type: T.Type) -> T? {
    guard let value, !value.isNull, !value.isUndefined,
      let json = context.objectForKeyedSubscript("JSON").invokeMethod("stringify", withArguments: [value])?.toString()
    else { return nil }
    return try? JSONDecoder().decode(type, from: Data(json.utf8))
  }
  public enum SearchError: LocalizedError {
    case unavailable
    public var errorDescription: String? { "别名搜索组件缺失，请重新安装应用。" }
  }
}
