import LexisCore
import SwiftUI

struct BridgeConnectionSettings: View {
  @Binding var port: String
  @Binding var token: String
  @State private var testing = false
  @State private var result = ""
  @State private var succeeded = false
  @State private var task: Task<Void, Never>?
  @State private var revision = UUID()

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      SettingsRow(title: "主机") { Text("127.0.0.1").foregroundStyle(.secondary) }
      SettingsRow(title: "端口") { TextField("12345", text: $port).frame(width: 100) }
      SettingsRow(title: "令牌", hint: "从 Obsidian 的 Lexis 桥接设置复制") {
        SecureField("令牌", text: $token)
      }
      HStack {
        if !result.isEmpty {
          Text(result).font(.caption).foregroundStyle(succeeded ? Color.secondary : Color.red)
            .textSelection(.enabled)
        }
        Spacer()
        if testing { ProgressView().controlSize(.small) }
        Button("测试连接") { test() }.disabled(testing || token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
      }
      Text("测试当前输入，不保存修改。仅连接本机，令牌存于系统钥匙串。")
        .font(.caption).foregroundStyle(.secondary)
    }
    .onChange(of: port) { _ in reset() }
    .onChange(of: token) { _ in reset() }
    .onDisappear { reset() }
  }
  private func reset() {
    revision = UUID()
    task?.cancel()
    task = nil
    testing = false
    result = ""
  }
  private func test() {
    reset()
    let id = revision
    testing = true
    let currentPort = Int(port) ?? 0
    let currentToken = token
    task = Task { @MainActor in
      defer { if revision == id { testing = false } }
      do {
        let api = BridgeClient(configuration: try BridgeConfiguration(port: currentPort, token: currentToken))
        let vault = try await api.verify()
        let list = try await api.words()
        try Task.checkCancellation()
        guard revision == id else { return }
        succeeded = true
        result = "已连接 \(vault) · \(list.words.count) 个索引项"
      } catch {
        guard !Task.isCancelled, revision == id else { return }
        succeeded = false
        result = LookupModel.errorMessage(error)
      }
    }
  }
}
