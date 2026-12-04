import UIKit
import AVKit
#if canImport(GoogleCast)
import GoogleCast
#endif

/// "Put it on the TV" (also opened by the home Cast button in cast mode): AirPlay route picker and steps (there's no API to start AirPlay from an
/// app, so the user starts Screen Mirroring), the Cast button when the
/// receiver is registered, and the browser fallback.
final class PutOnTVViewController: UIViewController {
    private let castEnabled: Bool

    init(castEnabled: Bool) {
        self.castEnabled = castEnabled
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Palette.background

        let title = label("Put it on the TV", style: .title2, color: .white)
        var rows: [UIView] = [title]
        let airplayRow = UIStackView()
        airplayRow.axis = .horizontal
        airplayRow.spacing = 12
        airplayRow.alignment = .center
        let route = AVRoutePickerView(frame: CGRect(x: 0, y: 0, width: 32, height: 32))
        route.tintColor = Palette.accent
        route.activeTintColor = Palette.accent
        route.prioritizesVideoDevices = true
        route.widthAnchor.constraint(equalToConstant: 32).isActive = true
        route.heightAnchor.constraint(equalToConstant: 32).isActive = true
        airplayRow.addArrangedSubview(route)
        airplayRow.addArrangedSubview(section("Apple TV or AirPlay TV",
                            "Tap the AirPlay icon and pick your TV, or use Control Center > Screen Mirroring. The TV shows the game, not your phone. Keep this app open while you play."))
        rows.append(airplayRow)
        #if canImport(GoogleCast)
        if castEnabled {
            let castRow = UIStackView()
            castRow.axis = .horizontal
            castRow.spacing = 12
            castRow.alignment = .center
            let button = GCKUICastButton(frame: CGRect(x: 0, y: 0, width: 32, height: 32))
            button.tintColor = Palette.accent
            button.widthAnchor.constraint(equalToConstant: 32).isActive = true
            button.heightAnchor.constraint(equalToConstant: 32).isActive = true
            castRow.addArrangedSubview(button)
            castRow.addArrangedSubview(section("Chromecast or Google TV", "Tap the Cast icon and pick your TV."))
            rows.append(castRow)
        }
        #endif
        rows.append(section("Any TV with a browser",
                            "Open the Game Night TV page on the TV, then type the code it shows under Show on TV."))

        var done = UIButton.Configuration.filled()
        done.title = "Done"
        done.cornerStyle = .capsule
        done.baseBackgroundColor = Palette.accent
        done.baseForegroundColor = Palette.background
        rows.append(UIButton(configuration: done, primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) }))

        let stack = UIStackView(arrangedSubviews: rows)
        stack.axis = .vertical
        stack.spacing = 18
        stack.alignment = .leading
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 28),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24)
        ])
    }

    private func section(_ heading: String, _ body: String) -> UIView {
        let stack = UIStackView(arrangedSubviews: [label(heading, style: .headline, color: Palette.accent),
                                                   label(body, style: .body, color: UIColor(white: 0.85, alpha: 1))])
        stack.axis = .vertical
        stack.spacing = 4
        return stack
    }

    private func label(_ text: String, style: UIFont.TextStyle, color: UIColor) -> UILabel {
        let label = UILabel()
        label.text = text
        label.font = .preferredFont(forTextStyle: style)
        label.adjustsFontForContentSizeCategory = true
        label.textColor = color
        label.numberOfLines = 0
        return label
    }
}
