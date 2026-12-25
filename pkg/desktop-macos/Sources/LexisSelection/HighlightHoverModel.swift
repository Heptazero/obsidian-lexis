import Combine
import Foundation
import LexisCore

/// The preview owns only a cancellable read; it never changes the main lookup or writes data.
@MainActor public final class HighlightHoverModel: ObservableObject {
  @Published public private(set) var key = ""
  @Published public private(set) var detail: WordDetail?
  @Published public private(set) var message = ""
  private var work: Task<Void, Never>?
  private var revision = UUID()
  private let load: (String) async throws -> WordDetail
  private let errorMessage: (Error) -> String
  public init(load: @escaping (String) async throws -> WordDetail, errorMessage: @escaping (Error) -> String) {
    self.load = load
    self.errorMessage = errorMessage
  }
  public func show(key: String) {
    hide()
    self.key = key
    message = "正在加载…"
    let id = revision
    work = Task { [weak self] in
      guard let self else { return }
      do {
        let result = try await load(key)
        guard !Task.isCancelled, revision == id else { return }
        detail = result
        message = ""
      } catch {
        guard !Task.isCancelled, revision == id else { return }
        message = errorMessage(error)
      }
    }
  }
  public func hide() {
    revision = UUID()
    work?.cancel()
    work = nil
    detail = nil
    message = ""
    key = ""
  }
}
