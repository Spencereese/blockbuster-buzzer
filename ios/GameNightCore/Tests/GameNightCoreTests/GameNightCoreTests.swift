import XCTest
@testable import GameNightCore

final class ConfigTests: XCTestCase {
    func testLiveDefaults() {
        let c = ShellConfig()
        XCTAssertEqual(c.homeURL.absoluteString, "https://spencereese.github.io/blockbuster-buzzer/index.html")
        XCTAssertEqual(c.tvURL(via: "airplay").absoluteString, "https://spencereese.github.io/blockbuster-buzzer/tv.html?via=airplay")
        XCTAssertFalse(c.castEnabled)
    }
    func testInfoPlistValues() {
        let c = ShellConfig(info: ["GNSiteBase": "http://192.168.1.5:8097", "GNCastAppID": "ab12cd34"])
        XCTAssertEqual(c.siteBase.absoluteString, "http://192.168.1.5:8097/")
        XCTAssertTrue(c.castEnabled)
        XCTAssertEqual(c.castAppID, "AB12CD34")
        XCTAssertEqual(ShellConfig(info: ["GNSiteBase": "javascript:alert(1)", "GNCastAppID": "NOTSET"]).siteBase, ShellConfig.liveSiteBase)
        XCTAssertFalse(ShellConfig(info: ["GNCastAppID": "$(GN_CAST_APP_ID)"]).castEnabled)
        XCTAssertTrue(ShellConfig(info: ["GNCastAppID": "1FD547EE"]).castEnabled) // the registered receiver (project.yml)
        XCTAssertFalse(ShellConfig(castAppID: "GN_CAST_APP_ID_TBD").castEnabled)
    }
    func testSitePage() {
        let c = ShellConfig()
        XCTAssertTrue(c.isSitePage(URL(string: "https://spencereese.github.io/blockbuster-buzzer/companions/trivia/?room=ABCD")!))
        XCTAssertTrue(c.isSitePage(URL(string: "https://spencereese.github.io/blockbuster-buzzer")!))
        XCTAssertFalse(c.isSitePage(URL(string: "https://spencereese.github.io/other-repo/")!))
        XCTAssertFalse(c.isSitePage(URL(string: "https://evil.example/blockbuster-buzzer/")!))
        XCTAssertFalse(c.isSitePage(URL(string: "http://spencereese.github.io/blockbuster-buzzer/")!))
    }
}

final class BridgeTests: XCTestCase {
    func testTvRoomFromDictionary() {
        let m = BridgeMessage(body: ["type": "tv-room", "code": "QXZT", "game": "trivia", "stage": "lobby", "via": "airplay", "url": "x"])
        XCTAssertEqual(m, .tvRoom(code: RoomCode("QXZT")!, game: "trivia", stage: "lobby", via: "airplay"))
    }
    func testJSONStringAndHosting() {
        XCTAssertEqual(BridgeMessage(body: "{\"type\":\"hosting\",\"code\":\"ABCD\"}"), .hosting(code: RoomCode("ABCD")!))
    }
    func testRejectsBadCodes() {
        XCTAssertNil(BridgeMessage(body: ["type": "tv-room", "code": "abcd"]))
        XCTAssertNil(BridgeMessage(body: ["type": "tv-room", "code": "ABCDE"]))
        XCTAssertNil(BridgeMessage(body: ["type": "hosting", "code": 1234]))
        XCTAssertNil(BridgeMessage(body: ["code": "ABCD"]))
        XCTAssertNil(BridgeMessage(body: "not json"))
        XCTAssertNil(RoomCode("ÄBCD"))
    }
    func testUnknownAndHaptic() {
        XCTAssertEqual(BridgeMessage(body: ["type": "future-thing"]), .unknown(type: "future-thing"))
        XCTAssertEqual(BridgeMessage(body: ["type": "haptic", "style": "heavy"]), .haptic(style: .heavy))
        XCTAssertEqual(BridgeMessage(body: ["type": "haptic", "style": "boom"]), .haptic(style: .light))
    }
    func testScriptIsSafeJSON() {
        let js = BridgeScript.receive(type: "tv-room", fields: ["code": "AB\"</script>"])
        XCTAssertTrue(js.hasPrefix("window.GNBridge && window.GNBridge.receive({"))
        XCTAssertTrue(js.contains("\\\"<\\/script>") || js.contains("\\\"</script>"))
        let inner = String(js.dropFirst("window.GNBridge && window.GNBridge.receive(".count).dropLast(2))
        let obj = try! JSONSerialization.jsonObject(with: Data(inner.utf8)) as! [String: String]
        XCTAssertEqual(obj["code"], "AB\"</script>")
        XCTAssertEqual(obj["type"], "tv-room")
    }
}

final class NavigationTests: XCTestCase {
    let p = NavigationPolicy(config: ShellConfig())
    func testDecisions() {
        XCTAssertEqual(p.decide(URL(string: "https://spencereese.github.io/blockbuster-buzzer/tv.html")!), .allow)
        XCTAssertEqual(p.decide(URL(string: "https://game-night-hub-sr.firebaseapp.com/__/auth/handler?x=1")!), .allow)
        XCTAssertEqual(p.decide(URL(string: "https://appleid.apple.com/auth/authorize")!), .allow)
        XCTAssertEqual(p.decide(URL(string: "https://boardgamegeek.com/rules.pdf")!), .openExternally)
        XCTAssertEqual(p.decide(URL(string: "https://www.youtube.com/embed/x")!, isMainFrame: false), .allow)
        XCTAssertEqual(p.decide(URL(string: "mailto:a@b.c")!), .openExternally)
        XCTAssertEqual(p.decide(URL(string: "javascript:alert(1)")!), .cancel)
        XCTAssertEqual(p.decide(URL(string: "file:///etc/passwd")!), .cancel)
        XCTAssertEqual(p.decide(URL(string: "about:blank")!), .allow)
    }
}

final class CoordinatorTests: XCTestCase {
    /// Scripts run in the phone page, without the cast-mode "cast-state" reports.
    func phoneScripts(_ a: [TVCoordinator.Action]) -> [String] {
        a.compactMap { if case .runInPhone(let s) = $0, !s.contains("\"cast-state\"") { return s } else { return nil } }
    }
    func testAirPlayHandsTvCodeToHostingPhone() {
        let c = TVCoordinator()
        XCTAssertEqual(c.phoneHosting(RoomCode("HOST")!), [.showPutOnTV(true)])
        let a1 = c.airplay(connected: true)
        XCTAssertTrue(a1.contains(.keepAwake(true)) && a1.contains(.showKeepOpenBanner(true)) && a1.contains(.showPutOnTV(false)))
        let a2 = c.tvReported(RoomCode("TVAA")!, from: .airplay)
        XCTAssertEqual(phoneScripts(a2).count, 1)
        XCTAssertTrue(phoneScripts(a2)[0].contains("\"code\":\"TVAA\""))
        // Same code again: no second handoff. TV follows into HOST: nothing.
        XCTAssertTrue(phoneScripts(c.tvReported(RoomCode("TVAA")!, from: .airplay)).isEmpty)
        XCTAssertTrue(phoneScripts(c.tvReported(RoomCode("HOST")!, from: .airplay)).isEmpty)
    }
    func testTvBeforeHostingIsHeldUntilHosting() {
        let c = TVCoordinator()
        _ = c.airplay(connected: true)
        XCTAssertTrue(phoneScripts(c.tvReported(RoomCode("TVBB")!, from: .airplay)).isEmpty)
        XCTAssertEqual(phoneScripts(c.phoneHosting(RoomCode("HOST")!)).count, 1)
    }
    func testDisconnectClearsAndAllowsRepair() {
        let c = TVCoordinator()
        _ = c.phoneHosting(RoomCode("HOST")!)
        _ = c.airplay(connected: true)
        XCTAssertEqual(phoneScripts(c.tvReported(RoomCode("TVCC")!, from: .airplay)).count, 1)
        let off = c.airplay(connected: false)
        XCTAssertTrue(off.contains(.keepAwake(false)) && off.contains(.showPutOnTV(true)))
        _ = c.airplay(connected: true)
        XCTAssertEqual(phoneScripts(c.tvReported(RoomCode("TVCC")!, from: .airplay)).count, 1)
    }
    func testNoHandoffWhileAirPlayDisconnected() {
        let c = TVCoordinator()
        _ = c.phoneHosting(RoomCode("HOST")!)
        XCTAssertTrue(phoneScripts(c.tvReported(RoomCode("TVDD")!, from: .airplay)).isEmpty)
    }
    func testCastAsksHelloAndHandsOff() {
        let c = TVCoordinator()
        _ = c.phoneHosting(RoomCode("HOST")!)
        XCTAssertTrue(c.cast(connected: true).contains(.sendToCast(TVCoordinator.helloJSON)))
        XCTAssertEqual(c.castTick(), [.sendToCast(TVCoordinator.helloJSON)])
        let a = c.tvReported(RoomCode("CAST")!, from: .cast)
        XCTAssertTrue(phoneScripts(a).first?.contains("\"via\":\"cast\"") ?? false)
        XCTAssertEqual(c.castTick(), [])
        XCTAssertTrue(c.cast(connected: false).contains(.showPutOnTV(true)))
    }
    func testLeavingRoomHidesPill() {
        let c = TVCoordinator()
        _ = c.phoneHosting(RoomCode("HOST")!)
        XCTAssertEqual(c.phoneNavigated(), [.showPutOnTV(false)])
    }
    func allPhoneScripts(_ a: [TVCoordinator.Action]) -> [String] {
        a.compactMap { if case .runInPhone(let s) = $0 { return s } else { return nil } }
    }
    func testCastStateForHomeCastMode() {
        let c = TVCoordinator()
        // Not connected: on 0, no code.
        XCTAssertTrue(allPhoneScripts(c.castState()).first?.contains("\"on\":\"0\"") ?? false)
        _ = c.airplay(connected: true)
        // Connected, TV hasn't reported yet: on 1, no code.
        let s1 = allPhoneScripts(c.castState()).first ?? ""
        XCTAssertTrue(s1.contains("\"type\":\"cast-state\"") && s1.contains("\"on\":\"1\"") && s1.contains("\"via\":\"airplay\"") && s1.contains("\"code\":\"\""))
        let a = c.tvReported(RoomCode("TVPK")!, from: .airplay)
        XCTAssertTrue(allPhoneScripts(a).contains { $0.contains("\"code\":\"TVPK\"") })
        let off = c.airplay(connected: false)
        XCTAssertTrue(allPhoneScripts(off).contains { $0.contains("\"on\":\"0\"") })
        XCTAssertEqual(c.openCastSheet(), [.openCastSheet])
    }
}
