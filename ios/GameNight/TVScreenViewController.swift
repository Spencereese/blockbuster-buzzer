import UIKit
import WebKit
import GameNightCore

/// The AirPlay TV: tv.html?via=airplay, full screen, no touch. It opens its
/// own room and reports the code through gn-bridge.js; the Shell hands that
/// code to the phone page, which pairs the TV into the host's room.
final class TVScreenViewController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler {
    private let shell = Shell.shared
    private lazy var webView = WebViewFactory.make(handler: self, tv: true)

    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Palette.background
        webView.isUserInteractionEnabled = false
        webView.scrollView.isScrollEnabled = false
        webView.navigationDelegate = self
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        load()
    }

    private func load() {
        webView.load(URLRequest(url: shell.config.tvURL(via: "airplay")))
    }

    func run(_ script: String) {
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard WebViewFactory.trusted(message, config: shell.config), let msg = BridgeMessage(body: message.body) else { return }
        shell.handle(msg, fromTV: true)
    }

    /// Only this site loads on the TV; anything else is dropped.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        let isMain = action.targetFrame?.isMainFrame ?? true
        return !isMain || shell.config.isSitePage(url) ? .allow : .cancel
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { retrySoon() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { retrySoon() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

    private func retrySoon() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in self?.load() }
    }
}
