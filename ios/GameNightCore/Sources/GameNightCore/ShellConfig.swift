import Foundation

/// Everything the shell needs to know about the website. The website is the
/// source of truth: the app only ever loads these pages.
public struct ShellConfig: Equatable {
    /// Site root, always ending in "/". Live: https://spencereese.github.io/blockbuster-buzzer/
    public let siteBase: URL
    /// Google Cast receiver app ID from the Cast SDK Developer Console.
    /// "NOTSET" (the default) turns Cast off.
    public let castAppID: String

    public static let liveSiteBase = URL(string: "https://spencereese.github.io/blockbuster-buzzer/")!
    /// Keep in sync with NAMESPACE in cast-receiver.html and companions/cast-sender.js.
    public static let castNamespace = "urn:x-cast:io.github.spencereese.gamenight"

    public init(siteBase: URL = ShellConfig.liveSiteBase, castAppID: String = "NOTSET") {
        var base = siteBase.absoluteString
        if !base.hasSuffix("/") { base += "/" }
        self.siteBase = URL(string: base) ?? ShellConfig.liveSiteBase
        self.castAppID = castAppID.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    }

    /// Reads GNSiteBase and GNCastAppID from Info.plist values (set from the
    /// GN_SITE_BASE and GN_CAST_APP_ID build settings). Bad or empty values fall back.
    public init(info: [String: Any]) {
        let rawBase = (info["GNSiteBase"] as? String) ?? ""
        let base = URL(string: rawBase).flatMap { url -> URL? in
            guard let scheme = url.scheme, ["https", "http"].contains(scheme), url.host != nil else { return nil }
            return url
        }
        self.init(siteBase: base ?? ShellConfig.liveSiteBase, castAppID: (info["GNCastAppID"] as? String) ?? "NOTSET")
    }

    /// Cast receiver IDs are 8 hex characters (e.g. "CC1AD845").
    public var castEnabled: Bool {
        castAppID.count == 8 && castAppID.allSatisfy { $0.isHexDigit }
    }

    /// The phone's page: the normal home screen.
    public var homeURL: URL { siteBase.appendingPathComponent("index.html") }

    /// The TV page for a shell. via is "airplay" for the external display.
    public func tvURL(via: String) -> URL {
        var parts = URLComponents(url: siteBase.appendingPathComponent("tv.html"), resolvingAgainstBaseURL: false)!
        parts.queryItems = [URLQueryItem(name: "via", value: via)]
        return parts.url!
    }

    /// True when url is a page of this site (same scheme, host, port and under the base path).
    public func isSitePage(_ url: URL) -> Bool {
        guard url.scheme == siteBase.scheme, url.host == siteBase.host, url.port == siteBase.port else { return false }
        return url.path.hasPrefix(siteBase.path) || url.path + "/" == siteBase.path
    }
}
