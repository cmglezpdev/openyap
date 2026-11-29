// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "OpenYapHelper",
    platforms: [.macOS(.v13)],
    products: [.executable(name: "openyap-helper", targets: ["OpenYapHelper"])],
    targets: [.executableTarget(name: "OpenYapHelper")]
)
