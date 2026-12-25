import CoreGraphics
import Foundation

/// Desktop-local placement and visual size. Positive offsets mean right/down on every client.
public struct SelectionPillAppearance: Codable, Equatable, Sendable {
  public var offsetX: Double
  public var offsetY: Double
  public var scale: Double
  public init(offsetX: Double = 0, offsetY: Double = 0, scale: Double = 1) {
    self.offsetX = offsetX
    self.offsetY = offsetY
    self.scale = scale
  }
  public var normalized: Self {
    Self(
      offsetX: Self.offset(offsetX), offsetY: Self.offset(offsetY),
      scale: scale.isFinite ? min(1.5, max(0.75, scale)) : 1)
  }
  private static func offset(_ value: Double) -> Double {
    value.isFinite ? min(1000, max(-1000, value.rounded())) : 0
  }
  public func size(_ base: CGSize) -> CGSize {
    CGSize(width: (base.width * normalized.scale).rounded(.up), height: (base.height * normalized.scale).rounded(.up))
  }
  public func frame(point: CGPoint, screen: CGRect, baseSize: CGSize) -> CGRect {
    let value = normalized
    let factor = effectiveScale(baseSize: baseSize, screen: screen)
    let base = SelectionPolicy.pillFrame(
      point: point, screen: screen,
      size: CGSize(width: (baseSize.width * factor).rounded(.up), height: (baseSize.height * factor).rounded(.up)))
    let x = max(screen.minX + 6, min(base.minX + value.offsetX, screen.maxX - base.width - 6))
    let y = max(screen.minY + 6, min(base.minY - value.offsetY, screen.maxY - base.height - 6))
    return CGRect(x: x, y: y, width: base.width, height: base.height)
  }
  public func effectiveScale(baseSize: CGSize, screen: CGRect) -> CGFloat {
    min(
      normalized.scale, max(1, screen.width - 12) / max(1, baseSize.width),
      max(1, screen.height - 12) / max(1, baseSize.height))
  }
}
