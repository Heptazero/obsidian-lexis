import LexisCore
import ServiceManagement
import SwiftUI

struct ConnectionView: View {
  @ObservedObject var permission: AccessibilityPermission
  @State var draft: DesktopSettingsDraft
  @State private var tab = "general"
  @State private var message = ""
  let save: (DesktopSettingsDraft) throws -> Void
  let close: () -> Void
  var body: some View {
    VStack(spacing: 0) {
      Picker("设置分类", selection: $tab) {
        Text("常规").tag("general")
        Text("联动").tag("integrations")
        Text("样式").tag("appearance")
        Text("划词与高亮").tag("selection")
      }.pickerStyle(.segmented).padding(20)
      Divider()
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          switch tab {
          case "general": general
          case "appearance": appearance
          case "selection": selection
          default: integrations
          }
        }.padding(.horizontal, 24).padding(.vertical, 12)
      }.frame(maxWidth: .infinity, maxHeight: .infinity)
      Divider()
      HStack {
        if !message.isEmpty { Text(message).font(.caption).foregroundStyle(.red) }
        Spacer()
        Button("取消", action: close).keyboardShortcut(.cancelAction)
        Button("保存") {
          do {
            try save(draft)
            close()
          } catch {
            if error is StartupSettings.LoginError {
              tab = "general"
              draft.startup.refresh()
            }
            message = error.localizedDescription
          }
        }.keyboardShortcut(.defaultAction)
      }.padding(16)
    }
    .textFieldStyle(.roundedBorder)
    .frame(minWidth: 540, minHeight: 470)
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
      draft.startup.refresh()
    }
  }
  private var general: some View {
    SettingsSection(title: "启动") {
      SettingsRow(title: "开机自启动", hint: "登录 Mac 时自动运行 Lexis") {
        Toggle("开机自启动", isOn: $draft.startup.launchAtLogin).labelsHidden().toggleStyle(.switch)
      }
      if draft.startup.status == .requiresApproval && draft.startup.launchAtLogin {
        SettingsRow(title: "等待系统批准", hint: "允许后才会自动启动") {
          Button("打开登录项") { SMAppService.openSystemSettingsLoginItems() }
        }
      }
      SettingsRow(title: "启动时隐藏主窗口", hint: "仅驻留菜单栏，点击「打开查词」显示窗口") {
        Toggle("启动时隐藏主窗口", isOn: $draft.startup.hideMainWindow).labelsHidden().toggleStyle(.switch)
      }
    }
  }
  private var integrations: some View {
    VStack(alignment: .leading, spacing: 0) {
      SettingsSection(title: "桥接连接") {
        BridgeConnectionSettings(port: $draft.port, token: $draft.token)
      }
      Divider()
      SettingsSection(title: "数据与词库") {
        Text("词条、词典、模板和复习设置由 Obsidian 管理。这里不另建词库，添加仍写入原来的 Markdown。")
          .font(.callout).foregroundStyle(.secondary)
      }
    }
  }
  private var appearance: some View {
    SettingsSection(title: "悬浮卡片") {
      SettingsRow(title: "跟随 Obsidian 样式", hint: "同步词库时读取卡片字号和强调色；底色跟随系统日夜间") {
        Toggle("跟随 Obsidian 样式", isOn: $draft.appearance.followObsidian).labelsHidden().toggleStyle(.switch)
      }
      SettingsRow(title: "字号", hint: draft.appearance.followObsidian ? "关闭跟随后可单独调整" : "仅影响桌面卡片") {
        HStack {
          Slider(value: $draft.appearance.fontSize, in: 11...28, step: 1)
          Text("\(Int(draft.appearance.fontSize)) px").monospacedDigit().frame(width: 44)
        }.disabled(draft.appearance.followObsidian)
      }
      SettingsRow(title: "显示记忆曲线") {
        Toggle("显示记忆曲线", isOn: $draft.appearance.showMemoryCurve).labelsHidden().toggleStyle(.switch)
      }
      Text("正文直接使用 Obsidian 渲染的 HTML、公式和图片；与浏览器共用卡片样式。窗口大小和位置自动记忆。")
        .font(.caption).foregroundStyle(.secondary)
    }
  }
  private var selection: some View {
    VStack(alignment: .leading, spacing: 0) {
      SettingsSection(title: "划词添加") {
        PermissionStatusView(permission: permission)
        SettingsRow(title: "划词药丸", hint: "拖选或双击后显示查词和添加入口") {
          Toggle("划词药丸", isOn: $draft.automaticSelection).labelsHidden().toggleStyle(.switch)
        }
        SettingsRow(title: "保存划词出处", hint: "添加词条或别名时附上选中文字和应用名") {
          Toggle("保存划词出处", isOn: $draft.includeSource).labelsHidden().toggleStyle(.switch)
        }
        if draft.includeSource {
          SettingsRow(title: "附带原句与窗口标题", hint: "仅从可读的只读文字取附近原句；可能包含私人内容") {
            Toggle("附带原句与窗口标题", isOn: $draft.includeContext).labelsHidden().toggleStyle(.switch)
          }
        }
        SettingsRow(title: "全局查词快捷键", hint: "在其他 App 中也生效；划词药丸不依赖快捷键") {
          Picker("全局查词快捷键", selection: $draft.shortcut) {
            ForEach(GlobalShortcut.choices, id: \.self) { Text(GlobalShortcut.label($0)).tag($0) }
          }.labelsHidden().frame(width: 160)
        }
        SelectionPillSettings(value: $draft.pill)
      }
      Divider()
      SettingsSection(title: "全局高亮（实验）") {
        SettingsRow(title: "高亮前台文字", hint: "默认关闭；需要词库连接和辅助功能授权") {
          Toggle("高亮前台文字", isOn: $draft.globalHighlighting).labelsHidden().toggleStyle(.switch)
        }
        Text(
          "只读取前台窗口的可访问只读文字，跳过输入框和密码框。不截图、不 OCR、不保存原文；滚动和拖动时隐藏，停下后分段重定位。停留在已定位的高亮上显示词条卡片，可移入滚动或打开原笔记；高亮层本身不拦截鼠标。不能保证所有 App 支持，位置不可读时不画。"
        )
        .font(.caption).foregroundStyle(.secondary)
      }
      Divider()
      SettingsSection(title: "应用范围") {
        SettingsRow(title: "浏览器优先用 Lexis Web", hint: "在 Edge、Chrome、Safari、Firefox 等浏览器中暂停桌面划词与高亮。未装扩展时请关闭。") {
          Toggle("浏览器优先用 Lexis Web", isOn: $draft.preferWeb).labelsHidden().toggleStyle(.switch)
        }
        SelectionApplicationsView(rules: $draft.applications).disabled(
          !draft.automaticSelection && !draft.globalHighlighting)
        Text("名单控制桌面药丸与实验高亮，不限制手动查词快捷键。")
          .font(.caption).foregroundStyle(.secondary)
      }
    }
  }
}
