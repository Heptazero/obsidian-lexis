import CoreGraphics
import Foundation
import LexisCore

enum HighlightChecks {
  private struct Failure: Error { let message: String }
  private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
    if !condition() { throw Failure(message: message) }
  }
  private static func words(_ json: String) throws -> [Word] {
    try JSONDecoder().decode([Word].self, from: Data(json.utf8))
  }
  static let checks: [(String, () async throws -> Void)] = [
    (
      "Global matcher respects English boundaries, CJK and case",
      {
        let matcher = HighlightMatcher(words: try words(#"[{"key":"cat","word":"Cat"},{"key":"斜率","word":"斜率"}]"#))
        let text = "catalog cat CAT 斜率 catapult"
        let result = matcher.matches(text)
        try expect(result.count == 3, "Partial English word or missing Chinese match")
        try expect(
          result.map { (text as NSString).substring(with: $0.range) } == ["cat", "CAT", "斜率"], "Wrong offsets")
      }
    ),
    (
      "Global matcher prefers the longest nonoverlapping term",
      {
        let matcher = HighlightMatcher(words: try words(#"[{"key":"格点群","word":"格点群"},{"key":"群","word":"群"}]"#))
        let result = matcher.matches("格点群与群")
        try expect(
          result.map(\.range) == [NSRange(location: 0, length: 3), NSRange(location: 4, length: 1)], "Overlap")
      }
    ),
    (
      "Hidden terms and zero-opacity entries are not highlighted",
      {
        let matcher = HighlightMatcher(
          words: try words(
            #"[{"key":"格点群","word":"格点群"},{"key":"群","word":"群","visible":false},{"key":"cat","word":"cat","opacity":0}]"#
          ))
        try expect(
          matcher.matches("格点群 群 cat").map(\.range) == [NSRange(location: 0, length: 3)], "Hidden entry survived")
      }
    ),
    (
      "UTF16 ranges remain correct after emoji and lowercase expansion",
      {
        let matcher = HighlightMatcher(words: try words(#"[{"key":"slope","word":"Slope"},{"key":"i̇","word":"İ"}]"#))
        let text = "🙂 Slope İ"
        let result = matcher.matches(text)
        try expect(
          result.map { (text as NSString).substring(with: $0.range) } == ["Slope", "İ"], "UTF16 offset corrupted")
      }
    ),
    (
      "Whitespace and punctuation match literally, without regex behavior",
      {
        let matcher = HighlightMatcher(
          words: try words(
            #"[{"key":"vector space","word":"Vector space"},{"key":"std::deque","word":"std::deque"},{"key":"a+b","word":"a+b"}]"#
          ))
        let text = "vector\n  space std::deque a+b aaab"
        let result = matcher.matches(text)
        try expect(
          result.count == 3 && (text as NSString).substring(with: result[0].range) == "vector\n  space",
          "Whitespace or literal punctuation failed")
      }
    ),
    (
      "Global matches and text size stay bounded",
      {
        let matcher = HighlightMatcher(words: try words(#"[{"key":"词","word":"词"}]"#))
        try expect(matcher.matches(String(repeating: "词", count: 300)).count == 80, "Unbounded highlights")
        try expect(matcher.matches("词词词词", limit: 2).count == 2, "Explicit limit ignored")
        try expect(matcher.matches(String(repeating: "词", count: 16001)).isEmpty, "Oversized document accepted")
      }
    ),
    (
      "Global matcher retains colors but caps foreground overlay opacity",
      {
        let matcher = HighlightMatcher(
          words: try words(##"[{"key":"slope","word":"Slope","color":"#11aa33","opacity":0.8}]"##))
        let match = matcher.matches("slope").first!
        try expect(match.color == "#11aa33" && match.opacity == 0.18, "Opaque foreground overlay")
      }
    ),
    (
      "Passwords, input fields and editable text are excluded",
      {
        try expect(
          HighlightGeometry.readable(role: "AXStaticText", subrole: nil, editable: false), "Read-only text excluded")
        try expect(
          HighlightGeometry.readable(role: "AXTextArea", subrole: nil, editable: false), "Read-only area excluded")
        for role in ["AXTextField", "AXComboBox", "AXWebArea", "AXWindow"] {
          try expect(!HighlightGeometry.readable(role: role, subrole: nil, editable: false), "Non-text role read")
        }
        try expect(!HighlightGeometry.readable(role: "AXTextArea", subrole: nil, editable: true), "Editor read")
        try expect(
          !HighlightGeometry.readable(role: "AXStaticText", subrole: "AXSecureTextField", editable: false),
          "Password read")
      }
    ),
    (
      "A missing word rectangle never falls back to a whole paragraph",
      {
        try expect(
          !HighlightGeometry.wholeElement(
            role: "AXStaticText", base: 0, match: NSRange(location: 8, length: 5), textLength: 100),
          "Paragraph fallback")
        try expect(
          HighlightGeometry.wholeElement(
            role: "AXStaticText", base: 0, match: NSRange(location: 0, length: 5), textLength: 5),
          "Exact word element rejected")
        try expect(
          !HighlightGeometry.wholeElement(
            role: "AXTextArea", base: 0, match: NSRange(location: 0, length: 5), textLength: 5),
          "Document frame fallback")
      }
    ),
    (
      "Invalid, multiline and offscreen rectangles are rejected",
      {
        let viewport = CGRect(x: 0, y: 0, width: 200, height: 100)
        for rect in [
          CGRect(x: 0, y: 0, width: 10, height: 100), CGRect(x: 300, y: 0, width: 50, height: 20),
          CGRect(x: CGFloat.nan, y: 0, width: 10, height: 20), CGRect(x: 0, y: 99, width: 10, height: 20),
        ] {
          try expect(HighlightGeometry.clipped(rect, to: viewport) == nil, "Invalid rectangle accepted")
        }
        try expect(
          HighlightGeometry.clipped(CGRect(x: 180, y: 10, width: 50, height: 20), to: viewport)?.width == 20,
          "Clip failed")
      }
    ),
    (
      "Accessibility coordinates convert correctly on negative-origin monitors",
      {
        let ax = CGRect(x: -400, y: -100, width: 50, height: 20)
        let cocoa = HighlightGeometry.cocoa(ax, primaryTop: 900)
        try expect(cocoa == CGRect(x: -400, y: 980, width: 50, height: 20), "Multi-screen transform")
        try expect(HighlightGeometry.cocoa(cocoa, primaryTop: 900) == ax, "Transform not reversible")
      }
    ),
    (
      "Late scans cannot repaint after gestures, app switches or revoked access",
      {
        var epoch = HighlightEpoch()
        let ticket = epoch.ticket(pid: 123)
        try expect(epoch.accepts(ticket, pid: 123, allowed: true), "Fresh result rejected")
        try expect(!epoch.accepts(ticket, pid: 124, allowed: true), "App switch accepted")
        try expect(!epoch.accepts(ticket, pid: 123, allowed: false), "Revoked permission accepted")
        epoch.invalidate()
        try expect(!epoch.accepts(ticket, pid: 123, allowed: true), "Late result survived gesture")
      }
    ),
  ]
}
