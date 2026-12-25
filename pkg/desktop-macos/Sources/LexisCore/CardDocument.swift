import Foundation

public enum CardDocument {
  public static func make(
    title: String, html: String, mathCSS: String, sharedCSS: String = "",
    appearance: CardAppearance = CardAppearance(), style: WordList.StyleConfig? = nil
  ) -> String {
    // JavaScript also disabled in WKWebView. No background external image/font requests.
    let title = title.replacingOccurrences(of: "&", with: "&amp;")
      .replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;")
    let mathCSS = mathCSS.replacingOccurrences(of: "</style", with: "<\\/style", options: .caseInsensitive)
    let content =
      appearance.showMemoryCurve
      ? html
      : html.replacingOccurrences(
        of: "<div class=\"lexis-web-sec\">[^<]*</div>(?=<div class=\"lexis-web-curve\">)",
        with: "", options: .regularExpression)
    let curveStyle = appearance.showMemoryCurve ? "" : ".lexis-web-curve,.lexis-curve-view { display:none; }"
    return """
      <!doctype html><html><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
      <title>\(title)</title><style>
      \(sharedCSS)
      :root { color-scheme: light dark; --lexis-popover-font-size:\(appearance.effectiveFontSize(style))px;
        --lexis-web-color:\(appearance.accent(style)); }
      body { font: var(--lexis-popover-font-size)/1.5 -apple-system, BlinkMacSystemFont, sans-serif;
        margin:0; background:Canvas; color:CanvasText; overflow-wrap:anywhere; }
      body .lexis-web-pop { width:100%; min-width:0; max-width:none; max-height:none;
        overflow:visible; border:0; border-radius:0; box-shadow:none; background:transparent; color:inherit; }
      body .lexis-web-pop-scroll { overflow:visible; max-height:none; padding:12px 16px 20px; }
      a { color: LinkText; } img,svg { max-width:100%; height:auto; }
      mjx-container { overflow:visible; } mjx-container[display="true"] { display:block; overflow-x:auto; overflow-y:hidden; padding:.4em 0; }
      mjx-assistive-mml { position:absolute; width:1px; height:1px; overflow:hidden; }
      .lexis-web-occ-pending { display:none; }
      [data-curve-toggle] { display:none; }
      \(curveStyle)
      \(mathCSS)
      </style></head><body><div class="lexis-web-pop"><div class="lexis-web-pop-scroll">
      <div class="lexis-web-pop-content">\(content)</div></div></div></body></html>
      """
  }
}
