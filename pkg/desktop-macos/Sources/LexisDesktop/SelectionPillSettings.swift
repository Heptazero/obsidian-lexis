import LexisCore
import SwiftUI

struct SelectionPillSettings: View {
  @Binding var value: SelectionPillAppearance
  var body: some View {
    SettingsRow(title: "药丸大小") {
      HStack {
        Slider(value: $value.scale, in: 0.75...1.5, step: 0.05)
        Text("\(Int((value.scale * 100).rounded()))%").monospacedDigit().frame(width: 44)
      }
    }
    SettingsRow(title: "横向偏移", hint: "负数向左，正数向右") {
      TextField("0", value: $value.offsetX, format: .number.precision(.fractionLength(0)))
        .frame(width: 80).multilineTextAlignment(.trailing)
    }
    SettingsRow(title: "纵向偏移", hint: "负数向上，正数向下") {
      TextField("0", value: $value.offsetY, format: .number.precision(.fractionLength(0)))
        .frame(width: 80).multilineTextAlignment(.trailing)
    }
    PillPlacementPreview(value: $value)
    HStack {
      Text("仅此桌面端。相对选区偏移；位置不可读时跟随松手点，屏幕边缘自动收回。")
        .font(.caption).foregroundStyle(.secondary)
      Spacer()
      Button {
        value = .init()
      } label: {
        Image(systemName: "arrow.counterclockwise")
      }
      .help("重置位置与大小").accessibilityLabel("重置位置与大小")
    }
  }
}

private struct PillPlacementPreview: View {
  @Binding var value: SelectionPillAppearance
  @State private var start: SelectionPillAppearance?
  @GestureState private var dragging = false
  var body: some View {
    GeometryReader { geometry in
      let bounds = CGRect(origin: .zero, size: geometry.size)
      let anchor = CGPoint(x: bounds.midX - 70, y: 100)
      let appearance = value.normalized
      let frame = appearance.frame(point: anchor, screen: bounds, baseSize: CGSize(width: 176, height: 34))
      ZStack(alignment: .topLeading) {
        Text("选中的文字").font(.system(size: 13)).padding(.horizontal, 4)
          .background(Color.accentColor.opacity(0.18)).position(x: anchor.x + 46, y: 55)
        Text("＋     词典⌄     别名").font(.system(size: 13 * appearance.scale))
          .frame(width: frame.width, height: frame.height)
          .background(Color(nsColor: .windowBackgroundColor), in: RoundedRectangle(cornerRadius: 10))
          .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.secondary.opacity(0.4)))
          // SwiftUI's preview has top-left coordinates; the production panel uses Cocoa coordinates.
          .position(x: frame.midX, y: bounds.height - frame.midY)
          .gesture(
            DragGesture().updating($dragging) { _, active, _ in active = true }.onChanged { drag in
              if start == nil { start = value }
              guard let start else { return }
              value.offsetX = start.offsetX + drag.translation.width
              value.offsetY = start.offsetY + drag.translation.height
              value = value.normalized
            }.onEnded { _ in start = nil }
          )
          .onChange(of: dragging) { active in
            if !active, let initial = start {
              value = initial
              start = nil
            }
          }
          .accessibilityLabel("药丸位置预览，可使用上方输入框精确调整")
      }
    }.frame(height: 180).background(Color.secondary.opacity(0.04))
      .clipShape(RoundedRectangle(cornerRadius: 8))
  }
}
