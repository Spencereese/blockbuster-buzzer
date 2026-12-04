import UIKit
import WebKit
import GameNightCore

/// The phone: the live Game Night site, plus two small native extras that
/// only show when they matter: "Put it on the TV" while hosting with no TV,
/// and "Keep Game Night open" while the AirPlay TV is running.
final class PhoneViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private let shell = Shell.shared
    private lazy var webView = WebViewFactory.make(handler: self, tv: false)
    private let offline = OfflineView()
    private let putOnTV = UIButton(type: .system)
    private let keepOpen = UILabel()
    /// UISceneAccessoryRegistration on iOS 27+ (typed Any so iOS 16 builds).
    private var displayRegistration: Any?

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Palette.background
        shell.phone = self

        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        pin(webView)

        let refresh = UIRefreshControl()
        refresh.tintColor = Palette.accent
        refresh.addTarget(self, action: #selector(pullToRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        offline.isHidden = true
        offline.onRetry = { [weak self] in self?.reload() }
        pin(offline)

        buildPutOnTV()
        buildKeepOpen()
        registerExternalDisplay()

        webView.load(URLRequest(url: shell.config.homeURL))
    }

    // MARK: AirPlay external display (iOS 27 scene accessory)

    private func registerExternalDisplay() {
        // Xcode 27 (Swift 6.3+) has the iOS 27 SDK with UISceneAccessory.
        // Older Xcode builds skip this, and iOS 26 and earlier use the
        // AppDelegate role check instead.
        #if compiler(>=6.3)
        if #available(iOS 27.0, *) {
            let config = UISceneConfiguration(name: "External Display", sessionRole: .windowExternalDisplayNonInteractive)
            config.delegateClass = ExternalDisplaySceneDelegate.self
            displayRegistration = registerSceneAccessory(.externalNonInteractive(sceneConfiguration: config))
        }
        #endif
    }

    // MARK: Bridge

    func run(_ script: String) {
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard WebViewFactory.trusted(message, config: shell.config), let msg = BridgeMessage(body: message.body) else { return }
        shell.handle(msg, fromTV: false)
    }

    // MARK: Native extras

    private func buildPutOnTV() {
        var config = UIButton.Configuration.filled()
        config.title = "Put it on the TV"
        config.image = UIImage(systemName: "tv")
        config.imagePadding = 8
        config.cornerStyle = .capsule
        config.baseBackgroundColor = Palette.accent
        config.baseForegroundColor = Palette.background
        config.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 18, bottom: 10, trailing: 18)
        putOnTV.configuration = config
        putOnTV.isHidden = true
        putOnTV.addTarget(self, action: #selector(openPutOnTV), for: .touchUpInside)
        putOnTV.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(putOnTV)
        NSLayoutConstraint.activate([
            putOnTV.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            putOnTV.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -12)
        ])
    }

    private func buildKeepOpen() {
        keepOpen.text = "Keep Game Night open. The TV is showing it."
        keepOpen.font = .preferredFont(forTextStyle: .footnote)
        keepOpen.adjustsFontForContentSizeCategory = true
        keepOpen.textColor = Palette.background
        keepOpen.backgroundColor = Palette.accent
        keepOpen.textAlignment = .center
        keepOpen.numberOfLines = 0
        keepOpen.isHidden = true
        keepOpen.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(keepOpen)
        NSLayoutConstraint.activate([
            keepOpen.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            keepOpen.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            keepOpen.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            keepOpen.heightAnchor.constraint(greaterThanOrEqualToConstant: 28)
        ])
    }

    func setPutOnTV(_ on: Bool) { putOnTV.isHidden = !on }
    func setKeepOpenBanner(_ on: Bool) { keepOpen.isHidden = !on }

    func openCastSheet() { openPutOnTV() }

    @objc private func openPutOnTV() {
        let sheet = PutOnTVViewController(castEnabled: shell.cast != nil)
        if let presentation = sheet.sheetPresentationController {
            presentation.detents = [.medium(), .large()]
            presentation.prefersGrabberVisible = true
        }
        present(sheet, animated: true)
    }

    // MARK: Navigation

    // The async forms of the WebKit delegate methods are used on purpose:
    // their signatures are the same in every SDK since iOS 15, while the
    // completion-handler forms gained @MainActor @Sendable annotations.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        switch shell.policy.decide(url, isMainFrame: action.targetFrame?.isMainFrame ?? true) {
        case .allow: return .allow
        case .openExternally: await UIApplication.shared.open(url); return .cancel
        case .cancel: return .cancel
        }
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        offline.isHidden = true
        shell.perform(shell.coordinator.phoneNavigated())
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.scrollView.refreshControl?.endRefreshing()
        // A new page missed earlier reports: tell it whether a TV is on (cast mode).
        shell.perform(shell.coordinator.castState())
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { reload() }

    private func failed(_ error: Error) {
        webView.scrollView.refreshControl?.endRefreshing()
        let ns = error as NSError
        if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { return }
        if ns.domain == "WebKitErrorDomain" && ns.code == 102 { return } // frame load interrupted (handed to iOS)
        offline.isHidden = false
    }

    private func reload() {
        offline.isHidden = true
        if webView.url == nil { webView.load(URLRequest(url: shell.config.homeURL)) } else { webView.reload() }
    }

    @objc private func pullToRefresh(_ sender: UIRefreshControl) { reload() }

    // MARK: Windows the page opens, and JS dialogs

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            switch shell.policy.decide(url) {
            case .allow: webView.load(action.request)
            case .openExternally: UIApplication.shared.open(url)
            case .cancel: break
            }
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo) async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in done.resume() })
            present(alert, animated: true)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await withCheckedContinuation { (done: CheckedContinuation<Bool, Never>) in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done.resume(returning: false) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in done.resume(returning: true) })
            present(alert, animated: true)
        }
    }

    private func pin(_ child: UIView) {
        child.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(child)
        NSLayoutConstraint.activate([
            child.topAnchor.constraint(equalTo: view.topAnchor),
            child.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            child.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            child.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
    }
}

/// Shown when the site can't load (no internet, site down).
final class OfflineView: UIView {
    var onRetry: (() -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = Palette.background
        let title = UILabel()
        title.text = "Can't reach Game Night"
        title.font = .preferredFont(forTextStyle: .title2)
        title.textColor = .white
        let body = UILabel()
        body.text = "Check your Wi-Fi or data, then try again."
        body.font = .preferredFont(forTextStyle: .body)
        body.textColor = UIColor(white: 0.8, alpha: 1)
        body.numberOfLines = 0
        body.textAlignment = .center
        var config = UIButton.Configuration.filled()
        config.title = "Try again"
        config.cornerStyle = .capsule
        config.baseBackgroundColor = Palette.accent
        config.baseForegroundColor = Palette.background
        let retry = UIButton(configuration: config, primaryAction: UIAction { [weak self] _ in self?.onRetry?() })
        let stack = UIStackView(arrangedSubviews: [title, body, retry])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -32)
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
}
