import UIKit
import GameNightCore

/// The one place the phone page, the AirPlay TV page and Cast meet.
/// All decisions live in GameNightCore.TVCoordinator (unit-tested on any
/// platform); this class only carries them out.
@MainActor
final class Shell {
    static let shared = Shell()

    let config = ShellConfig(info: Bundle.main.infoDictionary ?? [:])
    lazy var policy = NavigationPolicy(config: config)
    let coordinator = TVCoordinator()

    weak var phone: PhoneViewController?
    weak var tv: TVScreenViewController?
    var cast: CastBridge?

    /// A message from a page's gn handler. fromTV is true for the AirPlay screen.
    func handle(_ message: BridgeMessage, fromTV: Bool) {
        switch message {
        case let .tvRoom(code, _, _, _):
            if fromTV { perform(coordinator.tvReported(code, from: .airplay)) }
        case let .hosting(code):
            if !fromTV { perform(coordinator.phoneHosting(code)) }
        case .castOpen:
            if !fromTV { perform(coordinator.openCastSheet()) }
        case .castStatePlease:
            if !fromTV { perform(coordinator.castState()) }
        case let .haptic(style):
            if !fromTV { Haptics.play(style) }
        case .unknown:
            break
        }
    }

    func perform(_ actions: [TVCoordinator.Action]) {
        for action in actions {
            switch action {
            case let .runInPhone(script): phone?.run(script)
            case let .runInAirPlayTV(script): tv?.run(script)
            case let .sendToCast(text): cast?.send(text)
            case let .keepAwake(on): UIApplication.shared.isIdleTimerDisabled = on
            case let .showKeepOpenBanner(on): phone?.setKeepOpenBanner(on)
            case let .showPutOnTV(on): phone?.setPutOnTV(on)
            case .openCastSheet: phone?.openCastSheet()
            }
        }
    }
}
