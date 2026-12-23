import XCTest

/// 主な操作のテスト。1 つずつがデータを入れ直して始まるので、どれだけを選んでも、どの順でも流せる。
final class BrewiaUITests: AppTestCase {
    /// 図の 9 つの位置の読み上げ。上の行から、左から順。
    let tastes = [["濃い、酸味", "濃い", "濃い、苦味"], ["酸味", "どちらもちょうどいい", "苦味"], ["薄い、酸味", "薄い", "薄い、苦味"]]

    var records: XCUIElementQuery { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "。豆 ")) }
    var selectedTastes: [String] { tastes.joined().filter { button($0).isSelected } }

    func openRecord(_ bean: String, file: StaticString = #filePath, line: UInt = #line) {
        openTab("記録", file: file, line: line)
        tap(element(containing: bean), file: file, line: line)
        settled(button("確定"), file: file, line: line)
        settled(button("どちらもちょうどいい"), file: file, line: line)
    }

    /// 画面の中ほどから右へ、1 秒で引く（これより速い合成の指は、まれに戻る操作として扱われない）。
    func swipeBack(from element: XCUIElement) {
        let y = settled(element).midY
        drag(from: CGPoint(x: app.frame.width * 0.4, y: y), to: CGPoint(x: app.frame.width - 4, y: y), seconds: 1)
    }

    // MARK: タブと計測

    /// 3 つのタブを移れて、下の帯の「開始」と 2 つの「追加」が同じ位置と大きさに並ぶ。
    func testTabs() throws {
        try launch(Sample.full)
        let start = settled(button("開始"))
        openTab("豆")
        XCTAssertEqual(settled(button("豆を追加")), start, "豆の「追加」が「開始」と同じ位置と大きさ")
        openTab("記録")
        XCTAssertEqual(settled(button("記録を追加")), start, "記録の「追加」が「開始」と同じ位置と大きさ")
        openTab("タイマー")
        settled(button("開始"))
    }

    /// 時計と、本文で見せたい要素（最新の投目、味わいの図）が、画面の上端と下の帯の間に収まっている。
    func assertShown(_ parts: [XCUIElement], above footer: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        let bottom = settled(footer, file: file, line: line).minY
        let top = app.windows.firstMatch.frame.minY
        for part in parts {
            XCTAssertTrue(part.frame.minY >= top && part.frame.maxY <= bottom, "\(part.label) の全体が見える", file: file, line: line)
        }
    }

    /// 計測中の投目のボタンと「終了」が、「開始」と同じ上端・下端に並び、2 つを合わせた左右の端が「開始」と同じ。「終了」は間を空けて右に狭く並ぶ。
    func assertAligned(pour: CGRect, finish: CGRect, start: CGRect, file: StaticString = #filePath, line: UInt = #line) {
        for (name, frame) in [("投目のボタン", pour), ("「終了」", finish)] {
            XCTAssertEqual(frame.minY, start.minY, accuracy: 1, "\(name) の上端が「開始」と同じ", file: file, line: line)
            XCTAssertEqual(frame.maxY, start.maxY, accuracy: 1, "\(name) の下端が「開始」と同じ", file: file, line: line)
        }
        XCTAssertEqual(pour.minX, start.minX, accuracy: 1, "投目のボタンの左端が「開始」と同じ", file: file, line: line)
        XCTAssertEqual(finish.maxX, start.maxX, accuracy: 1, "「終了」の右端が「開始」と同じ", file: file, line: line)
        XCTAssertTrue(finish.minX > pour.maxX && finish.width < pour.width, "「終了」が投目のボタンの右に、間を空けて狭く並ぶ", file: file, line: line)
    }

    /// 条件の 4 つの数字の読み上げの名前。
    let conditionLabels = ["豆量、グラム", "湯量、グラム", "挽き目、クリック、数が小さいほど細かい", "湯温、度"]

    /// 投目が 5 つでも、計測中と「終了」の直後は時計と最新の投目が見える。抽出の確定に味わいの部分はなく、「確定」で移る味の評価のページでは送らずに図の全体が見え、
    /// そこで「確定」すると次の一杯の用意が本文の上端から見える。
    func testBrewWithoutBean() throws {
        try launch(Sample.empty)
        XCTAssertEqual(value(element("使う豆")), "なし")
        let steady = [element("使う豆"), element(containing: "経過時間")] + conditionLabels.map { element($0) }
        let start = settled(button("開始"))
        let before = steady.map(\.frame)
        tap("開始")
        let pour = settled(button("1 投目の注ぎ終わり"))
        for (part, frame) in zip(steady, before) {
            XCTAssertEqual(part.frame.minY, frame.minY, accuracy: 1, "「開始」の前後で \(part.label) の位置が変わらない")
            XCTAssertEqual(part.frame.height, frame.height, accuracy: 1, "「開始」の前後で \(part.label) の高さが変わらない")
        }
        assertAligned(pour: pour, finish: settled(button("終了して保存")), start: start)
        tap("1 投目の注ぎ終わり")
        tap("2 投目の注ぎ始め")
        tap("2 投目の注ぎ終わり")
        for number in 3...4 {
            tap("\(number) 投目の注ぎ始め")
            tap("\(number) 投目の注ぎ終わり")
        }
        tap("5 投目の注ぎ始め")
        settled(element("5 投目"))
        assertShown([element(containing: "経過時間"), element("5 投目")], above: button("5 投目の注ぎ終わり"))
        XCTAssertTrue(element("1 投目").frame.minY < element("2 投目").frame.minY, "投目が 1 投目から上から順に並ぶ")
        // 「終了」で本文は送られるので、位置は使う豆からの距離で比べる。
        // 「終了」のあとは、経過時間の時計が総抽出時間の欄に、条件と投目の数字が書き換えられる欄になる。読むだけの「1 投目」の行は、その注ぎ始めの欄の上下の中ほどで比べる。
        let running = steady.map { $0.frame.minY - steady[0].frame.minY }
        let heights = steady.map(\.frame.height)
        let row = element("1 投目").frame.midY - steady[0].frame.minY
        tap("終了して保存")
        settled(button("確定"))
        XCTAssertFalse(button("戻る").exists || button("この抽出の記録を削除").exists, "記録の画面を開かず、タイマーの画面のまま")
        settled(field("総抽出時間"))
        assertShown([field("総抽出時間"), field("5 投目の注ぎ始めの時刻")], above: button("確定"))
        XCTAssertFalse(button("どちらもちょうどいい").exists || field("メモ").exists || button("飲んだ人を追加").exists, "抽出の確定に味わいの部分がない")
        let finished = [element("使う豆"), field("総抽出時間")] + conditionLabels.map { field($0) }
        for (index, part) in finished.enumerated() {
            XCTAssertEqual(part.frame.minY - finished[0].frame.minY, running[index], accuracy: 1, "「終了」の前後で \(part.label) の位置が変わらない")
            XCTAssertEqual(part.frame.height, heights[index], accuracy: 1, "「終了」の前後で \(part.label) の高さが変わらない")
        }
        XCTAssertEqual(field("1 投目の注ぎ始めの時刻").frame.midY - finished[0].frame.minY, row, accuracy: 1, "「終了」の前後で 1 投目の行の位置が変わらない")
        XCTAssertTrue(field("5 投目の注ぎ始めの時刻").exists && !field("6 投目の注ぎ始めの時刻").exists)
        tap("確定")
        settled(button("抽出に戻る"))
        assertShown([button("抽出に戻る"), button("濃い、酸味"), button("薄い、苦味")], above: button("確定"))
        tap(button("どちらもちょうどいい"))
        assertShown([button("味わいを消す")], above: button("確定"))
        tap("確定")
        settled(element("使う豆"))
        XCTAssertEqual(element("使う豆").frame.minY, before[0].minY, accuracy: 1, "次の一杯の用意が本文の上端から見える")
        openTab("記録")
        settled(records.firstMatch)
        XCTAssertEqual(records.count, 1)
        XCTAssertTrue(records.firstMatch.label.contains("豆なし") && records.firstMatch.label.hasSuffix("ちょうどいい"), records.firstMatch.label)
    }

    /// 終了して抽出を確定したら、味の評価のページで飲んだ人を足して入力を頼む印が出る。図を左右に引いてもタブは変わらない。
    /// 何も書かずに「確定」すると次の一杯の用意に戻り、味わいはあとから記録の画面で書ける。共有の印は押さない（押すと発行する）。
    func testTasteAfterFinish() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        XCTAssertTrue(field("メモ").exists)
        reveal(button("飲んだ人を追加"))
        tap("飲んだ人を追加")
        type("ゆう", into: "名前")
        tap(button("追加"))
        settled(button("ゆう"))
        XCTAssertTrue(button("ゆう").isSelected)
        XCTAssertTrue(button("ゆうに味わいの入力を頼む").exists)
        reveal(button("薄い"))
        let center = settled(button("どちらもちょうどいい"))
        for taste in ["苦味", "酸味"] {
            let end = button(taste).frame
            drag(from: CGPoint(x: center.midX, y: center.midY), to: CGPoint(x: end.midX, y: end.midY), seconds: 1)
            XCTAssertEqual(selectedTastes, [], "引いただけでは選ばれない")
            XCTAssertTrue(button("確定").isHittable, "タイマーのタブのまま")
            XCTAssertFalse(button("記録を追加").exists)
        }
        // 選んだ味わいを消し、何も書いていない状態で確定する。
        tap(button("酸味"))
        waitUntil("「酸味」が選ばれている") { selectedTastes == ["酸味"] }
        tap("味わいを消す")
        waitUntil("味わいが消えている") { selectedTastes == [] }
        tap("確定")
        settled(button("開始"))
        waitUntil("前回の味わいの図が出る") { element("前回の味わい").exists }
        XCTAssertFalse(button("前回の味わい").exists, "前回の味わいの図は押せない")
        openTab("記録")
        settled(records.firstMatch)
        XCTAssertTrue(records.firstMatch.label.hasSuffix("味わい、未記録"), records.firstMatch.label)
        tap(records.firstMatch)
        tap(button("どちらもちょうどいい"))
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("あとから書いた味わいが一覧に出る") { records.firstMatch.label.hasSuffix("ちょうどいい") }
    }

    /// 味の評価のページで書いている間に記録のタブで同じ抽出を確定すると、味の評価のページのままその内容が見え、タイマーの「確定」で消えない。
    func testTasteEditedInBothTabs() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        type("タイマーで書いた", into: "メモ")
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 6, dy: settled(button("酸味")).midY)).tap()
        waitForKeyboard(false)
        openTab("記録")
        settled(records.firstMatch)
        tap(records.firstMatch)
        tap(button("濃い"))
        tap("確定")
        settled(button("記録を追加"))
        openTab("タイマー")
        waitUntil("記録のタブで書いた味わいがタイマーにも見える") { selectedTastes == ["濃い"] }
        XCTAssertTrue(button("抽出に戻る").exists, "味の評価のページのまま")
        XCTAssertEqual(value(field("メモ")), "タイマーで書いた")
        tap("確定")
        settled(button("開始"))
        openTab("記録")
        waitUntil("両方で書いた記録が一覧に出る") { records.firstMatch.label.hasSuffix("濃い") }
        tap(records.firstMatch)
        settled(button("確定"))
        XCTAssertEqual(value(field("メモ")), "タイマーで書いた")
    }

    /// 計測中の画面で「終了」し、抽出の確定の画面が止まるのを待つ。
    func finishBrew() {
        tap("終了して保存")
        settled(button("確定"))
        settled(field("総抽出時間"))
    }

    /// 「終了」のあと、タイマーの画面のまま、総抽出時間・投目の時刻と累計湯量・条件をその場の欄で直し、「確定」で直した内容を保存して味の評価のページへ移り、そこで「確定」すると次の一杯の用意に戻る。
    func testEditBrewAfterFinish() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        let total = field("総抽出時間")
        replace("総抽出時間", with: "")
        for (character, shown) in zip("200", ["0:02", "0:20", "2:00"]) {
            total.typeText(String(character))
            waitUntil("総抽出時間が「\(shown)」") { value(total) == shown }
        }
        closeKeyboard(besides: "総抽出時間")
        let edits = [("1 投目の注ぎ始めの時刻", "10"), ("1 投目の注ぎ終わりの時刻", "30"), ("1 投目の累計湯量、グラム", "120"), ("湯温、度", "90")]
        for (label, text) in edits {
            replace(label, with: text)
            closeKeyboard(besides: label)
        }
        let expected = ["総抽出時間": "2:00", "1 投目の注ぎ始めの時刻": "0:10", "1 投目の注ぎ終わりの時刻": "0:30", "1 投目の累計湯量、グラム": "120", "湯温、度": "90"]
        for (label, shown) in expected { XCTAssertEqual(value(field(label)), shown, label) }
        XCTAssertFalse(button("戻る").exists || button("この抽出の記録を削除").exists, "記録の画面を開かず、タイマーの画面のまま")
        tap("確定")
        settled(button("抽出に戻る"))
        tap("確定")
        settled(button("開始"))
        openRecord("イルガチェフェ")
        for (label, shown) in expected { XCTAssertEqual(value(field(label)), shown, label) }
    }

    /// 「終了」のあと、投目の時刻の前後を逆にするか、秒を 60 以上にすると、「確定」を押せない。直すと押せる。
    /// 誤りを示すのはその欄の輪郭と読み上げのヒントで（XCUITest はヒントを読めないので、画像 finished-error に残す）、画面に理由の文は出さない。
    func testFinishedTimeError() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        let confirm = button("確定")
        // 1 投目の注ぎ始めを、注ぎ終わり（0:00 か 0:05）より後にする。
        replace("1 投目の注ぎ始めの時刻", with: "20")
        closeKeyboard(besides: "1 投目の注ぎ始めの時刻")
        waitUntil("「確定」を押せない") { confirm.exists && !confirm.isEnabled }
        replace("1 投目の注ぎ終わりの時刻", with: "30")
        closeKeyboard(besides: "1 投目の注ぎ終わりの時刻")
        waitUntil("「確定」を押せる") { confirm.isEnabled }
        replace("総抽出時間", with: "175")
        closeKeyboard(besides: "総抽出時間")
        XCTAssertEqual(value(field("総抽出時間")), "1:75")
        waitUntil("「確定」を押せない") { confirm.exists && !confirm.isEnabled }
        replace("総抽出時間", with: "215")
        closeKeyboard(besides: "総抽出時間")
        waitUntil("「確定」を押せる") { confirm.isEnabled }
        tap(confirm)
        settled(button("抽出に戻る"))
        tap(confirm)
        settled(button("開始"))
    }

    /// 「終了」のあと、欄を書き換えている途中でアプリを閉じて開き直すと、タイマーは計測前で、抽出は「終了」の時点の内容で記録に 1 件ある。
    func testCloseWhileEditingAfterFinish() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        replace("湯温、度", with: "80")
        app.terminate()
        app.launch()
        settled(button("開始"))
        openTab("記録")
        settled(records.firstMatch)
        XCTAssertEqual(records.count, 9, "見本の 8 件に、終了した抽出の 1 件が加わる")
        XCTAssertTrue(records.firstMatch.label.contains("イルガチェフェ G1") && records.firstMatch.label.hasSuffix("味わい、未記録"), records.firstMatch.label)
        tap(records.firstMatch)
        settled(button("確定"))
        XCTAssertEqual(value(field("湯温、度")), "92")
    }

    /// 抽出の確定で直して「確定」したあと、味の評価のページで何も書かずにアプリを閉じて開き直すと、タイマーは計測前で、抽出は直した内容で記録に 1 件あり、
    /// 味わいは未記録で、記録の画面であとから書ける。
    func testCloseOnTastePage() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        replace("湯温、度", with: "85")
        closeKeyboard(besides: "湯温、度")
        tap("確定")
        settled(button("抽出に戻る"))
        app.terminate()
        app.launch()
        settled(button("開始"))
        openTab("記録")
        settled(records.firstMatch)
        XCTAssertEqual(records.count, 9, "見本の 8 件に、終了した抽出の 1 件が加わる")
        XCTAssertTrue(records.firstMatch.label.contains("イルガチェフェ G1") && records.firstMatch.label.hasSuffix("味わい、未記録"), records.firstMatch.label)
        tap(records.firstMatch)
        settled(button("確定"))
        XCTAssertEqual(value(field("湯温、度")), "85")
        tap(button("どちらもちょうどいい"))
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("あとから書いた味わいが一覧に出る") { records.firstMatch.label.hasSuffix("ちょうどいい") }
    }

    /// 味の評価のページから「抽出に戻る」で抽出の確定に戻ると、確認なしに戻り、直した値が残る。もう一度直して「確定」すると、味の評価のページで選んだ図とメモが残り、
    /// 最後の「確定」で両方の内容が記録に残る。
    func testBackFromTastePage() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        replace("湯温、度", with: "85")
        closeKeyboard(besides: "湯温、度")
        tap("確定")
        settled(button("抽出に戻る"))
        tap(button("濃い"))
        waitUntil("「濃い」が選ばれている") { selectedTastes == ["濃い"] }
        type("戻っても残る", into: "メモ")
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 6, dy: settled(button("酸味")).midY)).tap()
        waitForKeyboard(false)
        tap("抽出に戻る")
        settled(field("湯温、度"))
        XCTAssertFalse(button("破棄して戻る").exists, "破棄の確認を出さない")
        XCTAssertEqual(value(field("湯温、度")), "85")
        replace("湯温、度", with: "88")
        closeKeyboard(besides: "湯温、度")
        tap("確定")
        settled(button("抽出に戻る"))
        waitUntil("選んだ図が残っている") { selectedTastes == ["濃い"] }
        XCTAssertEqual(value(field("メモ")), "戻っても残る")
        tap("確定")
        settled(button("開始"))
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(field("湯温、度")), "88")
        XCTAssertEqual(selectedTastes, ["濃い"])
        XCTAssertEqual(value(field("メモ")), "戻っても残る")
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
        XCTAssertEqual(value(field("総抽出時間")), "")
        XCTAssertFalse(field("1 投目の注ぎ始めの時刻").exists)
        replace("総抽出時間", with: "230")
        closeKeyboard(besides: "総抽出時間")
        tap(button("濃い"))
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("記録が 1 件増える") { records.count == count + 1 }
        XCTAssertTrue(records.firstMatch.label.hasSuffix("2:30。味わい、濃い"), records.firstMatch.label)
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

    /// 記録の画面で、総抽出時間・条件・投目の時刻と累計湯量をその場の欄で書き換えて確定すると、開き直したときにその値が出る。
    /// 時刻の欄は数字だけを打ち、打つたびに「分:秒」の形で出る。
    func testEditBrewInRecord() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        let total = field("総抽出時間")
        replace("総抽出時間", with: "")
        for (character, shown) in zip("125", ["0:01", "0:12", "1:25"]) {
            total.typeText(String(character))
            waitUntil("総抽出時間が「\(shown)」") { value(total) == shown }
        }
        closeKeyboard(besides: "総抽出時間")
        let edits = [("湯温、度", "90"), ("1 投目の注ぎ終わりの時刻", "20"), ("2 投目の累計湯量、グラム", "160")]
        for (label, text) in edits {
            replace(label, with: text)
            closeKeyboard(besides: label)
        }
        let expected = ["総抽出時間": "1:25", "湯温、度": "90", "1 投目の注ぎ終わりの時刻": "0:20", "2 投目の累計湯量、グラム": "160"]
        for (label, shown) in expected { XCTAssertEqual(value(field(label)), shown, label) }
        tap("確定")
        settled(button("記録を追加"))
        openRecord("イルガチェフェ")
        for (label, shown) in expected { XCTAssertEqual(value(field(label)), shown, label) }
    }

    /// 記録の画面で投目の時刻の前後を逆にすると、「確定」を押せない。直すと押せる。
    /// 誤りを示すのは後ろ側の欄の輪郭と読み上げのヒントで（XCUITest はヒントを読めないので、画像 record-pour-error に残す）、画面に理由の文は出さない。
    func testRecordPourTimeError() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        let confirm = button("確定")
        // 1 投目の注ぎ始めを注ぎ終わり（0:15）より後にする。
        replace("1 投目の注ぎ始めの時刻", with: "20")
        closeKeyboard(besides: "1 投目の注ぎ始めの時刻")
        waitUntil("「確定」を押せない") { confirm.exists && !confirm.isEnabled }
        shot("record-pour-error")
        // 1 投目の注ぎ終わりを、2 投目の注ぎ始め（0:45）より後にする。
        replace("1 投目の注ぎ終わりの時刻", with: "50")
        closeKeyboard(besides: "1 投目の注ぎ終わりの時刻")
        waitUntil("「確定」を押せない") { confirm.exists && !confirm.isEnabled }
        replace("1 投目の注ぎ終わりの時刻", with: "30")
        closeKeyboard(besides: "1 投目の注ぎ終わりの時刻")
        waitUntil("「確定」を押せる") { confirm.isEnabled }
        tap(confirm)
        settled(button("記録を追加"))
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(field("1 投目の注ぎ始めの時刻")), "0:20")
        XCTAssertEqual(value(field("1 投目の注ぎ終わりの時刻")), "0:30")
    }

    // MARK: 味わいの図

    /// 9 つの味わいをどこからでも選び直せ、選んだ味わいをもう一度押しても変わらず、「味わいを消す」で未記録に戻る。
    func testTasteSelection() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        XCTAssertEqual(selectedTastes, [])
        XCTAssertFalse(button("味わいを消す").exists)
        for taste in tastes.joined() {
            tap(button(taste))
            waitUntil("「\(taste)」だけが選ばれている") { selectedTastes == [taste] }
        }
        tap(button("薄い、苦味"))
        XCTAssertEqual(selectedTastes, ["薄い、苦味"])
        tap("味わいを消す")
        waitUntil("味わいが消えている") { selectedTastes == [] && !button("味わいを消す").exists }
    }

    /// 図の上から縦に引くと本文が送られ、味わいは変わらない。
    func testScrollFromTaste() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        for selected in [[], ["濃い"]] {
            for taste in selected { tap(button(taste)) }
            waitUntil("\(selected) が選ばれている") { selectedTastes == selected }
            for direction in [-1.0, 1.0] {
                let start = settled(button("どちらもちょうどいい"))
                drag(from: CGPoint(x: start.midX, y: start.midY), to: CGPoint(x: start.midX, y: start.midY + direction * 150), seconds: 0.6)
                XCTAssertGreaterThan((settled(button("どちらもちょうどいい")).midY - start.midY) * direction, 50, "本文が送られる")
                XCTAssertEqual(selectedTastes, selected)
            }
        }
    }

    /// 人を切り替えると、その人の味わいが選ばれ、全員の名前がそれぞれの味わいに残る。
    func testTasteOfEveryone() throws {
        try launch(Sample.full)
        openRecord("サンプルブレンド")
        for (person, taste) in [("自分", "薄い"), ("そうた", "苦味"), ("みなみ", "薄い、酸味"), ("自分", "薄い")] {
            if !button(person).isSelected { tap(button(person)) }
            waitUntil("\(person)の味わいが選ばれている") { selectedTastes == [taste] }
            XCTAssertEqual(["薄い", "苦味", "薄い、酸味"].map { value(button($0)) }, ["自分", "そうた", "みなみ"])
        }
        // 真ん中を選び直すと、名前もそこへ移る。
        tap(button("どちらもちょうどいい"))
        waitUntil("名前が移る") { value(button("どちらもちょうどいい")) == "自分" && value(button("薄い")) == "" }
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
        XCTAssertEqual(selectedTastes, ["薄い"])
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
        for label in ["総抽出時間", "湯温、度", "2 投目の注ぎ始めの時刻", "2 投目の累計湯量、グラム", "メモ"] { checkKeyboard(field: label, button: "確定") }
    }

    func testFinishedFieldsAboveKeyboard() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        for label in ["総抽出時間", "1 投目の累計湯量、グラム"] { checkKeyboard(field: label, button: "確定") }
    }

    /// 味の評価のページのメモに改行を含めて 3 行を打つと、欄の全体がキーボードの上に、閉じたあとは「確定」の上に見える。
    func testTasteNotesAboveKeyboard() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        type("1 行目\n2 行目\n3 行目", into: "メモ")
        XCTAssertEqual(value(field("メモ")), "1 行目\n2 行目\n3 行目")
        let typing = settled(field("メモ"))
        XCTAssertGreaterThanOrEqual(typing.minY, 0)
        XCTAssertLessThanOrEqual(typing.maxY, app.keyboards.firstMatch.frame.minY)
        closeKeyboard(besides: "メモ")
        XCTAssertLessThanOrEqual(settled(field("メモ")).maxY, button("確定").frame.minY)
    }

    func testBeanFieldsAboveKeyboard() throws {
        try launch(Sample.empty)
        openTab("豆")
        tap("豆を追加")
        for label in ["価格、円", "メモ"] { checkKeyboard(field: label, button: "保存") }
    }

    /// タイマーの条件の数字は、その場の欄で書き換えられる。誤りのあるあいだは「開始」を押せない。
    /// 提案は、変わる項目の欄の真下に、いまの欄の値から見た向きと変わったあとの値を出す。欄が提案と同じ値か誤りなら出さず、行の高さは変わらない。
    /// 反映できる項目がすべて提案と同じなら反映のボタンを出さない。反映すると欄の値がその値になって、反映のボタンと値の予告が消える。
    func testTimerConditionFields() throws {
        try launch(Sample.full)
        let start = button("開始")
        let footer = settled(start)
        let grind = "挽き目、クリック、数が小さいほど細かい"
        for (name, label, after) in [("挽き目", grind, "17 クリック に下げる"), ("湯温", "湯温、度", "93 ℃ に上げる")] {
            let mark = element("\(name)の提案")
            XCTAssertEqual(value(mark), after, name)
            let below = settled(field(label))
            XCTAssertGreaterThanOrEqual(mark.frame.minY, below.maxY, name)
            // 欄の数字（単位を除く）と左右が重なる。
            XCTAssertTrue(mark.frame.minX < below.maxX && mark.frame.maxX > below.minX, name)
        }
        XCTAssertFalse(element("豆量の提案").exists)
        XCTAssertFalse(element("湯量の提案").exists)
        for label in ["豆量、グラム", "湯温、度"] { checkKeyboard(field: label, button: "開始") }
        replace("湯温、度", with: "200")
        closeKeyboard(besides: "湯温、度")
        waitUntil("「開始」を押せず、湯温の提案が消える") { start.exists && !start.isEnabled && !element("湯温の提案").exists }
        for (text, after) in [("95", "93 ℃ に下げる"), ("90", "93 ℃ に上げる")] {
            replace("湯温、度", with: text)
            closeKeyboard(besides: "湯温、度")
            waitUntil("湯温 \(text) で、提案が「\(after)」") { value(element("湯温の提案")) == after }
        }
        XCTAssertTrue(start.isEnabled)
        replace("湯温、度", with: "93")
        closeKeyboard(besides: "湯温、度")
        waitUntil("湯温の提案だけが消え、挽き目の提案と反映のボタンは残る") {
            !element("湯温の提案").exists && element("挽き目の提案").exists && button("提案を反映").exists
        }
        replace(grind, with: "17")
        closeKeyboard(besides: grind)
        waitUntil("挽き目の提案と反映のボタンが消える") { !element("挽き目の提案").exists && !button("提案を反映").exists }
        XCTAssertEqual(settled(start), footer, "提案が消えても「開始」の位置と大きさが変わらない")
        replace(grind, with: "18")
        closeKeyboard(besides: grind)
        waitUntil("挽き目の提案と反映のボタンが戻る") { value(element("挽き目の提案")) == "17 クリック に下げる" && button("提案を反映").exists }
        tap(button("提案を反映"))
        waitUntil("挽き目と湯温が提案の値で、反映のボタンと値の予告が消える") {
            value(field(grind)) == "17" && value(field("湯温、度")) == "93"
                && !button("提案を反映").exists && !element("挽き目の提案").exists && !element("湯温の提案").exists
        }
    }

    /// タイマーの条件の数字は、キーボードを出したまま次の欄を押して続けて入れられる。欄を移るあいだキーボードは閉じず、入力中の欄はキーボードの上に見え、どの欄も打ったとおりの値になる。
    func testTimerConditionFieldsInSequence() throws {
        try launch(Sample.empty)
        settled(button("開始"))
        let entries = zip(conditionLabels, ["15", "250", "18", "92"])
        for (index, (label, text)) in entries.enumerated() {
            let target = field(label)
            tap(target)
            waitUntil("「\(label)」が入力中") {
                XCTAssertTrue(index == 0 || app.keyboards.count > 0, "「\(label)」へ移るあいだにキーボードが閉じた")
                return (target.value(forKey: "hasKeyboardFocus") as? Bool) == true
            }
            // 1 字ずつ typeText を呼び、人が続けて押せる間隔（0.3 秒ほど）で打つ。文字列をまとめて渡すと数十ミリ秒おきに打ち、空の欄の 1 字目の直後の字が入らないことがある。
            for character in text { target.typeText(String(character)) }
            XCTAssertLessThanOrEqual(settled(target).maxY, app.keyboards.firstMatch.frame.minY, label)
            XCTAssertEqual(value(target), text, label)
        }
        closeKeyboard(besides: conditionLabels[conditionLabels.count - 1])
        let start = button("開始")
        settled(start)
        XCTAssertTrue(start.isEnabled)
        for (label, text) in entries { XCTAssertEqual(value(field(label)), text, label) }
    }

    /// 欄の末尾を押し、今の値を消して text に入れ替える。消す字と打つ字は 1 字ずつ typeText を呼び、人が続けて押せる間隔で打つ。
    /// 時刻の欄は 1 字消すと数字が 1 桁減るので、値が空になるまで消す。
    func replace(_ label: String, with text: String) {
        let target = field(label)
        reveal(target)
        settled(target)
        target.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        waitForKeyboard(true)
        for _ in 0..<value(target).count where !value(target).isEmpty { target.typeText(XCUIKeyboardKey.delete.rawValue) }
        for character in text { target.typeText(String(character)) }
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
        XCTAssertTrue(button("ゆう").isSelected)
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
        waitUntil("「はるか」が選ばれている") { button("はるか").isSelected }
        XCTAssertEqual(value(field("はるかのメモ")), "もう少し甘いと好き")
        XCTAssertTrue(field("メモ").isEnabled)
    }

    // MARK: データの移行

    /// 版 1 のデータが、いまの版へ欠けずに移る。
    func testMigrationFromVersion1() throws {
        try launch(Sample.full + Sample.running)
        settled(button("終了して保存"))
        XCTAssertTrue(value(element("使う豆")).hasPrefix("イルガチェフェ G1"), value(element("使う豆")))
        XCTAssertGreaterThan(try Sample.version(), 1)
        openTab("豆")
        settled(button("豆を追加"))
        for bean in ["イルガチェフェ G1。架空珈琲店", "サンプルブレンド。架空珈琲店", "サンタ・ロサ。サンプル焙煎所", "ニエリ AA。サンプル焙煎所", "ブラジル ショコラ。架空珈琲店"] {
            XCTAssertTrue(element(containing: bean).exists, bean)
        }
        openTab("記録")
        settled(button("記録を追加"))
        let expected = [
            "イルガチェフェ G1。架空珈琲店。豆 15 g、湯 250 g、3:05。味わい、酸味",
            "サンタ・ロサ。サンプル焙煎所。豆 20 g、湯 320 g、3:30。味わい、濃い、苦味",
            "サンプルブレンド。架空珈琲店。豆 15 g、湯 240 g、2:50。味わい、薄い",
            "ニエリ AA。サンプル焙煎所。豆 16 g、湯 260 g、3:20。味わい、未記録",
            "豆なし。豆 未設定、湯 未設定、2:30。味わい、どちらもちょうどいい",
            "イルガチェフェ G1。架空珈琲店。豆 15 g、湯 250 g、3:10。味わい、未記録",
            "ブラジル ショコラ。架空珈琲店。豆 18 g、湯 300 g、3:40。味わい、薄い、苦味",
            "サンタ・ロサ。サンプル焙煎所。豆 20 g、湯 320 g、3:25。味わい、濃い、酸味",
        ]
        // 行の読み上げは「日時。」のあとに内容が続く。
        XCTAssertEqual(records.allElementsBoundByIndex.map { $0.label.drop { $0 != "。" }.dropFirst() }.map(String.init), expected)
        openRecord("サンプルブレンド")
        XCTAssertEqual(value(button("そうた")), "苦味")
        XCTAssertEqual(value(button("みなみ")), "薄い、酸味")
        for (label, shown) in [("2 投目の注ぎ始めの時刻", "0:45"), ("2 投目の注ぎ終わりの時刻", "1:00"), ("2 投目の累計湯量、グラム", "150")] {
            XCTAssertEqual(value(field(label)), shown, label)
        }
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
            // 条件の欄に入力中のところと、誤りのある欄を出したところを撮る。
            type("1", into: "豆量、グラム")
            capture("timer-typing", showing: field("豆量、グラム"))
            // 文字が大きいと次の欄がキーボードの下に隠れ、キーボードの上では本文を送れないので、先に閉じる。
            closeKeyboard(besides: "豆量、グラム")
            replace("湯温、度", with: "200")
            closeKeyboard(besides: "湯温、度")
            capture("timer-error", showing: field("湯温、度"))
            openTab("記録")
            capture("records", showing: button("記録を追加"))
            captureDetail("record", footer: "確定")
            app.terminate()
            app.launch()
            openTab("豆")
            capture("beans", showing: button("豆を追加"))
            captureDetail("bean", footer: "保存")
            // 提案の出る見本の豆で計測に入り、2 投目を注ぎ始めたところを撮る。
            app.terminate()
            app.launch()
            let start = settled(button("開始"))
            waitUntil("提案の出る豆を選んでいる") { value(element("使う豆")).hasPrefix("イルガチェフェ G1") && element("次の一杯").exists }
            tap("開始")
            tap("1 投目の注ぎ終わり")
            tap("2 投目の注ぎ始め")
            capture("running", showing: button("2 投目の注ぎ終わり"))
            assertAligned(pour: settled(button("2 投目の注ぎ終わり")), finish: settled(button("終了して保存")), start: start)
            assertShown([element(containing: "経過時間"), element("2 投目")], above: button("2 投目の注ぎ終わり"))
            // 終了して、抽出の確定が出たところと、抽出の内容の欄に入力中のところ、誤りのある欄を出したところを撮る。
            tap("終了して保存")
            capture("finished", showing: button("確定"))
            assertShown([field("総抽出時間"), field("2 投目の注ぎ始めの時刻")], above: button("確定"))
            type("1", into: "1 投目の累計湯量、グラム")
            capture("finished-typing", showing: field("1 投目の累計湯量、グラム"))
            closeKeyboard(besides: "1 投目の累計湯量、グラム")
            replace("1 投目の注ぎ始めの時刻", with: "50")
            closeKeyboard(besides: "1 投目の注ぎ始めの時刻")
            capture("finished-error", showing: field("1 投目の注ぎ終わりの時刻"))
            // 誤りを直して確定し、味の評価のページが出たところと、メモに入力中のところ、終わり（メモ）を撮る。
            replace("1 投目の注ぎ始めの時刻", with: "0")
            closeKeyboard(besides: "1 投目の注ぎ始めの時刻")
            tap("確定")
            capture("taste", showing: button("抽出に戻る"))
            assertShown([button("抽出に戻る"), button("濃い、酸味"), button("薄い、苦味")], above: button("確定"))
            type("香りが強い\n後味が甘い", into: "メモ")
            capture("taste-typing", showing: field("メモ"))
            closeKeyboard(besides: "メモ")
            reveal(field("メモ"))
            scroll(app.frame.height * 0.4)
            capture("taste-end", showing: button("確定"))
        }
    }
}
