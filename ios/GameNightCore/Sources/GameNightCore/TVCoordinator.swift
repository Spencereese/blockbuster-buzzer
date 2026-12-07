import Foundation

/// Decides what the shell does when the phone page and a TV screen talk.
///
/// The TV page (AirPlay screen or Cast receiver) always opens a room of its
/// own and reports its code. When the phone is hosting a different room, the
/// shell hands the TV's code to the phone page, which pairs it exactly like a
/// typed TV code (quickhost.js pairTv): the TV then follows into the host's
/// room and reports the host's code, which ends the loop.
public final class TVCoordinator {
    public enum Source: String { case airplay, cast }

    public enum Action: Equatable {
        /// Run this script in the phone's web view.
        case runInPhone(String)
        /// Run this script in the AirPlay TV web view.
        case runInAirPlayTV(String)
        /// Send this text over the Cast channel.
        case sendToCast(String)
        /// Keep the phone awake (AirPlay stops if the phone locks).
        case keepAwake(Bool)
        /// "Keep Game Night open, the TV needs it" banner.
        case showKeepOpenBanner(Bool)
        /// The "Put it on the TV" pill.
        case showPutOnTV(Bool)
        /// Open the Cast / AirPlay sheet (the home Cast button asked).
        case openCastSheet
    }

    public private(set) var hosting: RoomCode?
    public private(set) var airplayConnected = false
    public private(set) var castConnected = false
    private var tvCode: [Source: RoomCode] = [:]
    private var handedOff: Set<String> = []
    private var lastPill: Bool?
    private var lastAwake: Bool?

    public init() {}

    public func phoneHosting(_ code: RoomCode) -> [Action] {
        hosting = code
        var out = pending()
        out += ui()
        return out
    }

    /// The phone page navigated (left the room, or to another page).
    public func phoneNavigated() -> [Action] {
        hosting = nil
        return ui()
    }

    public func tvReported(_ code: RoomCode, from source: Source) -> [Action] {
        tvCode[source] = code
        return pending() + ui() + castState()
    }

    public func airplay(connected: Bool) -> [Action] {
        airplayConnected = connected
        if !connected { tvCode[.airplay] = nil; forget(.airplay) }
        var out: [Action] = []
        if lastAwake != connected { lastAwake = connected; out.append(.keepAwake(connected)) }
        out.append(.showKeepOpenBanner(connected))
        return out + ui() + castState()
    }

    /// A Cast session started (ask the receiver for its code) or ended.
    public func cast(connected: Bool) -> [Action] {
        castConnected = connected
        var out: [Action] = []
        if connected { out.append(.sendToCast(Self.helloJSON)) } else { tvCode[.cast] = nil; forget(.cast) }
        return out + ui() + castState()
    }

    /// Re-ask the receiver until it answers (it may still be loading).
    public func castTick() -> [Action] {
        castConnected && tvCode[.cast] == nil ? [.sendToCast(Self.helloJSON)] : []
    }

    /// Cast mode: tell the phone page whether a TV (AirPlay or Cast) is on and
    /// the TV picker's own lobby code, so the home can join it by itself.
    /// Always sent (also on request), so a freshly loaded page catches up.
    public func castState() -> [Action] {
        let on = airplayConnected || castConnected
        var via = ""
        var code = ""
        if airplayConnected, let tv = tvCode[.airplay] { via = "airplay"; code = tv.value }
        else if castConnected, let tv = tvCode[.cast] { via = "cast"; code = tv.value }
        else if airplayConnected { via = "airplay" } else if castConnected { via = "cast" }
        return [.runInPhone(BridgeScript.receive(type: "cast-state", fields: ["on": on ? "1" : "0", "via": via, "code": code]))]
    }

    public func openCastSheet() -> [Action] { [.openCastSheet] }

    public static let helloJSON = "{\"type\":\"hello\"}"

    private func pending() -> [Action] {
        guard let host = hosting else { return [] }
        var out: [Action] = []
        for source in [Source.airplay, .cast] {
            guard let tv = tvCode[source], tv != host else { continue }
            if source == .airplay && !airplayConnected { continue }
            if source == .cast && !castConnected { continue }
            let key = source.rawValue + ":" + tv.value + ">" + host.value
            if handedOff.contains(key) { continue }
            handedOff.insert(key)
            out.append(.runInPhone(BridgeScript.receive(type: "tv-room", fields: ["code": tv.value, "via": source.rawValue])))
        }
        return out
    }

    private func forget(_ source: Source) {
        handedOff = handedOff.filter { !$0.hasPrefix(source.rawValue + ":") }
    }

    private func ui() -> [Action] {
        let pill = hosting != nil && !airplayConnected && !castConnected
        guard pill != lastPill else { return [] }
        lastPill = pill
        return [.showPutOnTV(pill)]
    }
}
