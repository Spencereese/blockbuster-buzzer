// swift-tools-version:5.9
// Pure-Swift logic for the Game Night iPhone shell: config, the web bridge
// message format, navigation policy and the TV-pairing coordinator. No UIKit,
// so it builds and tests on Linux (swift test) as well as in Xcode.
import PackageDescription

let package = Package(
    name: "GameNightCore",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [.library(name: "GameNightCore", targets: ["GameNightCore"])],
    targets: [
        .target(name: "GameNightCore"),
        .testTarget(name: "GameNightCoreTests", dependencies: ["GameNightCore"])
    ]
)
