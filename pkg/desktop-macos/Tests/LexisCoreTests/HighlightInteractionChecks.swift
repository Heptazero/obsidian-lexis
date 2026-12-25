import CoreGraphics
import Foundation
import LexisCore

enum HighlightInteractionChecks {
  private struct Failure: Error {}
  private static func expect(_ value: Bool) throws { if !value { throw Failure() } }
  static let checks: [(String, () async throws -> Void)] = [
    (
      "Scan frontier resumes past an exhausted slice, rather than restarting the root",
      {
        var queue = HighlightScanQueue(root: 0)
        try expect(queue.pop() == 0)
        queue.push(Array(1...150))
        var first: [Int] = []
        for _ in 0..<75 { first.append(queue.pop()!) }
        try expect(first == Array(1...75))
        try expect(queue.pop() == 76)
        queue.push([1001, 1002])
        try expect(queue.pop() == 1001 && queue.pop() == 1002 && queue.pop() == 77)
      }
    ),
    (
      "Scan frontier and total work remain bounded",
      {
        var queue = HighlightScanQueue(root: 0)
        queue.push(Array(1...2000))
        try expect(queue.truncated)
        var count = 0
        while queue.pop() != nil { count += 1 }
        try expect(count == 900 && queue.visited == 900 && !queue.isEmpty)
      }
    ),
    (
      "Alias matching preserves the bridge key for hover lookup",
      {
        let data = Data(#"[{"key":"斜率","word":"Slope","alias":true}]"#.utf8)
        let words = try JSONDecoder().decode([Word].self, from: data)
        let match = HighlightMatcher(words: words).matches("斜率").first
        try expect(match?.key == "斜率")
      }
    ),
    (
      "Hover waits, then opens exactly once without any click",
      {
        var state = HighlightHoverState()
        let rect = CGRect(x: 10, y: 10, width: 40, height: 20)
        let targets = [HighlightRectangle(rect: rect, color: "#888888", opacity: 0.1, key: "slope")]
        let point = CGPoint(x: 20, y: 20)
        try expect(state.update(point: point, targets: targets, card: nil, time: 0) == .none)
        try expect(state.update(point: point, targets: targets, card: nil, time: 0.3) == .none)
        try expect(
          state.update(point: point, targets: targets, card: nil, time: 0.5) == .show(key: "slope", anchor: rect))
        try expect(state.update(point: point, targets: targets, card: nil, time: 1) == .none)
      }
    ),
    (
      "Moving into the preview preserves it, and leaving has a short grace period",
      {
        var state = HighlightHoverState()
        let rect = CGRect(x: 10, y: 100, width: 40, height: 20)
        let targets = [HighlightRectangle(rect: rect, color: "#888888", opacity: 0.1, key: "slope")]
        _ = state.update(point: rect.origin, targets: targets, card: nil, time: 0)
        _ = state.update(point: rect.origin, targets: targets, card: nil, time: 0.5)
        let card = CGRect(x: 10, y: 20, width: 80, height: 70)
        try expect(state.update(point: CGPoint(x: 20, y: 95), targets: targets, card: card, time: 1) == .none)
        try expect(state.update(point: CGPoint(x: 20, y: 50), targets: targets, card: card, time: 1.1) == .none)
        try expect(state.update(point: .zero, targets: targets, card: card, time: 2) == .none)
        try expect(state.update(point: .zero, targets: targets, card: card, time: 2.4) == .hide)
      }
    ),
    (
      "Reset after a gesture discards hover candidates",
      {
        var state = HighlightHoverState()
        let rect = CGRect(x: 10, y: 100, width: 40, height: 20)
        let targets = [HighlightRectangle(rect: rect, color: "#888888", opacity: 0.1, key: "slope")]
        _ = state.update(point: rect.origin, targets: targets, card: nil, time: 0)
        state.reset()
        try expect(state.update(point: rect.origin, targets: targets, card: nil, time: 1) == .none)
      }
    ),
    (
      "Switching words closes the old preview and delays the next one",
      {
        var state = HighlightHoverState()
        let first = CGRect(x: 10, y: 100, width: 40, height: 20)
        let second = first.offsetBy(dx: 80, dy: 0)
        let targets = [
          HighlightRectangle(rect: first, color: "#888888", opacity: 0.1, key: "first"),
          HighlightRectangle(rect: second, color: "#888888", opacity: 0.1, key: "second"),
        ]
        _ = state.update(point: first.origin, targets: targets, card: nil, time: 0)
        _ = state.update(point: first.origin, targets: targets, card: nil, time: 0.5)
        try expect(state.update(point: second.origin, targets: targets, card: nil, time: 1) == .hide)
        try expect(
          state.update(point: second.origin, targets: targets, card: nil, time: 1.5)
            == .show(key: "second", anchor: second))
      }
    ),
    (
      "Hover card stays inside a small or negative-origin display",
      {
        for screen in [CGRect(x: -500, y: 500, width: 400, height: 300), CGRect(x: 0, y: 0, width: 1024, height: 768)] {
          for point in [screen.origin, CGPoint(x: screen.maxX - 10, y: screen.maxY - 10)] {
            let frame = HighlightHoverState.frame(
              anchor: CGRect(origin: point, size: CGSize(width: 20, height: 20)), screen: screen)
            try expect(screen.contains(frame) && frame.width <= 380 && frame.height <= 320)
          }
        }
      }
    ),
  ]
}
