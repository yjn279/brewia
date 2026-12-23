import XCTest

/// 画面の操作の土台。要素は読み上げのラベルで探し、座標は要素か画面の枠から求める。
class AppTestCase: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.yjn279.brewia")

    override func setUp() {
        continueAfterFailure = false
        XCUIDevice.shared.appearance = .light
    }

    /// 失敗したときの画面を failed-<テスト名>.png に残す。
    override func record(_ issue: XCTIssue) {
        shot("failed-" + name.filter { $0.isLetter || $0.isNumber || $0 == " " }.split(separator: " ").last!)
        super.record(issue)
    }

    /// アプリを止め、データを入れ直して起動する。空のデータでは案内から始まるので、飛ばしてタイマーを出す。
    func launch(_ sample: String) throws {
        app.terminate()
        try Sample.install(sample)
        app.launch()
        if sample.isEmpty { skipGuide() }
    }

    /// アプリを入れた直後の状態で起動し、案内の 1 ページ目を出す。
    func launchGuide(file: StaticString = #filePath, line: UInt = #line) throws {
        app.terminate()
        try Sample.install(Sample.empty)
        app.launch()
        waitForGuide(page: 1, file: file, line: line)
    }

    /// 案内の page ページ目で止まるまで待つ。
    func waitForGuide(page: Int, file: StaticString = #filePath, line: UInt = #line) {
        settled(element("5 ページ中 \(page) ページ目"), file: file, line: line)
        settled(button(page == 5 ? "はじめる" : "次へ"), file: file, line: line)
    }

    /// 案内を飛ばして、タイマーが出るのを待つ。
    func skipGuide(file: StaticString = #filePath, line: UInt = #line) {
        tap(button("とばす"), file: file, line: line)
        settled(button("開始"), file: file, line: line)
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

    /// 要素が押せる状態で止まるまで待ち、その枠を返す。画面やページが動いている間は、押した点が外れるため。
    @discardableResult
    func settled(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) -> CGRect {
        var frame = CGRect.null
        waitUntil("要素が押せる", file: file, line: line) {
            guard element.exists, element.isHittable else { return false }
            let last = frame
            frame = element.frame
            if frame == last { return true }
            Thread.sleep(forTimeInterval: 0.2)
            return false
        }
        return frame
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

    /// 下のタブを押す。同じ名前の見出しがあるので、いちばん下の要素を選ぶ。
    func openTab(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let named = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label))
        waitUntil("タブ「\(label)」がある", file: file, line: line) { named.count > 0 }
        let tab = named.allElementsBoundByIndex.max { $0.frame.maxY < $1.frame.maxY }!
        tap(tab, file: file, line: line)
        waitUntil("タブ「\(label)」が選ばれている", file: file, line: line) { tab.isSelected }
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
        let middle = app.frame.height * 0.45
        drag(from: CGPoint(x: 12, y: middle + distance / 2), to: CGPoint(x: 12, y: middle - distance / 2), seconds: 0.6)
    }

    /// 本文を、要素の全体が押せるところまで送る。要素が画面の上半分にあれば上へ、そうでなければ下へ送る。
    /// 本文が送られている途中で判定しないよう、要素の位置が止まるのを待ってから見る。
    /// 上端が状態の帯（画面の高さの 8% ほど）に掛かっている要素は、真ん中が押せると判定されても押した指が届かないので、上へ送る。
    func reveal(_ element: XCUIElement) {
        for _ in 0..<20 {
            var frame = CGRect.null
            for _ in 0..<25 where element.exists && element.frame != frame {
                frame = element.frame
                Thread.sleep(forTimeInterval: 0.2)
            }
            if element.isHittable && element.frame.minY >= app.frame.height * 0.08 { return }
            scroll(element.exists && element.frame.midY < app.frame.midY ? -app.frame.height * 0.4 : app.frame.height * 0.4)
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
