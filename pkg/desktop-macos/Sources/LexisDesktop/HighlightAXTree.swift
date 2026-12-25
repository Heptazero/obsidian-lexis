import ApplicationServices
import Foundation

enum HighlightAXTree {
  static func decode(_ array: CFArray, limit: Int = 64, offset: Int = 0) -> [AXUIElement] {
    guard limit > 0, offset >= 0, offset < CFArrayGetCount(array) else { return [] }
    var result: [AXUIElement] = []
    for index in offset..<(offset + min(CFArrayGetCount(array) - offset, limit)) {
      guard let pointer = CFArrayGetValueAtIndex(array, index) else { continue }
      let value = Unmanaged<CFTypeRef>.fromOpaque(pointer).takeUnretainedValue()
      if CFGetTypeID(value) == AXUIElementGetTypeID() { result.append(unsafeBitCast(value, to: AXUIElement.self)) }
    }
    return result
  }
  static func contains(_ node: AXUIElement, in visited: [AXUIElement]) -> Bool {
    // CFHash alone is not identity: different remote elements may collide.
    visited.contains { CFEqual($0, node) }
  }
}
