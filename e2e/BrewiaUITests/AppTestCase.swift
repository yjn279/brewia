import XCTest

/// 画面の操作の土台。要素は読み上げのラベルで探し、座標は要素か画面の枠から求める。
class AppTestCase: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.yjn279.brewia")
    /// 画面の枠。向きも大きさも変わらないので、アプリへの問い合わせはテストごとに 1 回で済ませる。
    lazy var screen = app.frame
    /// サーバーの代わり。startServer() を呼んだテストだけが使える。
    var server: FakeServer!

    override func setUpWithError() throws {
        continueAfterFailure = false
        XCUIDevice.shared.appearance = .light
    }

    override func tearDown() { server?.stop() }

    /// サーバーの代わりを動かす。招待かログインでアプリが通信するテストは、本文の先頭で呼ぶ。
    /// 待ち受けるポートは Mac 全体で 1 つなので、e2e/run.sh はこの呼び出しを読んで、呼ぶテストを 1 台のシミュレータに集める。
    func startServer() throws {
        server = FakeServer()
        try server.start()
    }

    /// 失敗したときの画面を failed-<テスト名>.png に残す。
    override func record(_ issue: XCTIssue) {
        shot("failed-" + name.filter { $0.isLetter || $0.isNumber || $0 == " " }.split(separator: " ").last!)
        super.record(issue)
    }

    /// アプリを止め、データを入れ直して起動する。tips は、入れた直後と同じように吹き出しを出すか。ほかのテストでは、画面の並びが変わらないように、すべて済んだことにしておく。gear は持っている道具の答えで、nil は答えていないこと。
    func launch(_ sample: String, tips: Bool = false, gear: Sample.Gear? = .all) throws {
        app.terminate()
        try Sample.install(sample, tips: tips, gear: gear)
        app.launch()
        waitUntil("起動の画像が消える") { app.buttons.firstMatch.exists }
    }

    // MARK: 要素

    func element(_ label: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    func element(containing text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    func button(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    /// 文字を入れる欄。
    func field(_ label: String) -> XCUIElement {
        let types = [XCUIElement.ElementType.textField, .textView].map(\.rawValue)
        return app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ AND elementType IN %@", label, types)).firstMatch
    }

    /// 数字の面を選ぶと主ボタンの上に出るダイヤル。選んでいる数字と同じ名前を持つ。
    func dial(_ label: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ AND elementType != %d", label, XCUIElement.ElementType.button.rawValue)).firstMatch
    }

    func value(_ element: XCUIElement) -> String { element.value as? String ?? "" }

    // MARK: 待つ

    func waitUntil(_ what: String, timeout: TimeInterval = 15, file: StaticString = #filePath, line: UInt = #line, _ condition: () -> Bool) {
        let deadline = Date().addingTimeInterval(timeout)
        while !condition() {
            if Date() > deadline { return XCTFail("\(what)、になりません", file: file, line: line) }
            Thread.sleep(forTimeInterval: 0.1)
        }
    }

    /// 要素が押せる状態で止まるまで待ち、その枠を返す。画面が動いている間は、押した点が外れるため。
    /// 画面の外へ動いていく要素に isHittable を聞くと、待たずにテストが落ちるので、画面の中で止まってから聞く。
    @discardableResult
    func settled(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) -> CGRect {
        var frame = CGRect.null
        waitUntil("要素が押せる", file: file, line: line) {
            guard element.exists else { return false }
            let last = frame
            frame = element.frame
            if frame == last { return screen.intersects(frame) && element.isHittable }
            Thread.sleep(forTimeInterval: 0.2)
            return false
        }
        return frame
    }

    /// 止まって押せるようになったボタン。
    func settledButton(_ label: String, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        settled(button(label), file: file, line: line)
        return button(label)
    }

    /// 2 つの枠が同じ位置と大きさ。座標の変換で出る、画面の 1 画素に満たない端数は見ない。
    func assertSameFrame(_ frame: CGRect, _ expected: CGRect, _ message: String, file: StaticString = #filePath, line: UInt = #line) {
        for side in [\CGRect.minX, \.minY, \.width, \.height] {
            XCTAssertEqual(frame[keyPath: side], expected[keyPath: side], accuracy: 0.1, message, file: file, line: line)
        }
    }

    func waitForKeyboard(_ shown: Bool, file: StaticString = #filePath, line: UInt = #line) {
        waitUntil(shown ? "キーボードが出る" : "キーボードが閉じる", file: file, line: line) { (app.keyboards.count > 0) == shown }
    }

    // MARK: 操作

    func tap(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        settled(element, file: file, line: line)
        element.tap()
    }

    func tap(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        tap(element(label), file: file, line: line)
    }

    /// ほかの画面にいれば、「戻る」がなくなるまで押して、タイマーへ戻る。計測中、抽出の確定、味わいなら、その画面で終える（それぞれの山形は「戻る」ではない）。
    func openTimer(file: StaticString = #filePath, line: UInt = #line) {
        while true {
            // 画面が出入りする動きの途中では、去る画面の「戻る」も見つかるので、終わるまで待つ。
            Thread.sleep(forTimeInterval: 0.8)
            guard button("戻る").exists else { return }
            tap(button("戻る"), file: file, line: line)
        }
    }

    /// タイマーへ戻り、上端の右のアイコンから、抽出の記録を開く。
    func openRecords(file: StaticString = #filePath, line: UInt = #line) {
        openTimer(file: file, line: line)
        tap(button("抽出の記録"), file: file, line: line)
        settled(button("記録を追加"), file: file, line: line)
    }

    /// タイマーへ戻り、上端の左のアイコンから、マイページを開く。
    func openMyPage(file: StaticString = #filePath, line: UInt = #line) {
        openTimer(file: file, line: line)
        tap(button("マイページ"), file: file, line: line)
        settled(field("自分の名前"), file: file, line: line)
    }

    /// 入口のアイコンがない計測中、抽出の確定、味わいの上に、アプリの外からのリンクで抽出の記録を開く。
    func openRecordsByLink(file: StaticString = #filePath, line: UInt = #line) {
        app.open(URL(string: "brewia://records")!)
        settled(button("記録を追加"), file: file, line: line)
    }

    /// 入口のアイコンがない計測中、抽出の確定、味わいの上に、アプリの外からのリンクでマイページを開く。
    func openMyPageByLink(file: StaticString = #filePath, line: UInt = #line) {
        app.open(URL(string: "brewia://my-page")!)
        settled(field("自分の名前"), file: file, line: line)
    }

    /// from から to へ、seconds 秒で引く。
    func drag(from: CGPoint, to: CGPoint, seconds: Double) {
        func point(_ p: CGPoint) -> XCUICoordinate {
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: p.x, dy: p.y))
        }
        let speed = XCUIGestureVelocity(hypot(to.x - from.x, to.y - from.y) / seconds)
        point(from).press(forDuration: 0.02, thenDragTo: point(to), withVelocity: speed, thenHoldForDuration: 0.05)
    }

    /// 本文を distance だけ上へ送る（負なら下へ）。押せる部品のない左の余白を引く。
    func scroll(_ distance: CGFloat) {
        let middle = screen.height * 0.45
        drag(from: CGPoint(x: 12, y: middle + distance / 2), to: CGPoint(x: 12, y: middle - distance / 2), seconds: 0.6)
    }

    /// 本文を、要素の全体が押せるところまで送る。要素が画面の上半分にあれば上へ、そうでなければ下へ送る。
    /// 本文が送られている途中で判定しないよう、要素の位置が止まるのを待ってから見る。
    /// 上端が上端の行（画面の高さの 13% ほど）に隠れている要素は、真ん中が押せても全体は見えないので、上へ送る。本文の先頭の要素は、送っても動かないので、そこで終える。
    func reveal(_ element: XCUIElement) {
        var last = CGRect.null
        for _ in 0..<20 {
            var frame = CGRect.null
            for _ in 0..<25 where element.exists && element.frame != frame {
                frame = element.frame
                Thread.sleep(forTimeInterval: 0.2)
            }
            if element.isHittable && (frame.minY >= screen.height * 0.13 || frame == last) { return }
            last = frame
            scroll(element.exists && element.frame.midY < screen.midY ? -screen.height * 0.4 : screen.height * 0.4)
        }
    }

    /// 欄に文字を足す。1 字ずつ typeText を呼び、人が続けて押せる間隔で打つ。キーボードは出したままにする。
    func type(_ text: String, into label: String, file: StaticString = #filePath, line: UInt = #line) {
        let target = field(label)
        reveal(target)
        tap(target, file: file, line: line)
        waitForKeyboard(true, file: file, line: line)
        for character in text { target.typeText(String(character)) }
    }

    /// 欄の左の余白を押して、キーボードを閉じる。
    func closeKeyboard(besides label: String, file: StaticString = #filePath, line: UInt = #line) {
        tap(x: 6, y: settled(field(label), file: file, line: line).midY)
        waitForKeyboard(false, file: file, line: line)
    }

    func tap(x: CGFloat, y: CGFloat) {
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)).tap()
    }

    /// 数字の面を押して選び、ダイヤルを出す。
    func select(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let number = button(label)
        reveal(number)
        tap(number, file: file, line: line)
        waitUntil("「\(label)」のダイヤルが出る", file: file, line: line) { number.isSelected && dial(label).exists }
    }

    /// 数字を選び（選んでいればそのまま）、ダイヤルの右端か左端を 1 回ずつ押して steps 目盛り動かす。負なら減らす。ダイヤルは出したままにする。
    func turn(_ label: String, by steps: Int, file: StaticString = #filePath, line: UInt = #line) {
        if !button(label).isSelected { select(label, file: file, line: line) }
        let frame = settled(dial(label), file: file, line: line)
        for _ in 0..<abs(steps) { tap(x: steps < 0 ? frame.minX + 26 : frame.maxX - 26, y: frame.midY) }
    }

    /// 数字を選び、右端の印で未入力に戻す。ダイヤルは閉じる。
    func clear(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        if !button(label).isSelected { select(label, file: file, line: line) }
        let clear = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "\(label)を")).firstMatch
        tap(clear, file: file, line: line)
        waitUntil("「\(label)」のダイヤルが閉じる", file: file, line: line) { !clear.exists && !dial(label).exists }
    }

    /// 画面の明るさの平均（0 が黒、1 が白）。
    func brightness() -> Double {
        let gray = CGContext(data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 1, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
        gray.draw(XCUIScreen.main.screenshot().image.cgImage!, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        return Double(gray.data!.load(as: UInt8.self)) / 255
    }

    /// 画面の画像を <名前>.png に残す。
    func shot(_ name: String) {
        let folder = URL(fileURLWithPath: ProcessInfo.processInfo.environment["SHOTS"]!)
        try! XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent(name + ".png"))
    }
}
