import Foundation

/// Immutable snapshot from the selection gesture, never from the later Save click.
public struct SelectionSource: Sendable {
  public let sentence: String
  public let label: String

  public init(sentence: String, app: String, title: String? = nil) {
    self.sentence = sentence
    func clean(_ raw: String) -> String {
      String(raw.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ").prefix(140))
    }
    let name = clean(app)
    let window = clean(title ?? "")
    label = window.isEmpty || name == window ? name : "\(name) · \(window)"
  }

  public static func excerpt(_ text: String, selection: NSRange, word: String) -> String {
    guard let range = Range(selection, in: text),
      text[range].trimmingCharacters(in: .whitespacesAndNewlines) == word
    else { return word }
    let enders: Set<Character> = ["。", "！", "？", "!", "?", ".", "\n", "\r", "\r\n"]
    let before = text[..<range.lowerBound]
    let after = text[range.upperBound...]
    let start = before.lastIndex(where: enders.contains).map { text.index(after: $0) } ?? text.startIndex
    let end = after.firstIndex(where: enders.contains).map { text.index(after: $0) } ?? text.endIndex
    return text[start..<end].trimmingCharacters(in: .whitespacesAndNewlines)
  }
}
