import CoreGraphics
import Foundation

/// Only a drag or a double/triple click is a selection gesture. Ordinary clicks
/// must not redisplay stale selected text from the focused app.
public struct SelectionGesture {
  private var down: (point: CGPoint, pid: Int32)?
  public init() {}
  public mutating func begin(point: CGPoint, pid: Int32) { down = (point, pid) }
  public mutating func reset() { down = nil }
  public mutating func finish(point: CGPoint, pid: Int32, clicks: Int) -> Bool {
    defer { down = nil }
    guard let down, down.pid == pid else { return false }
    return clicks >= 2 || hypot(point.x - down.point.x, point.y - down.point.y) >= 3
  }
}

public enum SelectionPolicy {
  // Exact IDs only: an Electron app or an embedded web view is not a browser.
  private static let browsers: Set<String> = [
    "com.microsoft.edgemac", "com.microsoft.edgemac.beta", "com.microsoft.edgemac.dev", "com.microsoft.edgemac.canary",
    "com.apple.safari", "com.apple.safaritechnologypreview", "com.google.chrome", "com.google.chrome.beta",
    "com.google.chrome.dev", "com.google.chrome.canary", "org.chromium.chromium", "org.mozilla.firefox",
    "org.mozilla.firefoxdeveloperedition", "org.mozilla.nightly", "app.zen-browser.zen", "app.zen-browser.zen.twilight",
    "company.thebrowser.browser", "com.brave.browser", "com.vivaldi.vivaldi", "com.operasoftware.opera",
  ]
  public static func usesWebExtension(_ bundleID: String?, preferred: Bool) -> Bool {
    preferred && browsers.contains(bundleID?.lowercased() ?? "")
  }
  public static func selectedText(plain: String?, marker: () -> String?) -> String? {
    if let plain, let value = text(plain) { return value }
    return marker().flatMap(text)
  }
  public static func nearPointer(_ point: CGPoint?, bounds: CGRect?) -> Bool {
    // Many web renderers expose text but no AXBoundsForRange.
    guard let point, let bounds, !bounds.isEmpty else { return true }
    return bounds.insetBy(dx: -12, dy: -12).contains(point)
  }
  public static func allows(
    enabled: Bool, sourcePID: Int32, ownPID: Int32,
    bundleID: String?, applications: SelectionApplications, preferWeb: Bool = false
  ) -> Bool {
    enabled && sourcePID != ownPID && !usesWebExtension(bundleID, preferred: preferWeb) && applications.allows(bundleID)
  }
  public static func text(_ value: String) -> String? {
    let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
    return text.isEmpty || text.count > 4096 ? nil : text
  }
  public static func pillFrame(point: CGPoint, screen: CGRect, size: CGSize) -> CGRect {
    let x = min(max(point.x + 10, screen.minX + 6), screen.maxX - size.width - 6)
    var y = point.y - size.height - 12
    if y < screen.minY + 6 { y = point.y + 18 }
    y = min(max(y, screen.minY + 6), screen.maxY - size.height - 6)
    return CGRect(origin: CGPoint(x: x, y: y), size: size)
  }
  public static func pillAnchor(selection: CGRect?, fallback: CGPoint, primaryTop: CGFloat) -> CGPoint {
    guard let rect = selection, !rect.isEmpty,
      [rect.minX, rect.minY, rect.width, rect.height].allSatisfy(\.isFinite)
    else { return fallback }
    let cocoa = HighlightGeometry.cocoa(rect, primaryTop: primaryTop)
    return CGPoint(x: cocoa.minX - 10, y: cocoa.minY)
  }
}
