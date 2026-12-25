import LexisCore
import SwiftUI
import UniformTypeIdentifiers

struct SelectionApplicationsView: View {
  @Binding var rules: SelectionApplications
  private var excluding: Bool { rules.mode == .blacklist }
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      SettingsRow(title: "名单模式") {
        Picker("名单模式", selection: $rules.mode) {
          Text("黑名单").tag(SelectionApplications.Mode.blacklist)
          Text("白名单").tag(SelectionApplications.Mode.whitelist)
        }.pickerStyle(.segmented).labelsHidden().frame(width: 180)
      }
      Text(excluding ? "开启的应用不显示桌面药丸或高亮。" : "桌面药丸和高亮仅在开启的应用显示；空白名单不显示。")
        .font(.caption).foregroundStyle(.secondary)
      HStack {
        Text(excluding ? "排除的 App" : "允许的 App").font(.callout)
        Spacer()
        Button {
          choose()
        } label: {
          Image(systemName: "plus")
        }
        .help("添加应用到当前名单").accessibilityLabel("添加应用到当前名单")
      }
      if rules.entries.isEmpty {
        Text("尚未添加应用").font(.caption).foregroundStyle(.secondary)
      } else {
        ScrollView {
          VStack(spacing: 10) {
            ForEach($rules.entries) { $app in
              HStack(spacing: 12) {
                Text(app.name).lineLimit(1).help(app.bundleID)
                Spacer()
                Button {
                  rules.entries.removeAll { $0.id == app.id }
                } label: {
                  Image(systemName: "trash")
                }
                .buttonStyle(.borderless).help("从当前名单移除，不删除 App")
                .accessibilityLabel("从当前名单移除 \(app.name)")
                Toggle(excluding ? "排除 \(app.name)" : "允许 \(app.name)", isOn: $app.enabled)
                  .labelsHidden().toggleStyle(.switch).controlSize(.small)
              }
            }
          }.padding(.vertical, 4)
        }.frame(height: min(180, max(34, CGFloat(rules.entries.count) * 32)))
      }
      Text("两套名单分别保留，保存后生效；不限制主动查词快捷键。")
        .font(.caption).foregroundStyle(.secondary)
    }
  }
  private func choose() {
    let destination = rules.mode
    let picker = NSOpenPanel()
    picker.title = "添加应用到\(excluding ? "黑名单" : "白名单")"
    picker.allowedContentTypes = [.applicationBundle]
    picker.canChooseFiles = true
    picker.canChooseDirectories = false
    picker.allowsMultipleSelection = true
    picker.level = .floating
    picker.begin { response in
      guard response == .OK else { return }
      for url in picker.urls {
        guard let bundle = Bundle(url: url), let id = bundle.bundleIdentifier else { continue }
        let name = FileManager.default.displayName(atPath: url.path).replacingOccurrences(of: ".app", with: "")
        rules.add(bundleID: id, name: name, to: destination)
      }
    }
  }
}
