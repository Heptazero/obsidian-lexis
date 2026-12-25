// swift-tools-version: 5.9
import PackageDescription

let package = Package(
  name: "LexisDesktop",
  platforms: [.macOS(.v13)],
  products: [.executable(name: "LexisDesktop", targets: ["LexisDesktop"])],
  targets: [
    .target(name: "LexisCore"),
    .target(name: "LexisSelection", dependencies: ["LexisCore"]),
    .executableTarget(name: "LexisDesktop", dependencies: ["LexisCore", "LexisSelection"]),
    .executableTarget(name: "LexisChecks", dependencies: ["LexisCore"], path: "Tests/LexisCoreTests"),
    .executableTarget(
      name: "LexisPillChecks", dependencies: ["LexisCore", "LexisSelection"], path: "Tests/PillChecks"),
  ]
)
