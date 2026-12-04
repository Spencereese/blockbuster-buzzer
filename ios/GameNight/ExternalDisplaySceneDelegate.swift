import UIKit

/// The AirPlay (or cable) TV. Instead of mirroring the phone, iOS gives this
/// scene the whole TV, and it shows tv.html?via=airplay. The phone keeps the
/// controller. Both pages stay in sync through Firebase, as on the web.
final class ExternalDisplaySceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        let tv = TVScreenViewController()
        window.rootViewController = tv
        self.window = window
        window.makeKeyAndVisible()
        Shell.shared.tv = tv
        Shell.shared.perform(Shell.shared.coordinator.airplay(connected: true))
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        Shell.shared.tv = nil
        window = nil
        Shell.shared.perform(Shell.shared.coordinator.airplay(connected: false))
    }
}
