import XCTest

/// 主な操作のテスト。1 つずつがデータを入れ直して始まるので、どれだけを選んでも、どの順でも流せる。
final class BrewiaUITests: AppTestCase {
    /// 図の 9 つの位置の読み上げ。上の行から、左から順。
    let tastes = [["濃い、酸味", "濃い", "濃い、苦味"], ["酸味", "どちらもちょうどいい", "苦味"], ["薄い、酸味", "薄い", "薄い、苦味"]]

    var records: XCUIElementQuery { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "。豆 ")) }
    /// 豆の行。豆を選ぶ面と記録の絞り込みの選択肢で、見本のロースターを持つもの。
    var beans: XCUIElementQuery { app.buttons.matching(NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@", "。架空珈琲店。", "。サンプル焙煎所。")) }
    var selectedTastes: [String] { tastes.joined().filter { button($0).isSelected } }

    func openRecord(_ bean: String, file: StaticString = #filePath, line: UInt = #line) {
        openRecords(file: file, line: line)
        tap(element(containing: bean), file: file, line: line)
        settledRecord(file: file, line: line)
    }

    /// 記録の一覧の先頭の行が、suffix で終わる。一覧は読み直すまで前の内容を出しているので、書き換えのあとは、これで待ってから押す。
    func firstRecordEnds(_ suffix: String) -> Bool { records.firstMatch.exists && records.firstMatch.label.hasSuffix(suffix) }

    /// 記録の画面が開いて止まるのを待つ。書き換えるまで「確定」はない。
    func settledRecord(file: StaticString = #filePath, line: UInt = #line) {
        settled(button("この抽出の記録を削除"), file: file, line: line)
        settled(button("どちらもちょうどいい"), file: file, line: line)
        XCTAssertFalse(button("確定").exists, "書き換えるまで「確定」は出ない", file: file, line: line)
    }

    /// マイページのゲストの行を押して、その人の画面へ移る。
    func openPerson(_ name: String, file: StaticString = #filePath, line: UInt = #line) {
        reveal(button(name))
        tap(button(name), file: file, line: line)
        settled(button("\(name)を削除"), file: file, line: line)
    }

    /// マイページを開き、「使い方」を押す。byLink は、入口のアイコンがない画面から。
    func replayTips(byLink: Bool = false, file: StaticString = #filePath, line: UInt = #line) {
        if byLink { openMyPageByLink(file: file, line: line) } else { openMyPage(file: file, line: line) }
        reveal(button("使い方"))
        tap("使い方", file: file, line: line)
    }

    /// 欄の文字をすべて消して打ち直し、キーボードの「完了」で決める。
    func rename(to name: String, file: StaticString = #filePath, line: UInt = #line) {
        type(String(repeating: XCUIKeyboardKey.delete.rawValue, count: value(field("名前")).count) + name + "\n", into: "名前", file: file, line: line)
        waitForKeyboard(false, file: file, line: line)
    }

    /// マイページの先頭にある自分の名前の欄を、押せるところまで上へ送ってから打つ。欄は画面の上の外にあっても、あると答える。
    func typeOwnName(_ text: String, file: StaticString = #filePath, line: UInt = #line) {
        let name = field("自分の名前")
        for _ in 0..<10 where !(name.exists && screen.intersects(name.frame) && name.isHittable) { scroll(-screen.height * 0.4) }
        type(text, into: "自分の名前", file: file, line: line)
    }

    /// 人を決める面で、その人の名前を押す。後ろの画面の飲んだ人の並びにも同じ名前があるので、押せる方を選ぶ。
    func choosePerson(_ name: String, file: StaticString = #filePath, line: UInt = #line) {
        settled(field("新しい名前"), file: file, line: line)
        let named = app.buttons.matching(NSPredicate(format: "label == %@", name))
        waitUntil("「\(name)」が押せる", file: file, line: line) { named.allElementsBoundByIndex.contains { $0.isHittable } }
        tap(named.allElementsBoundByIndex.first { $0.isHittable }!, file: file, line: line)
    }

    /// タイマーの使う豆を押して、豆を選ぶ面を開く。
    func openBeans(file: StaticString = #filePath, line: UInt = #line) {
        openTimer(file: file, line: line)
        tap(button("使う豆"), file: file, line: line)
        settled(button("豆を追加"), file: file, line: line)
    }

    /// 開いている豆を選ぶ面で、鉛筆を押して、中身をその豆の欄に替える。
    func editBean(_ name: String, file: StaticString = #filePath, line: UInt = #line) {
        let edit = button("\(name)を編集")
        reveal(edit)
        tap(edit, file: file, line: line)
        settled(field("名前"), file: file, line: line)
        XCTAssertEqual(value(field("名前")), name, file: file, line: line)
    }

    /// 開いている豆を選ぶ面で、鉛筆から豆を消し、一覧に戻って、その豆がなくなるのを待つ。
    func deleteBean(_ name: String, file: StaticString = #filePath, line: UInt = #line) {
        editBean(name, file: file, line: line)
        reveal(button("この豆を削除"))
        tap("この豆を削除", file: file, line: line)
        tap("削除する", file: file, line: line)
        waitUntil("面の中の一覧に戻り、「\(name)」が消える", file: file, line: line) { button("豆を追加").isHittable && !button("\(name)を編集").exists }
    }

    /// いちばん手前の面にあるボタン。後ろの面にも同じ名前のボタンがあるとき、押せる方を選ぶ。
    func frontButton(_ label: String, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        let named = app.buttons.matching(NSPredicate(format: "label == %@", label))
        waitUntil("「\(label)」が押せる", file: file, line: line) { named.allElementsBoundByIndex.contains { $0.isHittable } }
        return named.allElementsBoundByIndex.first { $0.isHittable }!
    }

    /// 要素の高さで、画面の幅の start の所から右へ、seconds 秒で length だけ引く。slant は、横に対する縦の動きの比。
    func swipeBack(from element: XCUIElement, start: CGFloat = 0.4, length: CGFloat = 160, seconds: Double = 0.4, slant: CGFloat = 0) {
        reveal(element)
        let from = CGPoint(x: app.frame.width * start, y: settled(element).midY)
        drag(from: from, to: CGPoint(x: from.x + length, y: from.y + length * slant), seconds: seconds)
    }

    // MARK: 画面の行き来と計測

    /// 用意の下の帯の、主ボタンの行全体。「開始」と、右に並ぶ「反映」を合わせた範囲。
    func mainRow(file: StaticString = #filePath, line: UInt = #line) -> CGRect {
        let start = settled(button("開始"), file: file, line: line)
        let apply = button("提案を反映")
        return apply.exists ? start.union(apply.frame) : start
    }

    /// 「開始」と、書き換えると出る記録の画面と豆の欄の「確定」が同じ位置と大きさに並ぶ。2 つの「追加」は、右に 14 pt 空けて並ぶ丸い絞り込みのボタンと合わせて、「開始」と同じ範囲に並ぶ。
    func testMainButtons() throws {
        try launch(Sample.full)
        let start = mainRow()
        func checkAdd(_ label: String, line: UInt = #line) {
            let add = settled(button(label), line: line), filter = settled(button("絞り込み"), line: line)
            XCTAssertEqual(filter.width, start.height, accuracy: 0.1, "絞り込みのボタンが丸い", line: line)
            XCTAssertEqual(filter.minX - add.maxX, 14, accuracy: 0.1, "絞り込みのボタンが「追加」の右に並ぶ", line: line)
            assertSameFrame(add.union(filter), start, "「\(label)」と絞り込みのボタンを合わせた範囲が「開始」と同じ", line: line)
        }
        openBeans()
        checkAdd("豆を追加")
        editBean("イルガチェフェ G1")
        XCTAssertFalse(button("確定").exists, "書き換えるまで「確定」は出ない")
        type("X", into: "名前")
        closeKeyboard(besides: "名前")
        assertSameFrame(settled(button("確定")), start, "「確定」が「開始」と同じ位置と大きさ")
        type(XCUIKeyboardKey.delete.rawValue, into: "名前")
        closeKeyboard(besides: "名前")
        waitUntil("元に戻すと「確定」が消える") { !button("確定").exists }
        tap("豆の一覧に戻る")
        settled(button("豆を追加"))
        tap("閉じる")
        openRecords()
        checkAdd("記録を追加")
        openRecord("イルガチェフェ")
        tap(button("濃い"))
        assertSameFrame(settled(button("確定")), start, "「確定」が「開始」と同じ位置と大きさ")
        tap(button("酸味"))
        waitUntil("元に戻すと「確定」が消える") { !button("確定").exists }
        // 総抽出時間を選ぶと、ダイヤルと一緒に押せない「確定」が出て、値を変えると押せる。
        select("総抽出時間")
        assertSameFrame(button("確定").frame, start, "ダイヤルの下の「確定」も同じ位置と大きさ")
        XCTAssertFalse(button("確定").isEnabled)
        turn("総抽出時間", by: 1)
        XCTAssertTrue(button("確定").isEnabled)
        turn("総抽出時間", by: -1)
        tap(button("総抽出時間"))
        waitUntil("ダイヤルを閉じると「確定」も消える") { !button("確定").exists && !dial("総抽出時間").exists }
        swipeBack(from: button("総抽出時間"))
        settled(button("記録を追加"))
        openTimer()
        settled(button("開始"))
    }

    /// マイページと抽出の記録は、用意のタイマーの上端から開き、山形でもスワイプでも、書き換えた条件の残ったタイマーへ戻る。計測中は入口が出ない。
    func testEntrances() throws {
        try launch(Sample.full)
        let start = settled(button("開始"))
        turn("湯量", by: 1)
        tap(element(containing: "経過時間"))
        waitUntil("ダイヤルが閉じる") { !dial("湯量").exists }
        for swipes in [false, true] {
            for (entrance, shown) in [("抽出の記録", button("記録を追加")), ("マイページ", element("これまでの味わい"))] {
                tap(button(entrance))
                settled(shown)
                if swipes { swipeBack(from: shown) } else { tap("戻る") }
                assertSameFrame(settled(button("開始")), start, "\(entrance)から、タイマーへ戻る")
                XCTAssertEqual(value(button("湯量")), "255 グラム", "書き換えた条件が残る")
            }
        }
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        waitUntil("計測中は入口がない") { !button("マイページ").exists && !button("抽出の記録").exists }
    }

    /// どの画面と面でも、上端の行が同じ位置にあり、本文がそのすぐ下の同じ位置から始まる。下から出る面では、× の位置を基準に比べる。
    /// タイマーの時計は、上端の行の下の中央にある。
    func testHeaders() throws {
        try launch(Sample.full + Sample.running)
        let back = settled(button("計測をやめる"))
        let clock = settled(element(containing: "経過時間"))
        XCTAssertGreaterThanOrEqual(clock.minY, back.maxY, "時計が上端の行の下")
        XCTAssertEqual(clock.midX, app.frame.midX, accuracy: 1, "時計が画面の中央")
        /// title は中央の見出し、label は戻るの山形、first は本文の最初の部品。inset は、first が面の内側の余白の分だけ下がる長さ。
        func check(title: String?, back label: String?, first: XCUIElement, sheet: Bool = false, inset: CGFloat = 0, line: UInt = #line) {
            let start = settled(first, line: line).minY
            let row = sheet ? settled(frontButton("閉じる", line: line), line: line) : back
            XCTAssertEqual(start, row.maxY + 8 + inset, accuracy: 1, "本文の始まり", line: line)
            if let label { XCTAssertEqual(settled(button(label), line: line).minY, row.minY, accuracy: 1, "戻るの高さ", line: line) }
            if let label { XCTAssertEqual(button(label).frame.minX, back.minX, accuracy: 1, "戻るの左端", line: line) }
            guard let title else { return }
            let headings = app.staticTexts.matching(NSPredicate(format: "label == %@", title)).allElementsBoundByIndex.filter(\.isHittable)
            guard let heading = headings.min(by: { $0.frame.minY < $1.frame.minY })?.frame else { return XCTFail("見出し「\(title)」がない", line: line) }
            XCTAssertEqual(heading.midY, row.midY, accuracy: 1, "見出しの高さ", line: line)
            XCTAssertEqual(heading.midX, app.frame.midX, accuracy: 1, "見出しが中央", line: line)
        }
        finishBrew()
        check(title: nil, back: "計測に戻る", first: button("総抽出時間"))
        tap("確定")
        check(title: "味わい", back: "抽出に戻る", first: button("自分"))
        tap("飲んだ人を追加")
        check(title: "ゲスト", back: nil, first: field("新しい名前"), sheet: true)
        tap("閉じる")
        tap("確定")
        settled(button("開始"))
        tap("使う豆")
        check(title: "豆", back: nil, first: button("なし"), sheet: true, inset: 4)
        tap("豆を追加")
        check(title: "新しい豆", back: "豆の一覧に戻る", first: field("名前"), sheet: true, inset: 8)
        tap("豆の一覧に戻る")
        editBean("イルガチェフェ G1")
        check(title: "豆", back: "豆の一覧に戻る", first: field("名前"), sheet: true, inset: 8)
        tap("閉じる")
        settled(button("開始"))
        openMyPage()
        check(title: "マイページ", back: "戻る", first: app.staticTexts["自分"].firstMatch)
        openRecords()
        check(title: "記録", back: "戻る", first: records.firstMatch, inset: 4)
        openRecords()
        tap(records.firstMatch)
        settledRecord()
        check(title: nil, back: "戻る", first: button("使う豆"))
        // 本文を終わりまで送っても、上端の行は残る。
        reveal(button("1 投目の累計湯量"))
        scroll(app.frame.height * 0.4)
        assertSameFrame(settled(button("戻る")), back, "送っても戻るの位置が変わらない")
        tap("戻る")
        openMyPage()
        openPerson("はるか")
        check(title: "ゲスト", back: "戻る", first: field("名前"))
        tap("戻る")
        openRecord("イルガチェフェ")
        tap("プリセットに登録")
        check(title: "新しいプリセット", back: nil, first: field("名前"), sheet: true)
        tap("確定")
        settledRecord()
        tap("戻る")
        openTimer()
        tap(button("プリセット"))
        check(title: "プリセット", back: nil, first: button("なし"), sheet: true, inset: 4)
        tap("イルガチェフェ G1を編集")
        check(title: "プリセット", back: "プリセットの一覧に戻る", first: field("名前"), sheet: true)
    }

    /// 見せたい要素（時計、目安の面、味わいの図）が、上の安全な範囲と下の帯の間に収まっている。
    func assertShown(_ parts: [XCUIElement], above footer: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        let bottom = settled(footer, file: file, line: line).minY
        let top = app.frame.height * 0.07
        for part in parts {
            XCTAssertTrue(part.frame.minY >= top && part.frame.maxY <= bottom, "\(part.label) の全体が見える", file: file, line: line)
        }
    }

    /// 計測中の投目のボタンと「終了」が、「開始」と同じ上端・下端に並び、2 つを合わせた左右の端が「開始」と同じ。「終了」は、右に 14 pt 空けて狭く並ぶ。
    func assertAligned(pour: CGRect, finish: CGRect, start: CGRect, file: StaticString = #filePath, line: UInt = #line) {
        for (name, frame) in [("投目のボタン", pour), ("「終了」", finish)] {
            XCTAssertEqual(frame.minY, start.minY, accuracy: 1, "\(name) の上端が「開始」と同じ", file: file, line: line)
            XCTAssertEqual(frame.maxY, start.maxY, accuracy: 1, "\(name) の下端が「開始」と同じ", file: file, line: line)
        }
        XCTAssertEqual(pour.minX, start.minX, accuracy: 1, "投目のボタンの左端が「開始」と同じ", file: file, line: line)
        XCTAssertEqual(finish.maxX, start.maxX, accuracy: 1, "「終了」の右端が「開始」と同じ", file: file, line: line)
        XCTAssertEqual(finish.minX - pour.maxX, 14, accuracy: 1, "「終了」が投目のボタンの右に、14 pt 空けて並ぶ", file: file, line: line)
        XCTAssertLessThan(finish.width, pour.width, "「終了」のほうが狭い", file: file, line: line)
    }

    /// 条件の 4 つの数字の読み上げの名前。
    let conditionLabels = ["豆量", "湯量", "挽き目", "湯温"]

    /// 「開始」を押すと、使う豆の行と条件が消え、文のない用意の円の時計は同じ位置に留まる。予定がなければ目安の面はない。抽出の確定に味わいの部分はなく、「確定」で移る味わいの画面では送らずに図の全体が見え、
    /// そこで「確定」すると次の一杯の用意が出る。用意では、条件の面が「開始」の 14 pt 上にあり、その 14 pt 上に使う豆の行がある。
    func testBrewWithoutBean() throws {
        try launch(Sample.empty)
        XCTAssertEqual(value(element("使う豆")), "なし")
        let start = mainRow()
        let clock = settled(element(containing: "経過時間"))
        XCTAssertEqual(clock.midX, app.frame.midX, accuracy: 1, "時計が画面の中央")
        tap("開始")
        let pour = settled(button("1 投目の注ぎ終わり"))
        let running = settled(element(containing: "経過時間"))
        XCTAssertEqual(running.midY, clock.midY, accuracy: 1, "「開始」の前後で時計が動かない")
        XCTAssertFalse((["使う豆"] + conditionLabels + ["目安の累計湯量"]).contains { element($0).exists }, "計測中は、時計とボタンだけ")
        XCTAssertTrue(element("注ぐ").exists)
        assertAligned(pour: pour, finish: settled(button("終了して保存")), start: start)
        tap("1 投目の注ぎ終わり")
        XCTAssertTrue(element("待つ").exists)
        tap("2 投目の注ぎ始め")
        tap("2 投目の注ぎ終わり")
        tap("3 投目の注ぎ始め")
        assertShown([element(containing: "経過時間")], above: button("3 投目の注ぎ終わり"))
        tap("終了して保存")
        settled(button("確定"))
        XCTAssertFalse(button("戻る").exists || button("この抽出の記録を削除").exists, "記録の画面を開かず、タイマーの画面のまま")
        settled(button("総抽出時間"))
        assertShown([button("総抽出時間"), button("3 投目の注ぎ始めの時刻")], above: button("確定"))
        XCTAssertFalse(button("どちらもちょうどいい").exists || field("メモ").exists || button("飲んだ人を追加").exists, "抽出の確定に味わいの部分がない")
        XCTAssertTrue(button("3 投目の注ぎ始めの時刻").exists && !button("4 投目の注ぎ始めの時刻").exists)
        tap("確定")
        settled(button("抽出に戻る"))
        assertShown([button("濃い、酸味"), button("薄い、苦味")], above: button("確定"))
        tap(button("どちらもちょうどいい"))
        assertShown([button("薄い")], above: button("確定"))
        tap("確定")
        let next = settled(button("開始"))
        XCTAssertEqual(next.minY - settled(button("湯温")).maxY, 26, accuracy: 1, "条件の面の内側の余白と、面とボタンの間")
        XCTAssertEqual(next.minY - settled(element("使う豆")).minY, 236, accuracy: 1, "使う豆の行は、条件の面の上")
        XCTAssertEqual(settled(element(containing: "経過時間")).midY, running.midY, accuracy: 1, "文がない用意の時計は、計測中と同じ位置")
        openRecords()
        waitUntil("豆なしの記録が、味わい「ちょうどいい」で 1 件だけ並ぶ") { records.count == 1 && records.firstMatch.label.contains("豆なし") && records.firstMatch.label.hasSuffix("ちょうどいい") }
    }

    /// 投目が増えても、円の時計は同じ位置で、送らずに見える。
    func testManyPours() throws {
        try launch(Sample.full + Sample.running)
        settled(button("1 投目の注ぎ終わり"))
        let top = element(containing: "経過時間").frame
        for number in 1...12 {
            if number > 1 { tap("\(number) 投目の注ぎ始め") }
            settled(button("\(number) 投目の注ぎ終わり"))
            assertShown([element(containing: "経過時間")], above: button("\(number) 投目の注ぎ終わり"))
            XCTAssertEqual(element(containing: "経過時間").frame.midY, top.midY, accuracy: 1, "時計の位置が変わらない")
            tap("\(number) 投目の注ぎ終わり")
        }
    }

    /// 終了して抽出を確定したら、味わいの画面で飲んだ人を足せる。図の上を左へ引いても、味わいの画面のまま。
    /// 何も書かずに「確定」すると次の一杯の用意に戻り、味わいはあとから記録の画面で書ける。
    func testTasteAfterFinish() throws {
        try startServer()
        try launch(Sample.full + Sample.running)
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        XCTAssertTrue(field("メモ").exists)
        reveal(button("飲んだ人を追加"))
        tap("飲んだ人を追加")
        type("ゆう", into: "新しい名前")
        tap(button("追加"))
        settled(button("リンクを送る"))
        tap("閉じる")
        settled(button("ゆう"))
        XCTAssertTrue(button("ゆう").isSelected)
        reveal(button("薄い"))
        var from = "どちらもちょうどいい"
        for taste in ["苦味", "酸味"] {
            dragBall(from: from, to: taste, seconds: 1)
            waitUntil("丸を引いて「\(taste)」を選ぶ") { selectedTastes == [taste] }
            XCTAssertTrue(button("確定").isHittable && button("抽出に戻る").exists && !button("記録を追加").exists, "味わいの画面のまま")
            from = taste
        }
        // 選んだ味わいを取り消し、何も書いていない状態で確定する。
        tap(button("酸味"))
        waitUntil("味わいが取り消されている") { selectedTastes == [] }
        tap("確定")
        settled(button("開始"))
        waitUntil("前回の味わいの印が出る") { element("前回の味わい").exists }
        XCTAssertFalse(button("前回の味わい").exists, "前回の味わいの印は、押すと豆を選ぶ面の一部")
        XCTAssertEqual(value(element("前回の味わい")), "未記録")
        XCTAssertTrue(element("前回の味わいを入力すると、次の一杯を提案します").exists)
        openRecords()
        waitUntil("終了した抽出が、味わい未記録で先頭に並ぶ") { firstRecordEnds("味わい、未記録") }
        tap(records.firstMatch)
        tap(button("どちらもちょうどいい"))
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("あとから書いた味わいが一覧に出る") { records.firstMatch.label.hasSuffix("ちょうどいい") }
    }

    /// 味わいの画面で味わいを選んで「確定」すると、次の一杯の用意に、その味わいの印と提案が出る。
    /// 移る途中で「開始」を押しても、ほかの画面を開いても、アプリが裏に回っても、用意か計測中の正しい画面で終わり、抽出は 1 件だけ増える。
    func testNextCupAfterTaste() throws {
        for interruption in ["", "開始", "記録", "裏"] {
            try launch(Sample.full + Sample.running)
            finishBrew()
            tap("確定")
            settled(button("抽出に戻る"))
            tap(button("濃い"))
            tap("確定")
            switch interruption {
            case "開始":
                waitUntil("「開始」が出る") { button("開始").exists }
                button("開始").tap()
                settled(button("1 投目の注ぎ終わり"))
                XCTAssertFalse(element("使う豆").exists || element("前回の味わい").exists || button("提案を反映").exists, "計測中は、用意の面と反映を出さない")
            case "記録":
                openRecords()
                openTimer()
            case "裏":
                XCUIDevice.shared.press(.home)
                app.activate()
            default: break
            }
            if interruption != "開始" {
                settled(button("開始"))
                waitUntil("前回の味わいの印と提案が出る") { value(element("前回の味わい")) == "濃い" && button("提案を反映").isHittable }
                XCTAssertTrue(value(element("次の一杯")).contains("前回は濃かった"), value(element("次の一杯")))
            }
            // 計測中は記録への入口がないので、リンクで開く。
            if interruption == "開始" { openRecordsByLink() } else { openRecords() }
            waitUntil("見本の 8 件に、終了した抽出の 1 件が加わる") { records.count == 9 }
            XCTAssertTrue(records.firstMatch.label.hasSuffix("味わい、濃い"), records.firstMatch.label)
        }
    }

    /// 味わいの画面で書いている間に記録の画面で同じ抽出を確定すると、味わいの画面のままその内容が見え、タイマーの「確定」で消えない。
    func testTasteEditedOnBothScreens() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        type("タイマーで書いた", into: "メモ")
        tap(x: 6, y: settled(button("酸味")).midY)
        waitForKeyboard(false)
        openRecordsByLink()
        waitUntil("終了した抽出が、味わい未記録で先頭に並ぶ") { firstRecordEnds("味わい、未記録") }
        tap(records.firstMatch)
        tap(button("濃い"))
        tap("確定")
        settled(button("記録を追加"))
        openTimer()
        waitUntil("記録の画面で書いた味わいがタイマーにも見える") { selectedTastes == ["濃い"] }
        XCTAssertTrue(button("抽出に戻る").exists, "味わいの画面のまま")
        XCTAssertEqual(value(field("メモ")), "タイマーで書いた")
        tap("確定")
        settled(button("開始"))
        openRecords()
        waitUntil("両方で書いた記録が一覧に出る") { records.firstMatch.label.hasSuffix("濃い") }
        tap(records.firstMatch)
        settledRecord()
        XCTAssertEqual(value(field("メモ")), "タイマーで書いた")
    }

    /// 抽出の確定で豆を選び直すか登録すると、ほかの書き換えと一緒に「確定」で保存され、次の一杯の初めの豆と条件と提案がその豆のものになる。
    /// 確定する前に記録の画面で同じ抽出を書き換えても、選んだ豆は残り、記録の画面で書いた内容も消えない。
    func testChangeBeanAfterFinish() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        tap("使う豆")
        tap(element(containing: "サンタ・ロサ"))
        waitUntil("選び直した豆が出る") { button("確定").isHittable && value(element("使う豆")).hasPrefix("サンタ・ロサ") }
        openRecordsByLink()
        waitUntil("見本の 8 件に、終了した抽出の 1 件が加わる") { records.count == 9 }
        XCTAssertTrue(records.firstMatch.label.contains("イルガチェフェ G1"), "確定するまで保存されない")
        tap(records.firstMatch)
        turn("湯温", by: -3)
        tap("確定")
        settled(button("記録を追加"))
        openTimer()
        settled(button("確定"))
        XCTAssertTrue(value(element("使う豆")).hasPrefix("サンタ・ロサ"))
        waitUntil("記録の画面で書き換えた湯温が出る") { value(button("湯温")) == "89 度" }
        tap("確定")
        settled(button("抽出に戻る"))
        tap(button("濃い"))
        tap("抽出に戻る")
        openNewBean()
        type("登録した豆", into: "名前")
        closeKeyboard(besides: "名前")
        tap("確定")
        waitUntil("登録した豆が選ばれる") { button("計測に戻る").isHittable && value(element("使う豆")) == "登録した豆" }
        tap("確定")
        settled(button("抽出に戻る"))
        tap("確定")
        settled(button("開始"))
        waitUntil("次の一杯が、登録した豆から始まる") { value(element("使う豆")) == "登録した豆" && value(element("前回の味わい")) == "濃い" }
        XCTAssertEqual(value(button("湯温")), "89 度")
        openRecords()
        waitUntil("登録した豆と味わいが一覧に出る") { firstRecordEnds("味わい、濃い") && records.firstMatch.label.contains("登録した豆") }
        XCTAssertEqual(records.count, 9, "見本の 8 件に、終了した抽出の 1 件が加わる")
    }

    /// 味わいを書いている抽出を記録の画面で削除すると、タイマーは次の一杯の用意に戻っている。
    func testDeleteWhileTasting() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        openRecordsByLink()
        waitUntil("見本の 8 件に、終了した抽出の 1 件が加わる") { records.count == 9 }
        tap(records.firstMatch)
        tap("この抽出の記録を削除")
        tap("削除する")
        settled(button("記録を追加"))
        openTimer()
        settled(button("開始"))
        XCTAssertFalse(button("抽出に戻る").exists || button("計測に戻る").exists)
    }

    /// 計測中の画面で「終了」し、抽出の確定の画面が止まるのを待つ。
    func finishBrew() {
        tap("終了して保存")
        settled(button("確定"))
        settled(button("総抽出時間"))
    }

    /// 「終了」のあと、タイマーの画面のまま、総抽出時間・投目の時刻と累計湯量・条件をダイヤルで直し、「確定」で直した内容を保存して味わいの画面へ移り、そこで「確定」すると次の一杯の用意に戻る。
    func testEditBrewAfterFinish() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        // 計った時間は毎回違うので、未計測に戻し、始まりの値（3:00）から動かす。
        clear("総抽出時間")
        XCTAssertEqual(value(button("総抽出時間")), "未計測")
        turn("総抽出時間", by: 5)
        turn("1 投目の注ぎ始めの時刻", by: 2)
        // 注ぎ終わりの始まりの値は、注ぎ始めの 30 秒後。
        clear("1 投目の注ぎ終わりの時刻")
        turn("1 投目の注ぎ終わりの時刻", by: -1)
        // 最後の投目の累計湯量の始まりの値は、湯量（250 g）。
        turn("1 投目の累計湯量", by: -2)
        turn("湯温", by: -2)
        let expected = ["総抽出時間": "3 分 5 秒", "1 投目の注ぎ始めの時刻": "10 秒", "1 投目の注ぎ終わりの時刻": "35 秒", "1 投目の累計湯量": "248 グラム", "湯温": "90 度"]
        for (label, shown) in expected { XCTAssertEqual(value(button(label)), shown, label) }
        XCTAssertFalse(button("戻る").exists || button("この抽出の記録を削除").exists, "記録の画面を開かず、タイマーの画面のまま")
        tap("確定")
        settled(button("抽出に戻る"))
        tap("確定")
        settled(button("開始"))
        openRecords()
        waitUntil("終了した抽出が、味わい未記録で先頭に並ぶ") { firstRecordEnds("味わい、未記録") }
        tap(records.firstMatch)
        settledRecord()
        for (label, shown) in expected { XCTAssertEqual(value(button(label)), shown, label) }
    }

    /// 「終了」の保存に失敗すると、時計が止まり、下の帯が「開始」と同じ位置の「保存を再試行」だけになる。押し直すと、終了したときの時間で保存される。
    func testRetryAfterFailedFinish() throws {
        try launch(Sample.full)
        let start = mainRow()
        tap("開始")
        settled(button("終了して保存"))
        try Sample.locked {
            tap("終了して保存")
            Thread.sleep(forTimeInterval: 1)
            shot("finish-waiting")
            waitUntil("失敗を知らせる", timeout: 30) { button("閉じる").exists }
            tap("閉じる")
            assertSameFrame(settled(button("保存を再試行")), start, "「保存を再試行」が「開始」と同じ位置と大きさ")
            XCTAssertFalse(button("終了して保存").exists || button("1 投目の注ぎ終わり").exists, "計測中のボタンが残っていない")
            XCTAssertTrue(element("終了時の経過時間").exists)
            shot("retry")
        }
        let stopped = element(containing: "経過時間 ").label
        tap("保存を再試行")
        settled(button("確定"))
        let seconds = Int(stopped.suffix(2))!
        let saved = Int(value(button("総抽出時間")).filter(\.isNumber))!
        XCTAssertTrue(saved == seconds || saved == seconds + 1, "終了したときの時間（四捨五入）で保存される: \(stopped) と \(saved)")
    }

    /// 「終了」の保存に失敗したあと、山形を押すと、確認なしに計測中へ戻り、時計も投目も続く。
    func testResumeAfterFailedFinish() throws {
        try launch(Sample.full)
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        try Sample.locked {
            tap("終了して保存")
            waitUntil("失敗を知らせる", timeout: 30) { button("閉じる").exists }
            tap("閉じる")
            settled(button("保存を再試行"))
        }
        tap("計測に戻る")
        settled(button("1 投目の注ぎ終わり"))
        XCTAssertFalse(element("終了時の経過時間").exists || button("保存を再試行").exists)
        let clock = element(containing: "経過時間 ").label
        waitUntil("時計が進む") { element(containing: "経過時間 ").label != clock }
        tap("1 投目の注ぎ終わり")
        tap("終了して保存")
        settled(button("総抽出時間"))
        openRecordsByLink()
        waitUntil("見本の 8 件に、終了した抽出の 1 件が加わる") { records.count == 9 }
    }

    /// 豆が読み込めないときは、タイマーと記録の画面の真ん中に 1 文、主ボタンの位置に「もう一度読み込む」だけが出て、読めるようになればそこから続けられる。消された記録は、見つからないと伝える。
    func testLoadFailure() throws {
        try launch(Sample.full)
        let start = mainRow()
        app.terminate()
        try Sample.update("UPDATE beans SET country = 'nowhere' WHERE id = 1;")
        app.launch()
        let retry = button("もう一度読み込む")
        for (entrance, message) in [(nil, "タイマーを読み込めませんでした。"), ("抽出の記録", "記録を読み込めませんでした。")] as [(String?, String)] {
            if let entrance { tap(button(entrance)) }
            waitUntil("読み込めないと伝える") { element(message).exists }
            assertSameFrame(settled(retry), start, "\(entrance ?? "タイマー") の「もう一度読み込む」が「開始」と同じ位置と大きさ")
            XCTAssertEqual(element(message).frame.midX, app.frame.midX, accuracy: 1)
            shot("failure-\(message)")
        }
        try Sample.update("UPDATE beans SET country = 'ethiopia' WHERE id = 1;")
        tap(retry)
        settled(button("記録を追加"))
        app.open(URL(string: "brewia://records/99")!)
        waitUntil("見つからないと伝える") { element("この記録は見つかりません。").exists }
        XCTAssertFalse(retry.exists)
        tap("戻る")
        openTimer()
        settled(button("開始"))
    }

    // MARK: 計測をやめる・計測に戻る

    /// 計測中の山形で確かめたあとに用意へ戻り、豆と条件は開始する前のまま、記録は増えない。
    func testAbandonBrew() throws {
        try launch(Sample.full)
        let clock = settled(element(containing: "経過時間"))
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        XCTAssertEqual(element(containing: "経過時間").frame.midY, clock.midY, accuracy: 1, "文がなければ、「開始」の前後で時計の位置が変わらない")
        tap("計測をやめる")
        tap("やめる")
        settled(button("開始"))
        tap("使う豆")
        tap(element(containing: "サンタ・ロサ"))
        settled(button("開始"))
        turn("豆量", by: 1)
        let bean = value(element("使う豆")), weight = value(button("豆量")), apply = settled(button("提案を反映"))
        tap("開始")
        tap("1 投目の注ぎ終わり")
        tap("2 投目の注ぎ始め")
        settled(button("2 投目の注ぎ終わり"))
        tap("計測をやめる")
        settled(element("計測をやめますか？"))
        shot("abandon")
        tap("続ける")
        settled(button("2 投目の注ぎ終わり"))
        tap("計測をやめる")
        tap("やめる")
        settled(button("開始"))
        XCTAssertFalse(button("計測をやめる").exists || button("2 投目の注ぎ終わり").exists)
        XCTAssertEqual(value(element("使う豆")), bean)
        XCTAssertEqual(value(button("豆量")), weight)
        assertSameFrame(settled(button("提案を反映")), apply, "「反映」が開始する前と同じ位置と大きさ")
        XCTAssertTrue(element(containing: "経過時間").label.hasSuffix("0:00"), element(containing: "経過時間").label)
        openRecords()
        settled(records.firstMatch)
        XCTAssertEqual(records.count, 8)
        app.terminate()
        app.launch()
        settled(button("開始"))
    }

    /// 抽出の確定の山形で確かめたあとに計測中へ戻り、注いでいた投目は注いでいる途中に、時計は続きになる。味わいを書いたあとでも戻れて、もう一度終了すると記録は 1 件だけになる。
    func testResumeBrew() throws {
        try launch(Sample.full + Sample.running)
        settled(button("1 投目の注ぎ終わり"))
        finishBrew()
        let finished = Int(value(button("総抽出時間")).filter(\.isNumber))!
        turn("湯温", by: -3)
        tap("確定")
        tap(button("濃い"))
        swipeBack(from: button("酸味"))
        settled(button("総抽出時間"))
        tap("計測に戻る")
        settled(element("計測に戻りますか？"))
        shot("resume")
        tap("キャンセル")
        settled(button("総抽出時間"))
        XCTAssertEqual(value(button("湯温")), "89 度")
        tap("計測に戻る")
        tap(app.alerts.buttons["計測に戻る"])
        settled(button("1 投目の注ぎ終わり"))
        let clock = element(containing: "経過時間 ").label
        XCTAssertGreaterThan(Int(clock.filter(\.isNumber))!, finished, "時計は止まらずに続いている")
        openRecordsByLink()
        XCTAssertEqual(records.count, 8, "保存した抽出が消えている")
        openTimer()
        finishBrew()
        XCTAssertEqual(value(button("湯温")), "92 度", "抽出の確定で書いたものは消える")
        tap("確定")
        settled(button("抽出に戻る"))
        XCTAssertEqual(selectedTastes, [], "前に書いた味わいは消えている")
        tap("確定")
        settled(button("開始"))
        openRecords()
        waitUntil("見本の 8 件に、終了した抽出の 1 件が加わる") { records.count == 9 }
    }

    /// 「終了」のあと、投目の時刻の前後を逆にするか、累計湯量を湯量より多くすると、「確定」を押せない。直すと押せる。
    /// 誤りを示すのはその数字の色と読み上げのヒントで（XCUITest はヒントを読めないので、画像 finished-error に残す）、画面に理由の文は出さない。
    func testFinishedNumberErrors() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        let confirm = button("確定")
        // 1 投目の注ぎ始めを、注ぎ終わり（0:00 か 0:05）より後の 0:20 にする。
        turn("1 投目の注ぎ始めの時刻", by: 4)
        waitUntil("「確定」を押せない") { confirm.exists && !confirm.isEnabled }
        turn("1 投目の注ぎ終わりの時刻", by: 5)
        waitUntil("「確定」を押せる") { confirm.isEnabled }
        // 累計湯量の始まりの値は、湯量と同じ 250 g。
        turn("1 投目の累計湯量", by: 1)
        waitUntil("「確定」を押せない") { confirm.exists && !confirm.isEnabled }
        turn("1 投目の累計湯量", by: -1)
        waitUntil("「確定」を押せる") { confirm.isEnabled }
        tap(confirm)
        settled(button("抽出に戻る"))
        tap(confirm)
        settled(button("開始"))
    }

    /// 「終了」のあと、数字を書き換えている途中でアプリを閉じて開き直すと、タイマーは計測前で、抽出は「終了」の時点の内容で記録に 1 件ある。
    func testCloseWhileEditingAfterFinish() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        turn("湯温", by: -2)
        app.terminate()
        app.launch()
        settled(button("開始"))
        openRecords()
        waitUntil("見本の 8 件に、終了した抽出の 1 件が加わり、先頭が味わい未記録") { records.count == 9 && firstRecordEnds("味わい、未記録") && records.firstMatch.label.contains("イルガチェフェ G1") }
        tap(records.firstMatch)
        settledRecord()
        XCTAssertEqual(value(button("湯温")), "92 度")
    }

    /// 抽出の確定で直して「確定」したあと、味わいの画面で何も書かずにアプリを閉じて開き直すと、タイマーは計測前で、抽出は直した内容で記録に 1 件あり、
    /// 味わいは未記録で、記録の画面であとから書ける。
    func testCloseOnTastePage() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        turn("湯温", by: -3)
        tap("確定")
        settled(button("抽出に戻る"))
        app.terminate()
        app.launch()
        settled(button("開始"))
        openRecords()
        waitUntil("見本の 8 件に、終了した抽出の 1 件が加わり、先頭が味わい未記録") { records.count == 9 && firstRecordEnds("味わい、未記録") && records.firstMatch.label.contains("イルガチェフェ G1") }
        tap(records.firstMatch)
        settledRecord()
        XCTAssertEqual(value(button("湯温")), "89 度")
        tap(button("どちらもちょうどいい"))
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("あとから書いた味わいが一覧に出る") { records.firstMatch.label.hasSuffix("ちょうどいい") }
    }

    /// 味わいの画面から、右へのスワイプでも山形でも、確認なしに抽出の確定へ戻り、直した値が残る。もう一度直して「確定」すると、味わいの画面で選んだ図とメモが残り、
    /// 最後の「確定」で両方の内容が記録に残る。
    func testBackFromTastePage() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        turn("湯温", by: -3)
        tap("確定")
        settled(button("抽出に戻る"))
        tap(button("濃い"))
        waitUntil("「濃い」が選ばれている") { selectedTastes == ["濃い"] }
        type("戻っても残る", into: "メモ")
        tap(x: 6, y: settled(button("酸味")).midY)
        waitForKeyboard(false)
        // 丸は「濃い」にあるので、図の上でも、丸のない高さから引けば戻る。
        swipeBack(from: button("薄い"))
        settled(button("湯温"))
        XCTAssertFalse(button("破棄して戻る").exists, "破棄の確認を出さない")
        XCTAssertEqual(value(button("湯温")), "89 度")
        turn("湯温", by: -1)
        tap("確定")
        settled(button("抽出に戻る"))
        waitUntil("選んだ図が残っている") { selectedTastes == ["濃い"] }
        XCTAssertEqual(value(field("メモ")), "戻っても残る")
        tap("抽出に戻る")
        settled(button("湯温"))
        tap("確定")
        settled(button("抽出に戻る"))
        tap("確定")
        settled(button("開始"))
        openRecords()
        waitUntil("終了した抽出が、味わい「濃い」で先頭に並ぶ") { firstRecordEnds("味わい、濃い") }
        tap(records.firstMatch)
        settledRecord()
        XCTAssertEqual(value(button("湯温")), "88 度")
        XCTAssertEqual(selectedTastes, ["濃い"])
        XCTAssertEqual(value(field("メモ")), "戻っても残る")
    }

    // MARK: 豆

    func testAddAndEditBean() throws {
        try launch(Sample.empty)
        openNewBean()
        type("テスト豆", into: "名前")
        closeKeyboard(besides: "名前")
        tap(button("生産国"))
        assertAreas([("アフリカ・中東", ["イエメン", "ルワンダ"]), ("中南米", ["エクアドル", "メキシコ"]), ("アジア・太平洋", ["インド", "ラオス"])])
        tap("エチオピア")
        tap("確定")
        waitUntil("登録した豆が選ばれる") { button("開始").isHittable && value(element("使う豆")) == "テスト豆、エチオピア" }
        openBeans()
        editBean("テスト豆")
        XCTAssertEqual(value(button("生産国")), "エチオピア")
        type("2", into: "名前")
        type("テスト焙煎所", into: "ロースター")
        closeKeyboard(besides: "ロースター")
        tap("確定")
        settled(element(containing: "テスト豆2。テスト焙煎所。エチオピア"))
    }

    /// 面で豆を直すと、一覧と使う豆に出て、書き換えた条件が残る。ほかの豆を消しても、選んでいる豆は変わらない。選んでいる豆を消すと、面は一覧のまま、別の豆が選ばれる。
    func testEditSelectedBean() throws {
        try launch(Sample.full)
        turn("湯温", by: 1)
        tap(button("湯温"))
        let temperature = value(button("湯温"))
        openBeans()
        editBean("イルガチェフェ G1")
        type("2", into: "名前")
        closeKeyboard(besides: "名前")
        tap("確定")
        settled(button("イルガチェフェ G12を編集"))
        deleteBean("ニエリ AA")
        tap("閉じる")
        settled(button("開始"))
        XCTAssertTrue(value(element("使う豆")).hasPrefix("イルガチェフェ G12"), value(element("使う豆")))
        XCTAssertEqual(value(button("湯温")), temperature, "書き換えた条件が残る")
        openBeans()
        deleteBean("イルガチェフェ G12")
        XCTAssertEqual(beans.count, 3)
        tap("閉じる")
        settled(button("開始"))
        XCTAssertFalse(value(element("使う豆")).hasPrefix("イルガチェフェ"), value(element("使う豆")))
    }

    /// 生産国の面で、地域の見出しが、そこにある国の初めと終わりを続けて従え、この順で並び、どの地域にも入らないブレンドが最後に来る。
    func assertAreas(_ areas: [(name: String, ends: [String])], file: StaticString = #filePath, line: UInt = #line) {
        settled(button(areas[0].ends[0]), file: file, line: line)
        let headings = ["アフリカ・中東", "中南米", "アジア・太平洋"].filter { element($0).exists }
        XCTAssertEqual(headings, areas.map(\.name), "国のある地域だけを出す", file: file, line: line)
        let places = areas.flatMap { [element($0.name)] + $0.ends.map { button($0) } } + [button("ブレンド")]
        for (above, below) in zip(places, places.dropFirst()) where above.label != below.label {
            XCTAssertLessThan(above.frame.maxY - below.frame.minY, 1, "\(above.label) の下に \(below.label)", file: file, line: line)
        }
    }

    /// 豆を選ぶ面は、最後に淹れた順（淹れていない豆は登録した時刻で比べる）に並び、行が前回の味わいを持つ。
    func testBeanOrder() throws {
        try launch(Sample.full + "DELETE FROM brews WHERE bean_id = 5;")
        let expected = [
            "イルガチェフェ G1。架空珈琲店。エチオピア。ライト。前回の味わい、酸味",
            "サンタ・ロサ。サンプル焙煎所。コロンビア。フルシティ。前回の味わい、濃い、苦味",
            "サンプルブレンド。架空珈琲店。ブレンド。ミディアム。前回の味わい、薄い",
            "ニエリ AA。サンプル焙煎所。ケニア。シティ。前回の味わい、未記録",
            "ブラジル ショコラ。架空珈琲店。ブラジル。フレンチ",
        ]
        openBeans()
        XCTAssertEqual(beans.allElementsBoundByIndex.map(\.label), expected)
        // 前に淹れた豆で淹れると、その豆がいちばん上に来る。
        tap(button(expected[3]))
        tap("開始")
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        tap("確定")
        openBeans()
        waitUntil("淹れた豆がいちばん上に来る") { beans.firstMatch.label == expected[3] }
    }

    // MARK: 豆を選ぶ面からの登録

    /// 豆を選ぶ面を開き、「追加」で中身を豆の登録に替える。
    func openNewBean(file: StaticString = #filePath, line: UInt = #line) {
        tap("使う豆", file: file, line: line)
        tap("豆を追加", file: file, line: line)
        settled(field("名前"), file: file, line: line)
        XCTAssertEqual(value(field("名前")), "", "空の登録から始まる", file: file, line: line)
    }

    /// 面の上端から下へ引く。
    func swipeSheetDown() {
        let top = settled(button("閉じる"))
        drag(from: CGPoint(x: app.frame.midX, y: top.midY), to: CGPoint(x: app.frame.midX, y: app.frame.height * 0.8), seconds: 0.4)
    }

    /// タイマーの豆を選ぶ面から登録した豆が選ばれ、条件は直近の抽出の条件になる。
    /// 登録をやめると、一覧にも元の画面にも戻れ、選んでいた豆と書き換えた条件が残る。書きかけがあれば、どの戻り方でも確かめる。
    func testAddBeanFromTimer() throws {
        try launch(Sample.full)
        let start = mainRow()
        let bean = value(element("使う豆"))
        turn("湯量", by: 1)
        tap("使う豆")
        let add = settled(button("豆を追加")), filter = settled(button("絞り込み"))
        assertSameFrame(add.union(filter), start, "「追加」と絞り込みのボタンを合わせた範囲が「開始」と同じ")
        tap("豆を追加")
        assertSameFrame(settled(button("確定")), start, "「確定」が「開始」と同じ位置と大きさ")
        tap("豆の一覧に戻る")
        settled(button("豆を追加"))
        tap("豆を追加")
        settled(button("確定"))
        swipeSheetDown()
        settled(button("開始"))

        openNewBean()
        type("新しい豆", into: "名前")
        closeKeyboard(besides: "名前")
        tap(button("生産国"))
        tap("エチオピア")
        tap("豆の一覧に戻る")
        tap("続ける")
        settled(button("確定"))
        XCTAssertEqual(value(field("名前")), "新しい豆")
        XCTAssertEqual(value(button("生産国")), "エチオピア")
        tap("豆の一覧に戻る")
        tap("破棄して戻る")
        settled(button("豆を追加"))
        XCTAssertFalse(element(containing: "新しい豆").exists)
        swipeSheetDown()
        settled(button("開始"))

        openNewBean()
        type("新しい豆", into: "名前")
        swipeSheetDown()
        tap("続ける")
        settled(button("確定"))
        XCTAssertEqual(value(field("名前")), "新しい豆")
        swipeSheetDown()
        tap("破棄して戻る")
        settled(button("開始"))
        XCTAssertEqual(value(element("使う豆")), bean)
        XCTAssertEqual(value(button("湯量")), "255 グラム", "登録をやめると、書き換えた条件が残る")

        openNewBean()
        type("新しい豆", into: "名前")
        closeKeyboard(besides: "名前")
        tap("確定")
        waitUntil("登録した豆が選ばれる") { button("開始").isHittable && value(element("使う豆")) == "新しい豆" }
        XCTAssertEqual(value(button("湯量")), "250 グラム", "初めての豆は、直近の抽出の条件になる")
        XCTAssertFalse(element("次の一杯").exists || element("前回の味わいを入力すると、次の一杯を提案します").exists)
        tap("使う豆")
        settled(button("豆を追加"))
        XCTAssertTrue(button("新しい豆").isSelected, "登録した豆が一覧で選ばれている")
        tap(element(containing: "ニエリ"))
        waitUntil("ほかの豆にも選び直せる") { button("開始").isHittable && value(element("使う豆")).hasPrefix("ニエリ AA") }
        openBeans()
        settled(button("新しい豆"))
    }

    /// 記録の画面の豆を選ぶ面から登録した豆が選ばれ、確定すると残る。やめても登録しても、ほかの書き換えは残る。
    func testAddBeanFromRecord() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        let bean = value(element("使う豆"))
        tap(button("薄い"))
        openNewBean()
        type("新しい豆", into: "名前")
        tap("閉じる")
        tap("破棄して戻る")
        settled(button("確定"))
        XCTAssertEqual(value(element("使う豆")), bean)
        XCTAssertEqual(selectedTastes, ["薄い"])

        openNewBean()
        type("新しい豆", into: "名前")
        closeKeyboard(besides: "名前")
        tap("確定")
        waitUntil("登録した豆が選ばれる") { button("確定").isHittable && value(element("使う豆")) == "新しい豆" }
        XCTAssertEqual(selectedTastes, ["薄い"])
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("登録した豆の記録が、味わい「薄い」で一覧に出る") { element(containing: "新しい豆").exists && element(containing: "新しい豆").label.hasSuffix("味わい、薄い") }
    }

    /// 豆が 1 つもなくても、豆を選ぶ面に「-」の行と「追加」が出て、最初の豆を登録して選べる。
    func testAddFirstBeanFromTimer() throws {
        try launch(Sample.empty)
        XCTAssertEqual(value(element("使う豆")), "なし")
        tap("使う豆")
        settled(button("豆を追加"))
        XCTAssertTrue(button("なし").isSelected)
        tap(button("なし"))
        settled(button("開始"))
        openNewBean()
        type("最初の豆", into: "名前")
        closeKeyboard(besides: "名前")
        tap("確定")
        waitUntil("登録した豆が選ばれる") { button("開始").isHittable && value(element("使う豆")) == "最初の豆" }
    }

    /// 豆を指定せずに淹れた一杯は、味わいのいちばん上で使った豆を聞く。豆が 1 つもなければ登録の欄が直に開き、あれば一覧が開いて、選ばなくても確定できる。豆を指定した一杯では聞かない。
    func testUsedBean() throws {
        try launch(Sample.empty)
        func brewToTaste() {
            tap("開始")
            finishBrew()
            tap("確定")
            settled(button("抽出に戻る"))
        }
        brewToTaste()
        XCTAssertEqual(value(element("使った豆")), "なし")
        assertShown([element("使った豆"), button("濃い、酸味"), button("薄い、苦味")], above: button("確定"))
        tap("使った豆")
        settled(field("名前"))
        XCTAssertFalse(button("豆の一覧に戻る").exists, "戻る一覧がない")
        type("最初の豆", into: "名前")
        tap("閉じる")
        tap("続ける")
        tap(frontButton("確定"))
        waitUntil("登録した豆が欄に出る") { button("抽出に戻る").isHittable && value(element("使った豆")) == "最初の豆" }
        tap("確定")
        settled(button("開始"))
        XCTAssertEqual(value(element("使う豆")), "最初の豆")
        openRecords()
        waitUntil("登録した豆の記録になる") { records.count == 1 && records.firstMatch.label.contains("最初の豆") }

        openBeans()
        tap(button("なし"))
        settled(button("開始"))
        brewToTaste()
        tap("使った豆")
        settled(button("豆を追加"))
        tap("閉じる")
        tap(button("濃い"))
        tap("確定")
        settled(button("開始"))
        openRecords()
        waitUntil("選ばずに確定した記録は豆なし") { records.count == 2 && records.firstMatch.label.contains("豆なし") }

        openBeans()
        tap(element(containing: "最初の豆"))
        settled(button("開始"))
        brewToTaste()
        XCTAssertFalse(element("使った豆").exists, "豆を指定した一杯では聞かない")
    }

    // MARK: 写真からの読み取り

    /// 写真の中から、label の条件に合う写真を選んで読み取る。
    /// 写真を選ぶ画面は別のプロセスが出していて、写真が押せるかを XCTest が判定できないので、位置が止まるのを待って、その真ん中を押す。
    func readPhoto(where label: NSPredicate, file: StaticString = #filePath, line: UInt = #line) {
        tap(button("写真から読み取る"), file: file, line: line)
        tap(button("写真から選ぶ"), file: file, line: line)
        /// 要素の位置が止まるまで待ち、その真ん中を押す。
        func tapCenter(_ what: String, _ element: XCUIElement) {
            var frame = CGRect.null
            waitUntil(what, file: file, line: line) {
                guard element.exists else { return false }
                let last = frame
                frame = element.frame
                if frame == last { return true }
                Thread.sleep(forTimeInterval: 0.3)
                return false
            }
            tap(x: frame.midX, y: frame.midY)
        }
        // 写真の上に iOS が出す説明は、大きな文字では写真を画面の外へ押し出すので、あれば閉じる。
        let notice = app.otherElements["PXGSingleViewContainerView_AX"].buttons["閉じる"].firstMatch
        if notice.waitForExistence(timeout: 3) { tapCenter("説明が出る", notice) }
        tapCenter("写真が並ぶ", app.images.matching(label).firstMatch)
    }

    /// year 年に撮ったことにしてある見本の写真（e2e/photos。袋は 2001 年、豆は 2002 年）を読み取る。
    func readPhoto(_ year: Int, file: StaticString = #filePath, line: UInt = #line) {
        readPhoto(where: NSPredicate(format: "label CONTAINS %@", "\(year)年"), file: file, line: line)
    }

    /// 袋の写真から欄が埋まり、自分で書いた内容は残る。直して確定できる。
    func testReadBagPhoto() throws {
        try launch(Sample.empty)
        openNewBean()
        type("行きつけの店", into: "ロースター")
        closeKeyboard(besides: "ロースター")
        readPhoto(2001)
        waitUntil("袋の文字が欄に入る") { value(field("名前")) == "エチオピア イルガチェフェ コチャレ" }
        XCTAssertEqual(value(field("ロースター")), "行きつけの店", "自分で書いた内容は変わらない")
        for (label, expected) in [("地域", "イルガチェフェ"), ("農園", "コチャレ農協"), ("品種", "在来種"), ("メモ", "ジャスミン、レモン、紅茶")] {
            XCTAssertEqual(value(field(label)), expected, label)
        }
        for (label, expected) in [("生産国", "エチオピア"), ("焙煎度", "ライト"), ("精製方法", "ウォッシュド")] {
            XCTAssertEqual(value(button(label)), expected, label)
        }
        type("2", into: "名前")
        closeKeyboard(besides: "名前")
        tap("確定")
        settled(button("開始"))
        openBeans()
        settled(element(containing: "エチオピア イルガチェフェ コチャレ2。行きつけの店。エチオピア。ライト"))
    }

    /// 豆の写真から焙煎度を見積もり、そのことを知らせる。袋の写真を読むと袋の内容に入れ替わり、手で選んだ焙煎度は変わらない。
    func testReadBeansPhoto() throws {
        try launch(Sample.empty)
        openNewBean()
        readPhoto(2002)
        settled(element("焙煎度を「シティ」にしました"))
        tap(app.alerts.buttons["閉じる"])
        waitUntil("豆の色から焙煎度が決まる") { value(button("焙煎度")) == "シティ" }
        XCTAssertEqual(value(field("名前")), "")
        readPhoto(2001)
        waitUntil("袋に書かれた焙煎度に入れ替わる") { value(button("焙煎度")) == "ライト" }
        tap(button("焙煎度"))
        tap("ハイ")
        readPhoto(2002)
        settled(element("読み取った内容を入れる欄がありません"))
        tap(app.alerts.buttons["閉じる"])
        settled(button("写真から読み取る"))
        XCTAssertEqual(value(button("焙煎度")), "ハイ")
        tap("確定")
        waitUntil("写真から登録した豆が選ばれる") { button("開始").isHittable && value(element("使う豆")).hasPrefix("エチオピア イルガチェフェ コチャレ") }
    }

    /// カメラを許可していないときと、豆の写っていない写真では、知らせるだけで、書いたものは残る。
    func testPhotoNotReadable() throws {
        app.resetAuthorizationStatus(for: .camera)
        try launch(Sample.empty)
        openNewBean()
        type("手で書く豆", into: "名前")
        tap(button("写真から読み取る"))
        tap(button("カメラで撮る"))
        tap(XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["許可しない"])
        settled(element("カメラを使えません"))
        tap(app.alerts.buttons["閉じる"])
        // シミュレータに初めから入っている風景の写真。
        readPhoto(where: NSPredicate(format: "label CONTAINS '年' AND NOT label CONTAINS '2001年' AND NOT label CONTAINS '2002年'"))
        settled(element("豆の情報を見つけられませんでした"))
        tap(app.alerts.buttons["閉じる"])
        XCTAssertEqual(value(field("名前")), "手で書く豆")
        tap("確定")
        waitUntil("手で書いた豆が選ばれる") { button("開始").isHittable && value(element("使う豆")) == "手で書く豆" }
    }

    // MARK: 記録

    func testAddRecordAfterwards() throws {
        try launch(Sample.full)
        openRecords()
        let count = records.count
        tap("記録を追加")
        settled(button("この抽出の記録を削除"))
        XCTAssertEqual(value(button("総抽出時間")), "未計測")
        XCTAssertFalse(button("1 投目の注ぎ始めの時刻").exists)
        turn("総抽出時間", by: 2)
        reveal(button("濃い"))
        tap(button("濃い"))
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("記録が 1 件増える") { records.count == count + 1 }
        XCTAssertTrue(records.firstMatch.label.hasSuffix("3:02。味わい、濃い"), records.firstMatch.label)
    }

    /// 「追加」で開いた記録は、「確定」を押さずに戻ると残らない。書き換えがあれば、破棄を確かめてから消える。何も書かずに「確定」すれば残る。
    func testLeaveAddedRecord() throws {
        try launch(Sample.full)
        openRecords()
        let count = records.count
        // 開いてすぐ、読み込みを待たずに戻る。
        tap("記録を追加")
        waitUntil("記録の画面が開く") { button("戻る").exists }
        button("戻る").tap()
        settled(button("記録を追加"))
        waitUntil("記録が増えない") { records.count == count }
        tap("記録を追加")
        settled(button("この抽出の記録を削除"))
        XCTAssertTrue(button("確定").isEnabled, "「確定」が初めから出る")
        swipeBack(from: element("使う豆"))
        settled(button("記録を追加"))
        waitUntil("記録が増えない") { records.count == count }
        tap("記録を追加")
        tap(button("濃い"))
        tap("戻る")
        tap("続ける")
        waitUntil("書きかけが残る") { selectedTastes == ["濃い"] }
        tap("戻る")
        tap("破棄して戻る")
        settled(button("記録を追加"))
        waitUntil("記録が増えない") { records.count == count }
        tap("記録を追加")
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("記録が 1 件増える") { records.count == count + 1 }
        app.terminate()
        app.launch()
        openRecords()
        waitUntil("記録が 1 件だけ増えている") { records.count == count + 1 }
    }

    /// アプリの外からのリンクで開いた記録は、足したばかりを装っていても、戻って消えない。アプリが動いていなくても、戻る先がある。
    func testRecordFromLink() throws {
        try launch(Sample.full)
        openRecords()
        let count = records.count
        for running in [true, false] {
            if !running { app.terminate() }
            app.open(URL(string: "brewia://records/1?new=1")!)
            settledRecord()
            tap("戻る")
            openRecords()
            waitUntil("記録が残っている") { records.count == count }
        }
    }

    /// 記録の画面で、総抽出時間・条件・投目の時刻と累計湯量をダイヤルで書き換えて確定すると、開き直したときにその値が出る。
    func testEditBrewInRecord() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        for (label, steps) in [("総抽出時間", -2), ("湯温", -2), ("1 投目の注ぎ終わりの時刻", 1), ("2 投目の累計湯量", 3)] { turn(label, by: steps) }
        let expected = ["総抽出時間": "3 分 3 秒", "湯温": "90 度", "1 投目の注ぎ終わりの時刻": "20 秒", "2 投目の累計湯量": "153 グラム"]
        for (label, shown) in expected { XCTAssertEqual(value(button(label)), shown, label) }
        tap("確定")
        settled(button("記録を追加"))
        openRecord("イルガチェフェ")
        for (label, shown) in expected { XCTAssertEqual(value(button(label)), shown, label) }
    }

    /// 記録の画面で投目の時刻の前後を逆にすると、「確定」を押せない。直すと押せる。
    /// 誤りを示すのは後ろ側の数字の色と読み上げのヒントで（XCUITest はヒントを読めないので、画像 record-pour-error に残す）、画面に理由の文は出さない。
    func testRecordPourTimeError() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        let confirm = button("確定")
        // 1 投目の注ぎ始めを注ぎ終わり（0:15）より後にする。
        turn("1 投目の注ぎ始めの時刻", by: 4)
        waitUntil("「確定」を押せない") { confirm.exists && !confirm.isEnabled }
        shot("record-pour-error")
        // 1 投目の注ぎ終わりを、2 投目の注ぎ始め（0:45）より後にする。
        turn("1 投目の注ぎ終わりの時刻", by: 7)
        waitUntil("「確定」を押せない") { confirm.exists && !confirm.isEnabled }
        turn("1 投目の注ぎ終わりの時刻", by: -4)
        waitUntil("「確定」を押せる") { confirm.isEnabled }
        tap(confirm)
        settled(button("記録を追加"))
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(button("1 投目の注ぎ始めの時刻")), "20 秒")
        XCTAssertEqual(value(button("1 投目の注ぎ終わりの時刻")), "30 秒")
    }

    // MARK: 味わいの図

    /// 味わいの場所 from に置いた丸をつかみ、to の場所まで seconds 秒で引く。
    func dragBall(from: String, to: String, seconds: Double) {
        let start = settled(button(from)), end = button(to).frame
        drag(from: CGPoint(x: start.midX, y: start.midY), to: CGPoint(x: end.midX, y: end.midY), seconds: seconds)
    }

    /// 9 つの味わいをどこからでも選び直せ、選んだ味わいをもう一度押すと未記録に戻る。未記録の丸を押すと「どちらもちょうどいい」に決まる。
    func testTasteSelection() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        XCTAssertEqual(selectedTastes, [])
        for taste in tastes.joined() {
            tap(button(taste))
            waitUntil("「\(taste)」だけが選ばれている") { selectedTastes == [taste] }
        }
        for taste in ["薄い、苦味", "どちらもちょうどいい"] {
            if selectedTastes.isEmpty { tap(button(taste)) }
            waitUntil("「\(taste)」が選ばれている") { selectedTastes == [taste] }
            tap(button(taste))
            waitUntil("「\(taste)」が取り消されている") { selectedTastes == [] }
        }
    }

    /// 丸をつかんで、ゆっくりでも速くでも、どの向きにも動かせる。本文は送られず、前の画面へも戻らない。元の場所に戻して離しても、取り消しにならない。
    func testDragTaste() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        let place = settled(button("どちらもちょうどいい"))
        var from = "どちらもちょうどいい"
        for (taste, seconds) in [("濃い、酸味", 0.8), ("薄い、酸味", 0.12), ("薄い、苦味", 0.8), ("濃い、苦味", 0.12), ("酸味", 0.4), ("苦味", 0.12), ("濃い", 0.4), ("薄い", 0.12), ("どちらもちょうどいい", 0.4)] {
            dragBall(from: from, to: taste, seconds: seconds)
            waitUntil("丸を引いて「\(taste)」を選ぶ") { selectedTastes == [taste] }
            assertSameFrame(settled(button("どちらもちょうどいい")), place, "本文が送られない")
            from = taste
        }
        drag(from: CGPoint(x: place.midX, y: place.midY), to: CGPoint(x: place.midX + 25, y: place.midY - 25), seconds: 0.4)
        Thread.sleep(forTimeInterval: 0.5)
        XCTAssertEqual(selectedTastes, ["どちらもちょうどいい"], "元の場所に戻しても取り消さない")
    }

    /// 丸の外から縦に引くと本文が送られ、味わいは変わらない。
    func testScrollFromTaste() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        for selected in [[], ["濃い、酸味"]] {
            for taste in selected { tap(button(taste)) }
            waitUntil("\(selected) が選ばれている") { selectedTastes == selected }
            for direction in [-1.0, 1.0] {
                let start = settled(button("苦味"))
                drag(from: CGPoint(x: start.midX, y: start.midY), to: CGPoint(x: start.midX, y: start.midY + direction * 150), seconds: 0.6)
                XCTAssertGreaterThan((settled(button("苦味")).midY - start.midY) * direction, 50, "本文が送られる")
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
        openBeans()
        editBean("イルガチェフェ G1")
        type("X", into: "名前")
        closeKeyboard(besides: "名前")
        tap("豆の一覧に戻る")
        tap("続ける")
        settled(button("確定"))
        XCTAssertEqual(value(field("名前")), "イルガチェフェ G1X")
        swipeBack(from: button("精製方法"))
        tap("破棄して戻る")
        settled(button("豆を追加"))
        XCTAssertFalse(element(containing: "G1X").exists)
    }

    /// 山形のあるすべての画面と面で、始める位置と速さと傾きを変えた右へのスワイプが、山形と同じように戻す。始めた所のボタンは押されない。確認を「続ける」で閉じると画面と書き換えが残り、次のスワイプでまた確認が出る。
    func testSwipeBack() throws {
        try startServer()
        try launch(Sample.full)
        /// element の上で、位置と速さと傾きを変えてスワイプし、毎回 result になるのを確かめる。redo は、次のスワイプができる所まで戻す。
        func swipe(_ place: String, from element: XCUIElement, to result: XCUIElement, redo: () -> Void) {
            for (start, length, seconds, slant) in [(0.05, 200, 0.5, 0), (0.45, 90, 0.12, 0), (0.6, 120, 1.2, 0), (0.3, 180, 0.3, 0.4), (0.3, 180, 0.3, -0.4)] as [(CGFloat, CGFloat, Double, CGFloat)] {
                swipeBack(from: element, start: start, length: length, seconds: seconds, slant: slant)
                waitUntil("\(place) で、幅の \(start) から \(length) pt を \(seconds) 秒、傾き \(slant) のスワイプが戻す", timeout: 4) { result.exists && result.isHittable }
                redo()
            }
        }
        func openBean() { editBean("イルガチェフェ G1") }
        openBeans()
        openBean()
        swipe("豆の編集", from: button("精製方法"), to: button("豆を追加"), redo: openBean)
        type("X", into: "名前")
        closeKeyboard(besides: "名前")
        swipe("書き換えた豆", from: button("精製方法"), to: button("続ける")) { tap("続ける") }
        settled(button("確定"))
        XCTAssertEqual(value(field("名前")), "イルガチェフェ G1X", "書き換えが残る")
        tap("豆の一覧に戻る")
        tap("破棄して戻る")
        tap("閉じる")
        settled(button("開始"))
        openMyPage()
        swipe("マイページ", from: element("これまでの味わい"), to: button("開始")) { openMyPage() }
        openPerson("はるか")
        swipe("ゲスト", from: element("これまでの味わい"), to: button("はるか")) { openPerson("はるか") }
        tap("戻る")
        openRecords()
        swipe("抽出の記録", from: records.firstMatch, to: button("開始")) { openRecords() }
        func openNieri() { tap(element(containing: "ニエリ")); settled(button("この抽出の記録を削除")) }
        settled(button("記録を追加"))
        openNieri()
        swipe("記録", from: element("使う豆"), to: button("記録を追加"), redo: openNieri)
        tap(button("薄い"))
        swipe("書き換えた記録", from: element("使う豆"), to: button("続ける")) { tap("続ける") }
        settled(button("確定"))
        XCTAssertEqual(selectedTastes, ["薄い"], "書き換えが残る")
        tap("飲んだ人を追加")
        choosePerson("はるか")
        settled(button("リンクを送る"))
        swipe("だれかの招待", from: button("リンクを送る"), to: field("新しい名前")) { choosePerson("はるか"); settled(button("リンクを送る")) }
        tap("閉じる")
        tap("戻る")
        tap("破棄して戻る")
        registerPreset(from: "サンタ・ロサ", as: "いつもの")
        tap(button("プリセット"))
        func openPreset() { tap("いつものを編集"); settled(button("いつものを共有")) }
        openPreset()
        swipe("プリセットの直す欄", from: field("名前"), to: button("いつものを編集"), redo: openPreset)
        tap("閉じる")
        openNewBean()
        swipe("豆を選ぶ面の登録", from: button("精製方法"), to: button("豆を追加")) { tap("豆を追加"); settled(field("名前")) }
        tap("閉じる")
        tap("開始")
        func clock() -> Int { Int(element(containing: "経過時間 ").label.filter(\.isNumber))! }
        settled(button("1 投目の注ぎ終わり"))
        let started = clock()
        swipe("計測中", from: element(containing: "経過時間"), to: button("続ける")) { tap("続ける"); settled(button("1 投目の注ぎ終わり")) }
        XCTAssertGreaterThan(clock(), started, "確認の間も計測は続く")
        finishBrew()
        turn("湯温", by: 1)
        let temperature = value(button("湯温"))
        swipe("抽出の確定", from: button("使う豆"), to: button("キャンセル")) { tap("キャンセル"); settled(button("確定")) }
        XCTAssertEqual(value(button("湯温")), temperature, "書き換えが残る")
        tap("確定")
        settled(button("抽出に戻る"))
        swipe("味わい", from: button("自分"), to: button("総抽出時間")) { tap("確定"); settled(button("抽出に戻る")) }
    }

    /// 計測中に投目のボタンを押した指が、右へずれてから離れても、注ぎが記録され、計測をやめる確認は出ない。
    func testPourWithUnsteadyFinger() throws {
        try launch(Sample.full)
        tap("開始")
        for (pressed, next, drift) in [("1 投目の注ぎ終わり", "2 投目の注ぎ始め", 20), ("2 投目の注ぎ始め", "2 投目の注ぎ終わり", 30)] as [(String, String, CGFloat)] {
            let pour = settled(button(pressed))
            drag(from: CGPoint(x: pour.midX, y: pour.midY), to: CGPoint(x: pour.midX + drift, y: pour.midY), seconds: 0.2)
            waitUntil("\(drift) pt ずれても「\(pressed)」が記録される", timeout: 4) { button(next).exists }
            XCTAssertFalse(button("続ける").exists, "確認は出ない")
        }
    }

    /// 短く引いてゆっくり離した指と、数字のダイヤルと味わいの丸を右へ動かした指では、戻らない。
    func testDragsNotBack() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        swipeBack(from: element("使う豆"), length: 30, seconds: 0.6)
        settledRecord()
        reveal(button("どちらもちょうどいい"))
        let ball = settled(button("酸味"))
        for seconds in [0.15, 0.6] {
            drag(from: CGPoint(x: ball.midX, y: ball.midY), to: CGPoint(x: ball.midX + 180, y: ball.midY), seconds: seconds)
            Thread.sleep(forTimeInterval: 1)
            XCTAssertFalse(button("続ける").exists || button("記録を追加").isHittable, "丸を動かした指では戻らない")
            tap(button("酸味"))
            waitUntil("丸を戻す") { selectedTastes == ["酸味"] }
        }
        select("湯量")
        let reel = settled(dial("湯量"))
        for seconds in [0.15, 0.6] {
            drag(from: CGPoint(x: reel.midX - 60, y: reel.midY), to: CGPoint(x: reel.midX + 100, y: reel.midY), seconds: seconds)
            Thread.sleep(forTimeInterval: 1)
            XCTAssertFalse(button("続ける").exists || button("記録を追加").isHittable, "ダイヤルを回した指では戻らない")
        }
        XCTAssertTrue(dial("湯量").exists)
    }

    // MARK: ダイヤルとキーボード

    /// 数字を押すと選ばれ、主ボタンの位置を変えずにその上にダイヤルが出る。左右の端で 1 目盛りずつ、払うとまとめて動く。
    /// 別の数字を押すと、ダイヤルは出たまま対象だけが替わる。同じ数字か何もない所を押すか、ほかの画面を開くと閉じる。
    func testNumberDial() throws {
        try launch(Sample.full)
        let start = settled(button("開始"))
        turn("湯量", by: 1)
        let frame = settled(dial("湯量"))
        assertSameFrame(button("開始").frame, start, "「開始」の位置と大きさが変わらない")
        XCTAssertEqual(frame.maxY, start.minY - 12, accuracy: 1, "ダイヤルが「開始」のすぐ上に出る")
        XCTAssertEqual(value(button("湯量")), "255 グラム", "湯量は 5 g ごとに動く")
        turn("湯量", by: -3)
        XCTAssertEqual(value(button("湯量")), "240 グラム")
        drag(from: CGPoint(x: frame.midX + 60, y: frame.midY), to: CGPoint(x: frame.midX - 60, y: frame.midY), seconds: 0.3)
        settled(dial("湯量"))
        let swiped = value(button("湯量"))
        XCTAssertGreaterThan(Int(swiped.prefix { $0.isNumber }) ?? 0, 255, "左へ払うと増える: \(swiped)")
        XCTAssertEqual(value(dial("湯量")), swiped, "ダイヤルと数字が同じ値")
        // 払ったダイヤルが慣性で回っている間に、別の数字を 1 回押す。
        drag(from: CGPoint(x: frame.midX - 60, y: frame.midY), to: CGPoint(x: frame.midX + 60, y: frame.midY), seconds: 0.2)
        button("豆量").tap()
        waitUntil("ダイヤルの対象が替わる") { dial("豆量").exists && !dial("湯量").exists && button("豆量").isSelected && !button("湯量").isSelected }
        assertSameFrame(dial("豆量").frame, frame, "ダイヤルの位置が変わらない")
        turn("豆量", by: 1)
        XCTAssertEqual(value(button("豆量")), "15.5 グラム")
        let left = value(button("湯量"))
        Thread.sleep(forTimeInterval: 1)
        XCTAssertEqual(value(button("湯量")), left, "前の数字は、残りの慣性で変わらない")
        select("湯温")
        tap(button("湯温"))
        waitUntil("同じ数字を押すと閉じる") { !dial("湯温").exists && !button("湯温").isSelected }
        select("湯温")
        tap(x: 6, y: app.frame.midY)
        waitUntil("何もない所を押すと閉じる") { !dial("湯温").exists }
        select("湯温")
        openRecords()
        openTimer()
        waitUntil("ほかの画面を開くと閉じる") { button("湯温").isHittable && !dial("湯温").exists }
        XCTAssertEqual(value(button("湯温")), "92 度")
    }

    /// 豆量と湯量は、選んでいる面をもう一度押すと数字のキーボードで直接打てる。キーボードを閉じると、打った値のままダイヤルに戻る。
    /// 範囲の外の値を打つと元の値のままで、端数の値は別の数字を動かしても、保存して開き直しても丸まらず、ダイヤルを動かすとその向きの隣の目盛りへ動く。
    func testTypeNumbers() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        func typeNumber(_ label: String, _ text: String, file: StaticString = #filePath, line: UInt = #line) {
            if !button(label).isSelected { select(label, file: file, line: line) }
            tap(button(label), file: file, line: line)
            waitForKeyboard(true, file: file, line: line)
            waitUntil("「\(label)」の入力欄に替わる", file: file, line: line) { field(label).exists }
            field(label).typeText(text)
            closeKeyboard(besides: label, file: file, line: line)
            waitUntil("「\(label)」のダイヤルに戻る", file: file, line: line) { dial(label).exists && button(label).isSelected }
        }
        typeNumber("豆量", "12.3")
        XCTAssertEqual(value(button("豆量")), "12.3 グラム")
        typeNumber("湯量", "192")
        XCTAssertEqual(value(button("湯量")), "192 グラム")
        typeNumber("豆量", "150")
        XCTAssertEqual(value(button("豆量")), "12.3 グラム", "範囲の外の値は確定しない")
        typeNumber("湯量", "0")
        XCTAssertEqual(value(button("湯量")), "192 グラム", "範囲の外の値は確定しない")
        typeNumber("豆量", "5.55")
        XCTAssertEqual(value(button("豆量")), "5.5 グラム", "精度より細かい桁は打てない")
        typeNumber("豆量", "12.3")
        turn("湯温", by: -1)
        XCTAssertEqual(value(button("豆量")), "12.3 グラム", "別の数字を動かしても丸めない")
        XCTAssertEqual(value(button("湯量")), "192 グラム", "別の数字を動かしても丸めない")
        tap("確定")
        settled(button("記録を追加"))
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(button("豆量")), "12.3 グラム")
        XCTAssertEqual(value(button("湯量")), "192 グラム")
        turn("豆量", by: 1)
        XCTAssertEqual(value(button("豆量")), "12.5 グラム", "端数からは、その向きの次の目盛りへ動く")
        turn("湯量", by: -1)
        XCTAssertEqual(value(button("湯量")), "190 グラム", "端数からは、その向きの次の目盛りへ動く")
        turn("湯量", by: 1)
        XCTAssertEqual(value(button("湯量")), "195 グラム")
        turn("湯量", by: 1)
        XCTAssertEqual(value(button("湯量")), "200 グラム")
    }

    /// 湯量を打っている途中（キーボードを出したまま）に戻ると、範囲の中の数字なら破棄の確認が出て書きかけが残り、空なら元の値のままで確認は出ない。しおりを押すと登録の面に打った数字が出る。
    func testNumberWhileTyping() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        func startTyping(_ text: String, file: StaticString = #filePath, line: UInt = #line) {
            if !button("湯量").isSelected { select("湯量", file: file, line: line) }
            tap(button("湯量"), file: file, line: line)
            waitForKeyboard(true, file: file, line: line)
            waitUntil("「湯量」の入力欄に替わる", file: file, line: line) { field("湯量").exists }
            for character in text { field("湯量").typeText(String(character)) }
        }
        // いったん範囲の中の数字を打ってから消し、空にする。
        startTyping("5")
        field("湯量").typeText(XCUIKeyboardKey.delete.rawValue)
        tap("戻る")
        settled(button("記録を追加"))
        XCTAssertFalse(element("変更を破棄しますか？").exists, "空の入力は元の値のままで、確認は出ない")
        openRecord("イルガチェフェ")
        startTyping("192")
        tap("戻る")
        settled(element("変更を破棄しますか？"))
        tap("続ける")
        waitUntil("書きかけが残る") { value(button("湯量")) == "192 グラム" && dial("湯量").exists }
        startTyping("180")
        tap("プリセットに登録")
        settled(field("名前"))
        XCTAssertEqual(value(frontButton("湯量")), "180 グラム", "打っている数字で登録の面が開く")
    }

    /// 用意で湯量を打っている間は、注ぎ方の提案の文と「反映」が残り、欄は動かない。キーボードを閉じると範囲の中の数字が値になり、範囲の外なら元の値のまま。
    func testNumberWhileTypingOnTimer() throws {
        try launch(Sample.full)
        settled(button("開始"))
        app.terminate()
        try Sample.update(Sample.fivePoured + Sample.rated(strength: 0, bias: 1))
        app.launch()
        settled(button("提案を反映"))
        let next = value(element("次の一杯"))
        XCTAssertTrue(next.contains("注ぎ終わりを"), "注ぎ方の文が出る: \(next)")
        func startTyping(file: StaticString = #filePath, line: UInt = #line) {
            if !button("湯量").isSelected { select("湯量", file: file, line: line) }
            tap(button("湯量"), file: file, line: line)
            waitForKeyboard(true, file: file, line: line)
            waitUntil("「湯量」の入力欄に替わる", file: file, line: line) { field("湯量").exists }
        }
        func finishTyping(file: StaticString = #filePath, line: UInt = #line) {
            closeKeyboard(besides: "湯量", file: file, line: line)
            waitUntil("「湯量」のダイヤルに戻る", file: file, line: line) { dial("湯量").exists && button("湯量").isSelected }
        }
        startTyping()
        // 入力欄の幅は打った文字で変わるので、左上の位置を比べる。隣の豆量の面は全体を比べる。
        let origin = settled(field("湯量")).origin, beside = settled(button("豆量"))
        for character in "200" {
            field("湯量").typeText(String(character))
            // 文の出入りは動きを伴うので、動き終えてから比べる。
            Thread.sleep(forTimeInterval: 0.5)
            let moved = settled(field("湯量")).origin
            XCTAssertEqual(moved.x, origin.x, accuracy: 0.1, "打っている欄が動かない")
            XCTAssertEqual(moved.y, origin.y, accuracy: 0.1, "打っている欄が動かない")
            assertSameFrame(button("豆量").frame, beside, "隣の面が動かない")
            XCTAssertEqual(value(element("次の一杯")), next, "打っている間は値が変わらないので、文も変わらない")
            XCTAssertTrue(button("提案を反映").exists)
        }
        finishTyping()
        XCTAssertEqual(value(button("湯量")), "200 グラム", "閉じると値になる")
        startTyping()
        field("湯量").typeText("1001")
        finishTyping()
        XCTAssertEqual(value(button("湯量")), "200 グラム", "範囲の外なら元の値のまま")
    }

    /// 選んだ数字は、ダイヤルに隠れない位置まで送られて全体が見える。文字の欄を押すとダイヤルがキーボードに替わり、数字を押すとキーボードがダイヤルに替わる。
    func testRecordNumbersAboveDial() throws {
        try launch(Sample.full)
        openRecord("サンタ・ロサ")
        for label in ["総抽出時間", "湯温", "2 投目の注ぎ始めの時刻", "3 投目の累計湯量"] { checkDial(label) }
        // メモを画面の上のほうに出し、すぐ下の総抽出時間も見えるようにしておく。
        reveal(field("メモ"))
        scroll(settled(field("メモ")).minY - app.frame.height * 0.2)
        type("X", into: "メモ")
        XCTAssertFalse(dial("3 投目の累計湯量").exists, "キーボードが出るとダイヤルが閉じる")
        XCTAssertLessThanOrEqual(settled(field("メモ")).maxY, app.keyboards.firstMatch.frame.minY)
        // メモの下に見えている数字を、キーボードを出したまま押す。
        let number = button("総抽出時間")
        settled(number)
        number.tap()
        waitForKeyboard(false)
        waitUntil("数字を押すとダイヤルに替わる") { dial("総抽出時間").exists }
        XCTAssertLessThanOrEqual(settled(number).maxY, dial("総抽出時間").frame.minY)
        tap(x: 6, y: settled(number).midY)
        checkKeyboard(field: "メモ", button: "確定")
    }

    func testFinishedNumbersAboveDial() throws {
        try launch(Sample.full + Sample.running)
        finishBrew()
        for label in ["総抽出時間", "1 投目の累計湯量"] { checkDial(label) }
    }

    /// 数字を選んでいる間、その数字の全体が、画面の上端とダイヤルの間に見える。
    func checkDial(_ label: String) {
        select(label)
        let number = settled(button(label))
        XCTAssertGreaterThanOrEqual(number.minY, app.windows.firstMatch.frame.minY, label)
        XCTAssertLessThanOrEqual(number.maxY, settled(dial(label)).minY, label)
    }

    /// 味わいの画面のメモに改行を含めて 3 行を打つと、欄の全体がキーボードの上に、閉じたあとは「確定」の上に見える。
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

    /// 豆を選ぶ面の中の欄でも、入力中の欄が隠れない。
    func testBeanFieldsAboveKeyboard() throws {
        try launch(Sample.empty)
        openNewBean()
        for label in ["価格、円", "メモ"] { checkKeyboard(field: label, button: "確定") }
    }

    /// 提案は、変わる項目の面の右上に、いまの値から見た向きと変わったあとの値を出す。値が提案と同じか未入力なら出さない。
    /// 値が提案と同じなら、反映のボタンを出さない。反映すると値がその値になって、反映のボタンと値の予告が消える。
    func testTimerSuggestion() throws {
        try launch(Sample.full + "UPDATE brews SET taste_strength = -1 WHERE id = 1;")
        let start = mainRow()
        let mark = element("挽き目の提案"), cell = settled(button("挽き目"))
        XCTAssertEqual(value(mark), "17 クリック に下げる")
        XCTAssertTrue(cell.contains(mark.frame) && mark.frame.minX > cell.midX && mark.frame.midY < cell.midY, "挽き目の面の右上に出る")
        for label in ["豆量", "湯量", "湯温"] {
            XCTAssertFalse(element("\(label)の提案").exists, "変えるのは 1 か所だけ")
        }
        let last = element("前回の味わい"), bean = button("使う豆").frame
        XCTAssertEqual(value(last), "薄い、酸味")
        XCTAssertTrue(bean.contains(last.frame), "使う豆の中に、前回の味わいの印が出る")
        XCTAssertEqual(value(element("次の一杯")), "挽き目を 17 クリック に下げる、前回は薄くて酸っぱかった")
        turn("挽き目", by: -2)
        waitUntil("挽き目 16 では上げる向き") { value(mark) == "17 クリック に上げる" }
        XCTAssertEqual(value(element("次の一杯")), "挽き目を 17 クリック に上げる、前回は薄くて酸っぱかった")
        turn("挽き目", by: 1)
        waitUntil("挽き目の提案と反映のボタンが消える") { !mark.exists && !button("提案を反映").exists }
        assertSameFrame(button("開始").frame, start, "提案が消えると、「開始」が行の全体になる")
        clear("挽き目")
        XCTAssertFalse(mark.exists, "未入力の項目には出さない")
        // 未入力の挽き目は、選んだときに始まりの値（20 クリック）になる。
        select("挽き目")
        waitUntil("提案と反映のボタンが戻る") { value(mark) == "17 クリック に下げる" && button("提案を反映").exists }
        tap(button("提案を反映"))
        waitUntil("挽き目が提案の値で、ダイヤルと反映のボタンと値の予告が消える") {
            value(button("挽き目")) == "17 クリック" && !dial("挽き目").exists && !button("提案を反映").exists && !mark.exists
        }
        XCTAssertEqual(value(last), "薄い、酸味", "前回の味わいの印は、豆の面に残る")
        tap(x: last.frame.midX, y: last.frame.midY)
        waitUntil("印の上を押しても、豆の一覧が開く") { button("なし").isHittable }
    }

    /// ミルがなければ、挽き目は値があるので欄に出るが、挽き目を変える提案は出ず、ほかの提案が出て、反映しても挽き目は変わらない。
    func testSuggestionWithoutGear() throws {
        // 「はるか」が濃いと評価していると湯温は上がらないので、ちょうどいいにする。
        try launch(Sample.full + """
        UPDATE brews SET taste_strength = -1, guests = '[{"name":"はるか","taste":{"strength":0,"bias":0}}]' WHERE id = 1;
        """, gear: Sample.Gear(grinder: false, thermometer: true))
        settled(button("開始"))
        XCTAssertEqual(value(button("挽き目")), "18 クリック")
        XCTAssertFalse(element("挽き目の提案").exists)
        XCTAssertEqual(value(element("湯温の提案")), "94 ℃ に上げる")
        XCTAssertEqual(value(element("次の一杯")), "湯温を 94 ℃ に上げる、前回は薄くて酸っぱかった")
        tap(button("提案を反映"))
        waitUntil("湯温だけが提案の値になる") { value(button("湯温")) == "94 度" && !button("提案を反映").exists }
        XCTAssertEqual(value(button("挽き目")), "18 クリック")
    }

    /// 道具の答えも、豆も、記録もなければ、最初のページで聞く。「はじめる」で、答えたとおりのタイマーと、選ばれた最初のプリセットになり、二度と出ない。
    /// 行の下の文は切り替えのヒントで XCUITest からは読めないので、画像 welcome-light と welcome-dark で確かめる。
    func testWelcome() throws {
        let lead = "スケールとこのアプリがあれば、おいしいコーヒーを淹れられます"
        let names = ["ミル", "温度計か、温度を決められるケトル"]
        let start = button("はじめる")
        try launch(Sample.empty, tips: true, gear: nil)
        let top = settled(element(lead))
        XCTAssertTrue(app.staticTexts["持っているもの"].exists)
        for name in names { XCTAssertEqual(value(app.switches[name]), "0", name) }
        XCTAssertFalse(button("開始").exists || button("マイページ").exists || element("使う豆").exists, "下のタイマーは読み上げに出ない")
        waitForTip(nil)
        // 本文が枠に収まっていれば、上へ払っても動かない。
        app.swipeUp()
        assertSameFrame(settled(element(lead)), top, "送らずに全部見える")
        XCTAssertLessThan(app.switches[names[1]].frame.maxY, settled(start).minY, "2 つ目の行が「はじめる」より上")
        shot("welcome-light")
        XCUIDevice.shared.appearance = .dark
        Thread.sleep(forTimeInterval: 1)
        shot("welcome-dark")
        XCUIDevice.shared.appearance = .light

        tap(start)
        settled(button("開始"))
        XCTAssertEqual(["プリセット", "湯量", "豆量"].map { value(button($0)) }, ["はじめの一杯", "160 グラム", "10 グラム"])
        XCTAssertFalse(button("挽き目").exists || button("湯温").exists, "挽き目と湯温の欄がない")
        waitForTip("follow")
        app.terminate()
        app.launch()
        settled(button("開始"))
        XCTAssertFalse(start.exists, "開き直しても出ない")

        try launch(Sample.empty, gear: nil)
        for name in names {
            tap(app.switches[name])
            waitUntil("「\(name)」がオンになる") { value(app.switches[name]) == "1" }
        }
        tap(start)
        settled(button("開始"))
        XCTAssertEqual(value(button("プリセット")), "はじめの一杯")
        XCTAssertEqual(conditionLabels.map { value(button($0)) }, ["10 グラム", "160 グラム", "未設定", "90 度"])
    }

    /// 最初のプリセットに沿って淹れられる。計測をやめて開き直しても残り、消すと戻らず、条件が未入力のまま始められる。
    /// 記録がないうちは、沿って淹れることと、自分の淹れ方でも始められることを、順に 1 つずつ案内する。「開始」を押すと出ない。
    func testFirstPreset() throws {
        try launch(Sample.empty, gear: nil)
        tap("はじめる")
        /// 選ばれた「はじめの一杯」の条件で、挽き目と湯温の欄がない。
        func assertFirstPreset(line: UInt = #line) {
            settled(button("開始"), line: line)
            XCTAssertEqual(["プリセット", "湯量", "豆量"].map { value(button($0)) }, ["はじめの一杯", "160 グラム", "10 グラム"], line: line)
            XCTAssertFalse(button("挽き目").exists || button("湯温").exists, "挽き目と湯温の欄がない", line: line)
        }
        assertFirstPreset()
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        XCTAssertEqual(value(element("目安の累計湯量")), "30 グラム")
        tap("計測をやめる")
        tap("やめる")
        settled(button("開始"))
        app.terminate()
        app.launch()
        assertFirstPreset()

        tap(button("プリセット"))
        tap("はじめの一杯を編集")
        reveal(button("このプリセットを削除"))
        tap("このプリセットを削除")
        tap("削除する")
        settled(button("開始"))
        app.terminate()
        app.launch()
        settled(button("開始"))
        XCTAssertFalse(element("プリセット").exists, "消すと戻らず、右側を出さない")
        XCTAssertEqual(["豆量", "湯量"].map { value(button($0)) }, ["未設定", "未設定"])
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))

        try launch(Sample.empty, tips: true, gear: nil)
        tap("はじめる")
        waitForTip("follow")
        assertPoints("follow", at: button("プリセット"))
        assertShown([tip("follow")], above: button("開始"))
        tap(tip("follow"))
        waitForTip("ownWay")
        assertPoints("ownWay", at: button("プリセット"))
        assertShown([tip("ownWay")], above: button("開始"))
        tap("開始")
        waitForTip("pourEnd")
        tap("計測をやめる")
        tap("やめる")
        settled(button("開始"))
        waitForTip(nil)
    }

    /// 豆と記録がある端末は、答えがなくても最初のページを出さず、両方を持っているとする。
    func testNoWelcomeForExistingUser() throws {
        try launch(Sample.full, gear: nil)
        for relaunched in [false, true] {
            if relaunched {
                app.terminate()
                app.launch()
            }
            settled(button("開始"))
            XCTAssertFalse(button("はじめる").exists)
            for label in conditionLabels { XCTAssertTrue(button(label).exists, label) }
        }
    }

    /// ミルも温度計もなければ、条件は豆量と湯量の 1 段。開始から終了まで、円の時計と目安の累計湯量の面が、送らずに見えて重ならない。
    /// 抽出の確定も同じ欄になる。文も吹き出しもない用意では、条件の面が「開始」の 14 pt 上にあり、その 14 pt 上に使う豆の行がある。
    func testBrewWithoutGear() throws {
        let none = Sample.Gear(grinder: false, thermometer: false)
        /// 条件の欄が、豆量と湯量の 1 段だけ。
        func assertWeightsOnly(line: UInt = #line) {
            let bean = settled(button("豆量"), line: line), water = settled(button("湯量"), line: line)
            XCTAssertEqual(bean.minY, water.minY, accuracy: 1, "豆量と湯量が 1 段に並ぶ", line: line)
            XCTAssertFalse(button("挽き目").exists || button("湯温").exists, "挽き目と湯温の欄がない", line: line)
        }
        try launch(Sample.empty, tips: true, gear: none)
        settled(button("開始"))
        waitForTip("number")
        assertWeightsOnly()
        assertShown([element(containing: "経過時間")], above: element("使う豆"))

        // 累計湯量の面が出るように、投目の予定を持つプリセットを選んだデータにする。
        app.terminate()
        try Sample.update(Sample.manyPlanned)
        app.launch()
        settled(button("開始"))
        assertWeightsOnly()
        tap("開始")
        /// 円の時計と累計湯量の面が、上端の行と、下の帯の吹き出しかボタン footer の間に、重ならずに並ぶ。
        func assertRunning(above footer: XCUIElement, line: UInt = #line) {
            let clock = element(containing: "経過時間"), amount = element("目安の累計湯量")
            settled(amount, line: line)
            assertShown([clock, amount], above: footer, line: line)
            XCTAssertLessThanOrEqual(clock.frame.maxY, amount.frame.minY, "円の時計が、累計湯量の面に重ならない", line: line)
        }
        waitForTip("pourEnd")
        assertRunning(above: tip("pourEnd"))
        tap("1 投目の注ぎ終わり")
        waitForTip("pourStart")
        assertRunning(above: tip("pourStart"))
        tap("2 投目の注ぎ始め")
        waitForTip(nil)
        assertRunning(above: button("2 投目の注ぎ終わり"))
        tap("2 投目の注ぎ終わり")
        waitForTip("finish")
        assertRunning(above: tip("finish"))
        finishBrew()
        assertWeightsOnly()

        try launch(Sample.empty, gear: none)
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        tap(button("どちらもちょうどいい"))
        tap("確定")
        let next = settled(button("開始"))
        assertWeightsOnly()
        XCTAssertEqual(next.minY - settled(button("湯量")).maxY, 26, accuracy: 1, "条件の面の内側の余白と、面とボタンの間")
        XCTAssertEqual(next.minY - settled(element("使う豆")).minY, 172, accuracy: 1, "使う豆の行は、条件の面の上")
    }

    /// 「反映」で変わるのは、矢印と値を出している項目だけ。手で書き換えた、矢印のない項目はそのまま残る。
    func testApplyKeepsOtherConditions() throws {
        try launch(Sample.full + "UPDATE brews SET taste_strength = -1 WHERE id = 1;")
        turn("豆量", by: 2)
        turn("湯量", by: -1)
        clear("湯温")
        tap(button("提案を反映"))
        waitUntil("挽き目だけが提案の値になる") { value(button("挽き目")) == "17 クリック" && !button("提案を反映").exists }
        for (label, shown) in [("豆量", "16 グラム"), ("湯量", "245 グラム"), ("湯温", "未設定")] { XCTAssertEqual(value(button(label)), shown, label) }
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        finishBrew()
        XCTAssertEqual(value(button("豆量")), "16 グラム", "書き換えた値で計測に入る")
    }

    /// 未入力の数字を順に押すと、ダイヤルを出したまま、それぞれ始まりの値が入る。未入力に戻すと「-」になり、ダイヤルが閉じる。
    func testConditionsInSequence() throws {
        try launch(Sample.empty)
        settled(button("開始"))
        for label in conditionLabels {
            XCTAssertEqual(value(button(label)), "未設定", label)
            tap(button(label))
            waitUntil("「\(label)」のダイヤルに替わる") { dial(label).exists && conditionLabels.allSatisfy { button($0).isSelected == ($0 == label) } }
        }
        let starts = zip(conditionLabels, ["15 グラム", "250 グラム", "20 クリック", "90 度"])
        for (label, shown) in starts { XCTAssertEqual(value(button(label)), shown, label) }
        clear("挽き目")
        XCTAssertEqual(value(button("挽き目")), "未設定")
        XCTAssertTrue(button("開始").isEnabled)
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

    /// 書いて閉じた欄を、名前の上や文字の途中を押して開き直しても、値の末尾から続けて書ける。
    func testTypingContinuesAtEnd() throws {
        try launch(Sample.full)
        openBeans()
        editBean("イルガチェフェ G1")
        for (x, y, letter) in [(0.08, 0.25, "X"), (0.08, 0.25, "Y"), (0.2, 0.7, "Z")] {
            let frame = settled(field("名前"))
            tap(x: frame.minX + frame.width * x, y: frame.minY + frame.height * y)
            waitForKeyboard(true)
            field("名前").typeText(letter)
            closeKeyboard(besides: "名前")
        }
        XCTAssertEqual(value(field("名前")), "イルガチェフェ G1XYZ")
    }

    // MARK: 人と招待

    /// 新しい名前で足した人も、これまでの人も、招待の面を閉じると、飲んだ人に加わって選ばれていて、味わいを代わりに選んで確定すると残る。自分と同じ名前は足せない。
    func testAddPeople() throws {
        try startServer()
        try launch(Sample.full)
        openRecord("ニエリ")
        tap(button("どちらもちょうどいい"))
        let confirm = settled(button("確定"))
        tap("飲んだ人を追加")
        settled(button("はるか"))
        XCTAssertFalse(button("自分").isHittable, "自分は並ばない")
        type("自分", into: "新しい名前")
        waitUntil("「追加」が出る") { button("追加").exists }
        XCTAssertFalse(button("追加").isEnabled, "同じ名前は足せない")
        type(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 2) + "ゆう", into: "新しい名前")
        XCTAssertLessThanOrEqual(settled(button("追加")).maxY, app.keyboards.firstMatch.frame.minY)
        tap(button("追加"))
        assertSameFrame(settled(button("リンクを送る")), confirm, "「リンクを送る」が「確定」と同じ位置と大きさ")
        tap("閉じる")
        settled(button("ゆう"))
        XCTAssertTrue(button("ゆう").isSelected)
        tap(button("濃い"))
        tap("飲んだ人を追加")
        choosePerson("はるか")
        settled(button("リンクを送る"))
        tap("閉じる")
        settled(button("飲んだ人を追加"))
        waitUntil("「はるか」が選ばれている") { button("はるか").isSelected && selectedTastes == [] }
        tap(button("苦味"))
        tap("確定")
        openRecord("ニエリ")
        XCTAssertEqual(value(button("ゆう")), "濃い")
        XCTAssertEqual(value(button("はるか")), "苦味")
    }

    /// 見出しで分けた一覧に、1 行に 1 項目が並ぶ。これまでの味わいも、ゲストもなければ、その所を出さない。お問い合わせとプライバシーポリシーはブラウザで開き、アプリへ戻るとマイページのまま。右へスワイプすると、タイマーへ戻る。
    func testMyPage() throws {
        try launch(Sample.empty)
        openMyPage()
        func heading(_ title: String) -> XCUIElement { app.staticTexts[title].firstMatch }
        let rows = ["使い方", "お問い合わせ", "プライバシーポリシー", "ライセンス"].map { button($0) }
        let version = element(containing: "バージョン ")
        let order = [heading("自分"), field("自分の名前"), heading("道具"), app.switches["ミル"], app.switches["温度計か、温度を決められるケトル"], heading("アカウント"), button("Google で続ける"), heading("サポート"), rows[0], rows[1], heading("このアプリについて"), rows[2], rows[3], version]
        for (above, below) in zip(order, order.dropFirst()) {
            XCTAssertLessThanOrEqual(above.frame.maxY, below.frame.minY + 1, "\(above.label)、\(below.label) の順に並ぶ")
        }
        for row in rows + [version] {
            XCTAssertEqual(row.frame.minX, rows[0].frame.minX, accuracy: 0.1, "\(row.label) の左端")
            XCTAssertEqual(row.frame.width, rows[0].frame.width, accuracy: 0.1, "\(row.label) の幅")
        }
        XCTAssertFalse(element("これまでの味わい").exists || element("ゲスト").exists)
        let browser = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        for page in ["お問い合わせ", "プライバシーポリシー"] {
            reveal(button(page))
            tap(page)
            XCTAssertTrue(browser.wait(for: .runningForeground, timeout: 20), "\(page)は、ブラウザで開く")
            app.activate()
            settled(button(page))
        }
        swipeBack(from: button("Google で続ける"), start: 0.2, length: 240)
        settled(button("開始"))
    }

    /// マイページの「道具」の切り替えは、すぐにタイマーの欄に及び、アプリを開き直しても残る。欄が 3 つなら、下の段の 1 つが幅いっぱいになる。
    func testGearInMyPage() throws {
        func toggle(_ name: String, to on: Bool, line: UInt = #line) {
            openMyPage(line: line)
            let item = app.switches[name]
            tap(item, line: line)
            waitUntil("「\(name)」が切り替わる", line: line) { value(item) == (on ? "1" : "0") }
            openTimer(line: line)
            settled(button("開始"), line: line)
        }
        func assertFields(_ labels: [String], line: UInt = #line) {
            waitUntil("欄が\(labels.joined(separator: "、"))", line: line) { conditionLabels.filter { button($0).exists } == labels }
        }
        try launch(Sample.empty)
        settled(button("開始"))
        assertFields(conditionLabels)

        toggle("ミル", to: false)
        assertFields(["豆量", "湯量", "湯温"])
        let bean = settled(button("豆量")), water = settled(button("湯量")), temperature = settled(button("湯温"))
        XCTAssertGreaterThanOrEqual(temperature.minY, bean.maxY - 1, "湯温は下の段")
        XCTAssertEqual(temperature.minX, bean.minX, accuracy: 1, "下の段の左端")
        XCTAssertEqual(temperature.maxX, water.maxX, accuracy: 1, "下の段の右端")

        toggle("温度計か、温度を決められるケトル", to: false)
        assertFields(["豆量", "湯量"])
        app.terminate()
        app.launch()
        settled(button("開始"))
        assertFields(["豆量", "湯量"])

        toggle("ミル", to: true)
        toggle("温度計か、温度を決められるケトル", to: true)
        assertFields(conditionLabels)
    }

    /// 名前は、キーボードを閉じると保存され、一覧とすべての記録に及ぶ。山形でもスワイプでも、キーボードを出したまま戻っても同じ。同じ名前と空の名前は、保存せずに元の名前に戻る。
    func testRenamePeople() throws {
        try launch(Sample.full)
        openMyPage()
        XCTAssertEqual(value(element("これまでの味わい")).components(separatedBy: "が 1 回").count - 1, 6)
        openPerson("はるか")
        XCTAssertEqual(value(element("これまでの味わい")), "濃いが 2 回")
        for name in ["そうた", ""] {
            rename(to: name)
            waitUntil("「\(name)」は、元の名前に戻る") { value(field("名前")) == "はるか" }
        }
        rename(to: "遥")
        settled(button("遥を削除"))
        type("香", into: "名前")
        tap("戻る")
        settled(button("遥香"))
        XCTAssertFalse(button("はるか").exists)
        typeOwnName("けんと")
        swipeBack(from: element("これまでの味わい"), start: 0.2, length: 240)
        settled(button("開始"))
        waitForKeyboard(false)
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(button("けんと")), "酸味")
        XCTAssertEqual(value(button("遥香")), "濃い")
        XCTAssertFalse(button("自分").exists)
    }

    /// 人を消すと、その人の名前と味わいが消え、抽出の記録は残る。
    func testDeletePerson() throws {
        try launch(Sample.full)
        openRecords()
        let labels = records.allElementsBoundByIndex.map(\.label)
        openMyPage()
        openPerson("そうた")
        tap("そうたを削除")
        tap("キャンセル")
        tap("そうたを削除")
        tap("削除する")
        reveal(button("みなみ"))
        settled(button("みなみ"))
        waitUntil("一覧から消える") { !button("そうた").exists }
        openRecords()
        XCTAssertEqual(records.allElementsBoundByIndex.map(\.label), labels)
        openRecord("サンプルブレンド")
        XCTAssertEqual(value(button("みなみ")), "薄い、酸味")
        XCTAssertFalse(button("そうた").exists)
    }

    /// 人を決めると、そのまま招待ができて、QR コードとリンクを送るボタンが出る。作れなければ、同じ面に理由とやり直すボタンが出る。
    /// 期限内の招待は作り直さず、同じものをもう一度出す。回答を待っていて、まだ味わいのない人だけが並びで分かる。
    func testInvite() throws {
        try startServer()
        try launch(Sample.full)
        settled(button("開始"))
        app.terminate()
        try Sample.update(Sample.invited)
        app.launch()
        openRecord("イルガチェフェ")
        XCTAssertEqual(["はるか", "そうた"].map { value(button($0)) }, ["濃い", "未記録、招待中"])
        tap("飲んだ人を追加")
        choosePerson("はるか")
        settled(button("リンクを送る"))
        XCTAssertTrue(element("はるかへの招待の QR コード").exists)
        tap("飲んだ人を選び直す")
        server.isUp = false
        choosePerson("みなみ")
        settled(button("もう一度"))
        XCTAssertTrue(element(containing: "招待を作れませんでした").exists)
        XCTAssertFalse(element(containing: "への招待の QR コード").exists)
        server.isUp = true
        tap(button("もう一度"))
        waitUntil("みなみの招待ができる") { element("みなみへの招待の QR コード").exists && button("リンクを送る").exists }
        XCTAssertTrue(element(containing: "みなみのスマートフォンで").exists)
        tap("閉じる")
        settled(button("みなみ"))
        waitUntil("「みなみ」が選ばれている") { button("みなみ").isSelected && selectedTastes == [] }
        XCTAssertEqual(["はるか", "そうた", "みなみ"].map { value(button($0)) }, ["濃い", "未記録、招待中", "未記録、招待中"])
        tap(button("苦味"))
        waitUntil("代わりに選ぶと、待っている印が消える") { value(button("みなみ")) == "苦味" }
        tap("飲んだ人を追加")
        choosePerson("そうた")
        settled(button("リンクを送る"))
        XCTAssertTrue(element("そうたへの招待の QR コード").exists)
        XCTAssertEqual(server.issued, 1, "作るのは、招待のない人の分だけ")
        tap("リンクを送る")
        waitUntil("共有の画面が出る") { app.otherElements["ActivityListView"].exists }
    }

    /// 招待を取り消すと、待っている人は並びから外れ、味わいの届いた人は味わいを残して招待だけがなくなる。取り消すのをやめれば何も変わらず、書きかけも残る。
    func testCancelInvite() throws {
        try startServer()
        try launch(Sample.full)
        settled(button("開始"))
        app.terminate()
        try Sample.update(Sample.invited)
        app.launch()
        openRecord("イルガチェフェ")
        tap(button("どちらもちょうどいい"))
        tap("飲んだ人を追加")
        choosePerson("そうた")
        tap(button("招待を取り消す"))
        tap("招待を残す")
        settled(button("リンクを送る"))
        XCTAssertTrue(element("そうたへの招待の QR コード").exists)
        tap(button("招待を取り消す"))
        tap("取り消す")
        // 人を決める所へ戻り、続けて別の人を選べる。
        choosePerson("はるか")
        tap(button("招待を取り消す"))
        tap("取り消す")
        settled(field("新しい名前"))
        XCTAssertFalse(button("招待を取り消す").exists)
        tap("閉じる")
        waitUntil("待っていた人が並びから外れる") { button("飲んだ人を追加").isHittable && !button("そうた").exists }
        XCTAssertEqual(value(button("はるか")), "濃い")
        XCTAssertEqual(value(button("けんと")), "どちらもちょうどいい", "書きかけが残る")
        tap("確定")
        app.terminate()
        app.launch()
        openRecord("イルガチェフェ")
        XCTAssertFalse(button("そうた").exists)
        XCTAssertEqual(["けんと", "はるか"].map { value(button($0)) }, ["どちらもちょうどいい", "濃い"])
    }

    // MARK: ログインと同期

    /// マイページの、ログイン中の「アカウント」の行。値は、紐付いている相手。
    var account: XCUIElement { button("アカウント") }
    /// ログインしていないときの、マイページのログインのボタン。
    var signedOut: XCUIElement { button("Google で続ける") }

    /// ログインのボタンが出るのを待ち、押せる所まで送る。
    func revealSignedOut(file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(signedOut.waitForExistence(timeout: 15), "ログインのボタンが出る", file: file, line: line)
        reveal(signedOut)
        settled(signedOut, file: file, line: line)
    }

    /// マイページの「アカウント」の行を押して、アカウントの画面へ移る。
    func openAccount(file: StaticString = #filePath, line: UInt = #line) {
        reveal(account)
        tap(account, file: file, line: line)
        settled(button("ログアウト"), file: file, line: line)
    }

    /// 「Google で続ける」か、Google の行を押し、標準のログイン用ブラウザを開くかを聞かれたら、続ける（やめるなら cancel）。asked は、聞かれているあいだにすること。
    func openGoogle(from label: String = "Google で続ける", cancel: Bool = false, asked: () -> Void = {}, file: StaticString = #filePath, line: UInt = #line) {
        reveal(button(label))
        tap(button(label), file: file, line: line)
        let alert = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 15), "ログインの画面を開くかを聞かれる", file: file, line: line)
        asked()
        alert.buttons.element(boundBy: cancel ? 0 : 1).tap()
    }

    /// 偽の Google の画面で答える。
    func answerGoogle(_ answer: String, file: StaticString = #filePath, line: UInt = #line) {
        let link = app.webViews.links[answer]
        XCTAssertTrue(link.waitForExistence(timeout: 20), "Google の画面に「\(answer)」がある", file: file, line: line)
        link.tap()
    }

    /// マイページからログインし、初めての同期が終わって、「アカウント」の行が出るのを待つ。
    func logIn(file: StaticString = #filePath, line: UInt = #line) {
        openGoogle(file: file, line: line)
        answerGoogle("許可する", file: file, line: line)
        waitUntil("ログインの状態になる", file: file, line: line) { value(account) == "Google" }
        settled(account, file: file, line: line)
    }

    /// アプリを裏に回して、前面に戻す。
    func reopen() {
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackgroundSuspended, timeout: 20) || app.state == .runningBackground, "アプリが裏に回る")
        app.activate()
    }

    /// ほかの iPhone が、豆と、その豆の抽出を 1 件ずつ足す。
    func addFromOtherPhone(_ bean: String, number: Int) {
        let now = Int(Date().timeIntervalSince1970 * 1000)
        let uid = String(format: "%032x", number)
        server.add("beans", uid, [
            "name": bean, "roaster": "架空珈琲店", "country": NSNull(), "region": "", "farm": "", "variety": "", "process": NSNull(), "roast": NSNull(), "price_jpy": NSNull(), "notes": "",
            "created_at": now, "updated_at": now,
        ])
        server.add("brews", String(format: "%032x", 0xb000 + number), [
            "bean": uid, "started_at": now, "duration_sec": 180, "bean_weight": 15, "water_weight": 250, "grind": NSNull(), "water_temp": NSNull(), "pours": "[]", "notes": "",
        ])
    }

    /// ログインすると端末の記録が送られ、ログアウトして端末の記録がなくなっても、ログインし直すと戻る。ログインするまでは通信しない。
    func testLogin() throws {
        try startServer()
        try launch(Sample.full)
        openMyPage()
        revealSignedOut()
        XCTAssertFalse(account.exists)
        XCTAssertEqual(server.synced, 0)
        logIn()
        let stored = ["people": 4, "beans": 5, "brews": 8, "tastes": 10]
        XCTAssertEqual(server.stored, stored)
        openAccount()
        tap("ログアウト")
        revealSignedOut()
        waitUntil("サーバーでも鍵が無効になる") { server.logins == 0 }
        XCTAssertEqual(server.stored, stored)
        // アプリを入れ直した端末には、記録がない
        try launch(Sample.empty)
        openMyPage()
        XCTAssertFalse(button("はるか").exists)
        logIn()
        reveal(button("はるか"))
        XCTAssertEqual(server.stored, stored)
        openRecords()
        waitUntil("記録が戻る") { records.count == 8 }
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(button("はるか")), "濃い")
    }

    /// ほかの iPhone が足した記録は、アプリを開き直すか前面に戻ると、開いている一覧に出る。計測中は取り込まず、やめると出る。
    func testSyncFromOtherPhone() throws {
        try startServer()
        try launch(Sample.full)
        openMyPage()
        logIn()
        openRecords()
        addFromOtherPhone("ルワンダ", number: 1)
        reopen()
        waitUntil("開いている一覧に出る") { element(containing: "ルワンダ").exists }
        openTimer()
        tap("開始")
        settled(button("終了して保存"))
        addFromOtherPhone("ペルー", number: 2)
        let synced = server.synced
        reopen()
        waitUntil("受け取りに行く") { server.synced > synced }
        openRecordsByLink()
        XCTAssertFalse(element(containing: "ペルー").exists, "計測中は取り込まない")
        openTimer()
        tap("計測をやめる")
        tap("やめる")
        settled(button("開始"))
        openRecords()
        waitUntil("計測をやめると出る") { element(containing: "ペルー").exists }
        addFromOtherPhone("パナマ", number: 3)
        app.terminate()
        let before = server.synced
        app.launch()
        openRecords()
        waitUntil("開き直すと出る") { element(containing: "パナマ").exists }
        openMyPage()
        XCTAssertEqual(server.logins, 1, "ログインが続いている")
        waitUntil("開いたときに通信する") { server.synced > before }
        // 2 回目の通信がないことを、少し待ってから確かめる
        Thread.sleep(forTimeInterval: 2)
        XCTAssertEqual(server.synced, before + 1, "開いたときの通信は 1 回")
    }

    /// マイページを開いているだけなら、届いた人がその場で並ぶ。名前を打っているあいだは取り込まず、キーボードを閉じると、名前を保存してから取り込む。
    func testSyncWhileTypingName() throws {
        try startServer()
        func addPerson(_ name: String, number: Int) {
            server.add("people", String(format: "%032x", 0xa000 + number), ["name": name, "created_at": Int(Date().timeIntervalSince1970 * 1000)])
        }
        try launch(Sample.full)
        openMyPage()
        logIn()
        addPerson("みか", number: 1)
        reopen()
        waitUntil("開いているマイページに出る") { button("みか").exists }
        typeOwnName("けんと")
        addPerson("さき", number: 2)
        let synced = server.synced
        reopen()
        waitUntil("受け取りに行く") { server.synced > synced }
        waitForKeyboard(true)
        XCTAssertFalse(button("さき").exists, "名前を打っているあいだは取り込まない")
        field("自分の名前").typeText("\n")
        waitUntil("閉じると出る") { button("さき").exists }
        XCTAssertEqual(value(field("自分の名前")), "けんと")
        openPerson("さき")
        addPerson("みお", number: 3)
        reopen()
        tap("戻る")
        waitUntil("ゲストの画面を開いていても取り込む") { button("みお").exists }
    }

    /// 送れなければ、知らせを出さずに、アカウントの画面に「未送信」の件数を出し、つながると送る。電波がなくても、ログアウトはできる。
    func testUnsent() throws {
        try startServer()
        try launch(Sample.full)
        openMyPage()
        logIn()
        server.isUp = false
        openRecord("ニエリ")
        tap(button("濃い"))
        tap("確定")
        settled(button("記録を追加"))
        openMyPage()
        openAccount()
        waitUntil("味わいと合わせて 1 件が未送信") { element("未送信 1 件").exists }
        XCTAssertFalse(app.alerts.firstMatch.exists)
        server.isUp = true
        reopen()
        waitUntil("送り終えると件数が消える") { !element("未送信 1 件").exists }
        XCTAssertEqual(server.stored["tastes"], 11)
        server.isUp = false
        tap("ログアウト")
        revealSignedOut()
        XCTAssertTrue(button("はるか").exists)
    }

    /// アカウントを削除すると、サーバーの記録だけが消える。確認でやめるか、サーバーが受け付けなければ、何も変わらない。ほかの iPhone で削除していれば、次に開いたときに知らせる。
    func testDeleteAccount() throws {
        try startServer()
        try launch(Sample.full)
        openMyPage()
        logIn()
        openAccount()
        tap("アカウントを削除")
        XCTAssertTrue(element(containing: "サーバーから、豆 5 件、記録 8 件と、人の名前をすべて消します。").exists)
        tap("キャンセル")
        server.isUp = false
        tap("アカウントを削除")
        tap("削除する")
        let notice = app.alerts["アカウントを削除できませんでした"]
        XCTAssertTrue(notice.waitForExistence(timeout: 15))
        notice.buttons["閉じる"].tap()
        XCTAssertEqual(server.stored["brews"], 8)
        server.isUp = true
        tap("アカウントを削除")
        tap("削除する")
        revealSignedOut()
        XCTAssertEqual(server.stored, [:])
        XCTAssertTrue(button("はるか").exists)
        logIn()
        XCTAssertEqual(server.stored["brews"], 8)
        server.removeAccount()
        reopen()
        let deleted = app.alerts["ログアウトしました"]
        XCTAssertTrue(deleted.waitForExistence(timeout: 15))
        deleted.buttons["閉じる"].tap()
        revealSignedOut()
        openRecords()
        XCTAssertEqual(records.count, 8)
    }

    /// ログインをやめても何も出ず、失敗したときだけ知らせる。どちらも、もう一度押せる。
    func testCancelLogin() throws {
        try startServer()
        try launch(Sample.full)
        openMyPage()
        openGoogle(cancel: true)
        revealSignedOut()
        openGoogle()
        answerGoogle("許可しない")
        revealSignedOut()
        XCTAssertFalse(app.alerts.firstMatch.exists)
        openGoogle()
        XCTAssertTrue(app.webViews.links["許可する"].waitForExistence(timeout: 20))
        server.isUp = false
        answerGoogle("許可する")
        let notice = app.alerts["ログインできませんでした"]
        XCTAssertTrue(notice.waitForExistence(timeout: 15))
        notice.buttons["閉じる"].tap()
        revealSignedOut()
        XCTAssertFalse(account.exists)
        XCTAssertEqual(server.synced, 0)
    }

    /// 紐付けていない相手の行を押すと紐付き、両方が紐付いていれば、確認のあとに外せる。最後の 1 つは押せない。やめても何も出ず、失敗すると知らせる。どれも、アカウントの画面のまま行が変わる。
    func testLinkAndUnlink() throws {
        try startServer()
        func assertRow(_ name: String, _ state: String, pressable: Bool, line: UInt = #line) {
            waitUntil("\(name) の行が「\(state)」", line: line) { value(element(name)) == state && button(name).exists == pressable }
        }
        func dismiss(_ title: String, line: UInt = #line) {
            let notice = app.alerts[title]
            XCTAssertTrue(notice.waitForExistence(timeout: 15), title, line: line)
            notice.buttons["閉じる"].tap()
        }
        try launch(Sample.full)
        openMyPage()
        logIn()
        openAccount()
        assertRow("Google", "紐付いています", pressable: false)
        assertRow("Apple", "紐付いていません", pressable: true)
        // ほかの iPhone で、Apple を紐付けて Google を外したことは、次の同期で分かる。
        server.links = ["apple"]
        reopen()
        assertRow("Apple", "紐付いています", pressable: false)
        assertRow("Google", "紐付いていません", pressable: true)
        openGoogle(from: "Google", cancel: true)
        settled(button("Google"))
        XCTAssertFalse(app.alerts.firstMatch.exists)
        openGoogle(from: "Google")
        XCTAssertTrue(app.webViews.links["許可する"].waitForExistence(timeout: 20))
        server.isUp = false
        answerGoogle("許可する")
        dismiss("Google を紐付けられませんでした")
        server.isUp = true
        openGoogle(from: "Google")
        answerGoogle("許可する")
        for name in ["Apple", "Google"] { assertRow(name, "紐付いています", pressable: true) }
        XCTAssertEqual(server.logins, 1, "紐付けるために使った鍵は残らない")
        tap(button("Google"))
        let question = app.alerts["Google を外しますか？"]
        XCTAssertTrue(question.waitForExistence(timeout: 15))
        XCTAssertTrue(question.staticTexts["記録はそのまま残ります。これからは Apple でログインします。ほかの iPhone はログアウトします。"].exists)
        question.buttons["キャンセル"].tap()
        server.isUp = false
        tap(button("Google"))
        tap("外す")
        dismiss("Google を外せませんでした")
        XCTAssertEqual(server.links, ["apple", "google"])
        server.isUp = true
        tap(button("Google"))
        tap("外す")
        assertRow("Google", "紐付いていません", pressable: true)
        assertRow("Apple", "紐付いています", pressable: false)
        XCTAssertEqual(server.links, ["apple"])
        XCTAssertEqual(server.stored["brews"], 8)
        settled(button("ログアウト"))
    }

    // MARK: プリセット

    /// 記録から、その淹れ方を name のプリセットに登録し、タイマーに移る。
    func registerPreset(from bean: String, as name: String, file: StaticString = #filePath, line: UInt = #line) {
        openRecord(bean, file: file, line: line)
        tap("プリセットに登録", file: file, line: line)
        settled(field("名前"), file: file, line: line)
        XCTAssertTrue(value(field("名前")).hasPrefix(bean), "名前は、初めから豆の名前: \(value(field("名前")))", file: file, line: line)
        rename(to: name, file: file, line: line)
        tap("確定", file: file, line: line)
        waitUntil("登録の面が閉じる", file: file, line: line) { !field("名前").exists }
        settledRecord(file: file, line: line)
        tap("戻る", file: file, line: line)
        openTimer(file: file, line: line)
        settled(button("開始"), file: file, line: line)
        settled(button("プリセット"), file: file, line: line)
    }

    func choosePreset(_ name: String?, file: StaticString = #filePath, line: UInt = #line) {
        tap(button("プリセット"), file: file, line: line)
        tap(name.map { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS '。豆 '", "\($0)。")).firstMatch } ?? button("なし"), file: file, line: line)
        waitUntil("プリセットが選ばれる", file: file, line: line) { value(button("プリセット")).hasPrefix(name ?? "なし") }
        settled(button("開始"), file: file, line: line)
    }

    /// 記録から登録して選ぶと条件と予定が入り、その条件から提案し直す。目安の累計湯量を見ながら 3 投して終えると、累計湯量が入っている。
    /// プリセットは用意の使う豆の行の右側に出て、「開始」を押すと消え、時計は動かない。抽出の確定では出さない。次の一杯でも選ばれたまま。
    func testBrewWithPreset() throws {
        try launch(Sample.full)
        settled(button("開始"))
        XCTAssertFalse(element("プリセット").exists, "プリセットが 1 つもなければ、右側を出さない")
        registerPreset(from: "サンタ・ロサ", as: "いつもの")
        XCTAssertEqual(value(button("プリセット")), "なし")
        let bean = settled(button("使う豆")), preset = settled(button("プリセット"))
        XCTAssertTrue(preset.minX >= bean.maxX - 1 && abs(preset.minY - bean.minY) < 1 && abs(preset.height - bean.height) < 1, "豆の右に、同じ高さで並ぶ: \(bean) \(preset)")
        XCTAssertTrue(preset.width >= 44 && preset.height >= 44, "押せる大きさ: \(preset)")
        XCTAssertEqual(button("豆量").frame.minY - preset.maxY, 26, accuracy: 1, "条件との間は、面どうしの余白と、条件の面の内側の余白")
        settled(button("提案を反映"))
        func assertSteady(line: UInt = #line) {
            settled(button("開始"), line: line)
            let before = element(containing: "経過時間").frame
            tap("開始", line: line)
            settled(button("1 投目の注ぎ終わり"), line: line)
            XCTAssertEqual(element(containing: "経過時間").frame.midY, before.midY, accuracy: 1, "「開始」の前後で時計の位置が変わらない", line: line)
            XCTAssertFalse((["使う豆", "プリセット"] + conditionLabels).contains { element($0).exists }, "計測中は、用意の面を出さない", line: line)
        }
        assertSteady()
        XCTAssertFalse(element("目安の累計湯量").exists, "予定がなければ出さない")
        tap("計測をやめる")
        tap("やめる")
        choosePreset("いつもの")
        XCTAssertEqual(value(button("プリセット")), "いつもの、コロンビア", "登録したときの豆の生産国も出る")
        XCTAssertTrue(value(element("使う豆")).hasPrefix("イルガチェフェ G1"))
        XCTAssertEqual(conditionLabels.map { value(button($0)) }, ["20 グラム", "320 グラム", "20 クリック", "90 度"])
        XCTAssertEqual(value(element("次の一杯")), "挽き目を 17 クリック に下げる、前回は酸っぱかった", "プリセットの条件から提案し直す")
        tap(button("提案を反映"))
        waitUntil("挽き目が提案の値になる") { value(button("挽き目")) == "17 クリック" && !button("提案を反映").exists }

        assertSteady()
        XCTAssertEqual(value(settledButton("1 投目の注ぎ終わり")), "20 秒、累計 50 グラムまで")
        XCTAssertEqual(value(element("目安の累計湯量")), "50 グラム")
        tap("1 投目の注ぎ終わり")
        XCTAssertEqual(value(settledButton("2 投目の注ぎ始め")), "40 秒、累計 120 グラムまで")
        XCTAssertEqual(value(element("目安の累計湯量")), "120 グラム", "待つ間は、次の投目の累計")
        app.terminate()
        app.launch()
        XCTAssertEqual(value(settledButton("2 投目の注ぎ始め")), "40 秒、累計 120 グラムまで", "開き直しても、予定が続く")
        XCTAssertEqual(value(element("目安の累計湯量")), "120 グラム")
        tap("2 投目の注ぎ始め")
        tap("2 投目の注ぎ終わり")
        tap("3 投目の注ぎ始め")
        tap("終了して保存")
        settled(button("確定"))
        waitUntil("抽出の確定は、豆だけ") { !element("プリセット").exists && abs(button("豆量").frame.minY - button("使う豆").frame.maxY - 26) < 1 }
        XCTAssertEqual((1...3).map { value(button("\($0) 投目の累計湯量")) }, ["50 グラム", "120 グラム", "200 グラム"])
        // 計測に戻ると、注いでいる途中の面になる。
        tap("計測に戻る")
        tap(app.alerts.buttons["計測に戻る"])
        settled(button("3 投目の注ぎ終わり"))
        XCTAssertEqual(value(element("目安の累計湯量")), "200 グラム")
        tap("終了して保存")
        settled(button("確定"))
        tap("確定")
        settled(button("抽出に戻る"))
        tap(button("酸味"))
        tap("確定")

        let apply = settled(button("提案を反映"))
        XCTAssertEqual(value(button("プリセット")), "いつもの、コロンビア", "次の一杯でも選ばれたまま")
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        tap("計測をやめる")
        tap("やめる")
        assertSameFrame(settled(button("提案を反映")), apply, "計測をやめると「反映」が戻る")
        tap(button("提案を反映"))
        XCTAssertEqual(value(button("挽き目")), "15 クリック")
        choosePreset(nil)
        XCTAssertEqual(value(button("挽き目")), "17 クリック", "外すと、豆の前回の条件に戻る")
    }

    /// プリセットを選ばず、挽き目と湯温が未入力の前回を 5 投で淹れて苦ければ、注ぎ終わりを早める提案をする。湯量を手で変えると予定も合わせ、未入力なら何も反映しない。
    /// 反映した予定は、注いでいる間も、アプリを開き直したあとも続き、注ぎ終えた投目には予定の累計湯量が入る。
    func testPourSuggestion() throws {
        try launch(Sample.full)
        settled(button("開始"))
        app.terminate()
        try Sample.update(Sample.fivePoured + Sample.rated(strength: 0, bias: 1))
        app.launch()
        settled(button("提案を反映"))
        XCTAssertEqual(conditionLabels.map { value(button($0)) }, ["15 グラム", "250 グラム", "未設定", "未設定"])
        let suggested = "注ぎ終わりを 3 分 10 秒 に早めます、前回は苦かった"
        XCTAssertEqual(value(element("次の一杯")), suggested)
        clear("湯量")
        waitUntil("湯量が未入力なら、予定も作れないので、提案を出さない") { !button("提案を反映").exists && !element("次の一杯").exists }
        // 未入力の湯量は、選んだときに始まりの値（250 g）になる。
        turn("湯量", by: -2)
        tap(x: app.frame.midX, y: app.frame.height * 0.2)
        settled(button("提案を反映"))
        XCTAssertEqual(value(element("次の一杯")), suggested)
        tap(button("提案を反映"))
        waitUntil("反映のボタンが消える") { !button("提案を反映").exists }
        XCTAssertEqual(value(button("湯量")), "240 グラム", "手で変えた湯量は残る")

        tap("開始")
        XCTAssertEqual(value(settledButton("1 投目の注ぎ終わり")), "20 秒、累計 48 グラムまで")
        XCTAssertEqual(value(element("目安の累計湯量")), "48 グラム")
        app.terminate()
        app.launch()
        XCTAssertEqual(value(settledButton("1 投目の注ぎ終わり")), "20 秒、累計 48 グラムまで", "開き直しても、予定が続く")
        tap("1 投目の注ぎ終わり")
        XCTAssertEqual(value(settledButton("2 投目の注ぎ始め")), "45 秒、累計 96 グラムまで")
        XCTAssertEqual(value(element("目安の累計湯量")), "96 グラム", "待つ間は、次の投目の累計")
        tap("終了して保存")
        settled(button("確定"))
        XCTAssertEqual(value(button("1 投目の累計湯量")), "48 グラム")
    }

    /// 予定が 10 投でも、時計と目安の累計湯量は送らずに見え、時計は動かない。注ぎ終えたら目安の面はない。
    func testManyPlannedPours() throws {
        try launch(Sample.full)
        settled(button("開始"))
        app.terminate()
        try Sample.update(Sample.manyPlanned)
        app.launch()
        tap("開始")
        let top = settled(element(containing: "経過時間"))
        for number in 1...10 {
            if number > 1 { tap("\(number) 投目の注ぎ始め") }
            settled(button("\(number) 投目の注ぎ終わり"))
            assertShown([element(containing: "経過時間"), element("目安の累計湯量")], above: button("\(number) 投目の注ぎ終わり"))
            XCTAssertEqual(element(containing: "経過時間").frame.midY, top.midY, accuracy: 1, "時計の位置が変わらない")
            tap("\(number) 投目の注ぎ終わり")
        }
        settled(button("11 投目の注ぎ始め"))
        XCTAssertEqual(value(button("11 投目の注ぎ始め")), "", "予定より多い投目には、予定を告げない")
        waitUntil("目安の面が消える") { !element("目安の累計湯量").exists }
    }

    /// 選ぶ面の鉛筆で直すと、予定だけが新しくなり、条件と記録は変わらない。最後の 1 つを消すと、選ぶ面が閉じ、条件は残り、行のプリセットの側が消える。
    func testEditPreset() throws {
        try launch(Sample.full)
        registerPreset(from: "サンタ・ロサ", as: "いつもの")
        choosePreset("いつもの")
        turn("湯温", by: 2)
        tap(button("湯温"))
        tap(button("プリセット"))
        tap("いつものを編集")
        settled(button("いつものを共有"))
        XCTAssertFalse(button("確定").exists, "書き換えるまで「確定」は出ない")
        turn("2 投目の累計湯量", by: 5)
        rename(to: "")
        waitUntil("名前が空なら「確定」を押せない") { button("確定").exists && !button("確定").isEnabled }
        rename(to: "アイス")
        tap("プリセットの一覧に戻る")
        tap("続ける")
        settled(button("いつものを共有"))
        tap("確定")
        settled(button("アイスを編集"))
        XCTAssertTrue(element(containing: "アイス。コロンビア。豆 20 g、湯 320 g、3 投").isSelected)
        tap("閉じる")
        settled(button("開始"))
        XCTAssertEqual(value(button("プリセット")), "アイス、コロンビア")
        XCTAssertEqual(value(button("湯温")), "92 度", "用意の条件は変わらない")
        tap("開始")
        tap("1 投目の注ぎ終わり")
        XCTAssertEqual(value(element("目安の累計湯量")), "125 グラム", "新しい予定になる")
        tap("計測をやめる")
        tap("やめる")
        settled(button("開始"))
        tap(button("プリセット"))
        tap("アイスを編集")
        reveal(button("このプリセットを削除"))
        tap("このプリセットを削除")
        settled(element(containing: "「アイス」を削除します。"))
        shot("preset-delete")
        tap("削除する")
        settled(button("開始"))
        waitUntil("行のプリセットの側が消える") {
            !element("プリセット").exists && abs(button("豆量").frame.minY - button("使う豆").frame.maxY - 26) < 1
        }
        XCTAssertEqual(value(button("湯温")), "92 度", "条件は残る")
        openRecord("サンタ・ロサ")
        XCTAssertEqual(value(button("2 投目の累計湯量")), "120 グラム", "記録は変わらない")
    }

    // MARK: レシピの共有

    /// 直す欄の「共有」で共有の画面が出て、閉じると書き換えが残る。打っている途中の数字も送り、欄の値になっている。送れなければ知らせる。
    func testSharePreset() throws {
        try launch(Sample.full)
        registerPreset(from: "サンタ・ロサ", as: "いつもの")
        tap(button("プリセット"))
        tap("いつものを編集")
        let share = button("いつものを共有")
        let sheet = app.otherElements["ActivityListView"]
        func shareAndClose() {
            tap(share)
            waitUntil("共有の画面が出る") { sheet.exists }
            shot("share-preset")
            // 共有の画面の外を押すと閉じる。
            tap(x: app.frame.midX, y: app.frame.height * 0.1)
            waitUntil("共有の画面が閉じる") { !sheet.exists }
            settled(share)
        }
        turn("2 投目の累計湯量", by: 5)
        shareAndClose()
        XCTAssertEqual(value(button("2 投目の累計湯量")), "125 グラム", "書きかけが残る")
        XCTAssertTrue(button("確定").isEnabled, "共有しても保存しない")

        select("湯量")
        tap(button("湯量"))
        waitForKeyboard(true)
        waitUntil("「湯量」の入力欄に替わる") { field("湯量").exists }
        field("湯量").typeText("333")
        shareAndClose()
        XCTAssertEqual(value(button("湯量")), "333 グラム", "打った値が欄に入っている")

        rename(to: "")
        tap(share)
        let notice = app.alerts["このプリセットは共有できません"]
        XCTAssertTrue(notice.waitForExistence(timeout: 15))
        XCTAssertFalse(sheet.exists, "共有の画面は出ない")
        notice.buttons["閉じる"].tap()
    }

    let recipeName = "👩‍🍳 朝のグアテマラ☕️"
    /// レシピの画面の「追加」。
    var addRecipe: XCUIElement { button("プリセットに追加") }
    var grindSwitch: XCUIElement { app.switches["挽き目も追加"].firstMatch }

    func base64url(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    /// レシピのリンクの「#」のあと。changes で、見本の項目を替えるか足す。
    func recipeCode(_ changes: [String: Any] = [:]) -> String {
        let sample: [String: Any] = ["v": 1, "name": recipeName, "bean": 15, "water": 250, "grind": 18, "temp": 92.5, "pours": [[0, 10, 50], [40, 55, 250]]]
        return base64url(try! JSONSerialization.data(withJSONObject: sample.merging(changes) { $1 }))
    }

    /// レシピのリンクを開く。アプリが止まっていれば、起動する。
    func openRecipe(_ code: String) { app.open(URL(string: "brewia://recipe#\(code)")!) }

    /// 用意の画面から開く選ぶ面に並ぶ、プリセットの名前。上から順。
    func presetNames(file: StaticString = #filePath, line: UInt = #line) -> [String] {
        tap(button("プリセット"), file: file, line: line)
        settled(button("なし"), file: file, line: line)
        let names = app.buttons.matching(NSPredicate(format: "label ENDSWITH %@", "を編集")).allElementsBoundByIndex.map { String($0.label.dropLast("を編集".count)) }
        tap("閉じる", file: file, line: line)
        settled(button("開始"), file: file, line: line)
        return names
    }

    /// アプリが動いていても止まっていても、リンクからレシピの中身が出る。「追加」を押すまでプリセットは増えず、続けて 2 回押しても 1 つだけ足され、選ばれない。同じ名前には番号が付く。
    /// 挽き目は、切り替えたときだけ入り、挽き目のないレシピには切り替えが出ない。開いたまま別のリンクを開くと、中身も切り替えも新しくなる。足したあとは、開いたもとの画面へ戻る。
    func testRecipeFromLink() throws {
        try launch(Sample.full)
        settled(button("開始"))
        for running in [true, false] {
            if !running { app.terminate() }
            openRecipe(recipeCode())
            settled(addRecipe)
            XCTAssertEqual(value(element("名前")), recipeName)
            XCTAssertEqual(conditionLabels.map { value(element($0)) }, ["15 グラム", "250 グラム", "18 クリック", "92.5 度"])
            XCTAssertEqual((1...2).map { value(element("\($0) 投目の予定")) }, ["0:00 から 0:10、累計 50 g", "0:40 から 0:55、累計 250 g"])
            XCTAssertEqual(value(grindSwitch), "0")
            tap("戻る")
            settled(button("開始"))
            XCTAssertFalse(element("プリセット").exists, "開いただけでは、プリセットが増えない")
        }
        openRecipe(recipeCode(["grind": NSNull()]))
        settled(addRecipe)
        XCTAssertFalse(grindSwitch.exists, "挽き目がなければ、切り替えは出ない")
        tap("戻る")
        settled(button("開始"))
        openRecipe(recipeCode())
        settled(addRecipe)
        addRecipe.doubleTap()
        settled(button("開始"))
        waitUntil("足しただけでは選ばれない") { value(button("プリセット")) == "なし" }
        XCTAssertEqual(presetNames(), [recipeName])
        openRecords()
        openRecipe(recipeCode(["name": "夜の一杯"]))
        settled(addRecipe)
        tap(grindSwitch)
        waitUntil("切り替えがオンになる") { value(grindSwitch) == "1" }
        openRecipe(recipeCode())
        waitUntil("中身が替わる") { value(element("名前")) == recipeName }
        XCTAssertEqual(value(grindSwitch), "0", "切り替えも、初めに戻る")
        tap(grindSwitch)
        waitUntil("切り替えがオンになる") { value(grindSwitch) == "1" }
        tap(addRecipe)
        settled(button("記録を追加"))
        tap("戻る")
        settled(button("開始"))
        XCTAssertEqual(value(button("プリセット")), "なし")
        XCTAssertEqual(presetNames(), ["\(recipeName) 2", recipeName])
        for (name, grind) in [("\(recipeName) 2", "18 クリック"), (recipeName, "未設定")] {
            tap(button("プリセット"))
            tap("\(name)を編集")
            settled(field("名前"))
            XCTAssertEqual(value(field("名前")), name)
            XCTAssertEqual(value(frontButton("挽き目")), grind)
            tap("閉じる")
            settled(button("開始"))
        }
    }

    /// 書きかけの記録の上でレシピを開いて、戻っても「追加」しても、レシピの画面だけが閉じて、記録の画面に書きかけが残り、確定できる。
    /// 足したレシピと同じ名前になるはずの登録は、後ろに番号が付いて通る。
    func testRecipeOverRecord() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        tap(button("薄い"))
        settled(button("確定"))
        let bean = "ニエリ AA"
        for leave in ["戻る", "プリセットに追加"] {
            openRecipe(recipeCode(["name": bean]))
            settled(addRecipe)
            tap(button(leave))
            settled(button("この抽出の記録を削除"))
            XCTAssertFalse(addRecipe.exists || button("破棄して戻る").exists, "「\(leave)」で、レシピの画面だけが閉じる")
            XCTAssertEqual(selectedTastes, ["薄い"], "書きかけが残る")
        }
        tap("プリセットに登録")
        settled(field("名前"))
        XCTAssertEqual(value(field("名前")), "\(bean) 2", "足したレシピと同じ名前には番号が付く")
        tap(frontButton("確定"))
        waitUntil("登録の面が閉じる") { !field("名前").exists }
        settled(button("この抽出の記録を削除"))
        tap("確定")
        settled(button("記録を追加"))
        tap("戻る")
        settled(button("開始"))
        XCTAssertEqual(presetNames(), ["\(bean) 2", bean])
        openRecord("ニエリ")
        XCTAssertEqual(selectedTastes, ["薄い"])
    }

    /// 決まりから外れたリンクと、新しい版のリンクでは、文だけが出て、足せない。戻ると、プリセットは増えていない。
    func testBadRecipeLink() throws {
        try launch(Sample.full)
        settled(button("開始"))
        var broken = try JSONSerialization.data(withJSONObject: ["v": 1, "name": "?", "bean": 15, "water": 250, "grind": 18, "temp": 92, "pours": []] as [String: Any])
        broken.replaceSubrange(broken.firstIndex(of: UInt8(ascii: "?"))!..<(broken.firstIndex(of: UInt8(ascii: "?"))! + 1), with: [0xe3, 0x81])
        let bad = [
            "中身なし": "", "壊れた base64url": String(recipeCode().dropLast()), "壊れた UTF-8": base64url(broken), "範囲の外の数": recipeCode(["bean": 101]),
            "並びの逆の投目": recipeCode(["pours": [[40, 55, 250], [0, 10, 50]]]), "余分な項目": recipeCode(["country": "ethiopia"]),
            "見えない文字の名前": recipeCode(["name": "朝\u{3164}"]), "分解した形の名前": recipeCode(["name": "\u{30AB}\u{3099}テマラ"]),
        ].map { ($0, $1, "このレシピは開けません。") }
        for (what, code, message) in bad + [("新しい版", recipeCode(["v": 2]), "アプリを更新すると開けます。")] {
            openRecipe(code)
            settled(element(message))
            XCTAssertFalse(addRecipe.exists || element("名前").exists, "\(what)では、中身も「追加」も出ない")
            tap("戻る")
            settled(button("開始"))
            XCTAssertFalse(element("プリセット").exists, "\(what)では、プリセットが増えない")
        }
    }

    /// 計測中、抽出の確定、味わいの上にレシピを開いて、戻っても「追加」しても、開いたときの続きになる。止めたアプリをリンクで開いても、計測が続く。
    func testRecipeWhileBrewing() throws {
        try launch(Sample.full + Sample.running)
        func clock() -> Int { Int(element(containing: "経過時間 ").label.filter(\.isNumber))! }
        tap("1 投目の注ぎ終わり")
        settled(button("2 投目の注ぎ始め"))
        let started = clock()
        openRecipe(recipeCode())
        settled(addRecipe)
        tap("戻る")
        settled(button("2 投目の注ぎ始め"))
        XCTAssertGreaterThan(clock(), started, "時計は進み続けている")
        tap("2 投目の注ぎ始め")
        for running in [true, false] {
            settled(button("2 投目の注ぎ終わり"))
            if !running { app.terminate() }
            openRecipe(recipeCode())
            tap(addRecipe)
        }
        settled(button("2 投目の注ぎ終わり"))
        tap("2 投目の注ぎ終わり")
        finishBrew()
        turn("湯温", by: -3)
        openRecipe(recipeCode())
        tap(addRecipe)
        settled(button("総抽出時間"))
        XCTAssertEqual(value(button("湯温")), "89 度", "抽出の確定の書きかけが残る")
        tap("確定")
        settled(button("抽出に戻る"))
        tap(button("濃い"))
        openRecipe(recipeCode())
        tap(addRecipe)
        settled(button("抽出に戻る"))
        XCTAssertEqual(selectedTastes, ["濃い"], "味わいの書きかけが残る")
        tap("確定")
        settled(button("開始"))
        XCTAssertEqual(presetNames(), ["\(recipeName) 4", "\(recipeName) 3", "\(recipeName) 2", recipeName])
    }

    /// 入れたばかりのアプリをリンクで開くと、最初のページのあとにレシピが出る。足すと、用意されたプリセットと合わせて 2 つになり、同じ名前には番号が付く。ミルがなければ、挽き目を足す切り替えは出ない。
    func testRecipeAfterInstall() throws {
        app.terminate()
        try Sample.install(Sample.empty, tips: false, gear: nil)
        openRecipe(recipeCode(["name": "はじめの一杯"]))
        settled(button("はじめる"))
        XCTAssertFalse(addRecipe.exists, "下の画面は読み上げない")
        tap("はじめる")
        settled(addRecipe)
        XCTAssertEqual(value(element("挽き目")), "18 クリック", "ミルがなくても、送られた数字は出る")
        XCTAssertFalse(grindSwitch.exists)
        tap(addRecipe)
        settled(button("開始"))
        XCTAssertEqual(value(button("プリセット")), "はじめの一杯")
        XCTAssertEqual(presetNames(), ["はじめの一杯 2", "はじめの一杯"])
    }

    // MARK: 一覧の絞り込み

    /// 絞り込みの欄を開く。
    func openFilter(file: StaticString = #filePath, line: UInt = #line) {
        tap(button("絞り込み"), file: file, line: line)
        waitUntil("欄が開く", file: file, line: line) { value(button("絞り込み")) == "開いています" }
    }

    /// 欄を押し、下から出た面で、option から始まる行を選ぶ。without は、その面に出ないはずの選択肢。
    func filter(_ field: String, by option: String, without absent: String? = nil, file: StaticString = #filePath, line: UInt = #line) {
        // 豆を選ぶ面の中の欄なら、後ろの面の × は残る。
        let behind = app.buttons.matching(NSPredicate(format: "label == %@", "閉じる")).count
        tap(button(field), file: file, line: line)
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", option)).firstMatch
        settled(row, file: file, line: line)
        if let absent { XCTAssertFalse(button(absent).exists, "「\(absent)」は選べない", file: file, line: line) }
        tap(row, file: file, line: line)
        waitUntil("面が閉じる", file: file, line: line) { app.buttons.matching(NSPredicate(format: "label == %@", "閉じる")).count <= behind }
        settled(button(field), file: file, line: line)
    }

    /// 記録を 1 つの豆に絞り込める。欄は「追加」のすぐ上に開き、選ぶと一覧が先頭に戻る。記録を開いて戻っても残り、⊗ か、絞り込みのボタンか、「追加」で元に戻る。
    func testFilterRecords() throws {
        // 初めに描く 20 件に収まらないよう、古い記録を足す。
        try launch(Sample.full + "INSERT INTO brews (bean_id, started_at, duration_sec, pours) SELECT 2, started_at - 1000000000 * n, duration_sec, '[]' FROM brews, (SELECT 1 AS n UNION SELECT 2 UNION SELECT 3 UNION SELECT 4);")
        openRecords()
        waitUntil("すべての記録が並ぶ") { records.count == 40 }
        let first = settled(records.firstMatch)
        XCTAssertEqual(value(button("絞り込み")), "閉じています")
        scroll(app.frame.height * 0.4)
        let seen = settled(records.element(boundBy: 7)), add = settled(button("記録を追加")), toggle = settled(button("絞り込み"))
        let gap = CGPoint(x: (add.maxX + toggle.minX) / 2, y: add.midY)
        XCTAssertTrue(records.allElementsBoundByIndex.contains { $0.frame.contains(gap) }, "「追加」と絞り込みの間の後ろに、記録の行がある")
        tap(x: gap.x, y: gap.y)
        Thread.sleep(forTimeInterval: 1)
        XCTAssertFalse(button("この抽出の記録を削除").exists, "すき間を押しても、後ろの記録は開かない")
        openFilter()
        XCTAssertEqual(settled(button("並び順")).maxY + 12, add.minY, accuracy: 1, "欄が「追加」のすぐ上に開く")
        XCTAssertLessThan(settled(button("豆")).maxY, button("並び順").frame.minY, "豆、並び順の順に並ぶ")
        assertSameFrame(button("記録を追加").frame, add, "開いても「追加」は動かない")
        assertSameFrame(button("絞り込み").frame, toggle, "開いても絞り込みのボタンは動かない")
        assertSameFrame(settled(records.element(boundBy: 7)), seen, "開いただけでは一覧を送らない")
        XCTAssertEqual(value(button("豆")), "すべて")
        XCTAssertEqual(records.count, 40, "選ぶまで絞り込まない")

        filter("豆", by: "イルガチェフェ G1。")
        waitUntil("選んだ豆の記録だけになる") { records.count == 2 && value(button("豆")) == "イルガチェフェ G1" }
        XCTAssertEqual(settled(records.firstMatch).minY, first.minY, accuracy: 1, "選ぶと、一覧が先頭に戻る")
        tap(records.firstMatch)
        settledRecord()
        tap("戻る")
        settled(button("記録を追加"))
        XCTAssertEqual(records.count, 2, "記録を開いて戻っても、絞り込みは残る")
        tap("豆の絞り込みを解除")
        waitUntil("すべてに戻る") { records.count == 40 && value(button("豆")) == "すべて" }

        filter("豆", by: "豆なし")
        waitUntil("豆なしの記録だけになる") { records.count == 1 && value(button("豆")) == "豆なし" }
        tap(button("絞り込み"))
        waitUntil("欄が閉じて、元に戻る") { !button("豆").exists && records.count == 40 && value(button("絞り込み")) == "閉じています" }
        assertSameFrame(settled(records.firstMatch), first, "一覧の位置も元に戻る")

        openFilter()
        filter("豆", by: "サンタ・ロサ。")
        waitUntil("選んだ豆の記録だけになる") { records.count == 2 }
        tap("記録を追加")
        tap("戻る")
        settled(button("記録を追加"))
        waitUntil("「追加」で元に戻る") { !button("豆").exists && records.count == 40 }
    }

    /// 記録を、古い順と、自分の味わいがちょうどいい順に並べられる。豆での絞り込みと一緒に使え、絞り込みのボタンを 1 回押すと新しい順に戻る。
    func testSortRecords() throws {
        try launch(Sample.full)
        // 見本の記録は、総抽出時間で見分けられる。
        func times() -> [String] { records.allElementsBoundByIndex.map { String($0.label.components(separatedBy: "。味わい")[0].suffix(4)) } }
        let newest = ["3:05", "3:30", "2:50", "3:20", "2:30", "3:10", "3:40", "3:25"]
        openRecords()
        XCTAssertEqual(times(), newest)
        let first = settled(records.firstMatch)
        openFilter()
        // 欄の台に触れない高さから送る。
        scroll(app.frame.height * 0.3)
        XCTAssertLessThan(settled(records.element(boundBy: 2)).minY, first.maxY + first.height, "欄が開いている間も、終わりまで送れる")
        tap(button("絞り込み"))
        assertSameFrame(settled(records.firstMatch), first, "送ってから閉じても、一覧の下に空きが残らない")
        openFilter()
        XCTAssertEqual(value(button("並び順")), "新しい順")
        filter("並び順", by: "古い順")
        waitUntil("古い順に並ぶ") { times() == newest.reversed() }
        filter("並び順", by: "味わいがちょうどいい順")
        waitUntil("ちょうどいい味わいから並び、未記録は最後になる") { times() == ["2:30", "3:05", "2:50", "3:30", "3:40", "3:25", "3:20", "3:10"] }
        filter("豆", by: "イルガチェフェ G1。")
        waitUntil("絞り込んでも並び順が残る") { times() == ["3:05", "3:10"] && value(button("並び順")) == "味わいがちょうどいい順" }
        tap(button("絞り込み"))
        waitUntil("1 回で、絞り込みも並び順も元に戻る") { !button("並び順").exists && times() == newest }
    }

    /// 絞り込みの入口は、1 件でもあれば出て、空の一覧には出ない。登録した豆に生産国も焙煎度もなければ、その欄は押せない「-」になる。
    func testFilterSingle() throws {
        try launch(Sample.full + "DELETE FROM brews WHERE id <> 5; DELETE FROM beans WHERE id <> 2; UPDATE beans SET country = NULL, roast = NULL;")
        openBeans()
        openFilter()
        for name in ["生産国", "焙煎度"] {
            XCTAssertEqual(value(element(name)), "なし", name)
            XCTAssertFalse(button(name).exists, "\(name) は押せない")
        }
        XCTAssertEqual(value(settledButton("並び順")), "最近淹れた順")
        XCTAssertTrue(element(containing: "サンプルブレンド").exists)
        tap("閉じる")
        openRecords()
        openFilter()
        filter("豆", by: "豆なし")
        XCTAssertEqual(records.count, 1)
        try launch(Sample.empty)
        openBeans()
        XCTAssertFalse(button("絞り込み").exists, "豆がなければ出ない")
        tap("閉じる")
        openRecords()
        XCTAssertFalse(button("絞り込み").exists, "空の一覧には出ない")
    }

    /// 豆を生産国と焙煎度で絞り込み、並び順を替え、絞り込みのボタンを 1 回押して元に戻せる。
    func testFilterBeans() throws {
        try launch(Sample.full + "UPDATE beans SET country = 'ethiopia' WHERE id = 4; UPDATE beans SET name = 'アイス用' WHERE id = 5;")
        func names() -> [String] { beans.allElementsBoundByIndex.map { String($0.label.prefix { $0 != "。" }) } }
        let recent = ["イルガチェフェ G1", "サンタ・ロサ", "サンプルブレンド", "ニエリ AA", "アイス用"]
        openBeans()
        XCTAssertEqual(names(), recent)
        openFilter()
        XCTAssertEqual(["生産国", "焙煎度", "並び順"].map { value(button($0)) }, ["すべて", "すべて", "最近淹れた順"])
        filter("並び順", by: "名前順")
        waitUntil("名前順に並ぶ") { names() == ["アイス用", "イルガチェフェ G1", "サンタ・ロサ", "サンプルブレンド", "ニエリ AA"] }
        filter("並び順", by: "焙煎度の浅い順")
        waitUntil("焙煎度の浅い順に並ぶ") { names() == ["イルガチェフェ G1", "サンプルブレンド", "ニエリ AA", "サンタ・ロサ", "アイス用"] }
        tap(button("生産国"))
        assertAreas([("アフリカ・中東", ["エチオピア", "エチオピア"]), ("中南米", ["コロンビア", "ブラジル"])])
        tap(frontButton("閉じる"))
        filter("生産国", by: "エチオピア", without: "ケニア")
        waitUntil("選んだ国の豆だけになる") { names() == ["イルガチェフェ G1", "ニエリ AA"] }
        filter("焙煎度", by: "シティ", without: "フレンチ")
        waitUntil("選んだ焙煎度の豆だけになる") { names() == ["ニエリ AA"] }
        filter("生産国", by: "コロンビア")
        waitUntil("選んだ国にない焙煎度は、すべてに戻る") { names() == ["サンタ・ロサ"] && value(button("焙煎度")) == "すべて" }
        tap(button("絞り込み"))
        waitUntil("1 回で、並び順も元に戻る") { !button("並び順").exists && names() == recent }
        openFilter()
        XCTAssertEqual(["生産国", "焙煎度", "並び順"].map { value(button($0)) }, ["すべて", "すべて", "最近淹れた順"])
    }

    /// 絞り込み中に最後の 1 件を消すと、欄を残した空の画面になり、⊗ で元に戻せる。選んでいた豆や国が一覧からなくなると、その欄だけが「すべて」に戻る。
    func testFilterAfterDelete() throws {
        try launch(Sample.full)
        openRecords()
        openFilter()
        filter("豆", by: "ニエリ AA。")
        waitUntil("選んだ豆の記録だけになる") { records.count == 1 }
        tap(records.firstMatch)
        settledRecord()
        tap("この抽出の記録を削除")
        tap("削除する")
        settled(button("記録を追加"))
        waitUntil("結果が空になる") { records.count == 0 }
        XCTAssertEqual(value(settledButton("豆")), "ニエリ AA", "絞り込みは残る")
        tap("豆の絞り込みを解除")
        waitUntil("ほかの記録が出る") { records.count == 7 }

        openBeans()
        openFilter()
        filter("生産国", by: "コロンビア")
        waitUntil("選んだ国の豆だけになる") { beans.count == 1 }
        deleteBean("サンタ・ロサ")
        waitUntil("国がすべてに戻る") { beans.count == 4 && value(button("生産国")) == "すべて" }
        tap("閉じる")
        // 記録の絞り込みで選んでいる豆を、記録の画面から開いた豆を選ぶ面で消す。
        openRecords()
        openFilter()
        filter("豆", by: "イルガチェフェ G1。")
        waitUntil("選んだ豆の記録だけになる") { records.count == 2 }
        tap(records.firstMatch)
        settledRecord()
        tap("使う豆")
        deleteBean("イルガチェフェ G1")
        tap("閉じる")
        tap("戻る")
        waitUntil("豆がすべてに戻る") { records.count == 7 && value(button("豆")) == "すべて" }
    }

    // MARK: データの移行

    /// 版 1 のデータが、いまの版へ欠けずに移る。飲んだ人は 1 人ずつの人になり、味わいの届いていない人も人としては残る。
    func testMigrationFromVersion1() throws {
        try launch(Sample.full + Sample.asked + Sample.running)
        settled(button("終了して保存"))
        XCTAssertGreaterThan(try Sample.version(), 1)
        // 計測をやめた用意には、計測中の豆が残る。ほかの画面への入口も、用意にある。
        tap("計測をやめる")
        tap("やめる")
        settled(button("開始"))
        XCTAssertTrue(value(element("使う豆")).hasPrefix("イルガチェフェ G1"), value(element("使う豆")))
        openBeans()
        for bean in ["イルガチェフェ G1。架空珈琲店", "サンプルブレンド。架空珈琲店", "サンタ・ロサ。サンプル焙煎所", "ニエリ AA。サンプル焙煎所", "ブラジル ショコラ。架空珈琲店"] {
            XCTAssertTrue(element(containing: bean).exists, bean)
        }
        tap("閉じる")
        openRecords()
        let expected = [
            "イルガチェフェ G1。架空珈琲店。エチオピア。豆 15 g、湯 250 g、3:05。味わい、酸味",
            "サンタ・ロサ。サンプル焙煎所。コロンビア。豆 20 g、湯 320 g、3:30。味わい、濃い、苦味",
            "サンプルブレンド。架空珈琲店。ブレンド。豆 15 g、湯 240 g、2:50。味わい、薄い",
            "ニエリ AA。サンプル焙煎所。ケニア。豆 16 g、湯 260 g、3:20。味わい、未記録",
            "豆なし。豆 未設定、湯 未設定、2:30。味わい、どちらもちょうどいい",
            "イルガチェフェ G1。架空珈琲店。エチオピア。豆 15 g、湯 250 g、3:10。味わい、未記録",
            "ブラジル ショコラ。架空珈琲店。ブラジル。豆 18 g、湯 300 g、3:40。味わい、薄い、苦味",
            "サンタ・ロサ。サンプル焙煎所。コロンビア。豆 20 g、湯 320 g、3:25。味わい、濃い、酸味",
        ]
        // 行の読み上げは「日時。」のあとに内容が続く。
        XCTAssertEqual(records.allElementsBoundByIndex.map { $0.label.drop { $0 != "。" }.dropFirst() }.map(String.init), expected)
        openMyPage()
        XCTAssertEqual(["はるか", "りく", "そうた", "みなみ"].map { value(button($0)) }, ["濃いが 2 回", "未記録", "苦味が 1 回", "薄い、酸味が 1 回"])
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(button("はるか")), "濃い")
        XCTAssertFalse(button("りく").exists)
        XCTAssertFalse(element("はるかのメモ").exists)
        tap(button("はるか"))
        waitUntil("はるかのメモが出る") { value(element("はるかのメモ")) == "もう少し甘いと好き" }
        tap("戻る")
        openRecord("サンプルブレンド")
        XCTAssertEqual(value(button("そうた")), "苦味")
        XCTAssertEqual(value(button("みなみ")), "薄い、酸味")
        for (label, shown) in [("2 投目の注ぎ始めの時刻", "45 秒"), ("2 投目の注ぎ終わりの時刻", "1 分 0 秒"), ("2 投目の累計湯量", "150 グラム")] {
            XCTAssertEqual(value(button(label)), shown, label)
        }
    }

    /// 味わいの上端のしおりから、この淹れ方をプリセットに登録できる。抽出の確定へ戻って開き直すと名前に番号が付き、次の用意のプリセットの面に並ぶ。
    func testSavePresetFromTaste() throws {
        try launch(Sample.empty, tips: true)
        tap("開始")
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        tap(button("どちらもちょうどいい"))
        waitForTip("savePreset")
        assertPoints("savePreset", at: button("プリセットに登録"))
        tap("プリセットに登録")
        settled(field("名前"))
        XCTAssertEqual(value(field("名前")), "プリセット")
        tap(frontButton("確定"))
        settled(button("プリセットに登録"))
        tap("抽出に戻る")
        settled(button("総抽出時間"))
        tap("確定")
        settled(button("抽出に戻る"))
        tap("プリセットに登録")
        settled(field("名前"))
        XCTAssertEqual(value(field("名前")), "プリセット 2")
        tap("閉じる")
        tap("確定")
        settled(button("開始"))
        XCTAssertEqual(value(button("プリセット")), "なし", "登録しても選ばない")
        tap(button("プリセット"))
        settled(button("プリセットを編集"))
    }

    // MARK: 吹き出し

    /// 吹き出しの印と文。
    var tips = [
        "follow": "これに沿って淹れてみてください", "ownWay": "自分の淹れ方でも始められます",
        "number": "タップして量を決めます", "dial": "左右に回すと数字が変わります", "start": "注ぎ始めるときにタップします", "pourEnd": "注ぎ終えたらタップします", "pourStart": "次を注ぎ始めたらタップします",
        "finish": "落ちきったらタップします", "review": "違うところはタップして直せます", "taste": "飲んだ味の所へ丸を動かします", "apply": "酸っぱかったので試します", "record": "タップするとあとから直せます",
        "people": "ゲストにも書いてもらえます", "invite": "名前を入れると QR コードが出ます", "bean": "豆ごとに次の淹れ方を提案します", "addBean": "ここから豆を登録します", "photo": "袋を撮ると自動で入ります",
        "addRecord": "タイマーなしの一杯も記録できます", "savePreset": "この淹れ方をプリセットに残せます", "preset": "登録した淹れ方を選べます", "filter": "絞り込みと並べ替えができます",
    ]

    func tip(_ id: String) -> XCUIElement { button(tips[id]!) }

    /// 出ている吹き出しが id の 1 つだけになるのを待つ。nil は、しばらく待っても 1 つも出ないこと。
    /// standard は標準の文字の大きさのとき。文は、幅 375 pt の画面（左右の余白を除いて 335 pt）でも 1 行に収まる。
    func waitForTip(_ id: String?, standard: Bool = true, file: StaticString = #filePath, line: UInt = #line) {
        if id == nil { Thread.sleep(forTimeInterval: 0.7) }
        let shown = app.buttons.matching(NSPredicate(format: "label IN %@", Array(tips.values)))
        waitUntil("吹き出しが「\(id ?? "なし")」", file: file, line: line) { shown.allElementsBoundByIndex.map(\.label) == [id].compactMap { $0.map { tips[$0]! } } }
        guard let id, standard else { return }
        let bubble = tip(id).frame
        XCTAssertTrue(bubble.width <= 335 && bubble.height < 50, "「\(id)」の文が 1 行に収まる: \(bubble)", file: file, line: line)
    }

    /// 機能の吹き出しを、読めるだけの間出しておく。画面を移ると、二度と出なくなる。
    func read(_ id: String, standard: Bool = true, file: StaticString = #filePath, line: UInt = #line) {
        waitForTip(id, standard: standard, file: file, line: line)
        Thread.sleep(forTimeInterval: 3.5)
    }

    /// 吹き出しが、指すもののすぐ下（above なら、すぐ上）に、重ならずに出て、矢印の来る所まで本体が広がっている。
    func assertPoints(_ id: String, at button: XCUIElement, above: Bool = false, file: StaticString = #filePath, line: UInt = #line) {
        let bubble = settled(tip(id), file: file, line: line), target = button.frame
        let gap = above ? target.minY - bubble.maxY : bubble.minY - target.maxY
        XCTAssertGreaterThanOrEqual(gap, 0, "指すものに重ならない", file: file, line: line)
        XCTAssertLessThan(gap, 16, "指すもののすぐ隣に出る", file: file, line: line)
        XCTAssertTrue(bubble.minX + 20 <= target.midX && target.midX <= bubble.maxX - 20, "矢印の来る所に本体がある", file: file, line: line)
        XCTAssertLessThanOrEqual(bubble.maxX, app.frame.maxX - 8, "画面からはみ出さない", file: file, line: line)
    }

    /// 入れた直後の起動でタイマーが出て、初めての一杯のあいだ、次の操作の隣に吹き出しが 1 つずつ出る。指した操作をすると消え、次の一杯でも、開き直しても出ない。
    /// 下の帯のボタンは、吹き出しが出ても消えても動かない。
    func testTips() throws {
        try launch(Sample.empty, tips: true)
        let start = mainRow()
        waitForTip("number")
        let number = settled(tip("number"))
        XCTAssertEqual(number.minY - button("湯温").frame.maxY, 24, accuracy: 1, "条件の面のすぐ下に出る")
        XCTAssertEqual(number.midX, app.frame.midX, accuracy: 1)
        tap(button("豆量"))
        waitForTip("dial")
        XCTAssertEqual(settled(dial("豆量")).minY - tip("dial").frame.maxY, 12, accuracy: 1, "ダイヤルのすぐ上に出る")
        turn("豆量", by: 1)
        waitForTip(nil)
        for label in conditionLabels.dropFirst() { tap(button(label)) }
        waitForTip(nil)
        tap(button("湯温"))
        waitForTip("start")
        assertSameFrame(settled(button("開始")), start, "吹き出しが出ても、「開始」が動かない")
        XCTAssertEqual(start.minY - settled(tip("start")).maxY, 12, accuracy: 1, "「開始」のすぐ上に出る")
        tap("開始")
        waitForTip("pourEnd")
        let pour = settled(button("1 投目の注ぎ終わり"))
        assertAligned(pour: pour, finish: settled(button("終了して保存")), start: start)
        let pouring = settled(tip("pourEnd"))
        XCTAssertEqual(pour.minY - pouring.maxY, 12, accuracy: 1, "投目のボタンのすぐ上に出る")
        XCTAssertEqual(pouring.minX, pour.minX, accuracy: 1)
        assertShown([element(containing: "経過時間")], above: tip("pourEnd"))
        let clock = settled(element(containing: "経過時間"))
        func assertClockStays(line: UInt = #line) {
            let now = settled(element(containing: "経過時間"), line: line)
            XCTAssertEqual(now.midY, clock.midY, accuracy: 1, "吹き出しが出入りしても、時計は動かない", line: line)
            XCTAssertEqual(now.height, clock.height, accuracy: 1, "吹き出しが出入りしても、時計の大きさは変わらない", line: line)
        }
        tap("1 投目の注ぎ終わり")
        waitForTip("pourStart")
        assertSameFrame(settled(button("2 投目の注ぎ始め")), pour, "吹き出しが替わっても、投目のボタンが動かない")
        tap("2 投目の注ぎ始め")
        waitForTip(nil)
        assertSameFrame(settled(button("2 投目の注ぎ終わり")), pour, "吹き出しが消えても、投目のボタンが動かない")
        assertClockStays()
        tap("2 投目の注ぎ終わり")
        waitForTip("finish")
        XCTAssertEqual(settled(tip("finish")).maxX, start.maxX, accuracy: 1, "「終了」の側に寄せる")
        assertClockStays()
        tap("終了して保存")
        waitForTip("review")
        // 数字を直している間は、ダイヤルが動かないように出さない。
        select("湯温")
        waitForTip(nil)
        tap(button("湯温"))
        waitForTip("review")
        tap("確定")
        settled(button("抽出に戻る"))
        waitForTip("taste")
        // 丸を動かしても、置く場所を押しても、できたことになる。
        dragBall(from: "どちらもちょうどいい", to: "酸味", seconds: 0.4)
        waitUntil("酸味が選ばれている") { selectedTastes == ["酸味"] }
        waitForTip("savePreset")
        assertPoints("savePreset", at: button("プリセットに登録"))
        tap(tip("savePreset"))
        waitForTip("people")
        assertPoints("people", at: button("飲んだ人を追加"))
        Thread.sleep(forTimeInterval: 3)
        tap("確定")
        let apply = settled(button("提案を反映"))
        waitForTip("apply")
        XCTAssertEqual(apply.minY - settled(tip("apply")).maxY, 12, accuracy: 1, "「反映」のすぐ上に出る")
        tap(button("提案を反映"))
        read("bean")
        tap("開始")
        tap("1 投目の注ぎ終わり")
        waitForTip(nil)
        tap("終了して保存")
        settled(button("確定"))
        waitForTip(nil)
        tap("確定")
        settled(button("抽出に戻る"))
        waitForTip(nil)
        tap(button("酸味"))
        tap("確定")
        settled(button("提案を反映"))
        waitForTip(nil)
        app.terminate()
        app.launch()
        settled(button("開始"))
        waitForTip(nil)
    }

    /// 注ぎ方の提案の文は、「反映」の吹き出しが出ていても出ていなくても、条件の面と下の帯の間に収まる。
    /// 文は読み上げから外しているので、1 行の文の高さ（14 pt の余白と 24 pt の行）と帯の上の 12 pt が、条件の面と下の帯の間にあることで確かめる。
    func testPlanTextFits() throws {
        try launch(Sample.full)
        settled(button("開始"))
        app.terminate()
        try Sample.update(Sample.fivePoured + Sample.rated(strength: 0, bias: 1))
        app.launch()
        let apply = settled(button("提案を反映"))
        XCTAssertTrue(value(element("次の一杯")).contains("注ぎ終わりを"), "注ぎ方の文が出る: \(value(element("次の一杯")))")
        /// 条件の面の下端。湯温の下に、面の内側の余白が 12 pt ある。
        func cardBottom() -> CGFloat { settled(button("湯温")).maxY + 12 }
        XCTAssertGreaterThanOrEqual(apply.minY - cardBottom(), 50, "文が「反映」に重ならない")
        replayTips()
        openTimer()
        tips["apply"] = "苦かったので試します"
        waitForTip("apply")
        XCTAssertGreaterThanOrEqual(settled(tip("apply")).minY - cardBottom(), 50, "文が吹き出しに重ならない")
    }

    /// 吹き出しは、押すと閉じて、開き直しても二度と出ない。無視しても一杯を終えられ、最初の一杯までのものは、次に同じ場面が来たときにまた出る。
    func testCloseTips() throws {
        try launch(Sample.empty, tips: true)
        waitForTip("number")
        tap("開始")
        waitForTip("pourEnd")
        tap(tip("pourEnd"))
        waitForTip(nil)
        tap("1 投目の注ぎ終わり")
        waitForTip("pourStart")
        tap(tip("pourStart"))
        waitForTip("finish")
        tap(tip("finish"))
        waitForTip(nil)
        tap("終了して保存")
        waitForTip("review")
        tap("確定")
        settled(button("抽出に戻る"))
        waitForTip("taste")
        tap("確定")
        for relaunched in [false, true] {
            if relaunched {
                app.terminate()
                app.launch()
            }
            settled(button("開始"))
            waitForTip("number")
        }
        // 数字と「開始」が済んでいれば、次は使う豆の行。
        tap(tip("number"))
        waitForTip("bean")
        tap(tip("bean"))
        waitForTip(nil)
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        waitForTip(nil)
        tap("1 投目の注ぎ終わり")
        waitForTip(nil)
        tap("終了して保存")
        settled(button("確定"))
        waitForTip(nil)
        tap("確定")
        settled(button("抽出に戻る"))
        waitForTip("taste")
        tap("確定")
        settled(button("開始"))
        waitForTip(nil)
        openRecords()
        waitUntil("2 杯の記録が並ぶ") { records.count == 2 }
    }

    /// 豆か記録がすでにある人には、最初の一杯までのものを出さず、まだ使っていない機能のものだけを、その画面で出す。読んだら、使わなくても二度と出ない。
    func testFeatureTips() throws {
        try launch(Sample.full, tips: true)
        settled(button("開始"))
        waitForTip(nil)
        openRecords()
        read("addRecord")
        assertPoints("addRecord", at: button("記録を追加"), above: true)
        openBeans()
        waitForTip("filter")
        // 読む間もなく移ったものは、また出る。
        tap("閉じる")
        openRecords()
        waitForTip("filter")
        assertPoints("filter", at: button("絞り込み"), above: true)
        tap(button("絞り込み"))
        waitForTip(nil)
        tap(button("絞り込み"))
        openBeans()
        waitForTip(nil)
        tap("豆を追加")
        waitForTip("photo")
        assertPoints("photo", at: button("写真から読み取る"))
        tap(tip("photo"))
        waitForTip(nil)
        tap("豆の一覧に戻る")
        tap("閉じる")
        openRecord("ニエリ")
        waitForTip("savePreset")
        assertPoints("savePreset", at: button("プリセットに登録"))
        tap("プリセットに登録")
        waitForTip(nil)
        tap(button("確定"))
        settled(button("プリセットに登録"))
        waitForTip(nil)
        tap("戻る")
        openTimer()
        waitForTip("preset")
        XCTAssertEqual(settled(tip("preset")).minY - button("プリセット").frame.maxY, 12, accuracy: 1, "使う豆の行のすぐ下に出る")
        choosePreset("ニエリ AA")
        waitForTip(nil)
    }

    /// 豆が 1 つもなければ、豆を選ぶ面とタイマーの使う豆の行で、登録を教える。下から出る面の中では、面のものを出し、後ろの画面のものは出さない。
    func testBeanTips() throws {
        try launch(Sample.empty, tips: true)
        for id in ["number", "start"] {
            waitForTip(id)
            tap(tip(id))
        }
        // 使う豆の行のものは、一杯目を記録するまで出さない。
        waitForTip(nil)
        openBeans()
        waitForTip("addBean")
        tap("閉じる")
        openRecords()
        waitForTip(nil)
        try launch(Sample.full + "UPDATE brews SET bean_id = NULL; DELETE FROM beans;", tips: true)
        waitForTip("bean")
        openNewBean()
        waitForTip("photo")
        type("最初の豆", into: "名前")
        closeKeyboard(besides: "名前")
        tap("確定")
        waitUntil("登録した豆が選ばれる") { button("開始").isHittable && value(element("使う豆")) == "最初の豆" }
        waitForTip(nil)
        // プリセットがあっても、行の下に出る。
        try launch(Sample.full + "UPDATE brews SET bean_id = NULL; DELETE FROM beans;", tips: true)
        settled(button("開始"))
        app.terminate()
        try Sample.update(Sample.fivePours)
        app.launch()
        waitForTip("bean")
        let bean = settled(tip("bean"))
        XCTAssertEqual(bean.minY - button("使う豆").frame.maxY, 12, accuracy: 1, "使う豆の行のすぐ下に出る")
        XCTAssertLessThan(button("プリセット").frame.maxY, bean.minY)
        tap(tip("bean"))
        waitForTip(nil)
    }

    /// 「使い方」を押すとタイマーに移り、すべてがもう一度出る。味わいを書いている途中でも、書きかけは残る。
    func testReplayTips() throws {
        try launch(Sample.full + "UPDATE brews SET bean_id = NULL; DELETE FROM beans;")
        settled(button("提案を反映"))
        waitForTip(nil)
        replayTips()
        settled(button("開始"))
        waitForTip("apply")
        tap(button("提案を反映"))
        waitForTip("number")
        tap("開始")
        tap("1 投目の注ぎ終わり")
        tap("終了して保存")
        tap("確定")
        waitForTip("taste")
        tap(button("濃い"))
        waitForTip("savePreset")
        replayTips(byLink: true)
        settled(button("総抽出時間"))
        waitForTip("review")
        tap("確定")
        settled(button("抽出に戻る"))
        XCTAssertEqual(selectedTastes, ["濃い"])
        waitForTip("savePreset")
        tap(button("濃い"))
        waitForTip("taste")
        tap("飲んだ人を追加")
        waitForTip("invite")
    }

    // MARK: 画像

    /// 主な画面を、明るい表示と暗い表示で撮る。長い画面は終わりも撮る。
    func testScreens() throws {
        try startServer()
        for (look, appearance) in [("light", XCUIDevice.Appearance.light), ("dark", .dark)] {
            XCUIDevice.shared.appearance = appearance
            try launch(Sample.full + Sample.asked)
            settled(button("開始"))
            waitUntil("\(look) の表示") { (brightness() < 0.5) == (look == "dark") }
            func capture(_ name: String, showing element: XCUIElement) {
                settled(element)
                Thread.sleep(forTimeInterval: 1)
                shot("\(name)-\(look)")
            }
            /// 一覧から見本の記録の行を開き、その画面のはじめと、last が見える終わりを撮る。
            func captureDetail(_ name: String, delete: String, last: XCUIElement) {
                let row = element(containing: "イルガチェフェ")
                reveal(row)
                tap(row)
                capture(name, showing: button(delete))
                reveal(last)
                scroll(app.frame.height * 0.4)
                capture("\(name)-end", showing: last)
            }
            capture("timer", showing: button("開始"))
            // 数字を選んで、ダイヤルが出たところを撮る。
            select("湯量")
            capture("timer-dial", showing: dial("湯量"))
            // もう一度押して、数字を直接打っているところを撮る。
            tap(button("湯量"))
            waitForKeyboard(true)
            capture("timer-type", showing: field("湯量"))
            closeKeyboard(besides: "湯量")
            waitUntil("ダイヤルに戻る") { dial("湯量").exists }
            // 豆を選ぶ面と、その中身が豆の登録に替わったところを撮る。
            tap("使う豆")
            capture("choose-bean", showing: button("豆を追加"))
            tap("豆を追加")
            capture("choose-bean-new", showing: button("確定"))
            // 写真から欄を埋めたところを撮る。
            readPhoto(2001)
            waitUntil("袋の文字が欄に入る") { value(field("名前")) != "" }
            capture("choose-bean-photo", showing: button("確定"))
            tap("閉じる")
            tap("破棄して戻る")
            settled(button("開始"))
            openRecords()
            capture("records", showing: button("記録を追加"))
            // これまでの味わいに、どの濃さの段も出したところを撮る。
            app.terminate()
            try Sample.update(Sample.tasted)
            app.launch()
            openMyPage()
            capture("my-page", showing: field("自分の名前"))
            openPerson("はるか")
            capture("person", showing: button("はるかを削除"))
            tap("戻る")
            openRecords()
            captureDetail("record", delete: "この抽出の記録を削除", last: button("2 投目の累計湯量"))
            reveal(button("飲んだ人を追加"))
            // 味わいを書き換えて、「確定」が出たところを撮る。
            tap(button("どちらもちょうどいい"))
            capture("record-changed", showing: button("確定"))
            // 上端の行と「確定」の後ろを、本文が通っているところを撮る。
            scroll(app.frame.height * 0.2)
            capture("record-scrolled", showing: button("確定"))
            reveal(button("飲んだ人を追加"))
            // 人を決める面と、名前を打っているところ、決めた人の招待を作れなかったところを撮る。
            tap("飲んだ人を追加")
            capture("invite-people", showing: button("そうた"))
            type("みさき", into: "新しい名前")
            capture("invite-typing", showing: button("追加"))
            server.isUp = false
            tap(button("追加"))
            capture("invite-failed", showing: button("もう一度"))
            server.isUp = true
            // 招待を出しているときの、飲んだ人の並びと、待っている人の招待の面を撮る。
            app.terminate()
            try Sample.update(Sample.invited)
            app.launch()
            openRecord("イルガチェフェ")
            capture("record-invited", showing: button("飲んだ人を追加"))
            tap(button("そうた"))
            capture("record-waiting", showing: button("飲んだ人を追加"))
            tap("飲んだ人を追加")
            choosePerson("そうた")
            capture("invite", showing: button("リンクを送る"))
            reveal(button("招待を取り消す"))
            tap(button("招待を取り消す"))
            capture("invite-cancel", showing: button("招待を残す"))
            app.terminate()
            app.launch()
            openBeans()
            capture("beans", showing: button("豆を追加"))
            editBean("イルガチェフェ G1")
            capture("bean", showing: field("名前"))
            reveal(button("この豆を削除"))
            capture("bean-end", showing: button("この豆を削除"))
            reveal(button("生産国"))
            tap(button("生産国"))
            capture("countries", showing: button("未選択"))
            reveal(button("ブレンド"))
            capture("countries-end", showing: button("ブレンド"))
            // 提案の出る見本の豆で計測に入り、2 投目を注ぎ始めたところを撮る。
            app.terminate()
            app.launch()
            let start = mainRow()
            waitUntil("提案の出る豆を選んでいる") { value(element("使う豆")).hasPrefix("イルガチェフェ G1") && element("次の一杯").exists }
            tap("開始")
            tap("1 投目の注ぎ終わり")
            tap("2 投目の注ぎ始め")
            capture("running", showing: button("2 投目の注ぎ終わり"))
            assertAligned(pour: settled(button("2 投目の注ぎ終わり")), finish: settled(button("終了して保存")), start: start)
            assertShown([element(containing: "経過時間")], above: button("2 投目の注ぎ終わり"))
            // 終了して、抽出の確定が出たところと、数字を選んだところ、誤りのある数字を出したところを撮る。
            tap("終了して保存")
            capture("finished", showing: button("確定"))
            select("1 投目の累計湯量")
            capture("finished-dial", showing: dial("1 投目の累計湯量"))
            turn("1 投目の注ぎ始めの時刻", by: 10)
            capture("finished-error", showing: dial("1 投目の注ぎ始めの時刻"))
            // 誤りを直して確定し、味わいの画面が出たところと、メモに入力中のところ、終わり（メモ）を撮る。
            turn("1 投目の注ぎ始めの時刻", by: -10)
            tap("確定")
            capture("taste", showing: button("抽出に戻る"))
            assertShown([button("濃い、酸味"), button("薄い、苦味")], above: button("確定"))
            type("香りが強い\n後味が甘い", into: "メモ")
            capture("taste-typing", showing: field("メモ"))
            closeKeyboard(besides: "メモ")
            reveal(field("メモ"))
            scroll(app.frame.height * 0.4)
            capture("taste-end", showing: button("確定"))
        }
    }

    /// プリセットを登録し、選び、目安を見ながら注ぎ、次の一杯の用意と直す面までを、明るい表示と暗い表示で撮る。
    func testPresetScreens() throws {
        for (look, appearance) in [("light", XCUIDevice.Appearance.light), ("dark", .dark)] {
            XCUIDevice.shared.appearance = appearance
            try launch(Sample.full)
            settled(button("開始"))
            waitUntil("\(look) の表示") { (brightness() < 0.5) == (look == "dark") }
            func capture(_ name: String, showing element: XCUIElement) {
                settled(element)
                Thread.sleep(forTimeInterval: 1)
                shot("preset-\(name)-\(look)")
            }
            openRecord("サンタ・ロサ")
            capture("record", showing: button("プリセットに登録"))
            tap("プリセットに登録")
            capture("new", showing: button("確定"))
            tap("確定")
            settledRecord()
            tap("戻る")
            registerPreset(from: "イルガチェフェ", as: "いつもの")
            capture("ready", showing: button("プリセット"))
            choosePreset("サンタ・ロサ")
            capture("chosen", showing: button("開始"))
            tap(button("プリセット"))
            capture("list", showing: button("いつものを編集"))
            tap("サンタ・ロサを編集")
            capture("edit", showing: button("サンタ・ロサを共有"))
            reveal(button("このプリセットを削除"))
            capture("edit-end", showing: button("このプリセットを削除"))
            tap("閉じる")
            settled(button("開始"))
            openRecipe(recipeCode())
            capture("recipe", showing: addRecipe)
            tap("戻る")
            tap("開始")
            tap("1 投目の注ぎ終わり")
            capture("waiting", showing: button("2 投目の注ぎ始め"))
            tap("2 投目の注ぎ始め")
            capture("pouring", showing: button("2 投目の注ぎ終わり"))
            tap("終了して保存")
            capture("finished", showing: button("確定"))
            tap("確定")
            reveal(button("酸味"))
            tap(button("酸味"))
            tap("確定")
            reveal(button("提案を反映"))
            capture("next", showing: button("提案を反映"))
        }
    }

    /// 記録がないときの用意と、条件と注ぎ方の提案、反映したあとの用意を、明るい表示と暗い表示で撮る。
    func testSuggestionScreens() throws {
        for (look, appearance) in [("light", XCUIDevice.Appearance.light), ("dark", .dark)] {
            XCUIDevice.shared.appearance = appearance
            try launch(Sample.empty)
            settled(button("開始"))
            waitUntil("\(look) の表示") { (brightness() < 0.5) == (look == "dark") }
            func capture(_ name: String, showing element: XCUIElement) {
                reveal(element)
                settled(element)
                Thread.sleep(forTimeInterval: 1)
                shot("suggestion-\(name)-\(look)")
            }
            /// 見本の前回を、挽き目と湯温が未入力の 5 投の実績にして、味わいを変えた用意にする。sql で、さらに書き換える。
            func prepare(strength: Int, bias: Int, _ sql: String = "") throws {
                try launch(Sample.full)
                settled(button("開始"))
                app.terminate()
                try Sample.update(Sample.fivePoured + Sample.rated(strength: strength, bias: bias) + sql)
                app.launch()
                settled(button("開始"))
            }
            capture("first", showing: button("開始"))
            try launch(Sample.full)
            capture("conditions", showing: button("提案を反映"))
            // 二人とも濃くて酸っぱく、最後の 20 g だけを 6:00 まで待って注いでいれば、投の湯を移す。
            try prepare(strength: 1, bias: -1, #"UPDATE tastes SET bias = -1 WHERE brew_id = 1; UPDATE brews SET pours = '[{"start":0,"end":30,"water":60},{"start":60,"end":90,"water":230},{"start":330,"end":360,"water":250}]' WHERE id = 1;"#)
            capture("share", showing: button("提案を反映"))
            try prepare(strength: 0, bias: 1)
            capture("pours", showing: button("提案を反映"))
            tap(button("提案を反映"))
            capture("applied", showing: button("開始"))
            tap("開始")
            capture("pouring", showing: button("1 投目の注ぎ終わり"))
        }
    }

    /// 2 つの一覧の、絞り込みの欄、選択肢の面、絞り込み中、結果が空のときを、明るい表示と暗い表示で撮る。
    func testFilterScreens() throws {
        for (look, appearance) in [("light", XCUIDevice.Appearance.light), ("dark", .dark)] {
            XCUIDevice.shared.appearance = appearance
            try launch(Sample.full + "UPDATE beans SET country = 'ethiopia' WHERE id = 4;")
            settled(button("開始"))
            waitUntil("\(look) の表示") { (brightness() < 0.5) == (look == "dark") }
            func capture(_ name: String, showing element: XCUIElement) {
                settled(element)
                Thread.sleep(forTimeInterval: 1)
                shot("filter-\(name)-\(look)")
            }
            openBeans()
            openFilter()
            capture("beans", showing: button("並び順"))
            tap(button("生産国"))
            capture("beans-countries", showing: button("エチオピア"))
            tap(frontButton("閉じる"))
            filter("生産国", by: "エチオピア")
            filter("焙煎度", by: "シティ")
            capture("beans-chosen", showing: button("並び順"))
            tap("閉じる")
            openRecords()
            openFilter()
            capture("records", showing: button("豆"))
            tap(button("豆"))
            capture("records-beans", showing: button("豆なし"))
            tap("閉じる")
            filter("豆", by: "ニエリ AA。")
            capture("records-chosen", showing: button("豆"))
            tap(records.firstMatch)
            settledRecord()
            tap("この抽出の記録を削除")
            tap("削除する")
            capture("records-empty", showing: button("豆"))
            // 選べる値のない欄の後ろを、一覧の行が通っているところを撮る。
            app.terminate()
            try Sample.update("""
                INSERT INTO beans (name, roaster, region, farm, variety, notes, created_at, updated_at)
                SELECT name || ' ' || n, roaster, region, farm, variety, notes, created_at, updated_at FROM beans, (SELECT 1 AS n UNION SELECT 2 UNION SELECT 3);
                UPDATE beans SET country = NULL, roast = NULL;
                """)
            app.launch()
            openBeans()
            openFilter()
            // 淹れたことのない豆の読み上げは、国も焙煎度もなければ、ロースターで終わる。
            let rows = app.buttons.matching(NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@", "。架空珈琲店", "。サンプル焙煎所"))
            XCTAssertTrue(rows.allElementsBoundByIndex.contains { $0.frame.intersects(element("生産国").frame) }, "欄の後ろに豆の行がある")
            capture("beans-barren", showing: button("並び順"))
        }
    }

    /// マイページのログインの前と後、アカウントの画面、処理が長引いたとき、外す確認と削除の確認、送れていないときを、明るい表示と暗い表示で撮る。
    func testAccountScreens() throws {
        try startServer()
        for (look, appearance) in [("light", XCUIDevice.Appearance.light), ("dark", .dark)] {
            XCUIDevice.shared.appearance = appearance
            server.removeAccount()
            try launch(Sample.full)
            settled(button("開始"))
            waitUntil("\(look) の表示") { (brightness() < 0.5) == (look == "dark") }
            func capture(_ name: String, showing element: XCUIElement) {
                settled(element)
                Thread.sleep(forTimeInterval: 1)
                shot("account-\(name)-\(look)")
            }
            openMyPage()
            reveal(signedOut)
            capture("out", showing: signedOut)
            let (apple, google) = (settled(button("Appleで続ける")), settled(signedOut))
            XCTAssertEqual(apple.width, google.width, "2 つのボタンは同じ幅")
            XCTAssertEqual(apple.height, google.height, accuracy: 6, "標準の Apple のボタンは枠の中に上下の余白を取るので、枠だけが少し高い")
            XCTAssertEqual(apple.minX, google.minX)
            XCTAssertLessThan(apple.maxY, google.minY, "Apple が上")
            openGoogle(asked: {
                Thread.sleep(forTimeInterval: 1)
                shot("account-busy-\(look)")
            })
            answerGoogle("許可する")
            waitUntil("ログインの状態になる") { value(account) == "Google" }
            reveal(account)
            capture("in", showing: account)
            openAccount()
            capture("in-one", showing: button("ログアウト"))
            server.links = ["google", "apple"]
            reopen()
            waitUntil("両方が紐付く") { value(element("Apple")) == "紐付いています" }
            capture("in-both", showing: button("ログアウト"))
            reveal(button("Google"))
            tap(button("Google"))
            capture("unlink", showing: button("外す"))
            tap("キャンセル")
            reveal(button("アカウントを削除"))
            tap("アカウントを削除")
            capture("delete", showing: button("削除する"))
            tap("キャンセル")
            server.isUp = false
            tap("戻る")
            typeOwnName("けんと\n")
            openAccount()
            waitUntil("未送信になる") { element("未送信 1 件").exists }
            capture("unsent", showing: element("未送信 1 件"))
            server.isUp = true
        }
    }

    /// ライセンスの画面を、マイページから（暗い表示）と、アプリの外からのリンクで（明るい表示）開き、はじめと、同じ文の部品をまとめた所を撮る。開いたもとの画面へ、スワイプと山形で戻る。
    /// JavaScript の部品、iOS の部品、React Native とほかの部品に組み込み済みの部品の、どれの名前もある。
    func testLicenses() throws {
        func capture(_ name: String) {
            Thread.sleep(forTimeInterval: 1)
            shot("licenses-\(name)")
        }
        for (look, appearance) in [("dark", XCUIDevice.Appearance.dark), ("light", .light)] {
            XCUIDevice.shared.appearance = appearance
            try launch(Sample.full)
            settled(button("開始"))
            waitUntil("\(look) の表示") { (brightness() < 0.5) == (look == "dark") }
            if look == "dark" {
                openMyPage()
                reveal(button("ライセンス"))
                tap("ライセンス")
            } else {
                app.open(URL(string: "brewia://licenses")!)
            }
            settled(element("@babel/runtime"))
            capture("top-\(look)")
            reveal(element(containing: "expo-sqlite"))
            capture("group-\(look)")
            if look == "dark" {
                drag(from: CGPoint(x: 160, y: 400), to: CGPoint(x: 320, y: 400), seconds: 0.4)
                settled(button("ライセンス"))
            }
        }
        // 終わりまで送るのは、最大の文字では 5 分ほどかかるので、明るい表示だけにする。
        for name in ["expo-glass-effect", "hermes-engine", "boost", "dtoa", "LLVH", "React Navigation", "react-native-gesture-handler", "whatwg-url-minimum"] {
            let title = element(containing: name)
            for _ in 0..<60 where !title.exists { app.swipeUp(velocity: .fast) }
            XCTAssertTrue(title.exists, "\(name) がある")
        }
        // 終わりまで送ると、最後の部品の名前の位置が変わらなくなる。
        let last = element("whatwg-url-minimum")
        waitUntil("終わりまで送る", timeout: 120) {
            let before = last.frame
            app.swipeUp(velocity: .fast)
            return last.frame == before
        }
        capture("end-light")
        tap("戻る")
        settled(button("開始"))
    }

    /// すべての吹き出しを、明るい表示と暗い表示で撮る。
    func testTipScreens() throws {
        for (look, appearance) in [("light", XCUIDevice.Appearance.light), ("dark", .dark)] {
            XCUIDevice.shared.appearance = appearance
            try launch(Sample.empty, tips: true)
            waitUntil("\(look) の表示") { (brightness() < 0.5) == (look == "dark") }
            func capture(_ id: String) {
                read(id, standard: false)
                shot("tip-\(id)-\(look)")
            }
            capture("number")
            select(conditionLabels[0])
            capture("dial")
            turn(conditionLabels[0], by: 1)
            for label in conditionLabels.dropFirst() { select(label) }
            tap(button("湯温"))
            capture("start")
            tap("開始")
            capture("pourEnd")
            tap("1 投目の注ぎ終わり")
            capture("pourStart")
            tap("2 投目の注ぎ始め")
            tap("2 投目の注ぎ終わり")
            capture("finish")
            tap("終了して保存")
            capture("review")
            tap("確定")
            capture("taste")
            reveal(button("酸味"))
            tap(button("酸味"))
            capture("savePreset")
            tap(tip("savePreset"))
            capture("people")
            tap("飲んだ人を追加")
            capture("invite")
            tap("閉じる")
            tap("確定")
            capture("apply")
            tap(button("提案を反映"))
            capture("bean")
            // 小さな画面でも、指している面が見える。
            settled(button("使う豆"))
            openBeans()
            capture("addBean")
            tap("豆を追加")
            capture("photo")
            tap("豆の一覧に戻る")
            tap("閉じる")
            openRecords()
            capture("record")
            tap(records.firstMatch)
            tap("プリセットに登録")
            tap(button("確定"))
            settled(button("プリセットに登録"))
            tap("戻る")
            capture("addRecord")
            openTimer()
            capture("preset")
            try launch(Sample.full, tips: true)
            openBeans()
            capture("filter")
        }
    }
}
