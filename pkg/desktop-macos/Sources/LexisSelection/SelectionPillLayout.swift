import CoreGraphics

/// Shared by the real panel and previews so neither can silently stretch the toolbar.
public struct SelectionPillLayout {
  public static let toolbarHeight: CGFloat = 34
  public static let iconWidth: CGFloat = 30
  public static let folderWidth: CGFloat = 104
  public static let expandedWidth: CGFloat = 288
  public let toolbarWidth: CGFloat
  public let listHeight: CGFloat
  public let size: CGSize

  public init(
    showDictionary: Bool, mode: SelectionPillModel.Mode, loading: Bool,
    folderCount: Int, choiceCount: Int, hasMessage: Bool
  ) {
    toolbarWidth = showDictionary ? 176 : 70
    var height = Self.toolbarHeight
    switch mode {
    case .toolbar:
      listHeight = 0
    case .dictionaries:
      listHeight = loading ? 34 : min(180, max(34, CGFloat(folderCount) * 30))
      height += 1 + listHeight
    case .alias:
      listHeight = loading ? 34 : min(216, max(34, CGFloat(choiceCount) * 34))
      height += 1 + 36 + listHeight
    }
    if hasMessage { height += 40 }
    // Only alias editing is wider; status messages never change panel width.
    let expanded = mode == .alias
    size = CGSize(width: expanded ? Self.expandedWidth : toolbarWidth, height: height)
  }
}
