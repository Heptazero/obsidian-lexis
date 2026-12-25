import SwiftUI

struct PermissionStatusView: View {
  @ObservedObject var permission: AccessibilityPermission
  var body: some View {
    HStack(spacing: 8) {
      Image(systemName: permission.authorized ? "checkmark.circle.fill" : "exclamationmark.circle")
        .foregroundStyle(permission.authorized ? Color.green : Color.secondary)
      Text(permission.authorized ? "辅助功能：已授权" : "辅助功能：未授权")
        .font(.caption)
      Spacer()
      if !permission.authorized {
        Button("打开系统设置") { permission.openSettings() }
          .controlSize(.small)
      }
    }
    .accessibilityElement(children: .contain)
  }
}
