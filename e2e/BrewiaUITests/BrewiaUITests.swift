import XCTest

/// 主な操作のテスト。1 つずつがデータを入れ直して始まるので、どれだけを選んでも、どの順でも流せる。
final class BrewiaUITests: AppTestCase {
    /// 図の 9 つの位置の読み上げ。上の行から、左から順。
    let tastes = [["濃い・酸味", "濃い", "濃い・苦味"], ["酸味", "ちょうどいい", "苦味"], ["薄い・酸味", "薄い", "薄い・苦味"]]

    var records: XCUIElementQuery { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "。豆 ")) }
    var tasteValue: String { value(element("味わい")) }
    var selectedTastes: [String] { tastes.joined().filter { button($0).isSelected } }

    func openRecord(_ bean: String, file: StaticString = #filePath, line: UInt = #line) {
        openTab("記録", file: file, line: line)
        tap(element(containing: bean), file: file, line: line)
        settled(button("確定"), file: file, line: line)
        settled(button("ちょうどいい"), file: file, line: line)
    }

    /// 画面の中ほどから右へ、1 秒で引く（これより速い合成の指は、まれに戻る操作として扱われない）。
    func swipeBack(from element: XCUIElement) {
        let y = settled(element).midY
        drag(from: CGPoint(x: app.frame.width * 0.4, y: y), to: CGPoint(x: app.frame.width - 4, y: y), seconds: 1)
    }

    // MARK: タブと計測

    func testTabs() throws {
        try launch(Sample.full)
        settled(button("開始"))
        openTab("豆")
        settled(button("豆を追加"))
        openTab("記録")
        settled(button("記録を追加"))
        openTab("タイマー")
        settled(button("開始"))
    }

    func testBrewWithoutBean() throws {
        try launch(Sample.empty)
        XCTAssertEqual(value(element("使う豆")), "なし")
        tap("開始")
        tap("1 投目の注ぎ終わり")
        tap("2 投目の注ぎ始め")
        tap("2 投目の注ぎ終わり")
        tap("終了して保存")
        settled(button("確定"))
        XCTAssertTrue(element("1 投目").exists && element("2 投目").exists && !element("3 投目").exists)
        tap(button("ちょうどいい"))
        tap("確定")
        settled(button("開始"))
        openTab("記録")
        settled(records.firstMatch)
        XCTAssertEqual(records.count, 1)
        XCTAssertTrue(records.firstMatch.label.contains("豆なし") && records.firstMatch.label.hasSuffix("ちょうどいい"), records.firstMatch.label)
    }

    // MARK: 豆

    func testAddAndEditBean() throws {
        try launch(Sample.empty)
        openTab("豆")
        tap("豆を追加")
        type("テスト豆", into: "名前")
        closeKeyboard(besides: "名前")
        tap(button("生産国"))
        tap("エチオピア")
        tap("保存")
        tap(element(containing: "テスト豆。エチオピア"))
        settled(button("この豆を削除"))
        XCTAssertEqual(value(button("生産国")), "エチオピア")
        type("2", into: "名前")
        type("テスト焙煎所", into: "ロースター")
        closeKeyboard(besides: "ロースター")
        tap("保存")
        settled(element(containing: "テスト豆2。テスト焙煎所。エチオピア"))
    }

    // MARK: 記録

    func testAddRecordAfterwards() throws {
        try launch(Sample.full)
        openTab("記録")
        settled(button("記録を追加"))
        let count = records.count
        tap("記録を追加")
        settled(button("確定"))
        XCTAssertEqual(value(element("総抽出時間")), "未計測")
        XCTAssertFalse(element("1 投目").exists)
        tap(button("濃い"))
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("記録が 1 件増える") { records.count == count + 1 }
        XCTAssertTrue(records.firstMatch.label.hasSuffix("未計測。濃い"), records.firstMatch.label)
    }

    func testClearAllData() throws {
        try launch(Sample.full + Sample.running)
        settled(button("終了して保存"))
        openTab("記録")
        settled(button("記録を追加"))
        let count = records.count
        let clear = button("すべてのデータを消去")
        reveal(clear)
        tap(clear)
        tap("キャンセル")
        settled(clear)
        XCTAssertEqual(records.count, count)
        tap(clear)
        tap("消去する")
        for relaunched in [false, true] {
            if relaunched {
                app.terminate()
                app.launch()
                openTab("記録")
            }
            waitUntil("記録がない") { button("記録を追加").exists && records.count == 0 && !clear.exists }
            openTab("豆")
            settled(button("豆を追加"))
            XCTAssertFalse(element(containing: "珈琲店").exists)
            openTab("タイマー")
            settled(button("開始"))
        }
    }

    // MARK: 味わいの図

    func testTastePadSelection() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        XCTAssertEqual(selectedTastes, [])
        for taste in tastes.joined() {
            tap(button(taste))
            waitUntil("「\(taste)」だけが選ばれている") { selectedTastes == [taste] }
            tap(button(taste))
            waitUntil("「\(taste)」が外れている") { selectedTastes == [] }
        }
    }

    /// 図の中央から上下左右へ引くと、離した位置が選ばれ、前の画面へ戻らず、本文も動かない。
    func testTastePadDrag() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        let resting = settled(button("ちょうどいい"))
        scroll(60)
        let center = settled(button("ちょうどいい"))
        XCTAssertLessThan(center.midY, resting.midY - 10, "本文が、上にも下にも送れる位置にない")
        for (row, column) in [(1, 2), (2, 1), (1, 0), (0, 1)] {
            let taste = tastes[row][column]
            let end = button(taste).frame
            drag(from: CGPoint(x: center.midX, y: center.midY), to: CGPoint(x: end.midX, y: end.midY), seconds: 1)
            waitUntil("「\(taste)」が選ばれている") { tasteValue == "未確定、\(taste)" }
            XCTAssertEqual(settled(button("ちょうどいい")).midY, center.midY, accuracy: 0.5, "本文が動いた")
            XCTAssertFalse(element("変更を破棄しますか？").exists)
        }
    }

    // MARK: 戻る操作

    func testBackFromRecord() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        swipeBack(from: element("総抽出時間"))
        settled(button("記録を追加"))

        openRecord("ニエリ")
        tap(button("薄い"))
        swipeBack(from: element("総抽出時間"))
        settled(element("変更を破棄しますか？"))
        tap("続ける")
        settled(button("確定"))
        XCTAssertEqual(tasteValue, "未確定、薄い")
        swipeBack(from: element("総抽出時間"))
        tap("破棄して戻る")
        settled(button("記録を追加"))
        XCTAssertTrue(element(containing: "ニエリ").label.hasSuffix("未記録"), element(containing: "ニエリ").label)
    }

    func testBackFromBean() throws {
        try launch(Sample.full)
        openTab("豆")
        tap(element(containing: "イルガチェフェ"))
        settled(button("この豆を削除"))
        type("X", into: "名前")
        closeKeyboard(besides: "名前")
        tap("戻る")
        tap("続ける")
        settled(button("保存"))
        XCTAssertEqual(value(field("名前")), "イルガチェフェ G1X")
        swipeBack(from: button("精製方法"))
        tap("破棄して戻る")
        settled(button("豆を追加"))
        XCTAssertFalse(element(containing: "G1X").exists)
    }

    // MARK: キーボード

    func testRecordFieldsAboveKeyboard() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        for label in ["湯温、度", "2 投目の累計湯量、グラム", "メモ"] { checkKeyboard(field: label, button: "確定") }
    }

    func testBeanFieldsAboveKeyboard() throws {
        try launch(Sample.empty)
        openTab("豆")
        tap("豆を追加")
        for label in ["価格、円", "メモ"] { checkKeyboard(field: label, button: "保存") }
    }

    /// タイマーの条件の数字は、その場の欄で書き換えられる。誤りのあるあいだは「開始」を押せず、提案を反映すると欄の値が変わる。
    func testTimerConditionFields() throws {
        try launch(Sample.full)
        settled(button("開始"))
        for label in ["豆量、グラム", "湯温、度"] { checkKeyboard(field: label, button: "開始") }
        let start = button("開始")
        replace("湯温、度", with: "200")
        closeKeyboard(besides: "湯温、度")
        waitUntil("「開始」を押せない") { start.exists && !start.isEnabled }
        replace("湯温、度", with: "92")
        closeKeyboard(besides: "湯温、度")
        waitUntil("「開始」を押せる") { start.isEnabled }
        tap(button("提案を反映"))
        waitUntil("挽き目と湯温が提案の値") {
            value(field("挽き目、クリック、数が小さいほど細かい")) == "17" && value(field("湯温、度")) == "93"
        }
    }

    /// タイマーの条件の数字は、キーボードを出したまま次の欄を押して続けて入れられる。欄を移るあいだキーボードは閉じず、入力中の欄はキーボードの上に見え、どの欄も打ったとおりの値になる。
    func testTimerConditionFieldsInSequence() throws {
        try launch(Sample.empty)
        settled(button("開始"))
        let entries = [("豆量、グラム", "15"), ("湯量、グラム", "250"), ("挽き目、クリック、数が小さいほど細かい", "18"), ("湯温、度", "92")]
        type(entries[0].1, into: entries[0].0)
        for (index, (label, text)) in entries.enumerated() {
            let target = field(label)
            if index > 0 {
                tap(target)
                waitUntil("「\(label)」が入力中") {
                    XCTAssertGreaterThan(app.keyboards.count, 0, "「\(label)」へ移るあいだにキーボードが閉じた")
                    return (target.value(forKey: "hasKeyboardFocus") as? Bool) == true
                }
                target.typeText(text)
            }
            XCTAssertLessThanOrEqual(settled(target).maxY, app.keyboards.firstMatch.frame.minY, label)
            XCTAssertEqual(value(target), text, label)
        }
        closeKeyboard(besides: entries[entries.count - 1].0)
        let start = button("開始")
        settled(start)
        XCTAssertTrue(start.isEnabled)
        for (label, text) in entries { XCTAssertEqual(value(field(label)), text, label) }
    }

    /// 前回の味わいの図は提案の理由として見せるだけで、押せる要素ではない。
    func testTimerPreviousTasteIsNotButton() throws {
        try launch(Sample.full)
        settled(button("開始"))
        XCTAssertTrue(element("前回の味わい").exists)
        XCTAssertFalse(button("前回の味わい").exists)
    }

    /// 欄の末尾を押し、今の値を消して text に入れ替える。
    func replace(_ label: String, with text: String) {
        let target = field(label)
        settled(target)
        target.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        waitForKeyboard(true)
        target.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: value(target).count) + text)
    }

    /// 入力中の欄はキーボードの上に、キーボードを閉じたあとは下のボタンの上に、全体が見える。
    func checkKeyboard(field label: String, button footer: String) {
        type("1", into: label)
        let typing = settled(field(label))
        XCTAssertGreaterThanOrEqual(typing.minY, 0, label)
        XCTAssertLessThanOrEqual(typing.maxY, app.keyboards.firstMatch.frame.minY, label)
        closeKeyboard(besides: label)
        XCTAssertLessThanOrEqual(settled(field(label)).maxY, button(footer).frame.minY, label)
    }

    /// 飲んだ人を足す面では、入力中も「追加」の全体がキーボードの上に見え、足した人の図に替わり、その人に味わいの入力を頼む印が出る。
    func testAddGuest() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        tap("飲んだ人を追加")
        type("ゆう", into: "名前")
        XCTAssertLessThanOrEqual(settled(button("追加")).maxY, app.keyboards.firstMatch.frame.minY)
        tap(button("追加"))
        settled(button("ゆう"))
        XCTAssertTrue(element("ゆうの味わい").exists)
        XCTAssertTrue(button("ゆうに味わいの入力を頼む").exists)
    }

    /// 味わいの入力を頼んだ人は、入力待ち・期限切れ・届いた人で見分けられ、届いた人のメモを読める。共有の印は押さない（押すと発行する）。
    func testSharedGuests() throws {
        try launch(Sample.full + Sample.sharing)
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(button("ゆい")), "入力待ち")
        XCTAssertEqual(value(button("りく")), "期限切れ")
        XCTAssertEqual(value(button("はるか")), "濃い")
        XCTAssertTrue(button("ゆいに味わいの入力を頼む").exists)
        XCTAssertTrue(button("りくに味わいの入力を頼む").exists)
        XCTAssertFalse(button("はるかに味わいの入力を頼む").exists)
        XCTAssertFalse(field("はるかのメモ").exists)
        tap(button("はるか"))
        settled(element("はるかの味わい"))
        XCTAssertEqual(value(field("はるかのメモ")), "もう少し甘いと好き")
        XCTAssertTrue(field("メモ").isEnabled)
    }

    // MARK: データの移行

    /// 版 1 のデータが、いまの版へ欠けずに移る。
    func testMigrationFromVersion1() throws {
        try launch(Sample.full + Sample.running)
        settled(button("終了して保存"))
        XCTAssertTrue(element("イルガチェフェ G1").exists)
        XCTAssertGreaterThan(try Sample.version(), 1)
        openTab("豆")
        settled(button("豆を追加"))
        for bean in ["イルガチェフェ G1。架空珈琲店", "サンプルブレンド。架空珈琲店", "サンタ・ロサ。サンプル焙煎所", "ニエリ AA。サンプル焙煎所", "ブラジル ショコラ。架空珈琲店"] {
            XCTAssertTrue(element(containing: bean).exists, bean)
        }
        openTab("記録")
        settled(button("記録を追加"))
        let expected = [
            "イルガチェフェ G1。架空珈琲店。豆 15 g、湯 250 g、3:05。酸味",
            "サンタ・ロサ。サンプル焙煎所。豆 20 g、湯 320 g、3:30。濃い・苦味",
            "サンプルブレンド。架空珈琲店。豆 15 g、湯 240 g、2:50。薄い",
            "ニエリ AA。サンプル焙煎所。豆 16 g、湯 260 g、3:20。味わい未記録",
            "豆なし。豆 未設定、湯 未設定、2:30。ちょうどいい",
            "イルガチェフェ G1。架空珈琲店。豆 15 g、湯 250 g、3:10。味わい未記録",
            "ブラジル ショコラ。架空珈琲店。豆 18 g、湯 300 g、3:40。薄い・苦味",
            "サンタ・ロサ。サンプル焙煎所。豆 20 g、湯 320 g、3:25。濃い・酸味",
        ]
        // 行の読み上げは「日時。」のあとに内容が続く。
        XCTAssertEqual(records.allElementsBoundByIndex.map { $0.label.drop { $0 != "。" }.dropFirst() }.map(String.init), expected)
        openRecord("サンプルブレンド")
        XCTAssertEqual(value(button("そうた")), "苦味")
        XCTAssertEqual(value(button("みなみ")), "薄い・酸味")
        XCTAssertEqual(value(element("2 投目")), "0:45 から 1:00、累計 150 g")
    }

    // MARK: 画像

    /// 主な画面を、明るい表示と暗い表示で撮る。長い画面は終わりも撮る。
    func testScreens() throws {
        for (look, appearance) in [("light", XCUIDevice.Appearance.light), ("dark", .dark)] {
            XCUIDevice.shared.appearance = appearance
            try launch(Sample.full + Sample.sharing)
            settled(button("開始"))
            waitUntil("\(look) の表示") { (brightness() < 0.5) == (look == "dark") }
            func capture(_ name: String, showing element: XCUIElement) {
                settled(element)
                Thread.sleep(forTimeInterval: 1)
                shot("\(name)-\(look)")
            }
            /// 一覧から見本の豆の行を開き、その画面のはじめと終わり（メモ）を撮る。
            func captureDetail(_ name: String, footer: String) {
                let row = element(containing: "イルガチェフェ")
                reveal(row)
                tap(row)
                capture(name, showing: button(footer))
                reveal(field("メモ"))
                scroll(app.frame.height * 0.4)
                capture("\(name)-end", showing: button(footer))
            }
            capture("timer", showing: button("開始"))
            openTab("記録")
            capture("records", showing: button("記録を追加"))
            captureDetail("record", footer: "確定")
            app.terminate()
            app.launch()
            openTab("豆")
            capture("beans", showing: button("豆を追加"))
            captureDetail("bean", footer: "保存")
        }
    }
}
