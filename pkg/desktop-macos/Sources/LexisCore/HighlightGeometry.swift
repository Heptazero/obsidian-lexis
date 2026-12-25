import CoreGraphics
import Foundation

public struct HighlightRectangle: Equatable, Sendable {
  public let key: String
  public let rect: CGRect
  public let color: String
  public let opacity: Double
  public init(rect: CGRect, color: String, opacity: Double, key: String = "") {
    self.key = key
    self.rect = rect
    self.color = color
    self.opacity = opacity
  }
}

public enum HighlightGeometry {
  public static func readable(role: String, subrole: String?, editable: Bool) -> Bool {
    subrole != "AXSecureTextField" && !editable && (role == "AXStaticText" || role == "AXTextArea")
  }
  public static func wholeElement(role: String, base: Int, match: NSRange, textLength: Int) -> Bool {
    role == "AXStaticText" && base == 0 && textLength > 0 && match == NSRange(location: 0, length: textLength)
  }
  public static func clipped(_ rect: CGRect, to viewport: CGRect) -> CGRect? {
    guard [rect.minX, rect.minY, rect.width, rect.height].allSatisfy(\.isFinite),
      rect.width >= 1, rect.height >= 3, rect.height <= 48, rect.width <= 1600
    else { return nil }
    let result = rect.intersection(viewport)
    guard !result.isNull, result.width >= 1, result.height >= rect.height * 0.7 else { return nil }
    return result
  }
  public static func cocoa(_ rect: CGRect, primaryTop: CGFloat) -> CGRect {
    CGRect(x: rect.minX, y: primaryTop - rect.maxY, width: rect.width, height: rect.height)
  }
}

/// A screen result cannot survive a gesture, app switch, settings change or trust loss.
public struct HighlightEpoch {
  public struct Ticket: Sendable {
    let generation: UUID
    let pid: Int32
  }
  private var generation = UUID()
  public init() {}
  public mutating func invalidate() { generation = UUID() }
  public func ticket(pid: Int32) -> Ticket { Ticket(generation: generation, pid: pid) }
  public func accepts(_ ticket: Ticket, pid: Int32, allowed: Bool) -> Bool {
    allowed && ticket.pid == pid && ticket.generation == generation
  }
}
