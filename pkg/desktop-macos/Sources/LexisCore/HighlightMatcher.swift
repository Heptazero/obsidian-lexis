import Foundation

public struct HighlightMatch: Sendable {
  public let key: String
  public let range: NSRange
  public let color: String
  public let opacity: Double
}

/// Bounded Aho-Corasick matcher. No regular expressions or source-text caching.
public struct HighlightMatcher: Sendable {
  private struct Node: Sendable {
    var next: [UInt32: Int] = [:]
    var fail = 0
    var output: [Int] = []
  }
  private struct Term: Sendable {
    let key: String
    let tokens: [UInt32]
    let color: String
    let opacity: Double
  }
  private var nodes = [Node()]
  private var terms: [Term] = []
  public var isEmpty: Bool { terms.isEmpty }
  public init(words: [Word]) {
    var seen = Set<String>()
    for word in words.prefix(20_000) {
      guard !Task.isCancelled, word.visible != false, (word.opacity ?? 0.15) > 0,
        word.key.utf16.count <= 128
      else { continue }
      let key = word.key.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
      guard !key.isEmpty, seen.insert(key).inserted, nodes.count + key.utf16.count < 100_000 else { continue }
      let tokens = Self.tokens(key).values
      guard !tokens.isEmpty else { continue }
      let term = Term(
        key: word.key, tokens: tokens, color: word.color ?? "#8b5cf6",
        opacity: min(0.18, max(0.03, word.opacity ?? 0.15)))
      let index = terms.count
      terms.append(term)
      var state = 0
      for token in tokens {
        if nodes[state].next[token] == nil {
          nodes[state].next[token] = nodes.count
          nodes.append(Node())
        }
        state = nodes[state].next[token]!
      }
      nodes[state].output.append(index)
    }
    var queue = Array(nodes[0].next.values)
    var cursor = 0
    while cursor < queue.count, !Task.isCancelled {
      let state = queue[cursor]
      cursor += 1
      for (token, child) in nodes[state].next {
        queue.append(child)
        var fallback = nodes[state].fail
        while fallback != 0 && nodes[fallback].next[token] == nil { fallback = nodes[fallback].fail }
        nodes[child].fail = nodes[fallback].next[token] ?? 0
        nodes[child].output += nodes[nodes[child].fail].output.prefix(32)
      }
    }
  }
  public func matches(_ text: String, limit: Int = 80) -> [HighlightMatch] {
    guard !isEmpty, text.utf16.count <= 16_000, limit > 0, !Task.isCancelled else { return [] }
    let input = Self.tokens(text)
    var state = 0
    var raw: [HighlightMatch] = []
    for (offset, token) in input.values.enumerated() {
      if Task.isCancelled { return [] }
      while state != 0 && nodes[state].next[token] == nil { state = nodes[state].fail }
      state = nodes[state].next[token] ?? 0
      for index in nodes[state].output {
        let term = terms[index]
        let start = offset + 1 - term.tokens.count
        guard start >= 0 else { continue }
        if Self.word(term.tokens.first!), start > 0, Self.word(input.values[start - 1]) { continue }
        if Self.word(term.tokens.last!), offset + 1 < input.values.count, Self.word(input.values[offset + 1]) {
          continue
        }
        let from = input.ranges[start].location
        let end = NSMaxRange(input.ranges[offset])
        raw.append(
          HighlightMatch(
            key: term.key, range: NSRange(location: from, length: end - from), color: term.color, opacity: term.opacity)
        )
        if raw.count >= 1200 { break }
      }
      if raw.count >= 1200 { break }
    }
    raw.sort {
      $0.range.location == $1.range.location ? $0.range.length > $1.range.length : $0.range.location < $1.range.location
    }
    var result: [HighlightMatch] = []
    var end = 0
    for match in raw where match.range.location >= end {
      result.append(match)
      end = NSMaxRange(match.range)
      if result.count >= min(limit, 80) { break }
    }
    return result
  }
  private static func word(_ value: UInt32) -> Bool {
    (65...90).contains(value) || (97...122).contains(value) || (48...57).contains(value) || value == 95
  }
  private static func tokens(_ text: String) -> (values: [UInt32], ranges: [NSRange]) {
    var values: [UInt32] = []
    var ranges: [NSRange] = []
    var offset = 0
    for scalar in text.unicodeScalars {
      let length = scalar.utf16.count
      if CharacterSet.whitespacesAndNewlines.contains(scalar) {
        if values.last == 32 {
          ranges[ranges.count - 1].length += length
        } else {
          values.append(32)
          ranges.append(NSRange(location: offset, length: length))
        }
      } else {
        for value in String(scalar).lowercased().unicodeScalars {
          values.append(value.value)
          ranges.append(NSRange(location: offset, length: length))
        }
      }
      offset += length
    }
    return (values, ranges)
  }
}
