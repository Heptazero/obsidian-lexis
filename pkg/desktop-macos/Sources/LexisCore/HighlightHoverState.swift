import CoreGraphics
import Foundation

/// Pure hover timing and hit-testing. It never captures input or reads another App.
public struct HighlightHoverState {
  public enum Action: Equatable {
    case none, hide
    case show(key: String, anchor: CGRect)
  }
  private var candidate: HighlightRectangle?
  private var entered: TimeInterval = 0
  private var left: TimeInterval?
  private var showing = false
  public init() {}
  public mutating func reset() { self = Self() }
  public mutating func update(
    point: CGPoint, targets: [HighlightRectangle], card: CGRect?, time: TimeInterval
  ) -> Action {
    if let card, card.insetBy(dx: -3, dy: -3).contains(point) {
      left = nil
      return .none
    }
    if let target = targets.first(where: { !$0.key.isEmpty && $0.rect.insetBy(dx: -2, dy: -2).contains(point) }) {
      left = nil
      if candidate?.key != target.key || candidate?.rect != target.rect {
        let wasShowing = showing
        candidate = target
        entered = time
        showing = false
        return wasShowing ? .hide : .none
      }
      if !showing && time - entered >= 0.4 {
        showing = true
        return .show(key: target.key, anchor: target.rect)
      }
      return .none
    }
    guard candidate != nil else { return .none }
    if left == nil { left = time }
    if time - (left ?? time) >= 0.3 {
      let wasShowing = showing
      reset()
      return wasShowing ? .hide : .none
    }
    return .none
  }
  public static func frame(anchor: CGRect, screen: CGRect) -> CGRect {
    let width = min(380, max(1, screen.width - 24))
    let height = min(320, max(1, screen.height - 24))
    let x = min(max(screen.minX + 12, anchor.minX), screen.maxX - width - 12)
    let below = anchor.minY - height - 6
    let y = below >= screen.minY + 12 ? below : min(anchor.maxY + 6, screen.maxY - height - 12)
    return CGRect(x: x, y: max(screen.minY + 12, y), width: width, height: height)
  }
}
