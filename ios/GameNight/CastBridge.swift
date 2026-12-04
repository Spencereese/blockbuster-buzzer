import UIKit
import GameNightCore
#if canImport(GoogleCast)
import GoogleCast
#endif

/// Google Cast from the iPhone (Safari can't use the Cast Web Sender SDK).
/// Launches the Custom Web Receiver (cast-receiver.html), which shows the TV
/// page. The receiver sends back { type: "tv-room", code } over our namespace;
/// the Shell hands that code to the phone page, same as AirPlay.
///
/// Off until GN_CAST_APP_ID (build setting) holds the real 8-character app ID
/// from the Cast SDK Developer Console.
#if canImport(GoogleCast)
@MainActor
final class CastBridge: NSObject, GCKSessionManagerListener, GCKGenericChannelDelegate {
    private var channel: GCKGenericChannel?
    private var ticker: Task<Void, Never>?

    static func setUpIfEnabled() {
        let shell = Shell.shared
        guard shell.config.castEnabled else { return }
        let criteria = GCKDiscoveryCriteria(applicationID: shell.config.castAppID)
        let options = GCKCastOptions(discoveryCriteria: criteria)
        options.physicalVolumeButtonsWillControlDeviceVolume = true
        // Start discovery at launch. With the "after first Cast button tap"
        // setting on, the SDK waits for a tap on its own GCKUICastButton and
        // shows its own local-network explainer first; our Cast button never
        // taps that hidden button, so the Chromecast list could stay empty.
        options.startDiscoveryAfterFirstTapOnCastButton = false
        options.disableDiscoveryAutostart = false
        GCKCastContext.setSharedInstanceWith(options)
        let bridge = CastBridge()
        GCKCastContext.sharedInstance().sessionManager.add(bridge)
        shell.cast = bridge
    }

    func send(_ text: String) {
        channel?.sendTextMessage(text, error: nil)
    }

    private func attach(_ session: GCKSession) {
        guard let cast = session as? GCKCastSession else { return }
        let next = GCKGenericChannel(namespace: ShellConfig.castNamespace)
        next.delegate = self
        cast.add(next)
        channel = next
        let shell = Shell.shared
        shell.perform(shell.coordinator.cast(connected: true))
        ticker?.cancel()
        // Ask again every 3 s until the receiver answers (it may still be loading).
        ticker = Task { @MainActor in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_000_000_000)
                if Task.isCancelled { break }
                shell.perform(shell.coordinator.castTick())
            }
        }
    }

    private func detach() {
        ticker?.cancel()
        ticker = nil
        channel = nil
        Shell.shared.perform(Shell.shared.coordinator.cast(connected: false))
    }

    func sessionManager(_ sessionManager: GCKSessionManager, didStart session: GCKSession) { attach(session) }
    func sessionManager(_ sessionManager: GCKSessionManager, didResumeSession session: GCKSession) { attach(session) }
    func sessionManager(_ sessionManager: GCKSessionManager, didEnd session: GCKSession, withError error: Error?) { detach() }

    func cast(_ channel: GCKGenericChannel, didReceiveTextMessage message: String, withNamespace protocolNamespace: String) {
        guard protocolNamespace == ShellConfig.castNamespace,
              let msg = BridgeMessage(body: message), case let .tvRoom(code, _, _, _) = msg else { return }
        let shell = Shell.shared
        shell.perform(shell.coordinator.tvReported(code, from: .cast))
    }
}
#else
/// Built without the Cast SDK: Cast stays off.
@MainActor
final class CastBridge {
    static func setUpIfEnabled() {}
    func send(_ text: String) {}
}
#endif
