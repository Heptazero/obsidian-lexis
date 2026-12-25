public struct HighlightDiagnostics: Sendable {
  public enum Reason: Sendable {
    case permission, window, windowFrame, offscreen, noText, budget, scanning, noMatch, noBounds, changed, ready
  }
  public var reason: Reason = .noText
  public var nodes = 0
  public var textNodes = 0
  public var matches = 0
  public var rectangles = 0
  public var skippedInputs = 0
  public var limited = false
  public init(reason: Reason = .noText) { self.reason = reason }
  public var summary: String {
    let state: String
    switch reason {
    case .permission: state = "未授权"
    case .window: state = "没有可访问窗口"
    case .windowFrame: state = "窗口位置不可读"
    case .offscreen: state = "窗口不在可见屏幕"
    case .noText: state = "未读到静态文字"
    case .budget: state = "扫描达到上限"
    case .scanning: state = "正在接续扫描"
    case .noMatch: state = "已读到文字，未匹配词条"
    case .noBounds: state = "已匹配词条，但位置不可读"
    case .changed: state = "窗口变化，已丢弃旧结果"
    case .ready: state = "已定位"
    }
    return "\(state) · 节点 \(nodes) / 文本 \(textNodes) / 匹配 \(matches) / 框 \(rectangles)"
      + (skippedInputs > 0 ? " / 跳过输入 \(skippedInputs)" : "")
      + (limited ? "（有界扫描）" : "")
  }
}
