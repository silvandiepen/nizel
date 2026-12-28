import Foundation
import CNizel

/// Native conversion of prepared Markdown. No JavaScript, WebKit or network.
public struct Nizel: Sendable {
    public enum Engine: UInt32, Sendable {
        case rust = 0
        case experimentalBlood = 1
    }

    public enum ConversionError: Error, Equatable {
        case unavailable
        case inputTooLarge
        /// More than 4096 levels of nested content.
        case tooDeeplyNested
        case unsupported
        case invalidEntity
        case invalidOutput
        case native(Int32)
    }

    public let engine: Engine

    public init(engine: Engine = .rust) {
        self.engine = engine
    }

    public var isAvailable: Bool {
        nizel_available_v1(engine.rawValue) != 0
    }

    public func html(_ markdown: String) throws -> String {
        try convert(markdown, operation: UInt32(NIZEL_HTML), flags: UInt32(NIZEL_DEFAULT))
    }

    public func markdown(_ html: String) throws -> String {
        try convert(html, operation: UInt32(NIZEL_MARKDOWN), flags: 0)
    }

    private func convert(_ source: String, operation: UInt32, flags: UInt32) throws -> String {
        var source = source
        guard source.utf8.count <= 1 << 20 else { throw ConversionError.inputTooLarge }
        let result = source.withUTF8 { buffer in
            nizel_convert_v1(engine.rawValue, operation, flags, buffer.baseAddress, buffer.count)
        }
        defer { nizel_release_v1(result) }
        switch Int(result.status) {
        case NIZEL_OK: break
        case NIZEL_UNAVAILABLE: throw ConversionError.unavailable
        case NIZEL_LIMIT: throw ConversionError.inputTooLarge
        case NIZEL_TOO_DEEP: throw ConversionError.tooDeeplyNested
        case NIZEL_HOST_REQUIRED: throw ConversionError.unsupported
        case NIZEL_ENTITY_RANGE: throw ConversionError.invalidEntity
        default: throw ConversionError.native(result.status)
        }
        let bytes = UnsafeBufferPointer(start: result.data, count: result.len)
        guard let text = String(bytes: bytes, encoding: .utf8) else {
            throw ConversionError.invalidOutput
        }
        return text
    }
}
