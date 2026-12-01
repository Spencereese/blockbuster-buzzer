import Foundation

/// Where a link the web view wants to open should go.
public enum NavigationDecision: Equatable {
    /// Load it in the app's web view.
    case allow
    /// Hand it to iOS (Safari, Mail, Messages, the App Store...).
    case openExternally
    /// Drop it.
    case cancel
}

public struct NavigationPolicy {
    public let config: ShellConfig
    /// Sign-in pages that must load inside the web view so the redirect comes
    /// back to the site (Firebase auth handler and Sign in with Apple).
    /// Google blocks its sign-in inside embedded web views, so
    /// accounts.google.com goes out to Safari for now (see ios/README.md).
    public static let inAppAuthHosts: Set<String> = [
        "game-night-hub-sr.firebaseapp.com",
        "appleid.apple.com"
    ]

    public init(config: ShellConfig) { self.config = config }

    /// isMainFrame: false for iframes (Firebase auth uses a hidden iframe).
    public func decide(_ url: URL, isMainFrame: Bool = true) -> NavigationDecision {
        guard let scheme = url.scheme?.lowercased() else { return .cancel }
        if scheme == "about" || scheme == "blob" || scheme == "data" { return .allow }
        if ["mailto", "tel", "sms", "facetime", "itms-apps", "maps"].contains(scheme) { return .openExternally }
        guard scheme == "https" || scheme == "http" else { return .cancel }
        if config.isSitePage(url) { return .allow }
        if let host = url.host?.lowercased(), NavigationPolicy.inAppAuthHosts.contains(host) { return .allow }
        // Subframes (auth iframes, embeds) load quietly; top-level links leave the app.
        return isMainFrame ? .openExternally : .allow
    }
}
