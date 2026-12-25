import Foundation
import LexisCore

public struct SelectionSnapshot {
  public let words: [Word]
  public let folders: [String]
  public let folder: String
  public let order: String
  public let accent: String
  public init(
    words: [Word], folders: [String], folder: String, order: String = "add-dictionary-alias", accent: String = "#7c5cff"
  ) {
    self.words = words
    self.folders = folders
    self.folder = folder
    self.order = order
    self.accent = accent
  }
}

@MainActor public protocol SelectionService: AnyObject {
  func cachedSelection() -> SelectionSnapshot
  func loadSelection() async throws -> SelectionSnapshot
  func selectSelectionFolder(_ folder: String)
  func saveSelection(_ payload: AddWord) async throws -> MutationResult
}

public struct AliasChoice: Identifiable {
  public let id: String
  public let title: String
  public let caption: String
  public let target: AliasTarget?
}
