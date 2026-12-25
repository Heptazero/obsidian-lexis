/// A bounded depth-first frontier retained between short scan slices, never between gestures.
public struct HighlightScanQueue<Element> {
  private var pending: [Element] = []
  public private(set) var visited = 0
  public private(set) var truncated = false
  public var isEmpty: Bool { pending.isEmpty }
  public init(root: Element) { pending = [root] }
  public mutating func push(_ elements: [Element]) {
    let room = max(0, 1200 - pending.count)
    if elements.count > room { truncated = true }
    pending.append(contentsOf: elements.prefix(room).reversed())
  }
  public mutating func pop() -> Element? {
    guard visited < 900, let next = pending.popLast() else { return nil }
    visited += 1
    return next
  }
}
