import UIKit
import WebKit
import GameNightCore

enum Palette {
    /// The site's background (#17141f), so loads never flash white.
    static let background = UIColor(red: 0x17 / 255.0, green: 0x14 / 255.0, blue: 0x1f / 255.0, alpha: 1)
    static let accent = UIColor(red: 1.0, green: 0x8a / 255.0, blue: 0x5b / 255.0, alpha: 1)
}

/// WKUserContentController keeps its handlers alive; this breaks the cycle.
@MainActor
final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}

@MainActor
enum WebViewFactory {
    /// The "gn" handler is what gn-bridge.js looks for
    /// (window.webkit.messageHandlers.gn).
    static let handlerName = "gn"

    /// tv: the AirPlay screen. It gets its own throwaway storage, so it signs
    /// in as a separate anonymous Firebase user, exactly like a real TV.
    static func make(handler: WKScriptMessageHandler, tv: Bool) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = tv ? .nonPersistent() : .default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = tv ? [] : [.video]
        config.applicationNameForUserAgent = "GameNightApp/1.0"
        config.userContentController.add(WeakScriptHandler(handler), name: handlerName)
        let view = WKWebView(frame: .zero, configuration: config)
        view.isOpaque = false
        view.backgroundColor = Palette.background
        view.scrollView.backgroundColor = Palette.background
        #if DEBUG
        if #available(iOS 16.4, *) { view.isInspectable = true }
        #endif
        return view
    }

    /// Only this site's pages may talk to the shell.
    static func trusted(_ message: WKScriptMessage, config: ShellConfig) -> Bool {
        guard message.name == handlerName, message.frameInfo.isMainFrame else { return false }
        let origin = message.frameInfo.securityOrigin
        guard origin.protocol == config.siteBase.scheme, origin.host == config.siteBase.host else { return false }
        // WebKit reports 0 for a scheme's default port.
        if let port = config.siteBase.port { return origin.port == port }
        return origin.port == 0 || origin.port == 443 || origin.port == 80
    }
}
