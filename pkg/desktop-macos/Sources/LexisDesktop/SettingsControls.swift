import LexisCore
import SwiftUI

struct DesktopSettingsDraft {
  var startup: StartupSettings
  var port: String
  var token: String
  var shortcut: String
  var automaticSelection: Bool
  var preferWeb: Bool
  var includeSource: Bool
  var includeContext: Bool
  var globalHighlighting: Bool
  var applications: SelectionApplications
  var appearance: CardAppearance
  var pill: SelectionPillAppearance

  init(preferences: Preferences, token: String) {
    startup = StartupSettings(defaults: preferences.defaults)
    port = String(preferences.port)
    self.token = token
    shortcut = preferences.shortcut
    automaticSelection = preferences.automaticSelection
    preferWeb = preferences.preferWeb
    includeSource = preferences.includeSource
    includeContext = preferences.includeContext
    globalHighlighting = preferences.globalHighlighting
    applications = preferences.selectionApplications
    appearance = preferences.cardAppearance
    pill = preferences.selectionPillAppearance
  }
}

struct SettingsRow<Content: View>: View {
  let title: String
  var hint = ""
  @ViewBuilder var content: () -> Content
  var body: some View {
    HStack(alignment: .center, spacing: 20) {
      VStack(alignment: .leading, spacing: 3) {
        Text(title)
        if !hint.isEmpty {
          Text(hint).font(.caption).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }
      }.frame(maxWidth: .infinity, alignment: .leading)
      content().frame(maxWidth: 240, alignment: .trailing)
    }.padding(.vertical, 6)
  }
}

struct SettingsSection<Content: View>: View {
  let title: String
  @ViewBuilder var content: () -> Content
  @State private var expanded = true
  var body: some View {
    DisclosureGroup(isExpanded: $expanded) {
      VStack(alignment: .leading, spacing: 8, content: content)
        .padding(.top, 10).padding(.leading, 12)
    } label: {
      Text(title).font(.headline)
    }
    .padding(.vertical, 10)
  }
}
