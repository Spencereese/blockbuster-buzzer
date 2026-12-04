import UIKit
import AVKit
#if canImport(GoogleCast)
import GoogleCast
#endif

/// Opens a real TV picker instead of a help sheet.
///
/// AirPlay has no public "start" call, so a hidden AVRoutePickerView sits in
/// the phone view and its own button is pressed in code: iOS then shows the
/// system AirPlay route list. Chromecast uses the Cast SDK's device dialog
/// (GCKCastContext.presentCastDialog). With both available, a small chooser
/// asks which kind of TV; with only AirPlay, the route list opens directly.
/// The old "Put it on the TV" help sheet stays reachable as "Can't find your TV?".
@MainActor
final class CastPicker {
    private weak var host: UIViewController?
    private let routePicker = AVRoutePickerView(frame: CGRect(x: 0, y: 0, width: 44, height: 44))
    private let castEnabled: Bool

    init(host: UIViewController, castEnabled: Bool) {
        self.host = host
        self.castEnabled = castEnabled
        routePicker.prioritizesVideoDevices = true
        routePicker.alpha = 0.02
        routePicker.isUserInteractionEnabled = false
        routePicker.translatesAutoresizingMaskIntoConstraints = false
        host.view.addSubview(routePicker)
        NSLayoutConstraint.activate([
            routePicker.widthAnchor.constraint(equalToConstant: 44),
            routePicker.heightAnchor.constraint(equalToConstant: 44),
            routePicker.centerXAnchor.constraint(equalTo: host.view.centerXAnchor),
            routePicker.topAnchor.constraint(equalTo: host.view.safeAreaLayoutGuide.topAnchor)
        ])
    }

    /// Entry point for the home Cast button and the in-game "Put it on the TV" pill.
    func present(from source: UIView?) {
        guard let host else { return }
        guard castEnabled else { openAirPlay(); return }
        let chooser = UIAlertController(title: "Put Game Night on your TV", message: nil, preferredStyle: .actionSheet)
        chooser.addAction(UIAlertAction(title: "Apple TV / AirPlay", style: .default) { [weak self] _ in self?.openAirPlay() })
        chooser.addAction(UIAlertAction(title: "Chromecast / Google TV", style: .default) { [weak self] _ in self?.openChromecast() })
        chooser.addAction(UIAlertAction(title: "Can't find your TV?", style: .default) { [weak self] _ in self?.openHelp() })
        chooser.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        if let pop = chooser.popoverPresentationController {
            let anchor = source ?? host.view!
            pop.sourceView = anchor
            pop.sourceRect = anchor.bounds
        }
        host.present(chooser, animated: true)
    }

    func openAirPlay() {
        // The picker must be in a window for its button to present the route list.
        routePicker.layoutIfNeeded()
        if let button = Self.findButton(in: routePicker) {
            button.sendActions(for: .touchUpInside)
        } else {
            openHelp()
        }
    }

    func openChromecast() {
        #if canImport(GoogleCast)
        guard castEnabled else { openAirPlay(); return }
        let context = GCKCastContext.sharedInstance()
        // Discovery may not have started (older setting); make sure it is running.
        if context.discoveryManager.discoveryState != .running {
            context.discoveryManager.startDiscovery()
        }
        context.presentCastDialog()
        #else
        openAirPlay()
        #endif
    }

    func openHelp() {
        guard let host else { return }
        let sheet = PutOnTVViewController(castEnabled: castEnabled)
        if let presentation = sheet.sheetPresentationController {
            presentation.detents = [.medium(), .large()]
            presentation.prefersGrabberVisible = true
        }
        host.present(sheet, animated: true)
    }

    private static func findButton(in view: UIView) -> UIButton? {
        if let button = view as? UIButton { return button }
        for sub in view.subviews {
            if let button = findButton(in: sub) { return button }
        }
        return nil
    }
}
