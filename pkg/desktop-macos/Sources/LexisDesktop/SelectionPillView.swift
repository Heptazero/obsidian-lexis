import AppKit
import LexisSelection
import SwiftUI

struct SelectionPillView: View {
  @ObservedObject var model: SelectionPillModel
  var scale: CGFloat = 1
  private func d(_ value: CGFloat) -> CGFloat { value * scale }
  @FocusState private var editing: Bool
  private var accent: Color {
    var hex = String(model.catalog.accent.dropFirst())
    if hex.count == 3 { hex = hex.map { "\($0)\($0)" }.joined() }
    guard let value = UInt64(hex, radix: 16), hex.count == 6 || hex.count == 8 else { return .accentColor }
    let rgb = hex.count == 8 ? value >> 8 : value
    return Color(
      red: Double((rgb >> 16) & 255) / 255, green: Double((rgb >> 8) & 255) / 255,
      blue: Double(rgb & 255) / 255)
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: d(2)) {
        ForEach(model.actions, id: \.self) { action in
          switch action {
          case "dictionary":
            if model.showDictionary {
              Button {
                model.open(.dictionaries)
              } label: {
                HStack(spacing: d(4)) {
                  Text(model.folderLabel).lineLimit(1).truncationMode(.middle)
                  Image(systemName: "chevron.down").font(.system(size: d(9)))
                }.padding(.horizontal, d(6)).frame(width: d(SelectionPillLayout.folderWidth), height: d(30))
                  .contentShape(Rectangle())
              }.help("选择词典：\(model.catalog.folder)").accessibilityLabel("选择词典：\(model.folderLabel)")
            }
          case "alias":
            Button {
              model.open(.alias)
            } label: {
              Image(systemName: "link").frame(width: d(SelectionPillLayout.iconWidth), height: d(30))
                .contentShape(Rectangle())
            }
            .help("设为别名，或输入标题新建词条").accessibilityLabel("设为别名")
          default:
            Button {
              model.addOrLookup()
            } label: {
              if model.saving {
                ProgressView().controlSize(.small).frame(width: d(SelectionPillLayout.iconWidth), height: d(30))
              } else {
                Image(systemName: model.saved ? "checkmark" : model.isKnown ? "text.magnifyingglass" : "plus")
                  .frame(width: d(SelectionPillLayout.iconWidth), height: d(30)).contentShape(Rectangle())
              }
            }.help(model.saved ? model.message : model.isKnown ? "查看词条" : "新建词条")
              .accessibilityLabel(model.saved ? model.message : model.isKnown ? "查看词条" : "新建词条")
          }
        }
      }.padding(.horizontal, d(4))
        .frame(width: d(model.layout.toolbarWidth), height: d(SelectionPillLayout.toolbarHeight), alignment: .leading)
        .disabled(model.saving)
      if model.mode != .toolbar {
        Divider()
        if model.mode == .alias {
          TextField("输入原形或搜索已有词条", text: $model.aliasQuery)
            .textFieldStyle(.plain).font(.system(size: d(13))).focused($editing)
            .padding(.horizontal, d(12)).frame(height: d(36)).disabled(model.saving)
            .onAppear { editing = true }
            .onSubmit { model.chooseActive() }
        }
        if model.loading {
          ProgressView().controlSize(.small).frame(maxWidth: .infinity).frame(height: d(model.layout.listHeight))
        } else if model.mode == .dictionaries {
          dictionaries
        } else {
          aliases
        }
      }
      if !model.message.isEmpty && !model.saved {
        Text(model.message).font(.system(size: d(11))).foregroundStyle(.secondary)
          .lineLimit(2).padding(.horizontal, d(12)).frame(height: d(40), alignment: .leading)
          .help(model.message)
      }
    }
    .font(.system(size: d(13)))
    .buttonStyle(.plain).foregroundStyle(Color(nsColor: .labelColor)).tint(accent)
    .frame(
      width: d(model.layout.size.width).rounded(.up), height: d(model.layout.size.height).rounded(.up),
      alignment: .topLeading
    )
    .background(Color(nsColor: .windowBackgroundColor), in: RoundedRectangle(cornerRadius: d(10)))
    .overlay(RoundedRectangle(cornerRadius: d(10)).stroke(Color(nsColor: .separatorColor), lineWidth: 1))
    .onExitCommand { model.close() }
    .onMoveCommand { direction in
      if direction == .down { model.move(1) }
      if direction == .up { model.move(-1) }
    }
  }
  private var dictionaries: some View {
    ScrollView {
      VStack(spacing: 0) {
        ForEach(model.catalog.folders, id: \.self) { folder in
          Button {
            model.selectFolder(folder)
          } label: {
            HStack {
              Text((folder as NSString).lastPathComponent.isEmpty ? "/" : (folder as NSString).lastPathComponent)
                .lineLimit(1).truncationMode(.middle)
              Spacer()
              if folder == model.catalog.folder { Image(systemName: "checkmark") }
            }.padding(.horizontal, d(12)).frame(height: d(30)).contentShape(Rectangle())
          }.help(folder)
        }
        if model.catalog.folders.isEmpty { Text("尚无可保存新词的文件夹").font(.system(size: d(11))).padding(d(10)) }
      }
    }.frame(height: d(model.layout.listHeight))
  }
  private var aliases: some View {
    ScrollViewReader { reader in
      ScrollView {
        VStack(spacing: 0) {
          ForEach(Array(model.choices.enumerated()), id: \.element.id) { index, choice in
            Button {
              model.choose(choice)
            } label: {
              HStack(spacing: d(8)) {
                Text(choice.title).lineLimit(1).truncationMode(.middle)
                Spacer(minLength: d(8))
                Text(choice.caption).font(.system(size: d(11))).foregroundStyle(.secondary).lineLimit(1)
              }.padding(.horizontal, d(12)).frame(height: d(34)).contentShape(Rectangle())
                .background(index == model.activeIndex ? accent.opacity(0.12) : Color.clear)
            }.id(choice.id).help(choice.target?.id ?? "新建词条").disabled(model.saving)
          }
          if model.choices.isEmpty { Text("没有匹配词条").font(.system(size: d(11))).padding(d(10)) }
        }
      }.frame(height: d(model.layout.listHeight))
        .onReceive(model.$activeIndex) { index in
          let choices = model.choices
          if choices.indices.contains(index) { reader.scrollTo(choices[index].id) }
        }
    }
  }
}
