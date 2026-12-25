import Foundation
import LexisCore

enum AppearanceChecks {
  private struct Failure: Error { let message: String }
  private static func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
    if !condition() { throw Failure(message: message) }
  }
  private static func style(_ json: String) throws -> WordList.StyleConfig {
    try JSONDecoder().decode(WordList.StyleConfig.self, from: Data(json.utf8))
  }
  static let checks: [(String, () async throws -> Void)] = [
    (
      "Sparse bridge style retains desktop defaults",
      {
        let sparse = try style(#"{"dicts":[]}"#)
        try expect(CardAppearance().effectiveFontSize(sparse) == 14, "Default font")
        try expect(CardAppearance().accent(sparse) == "#7c5cff", "Default accent")
      }
    ),
    (
      "Shared Obsidian font and accent are honored",
      {
        let shared = try style(##"{"dicts":[],"popoverFontSize":20,"highlightColor":"#00bcd4"}"##)
        try expect(CardAppearance().effectiveFontSize(shared) == 20, "Bridge font")
        try expect(CardAppearance().accent(shared) == "#00bcd4", "Bridge accent")
        let local = CardAppearance(followObsidian: false, fontSize: 19)
        try expect(local.effectiveFontSize(shared) == 19 && local.accent(shared) == "#7c5cff", "Local override")
      }
    ),
    (
      "Card font values are bounded",
      {
        for (input, output) in [(1.0, 11.0), (99.0, 28.0), (Double.nan, 14.0), (Double.infinity, 14.0)] {
          try expect(CardAppearance(fontSize: input).effectiveFontSize(nil) == output, "Invalid font")
        }
      }
    ),
    (
      "Appearance preferences round trip without secrets",
      {
        let value = CardAppearance(followObsidian: false, fontSize: 18, showMemoryCurve: false)
        let data = try JSONEncoder().encode(value)
        let restored = try JSONDecoder().decode(CardAppearance.self, from: data)
        try expect(value == restored, "Appearance changed")
        try expect(!String(decoding: data, as: UTF8.self).contains("token"), "Secret in appearance")
      }
    ),
    (
      "Desktop card wraps the browser's stylesheet and classes",
      {
        let html = CardDocument.make(
          title: "test", html: "<ul><li>entry</li></ul>", mathCSS: "",
          sharedCSS: "/* canonical browser card */")
        for marker in [
          "canonical browser card", "lexis-web-pop-content", "lexis-web-pop-scroll", "max-height:none",
          "background:Canvas",
        ] {
          try expect(html.contains(marker), "Missing shared card marker")
        }
      }
    ),
    (
      "Hiding curves removes only their adjacent generated heading",
      {
        let body =
          "<div class=\"lexis-web-sec\">Related</div><p>keep</p>"
          + "<div class=\"lexis-web-sec\">Curve</div><div class=\"lexis-web-curve\"><svg></svg></div>"
        let html = CardDocument.make(
          title: "test", html: body, mathCSS: "", appearance: CardAppearance(showMemoryCurve: false))
        try expect(html.contains(">Related</div>") && html.contains("<p>keep</p>"), "Other content removed")
        try expect(
          !html.contains(">Curve</div>") && html.contains(".lexis-web-curve,.lexis-curve-view { display:none; }"),
          "Curve not hidden")
      }
    ),
    (
      "Bridge color cannot inject CSS",
      {
        let hostile = try style(#"{"dicts":[],"highlightColor":"red; background:url(https://example.com)"}"#)
        try expect(CardAppearance().accent(hostile) == "#7c5cff", "Unsafe CSS color")
      }
    ),
  ]
  static func writeFixture(cssPath: String, outputPath: String) throws {
    let css = try String(contentsOfFile: cssPath, encoding: .utf8)
    let content = """
      <h3>个人词典 · Personal dictionary</h3><p>看见<strong>术语</strong>，查看原子笔记。</p>
      <ul><li>人物与别名</li><li>术语与释义</li></ul><blockquote>阅读时不离开原文。</blockquote>
      <pre><code>std::vector&lt;int&gt; values;</code></pre><table><tr><td>词条</td><td>解释</td></tr></table>
      <div class="lexis-web-sec">Curve</div><div class="lexis-web-curve"><svg viewBox="0 0 100 20"><path d="M0 0 L100 20"/></svg></div>
      """
    let html = CardDocument.make(
      title: "Lexis Desktop layout fixture", html: content, mathCSS: "", sharedCSS: css,
      appearance: CardAppearance(followObsidian: false, fontSize: 20, showMemoryCurve: false))
    try html.write(toFile: outputPath, atomically: true, encoding: .utf8)
  }
}
