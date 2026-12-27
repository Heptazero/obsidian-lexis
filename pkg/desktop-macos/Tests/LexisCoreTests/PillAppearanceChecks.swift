import CoreGraphics
import Foundation
import LexisCore

enum PillAppearanceChecks {
  private struct Failure: Error {}
  private static func expect(_ value: Bool) throws { if !value { throw Failure() } }
  static let checks: [(String, () async throws -> Void)] = [
    (
      "Default appearance preserves original placement and dimensions",
      {
        let value = SelectionPillAppearance()
        let point = CGPoint(x: 100, y: 200)
        let screen = CGRect(x: 0, y: 0, width: 800, height: 600)
        let size = CGSize(width: 176, height: 34)
        try expect(value.size(size) == size)
        try expect(
          value.frame(point: point, screen: screen, baseSize: size)
            == SelectionPolicy.pillFrame(point: point, screen: screen, size: size))
      }
    ),
    (
      "Pill appearance survives a local round trip without bridge fields",
      {
        let value = SelectionPillAppearance(offsetX: -40, offsetY: 80, scale: 1.25)
        let data = try JSONEncoder().encode(value)
        let restored = try JSONDecoder().decode(SelectionPillAppearance.self, from: data)
        try expect(restored == value && !String(decoding: data, as: UTF8.self).contains("token"))
      }
    ),
    (
      "Invalid sizes and offsets fail safely",
      {
        try expect(SelectionPillAppearance(offsetX: .nan, offsetY: .infinity, scale: .nan).normalized == .init())
        try expect(SelectionPillAppearance(scale: 0).normalized.scale == 0.75)
        try expect(SelectionPillAppearance(scale: 99).normalized.scale == 1.5)
      }
    ),
    (
      "Positive offsets move right and down in Cocoa coordinates",
      {
        let size = CGSize(width: 176, height: 34)
        let point = CGPoint(x: 200, y: 300)
        let screen = CGRect(x: 0, y: 0, width: 800, height: 600)
        let base = SelectionPillAppearance().frame(point: point, screen: screen, baseSize: size)
        let moved = SelectionPillAppearance(offsetX: 30, offsetY: 50).frame(
          point: point, screen: screen, baseSize: size)
        try expect(moved.minX == base.minX + 30 && moved.minY == base.minY - 50)
      }
    ),
    (
      "Scaled lists stay inside negative-origin displays",
      {
        let screen = CGRect(x: -600, y: 500, width: 600, height: 700)
        for size in [CGSize(width: 176, height: 215), CGSize(width: 288, height: 287)] {
          let frame = SelectionPillAppearance(offsetX: -1000, offsetY: 1000, scale: 1.5)
            .frame(point: CGPoint(x: -10, y: 510), screen: screen, baseSize: size)
          try expect(screen.contains(frame))
        }
      }
    ),
    (
      "Selection geometry anchors the pill; missing geometry uses release point",
      {
        let fallback = CGPoint(x: 400, y: 400)
        try expect(SelectionPolicy.pillAnchor(selection: nil, fallback: fallback, primaryTop: 900) == fallback)
        let anchor = SelectionPolicy.pillAnchor(
          selection: CGRect(x: -300, y: 100, width: 80, height: 20), fallback: fallback, primaryTop: 900)
        try expect(anchor == CGPoint(x: -310, y: 780))
      }
    ),
  ]
}
