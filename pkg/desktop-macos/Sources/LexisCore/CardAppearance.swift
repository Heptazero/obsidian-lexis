import Foundation

public struct CardAppearance: Codable, Equatable, Sendable {
  public var followObsidian: Bool
  public var fontSize: Double
  public var showMemoryCurve: Bool

  public init(followObsidian: Bool = true, fontSize: Double = 14, showMemoryCurve: Bool = true) {
    self.followObsidian = followObsidian
    self.fontSize = fontSize
    self.showMemoryCurve = showMemoryCurve
  }
  public func effectiveFontSize(_ style: WordList.StyleConfig?) -> Double {
    let value = followObsidian ? style?.popoverFontSize ?? fontSize : fontSize
    return value.isFinite ? min(28, max(11, value)) : 14
  }
  public func accent(_ style: WordList.StyleConfig?) -> String {
    guard followObsidian, let color = style?.highlightColor,
      color.range(of: "^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$", options: .regularExpression) != nil
    else {
      return "#7c5cff"
    }
    return color
  }
}
