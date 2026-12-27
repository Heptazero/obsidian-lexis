import ApplicationServices
import Foundation
import LexisCore

@main struct HighlightTreeChecks {
  static func main() throws {
    // Inert proxies for nonexistent PIDs; no attribute reads, AX tree walks or UI operations.
    let first = AXUIElementCreateApplication(2_000_000_001)
    let same = AXUIElementCreateApplication(2_000_000_001)
    let second = AXUIElementCreateApplication(2_000_000_002)
    let data: [CFTypeRef] = [first, "not an element" as CFString, second]
    let array = data as CFArray
    let decoded = HighlightAXTree.decode(array)
    let checks = [
      ("AX children decode without relying on Swift array bridging", decoded.count == 2),
      ("AX child decoding stays bounded", HighlightAXTree.decode(array, limit: 1).count == 1),
      ("AX child decoding rejects nonpositive limits", HighlightAXTree.decode(array, limit: 0).isEmpty),
      ("AX pagination preserves children after the first page", HighlightAXTree.decode(array, offset: 2).count == 1),
      (
        "AX pagination rejects invalid offsets",
        HighlightAXTree.decode(array, offset: -1).isEmpty && HighlightAXTree.decode(array, offset: 3).isEmpty
      ),
      ("Remote equality, not hash alone, detects duplicate nodes", HighlightAXTree.contains(same, in: [first])),
      ("Distinct remote nodes remain traversable", !HighlightAXTree.contains(second, in: [first])),
    ]
    for (name, passed) in checks { print("\(passed ? "PASS" : "FAIL") \(name)") }
    guard checks.allSatisfy({ $0.1 }) else { exit(1) }
    var diagnostic = HighlightDiagnostics(reason: .noBounds)
    diagnostic.nodes = 20
    diagnostic.textNodes = 4
    diagnostic.matches = 2
    guard diagnostic.summary.contains("位置不可读"), diagnostic.summary.contains("文本 4"),
      diagnostic.summary.contains("匹配 2")
    else { exit(1) }
    diagnostic.reason = .budget
    diagnostic.limited = true
    guard diagnostic.summary.contains("扫描达到上限") else { exit(1) }
    diagnostic.reason = .scanning
    guard diagnostic.summary.contains("接续扫描") else { exit(1) }
    print("10/10 tree and redacted diagnostic checks passed; no real App data accessed")
  }
}
