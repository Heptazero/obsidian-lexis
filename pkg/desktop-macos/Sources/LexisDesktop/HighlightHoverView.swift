import AppKit
import LexisCore
import LexisSelection
import SwiftUI

struct HighlightHoverView: View {
  @ObservedObject var model: HighlightHoverModel
  let appearance: CardAppearance
  let style: WordList.StyleConfig?
  let close: () -> Void
  var body: some View {
    VStack(spacing: 0) {
      HStack(spacing: 8) {
        Text(model.detail?.title ?? model.detail?.word ?? model.key)
          .font(.headline).lineLimit(2).textSelection(.enabled)
        Spacer(minLength: 0)
        if let detail = model.detail {
          Button {
            guard let url = NoteLink.url(vault: detail.vault, file: detail.file) else { return }
            NSWorkspace.shared.open(url)
          } label: {
            Image(systemName: "arrow.up.right")
          }
          .help("在 Obsidian 打开").accessibilityLabel("在 Obsidian 打开")
        }
        Button(action: close) { Image(systemName: "xmark") }
          .help("关闭").accessibilityLabel("关闭")
      }.buttonStyle(.plain).padding(12)
      Divider()
      if let detail = model.detail {
        CardWebView(detail: detail, appearance: appearance, style: style)
      } else {
        Text(model.message).foregroundStyle(.secondary)
          .padding(16).frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Color(nsColor: .windowBackgroundColor))
    .clipShape(RoundedRectangle(cornerRadius: 10))
    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color(nsColor: .separatorColor), lineWidth: 1))
  }
}
