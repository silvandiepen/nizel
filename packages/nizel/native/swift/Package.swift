// swift-tools-version: 5.9
import PackageDescription

#if os(macOS)
let bridge = Target.binaryTarget(name: "CNizel", path: "CNizel.xcframework")
#else
let bridge = Target.systemLibrary(name: "CNizel")
#endif

let package = Package(
    name: "NizelKit",
    platforms: [.macOS(.v14), .iOS(.v17)],
    products: [.library(name: "NizelKit", targets: ["NizelKit"])],
    targets: [
        bridge,
        .target(name: "NizelKit", dependencies: ["CNizel"], linkerSettings: [
            .linkedLibrary("nizel_native", .when(platforms: [.linux]))
        ]),
        .testTarget(name: "NizelKitTests", dependencies: ["NizelKit"])
    ]
)
