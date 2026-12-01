import Foundation

/// A 4-letter room code, the same shape the web uses (/^[A-Z]{4}$/).
public struct RoomCode: Hashable, CustomStringConvertible {
    public let value: String
    public init?(_ raw: Any?) {
        guard let text = raw as? String, text.count == 4,
              text.unicodeScalars.allSatisfy({ $0.value >= 65 && $0.value <= 90 }) else { return nil }
        value = text
    }
    public var description: String { value }
}
