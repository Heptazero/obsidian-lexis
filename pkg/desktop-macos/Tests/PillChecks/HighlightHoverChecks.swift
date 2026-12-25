import Foundation
import LexisCore
import LexisSelection

@MainActor enum HighlightHoverChecks {
  private struct Failure: Error {}
  private static func expect(_ value: Bool) throws { if !value { throw Failure() } }
  private static func fixture(_ title: String) throws -> WordDetail {
    let json: [String: Any] = [
      "ok": true, "title": title, "file": "fixture.md", "vault": "fixture", "html": "<p>fixture</p>",
    ]
    return try JSONDecoder().decode(WordDetail.self, from: JSONSerialization.data(withJSONObject: json))
  }
  static let checks: [(String, @MainActor () async throws -> Void)] = [
    (
      "Hover starts no request until explicitly opened",
      {
        var requests = 0
        let model = HighlightHoverModel(
          load: { key in
            requests += 1
            return try fixture(key)
          }, errorMessage: { _ in "failed" })
        try expect(requests == 0 && model.detail == nil)
        model.show(key: "slope")
        try await Task.sleep(nanoseconds: 20_000_000)
        try expect(requests == 1 && model.detail?.title == "slope" && model.message.isEmpty)
        model.hide()
        try expect(model.detail == nil && model.key.isEmpty)
      }
    ),
    (
      "A late hover response cannot resurrect a closed card",
      {
        var reply: CheckedContinuation<WordDetail, Never>?
        let model = HighlightHoverModel(
          load: { _ in await withCheckedContinuation { reply = $0 } }, errorMessage: { _ in "failed" })
        model.show(key: "old")
        for _ in 0..<100 where reply == nil { await Task.yield() }
        try expect(reply != nil)
        model.hide()
        reply?.resume(returning: try fixture("old"))
        try await Task.sleep(nanoseconds: 10_000_000)
        try expect(model.detail == nil && model.key.isEmpty && model.message.isEmpty)
      }
    ),
    (
      "A previous word cannot replace the new hovered word",
      {
        var old: CheckedContinuation<WordDetail, Never>?
        let model = HighlightHoverModel(
          load: { key in
            if key == "old" { return await withCheckedContinuation { old = $0 } }
            return try fixture(key)
          }, errorMessage: { _ in "failed" })
        model.show(key: "old")
        for _ in 0..<100 where old == nil { await Task.yield() }
        try expect(old != nil)
        model.show(key: "new")
        try await Task.sleep(nanoseconds: 10_000_000)
        old?.resume(returning: try fixture("old"))
        try await Task.sleep(nanoseconds: 10_000_000)
        try expect(model.key == "new" && model.detail?.title == "new")
        model.hide()
      }
    ),
    (
      "A failed hover read displays an error and never auto-retries",
      {
        var requests = 0
        let model = HighlightHoverModel(
          load: { _ in
            requests += 1
            throw Failure()
          }, errorMessage: { _ in "fixture failed" })
        model.show(key: "missing")
        try await Task.sleep(nanoseconds: 20_000_000)
        try expect(requests == 1 && model.detail == nil && model.message == "fixture failed")
        model.hide()
      }
    ),
  ]
}
