import Foundation

/// Messages between the web pages and the shell. Contract: the header of
/// gn-bridge.js in the website repo. iOS receives the posted object as a
/// dictionary through the "gn" WKScriptMessageHandler; the shell answers by
/// running window.GNBridge.receive({...}) in the page.
public enum BridgeMessage: Equatable {
    /// From tv.html: the room this TV shows.
    case tvRoom(code: RoomCode, game: String, stage: String, via: String)
    /// From a phone page: it's hosting this room and has no TV yet.
    case hosting(code: RoomCode)
    /// From a phone page: the home Cast button was tapped (show the Cast / AirPlay sheet).
    case castOpen
    /// From a phone page: it loaded and wants the current TV state ("cast-state").
    case castStatePlease
    /// From any page (future web use): a native haptic tap.
    case haptic(style: HapticStyle)
    /// Anything else, ignored but logged in debug builds.
    case unknown(type: String)

    public enum HapticStyle: String { case light, medium, heavy, success, warning, error }

    /// Parse a WKScriptMessage body (a dictionary) or a JSON string.
    public init?(body: Any) {
        var dict = body as? [String: Any]
        if dict == nil, let text = body as? String, let data = text.data(using: .utf8) {
            dict = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        }
        guard let msg = dict, let type = msg["type"] as? String, !type.isEmpty, type.count <= 40 else { return nil }
        switch type {
        case "tv-room":
            guard let code = RoomCode(msg["code"]) else { return nil }
            self = .tvRoom(code: code, game: BridgeMessage.short(msg["game"]), stage: BridgeMessage.short(msg["stage"]), via: BridgeMessage.short(msg["via"]))
        case "hosting":
            guard let code = RoomCode(msg["code"]) else { return nil }
            self = .hosting(code: code)
        case "cast-open":
            self = .castOpen
        case "cast-state-please":
            self = .castStatePlease
        case "haptic":
            self = .haptic(style: HapticStyle(rawValue: BridgeMessage.short(msg["style"])) ?? .light)
        default:
            self = .unknown(type: type)
        }
    }

    private static func short(_ value: Any?) -> String {
        guard let text = value as? String else { return "" }
        return String(text.prefix(40))
    }
}

/// Builds the JavaScript the shell runs to deliver a message to a page.
public enum BridgeScript {
    /// window.GNBridge.receive({"type":...}) guarded so a page without the
    /// bridge (or an older site) just ignores it.
    public static func receive(type: String, fields: [String: String] = [:]) -> String {
        var payload = fields
        payload["type"] = type
        let data = (try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys])) ?? Data("{}".utf8)
        let json = String(data: data, encoding: .utf8) ?? "{}"
        return "window.GNBridge && window.GNBridge.receive(\(json));"
    }
}
