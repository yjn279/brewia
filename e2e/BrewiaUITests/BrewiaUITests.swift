import XCTest

/// 主な流れが最後まで通ることを確かめる。1 つずつがデータを入れ直して始まるので、どれだけを選んでも、どの順でも流せる。
final class BrewiaUITests: AppTestCase {
    /// 図の 9 つの位置の読み上げ。上の行から、左から順。
    let tastes = [["濃い、酸味", "濃い", "濃い、苦味"], ["酸味", "どちらもちょうどいい", "苦味"], ["薄い、酸味", "薄い", "薄い、苦味"]]

    var records: XCUIElementQuery { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "。豆 ")) }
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
        tap("この豆を削除", file: file, line: line)
        tap("削除する", file: file, line: line)
        waitUntil("面の中の一覧に戻り、「\(name)」が消える", file: file, line: line) { button("豆を追加").isHittable && !button("\(name)を編集").exists }
    }

    /// キーボードの上の「完了」。文字の欄では、キーボードの確定のキーも「完了」なので、キーボードの外のものを選ぶ。
    func doneAboveKeyboard(file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        let named = app.buttons.matching(NSPredicate(format: "label == %@", "完了"))
        func found() -> XCUIElement? { named.allElementsBoundByIndex.first { $0.frame.maxY <= app.keyboards.firstMatch.frame.minY } }
        waitUntil("キーボードの上に「完了」が出る", file: file, line: line) { found() != nil }
        return found()!
    }

    /// いちばん手前の面にあるボタン。後ろの面にも同じ名前のボタンがあるとき、押せる方を選ぶ。
    func frontButton(_ label: String, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        let named = app.buttons.matching(NSPredicate(format: "label == %@", label))
        waitUntil("「\(label)」が押せる", file: file, line: line) { named.allElementsBoundByIndex.contains { $0.isHittable } }
        return named.allElementsBoundByIndex.first { $0.isHittable }!
    }

    /// 要素の高さで、画面の左から 4 割の所から、seconds 秒で length だけ右へ引く（負なら左へ）。
    func swipeBack(from element: XCUIElement, length: CGFloat = 160, seconds: Double = 0.4) {
        reveal(element)
        let from = CGPoint(x: app.frame.width * 0.4, y: settled(element).midY)
        drag(from: from, to: CGPoint(x: from.x + length, y: from.y), seconds: seconds)
    }

    /// 計測中の画面で「落ち切り」を押し、抽出の確定の画面が止まるのを待つ。
    func finishBrew() {
        tap("落ち切り。終了して保存")
        settled(button("確定"))
        settled(button("総抽出時間"))
    }

    /// 味わいの場所 from に置いた丸をつかみ、to の場所まで seconds 秒で引く。
    func dragBall(from: String, to: String, seconds: Double) {
        let start = settled(button(from)), end = button(to).frame
        drag(from: CGPoint(x: start.midX, y: start.midY), to: CGPoint(x: end.midX, y: end.midY), seconds: seconds)
    }

    /// 条件の 4 つの数字の読み上げの名前。
    let conditionLabels = ["豆量", "湯量", "挽き目", "湯温"]

    /// 豆を選ぶ面を開き、「追加」で中身を豆の登録に替える。
    func openNewBean(file: StaticString = #filePath, line: UInt = #line) {
        tap("使う豆", file: file, line: line)
        tap("豆を追加", file: file, line: line)
        settled(field("名前"), file: file, line: line)
        XCTAssertEqual(value(field("名前")), "", "空の登録から始まる", file: file, line: line)
    }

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

    func choosePreset(_ name: String, file: StaticString = #filePath, line: UInt = #line) {
        tap(button("プリセット"), file: file, line: line)
        tap(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS '。豆 '", "\(name)。")).firstMatch, file: file, line: line)
        waitUntil("プリセットが選ばれる", file: file, line: line) { value(button("プリセット")).hasPrefix(name) }
        settled(button("開始"), file: file, line: line)
    }

    let recipeName = "👩‍🍳 朝のグアテマラ☕️"
    /// レシピの画面の「追加」。
    var addRecipe: XCUIElement { button("プリセットに追加") }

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

    /// 絞り込みの欄を開く。
    func openFilter(file: StaticString = #filePath, line: UInt = #line) {
        tap(button("絞り込み"), file: file, line: line)
        waitUntil("欄が開く", file: file, line: line) { value(button("絞り込み")) == "開いています" }
    }

    /// 欄を押し、下から出た面で、option から始まる行を選ぶ。
    func filter(_ field: String, by option: String, file: StaticString = #filePath, line: UInt = #line) {
        tap(button(field), file: file, line: line)
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", option)).firstMatch
        tap(row, file: file, line: line)
        waitUntil("面が閉じる", file: file, line: line) { !button("閉じる").exists }
        settled(button(field), file: file, line: line)
    }

    /// 吹き出しの印と文。
    let tips = [
        "number": "タップして量を決めます", "dial": "左右に回すと数字が変わります", "start": "注ぎ始めるときにタップします", "pourEnd": "注ぎ終えたらタップします", "pourStart": "次を注ぎ始めたらタップします",
        "finish": "落ち切ったらタップします", "review": "違うところはタップして直せます", "taste": "飲んだ味の所へ丸を動かします", "savePreset": "この淹れ方をプリセットに残せます",
    ]

    func tip(_ id: String) -> XCUIElement { button(tips[id]!) }

    /// tips のうち、出ている吹き出しが id の 1 つだけになるのを待つ。nil は、しばらく待っても 1 つも出ないこと。
    func waitForTip(_ id: String?, file: StaticString = #filePath, line: UInt = #line) {
        if id == nil { Thread.sleep(forTimeInterval: 0.7) }
        let shown = app.buttons.matching(NSPredicate(format: "label IN %@", Array(tips.values)))
        waitUntil("吹き出しが「\(id ?? "なし")」", file: file, line: line) { shown.allElementsBoundByIndex.map(\.label) == [id].compactMap { $0.map { tips[$0]! } } }
    }

    /// マイページの、ログイン中の「アカウント」の行。値は、ログインに使った相手。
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

    /// マイページから偽の Google の画面でログインし、初めての同期が終わって、「アカウント」の行が出るのを待つ。
    func logIn(file: StaticString = #filePath, line: UInt = #line) {
        reveal(signedOut)
        tap(signedOut, file: file, line: line)
        // 標準のログイン用ブラウザを開くかを聞かれるので、続ける。
        let alert = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 15), "ログインの画面を開くかを聞かれる", file: file, line: line)
        alert.buttons.element(boundBy: 1).tap()
        let link = app.webViews.links["許可する"]
        XCTAssertTrue(link.waitForExistence(timeout: 20), "Google の画面に「許可する」がある", file: file, line: line)
        link.tap()
        waitUntil("ログインの状態になる", file: file, line: line) { value(account) == "Google" }
        // 同期で届いた味わいとゲストが上に入り、行が画面の下へ出る。
        reveal(account)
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

    // MARK: 淹れる

    /// 空の状態から淹れ、抽出の確定で直し、味わいで使った豆を登録して味わいを選ぶと、その内容が記録に残る。
    func testBrew() throws {
        try launch(Sample.empty)
        XCTAssertEqual(value(element("使う豆")), "なし")
        shot("brew-ready")
        tap(button("経過時間 0:00"))
        settled(button("1 投目の注ぎ終わり"))
        XCTAssertTrue(element("1 投目").exists, "何投目かを告げる")
        shot("brew-running")
        tap("1 投目の注ぎ終わり")
        finishBrew()
        // 計った時間は毎回違うので、未計測に戻し、始まりの値（3:00）から動かす。
        clear("総抽出時間")
        XCTAssertTrue(button("総抽出時間").isSelected && dial("総抽出時間").exists, "「消す」のあとも選んだまま")
        XCTAssertFalse(button("総抽出時間を未計測に戻す").isEnabled, "未入力では「消す」を押せない")
        shot("number-unset")
        turn("総抽出時間", by: 1)
        turn("1 投目の注ぎ始めの時刻", by: 2)
        // 注ぎ終わりの始まりの値は、注ぎ始めの 30 秒後。
        clear("1 投目の注ぎ終わりの時刻")
        turn("1 投目の注ぎ終わりの時刻", by: -1)
        turn("湯温", by: -2)
        let expected = ["総抽出時間": "3 分 5 秒", "1 投目の注ぎ始めの時刻": "10 秒", "1 投目の注ぎ終わりの時刻": "35 秒", "湯温": value(button("湯温"))]
        for (label, shown) in expected { XCTAssertEqual(value(button(label)), shown, label) }
        shot("brew-confirm")

        // 投目を末尾に足して消す。足した投目は、注ぎ始めだけが前の注ぎ終わりで入る。
        reveal(button("投目を追加"))
        XCTAssertFalse(button("最後の投目を削除").isEnabled, "1 投は消せない")
        XCTAssertEqual(value(element("投数")), "1 投")
        tap(button("投目を追加"))
        settled(button("2 投目の注ぎ始めの時刻"))
        XCTAssertEqual(value(element("投数")), "2 投")
        XCTAssertEqual(value(button("2 投目の注ぎ始めの時刻")), "35 秒")
        XCTAssertEqual(value(button("2 投目の注ぎ終わりの時刻")), "未設定")
        XCTAssertEqual(value(button("2 投目の累計湯量")), "未設定")
        shot("brew-pour-add")
        reveal(button("最後の投目を削除"))
        tap(button("最後の投目を削除"))
        waitUntil("足した投目が消える") { !button("2 投目の注ぎ始めの時刻").exists }
        tap("確定")
        settled(button("抽出に戻る"))

        XCTAssertEqual(value(element("使った豆")), "なし")
        tap("使った豆")
        settled(field("名前"))
        type("最初の豆", into: "名前")
        tap("閉じる")
        tap("続ける")
        tap(frontButton("確定"))
        waitUntil("登録した豆が欄に出る") { button("抽出に戻る").isHittable && value(element("使った豆")) == "最初の豆" }
        tap(button("濃い"))
        waitUntil("「濃い」が選ばれている") { selectedTastes == ["濃い"] }
        shot("brew-taste")
        tap("確定")
        settled(button("開始"))
        XCTAssertEqual(value(element("使う豆")), "最初の豆")
        waitUntil("前回の味わいの印が出る") { value(element("前回の味わい")) == "濃い" }
        shot("brew-next")
        openRecords()
        waitUntil("淹れた一杯が 1 件だけ並ぶ") { records.count == 1 && records.firstMatch.label.contains("最初の豆") && records.firstMatch.label.hasSuffix("味わい、濃い") }
        tap(records.firstMatch)
        settledRecord()
        for (label, shown) in expected { XCTAssertEqual(value(button(label)), shown, label) }
        XCTAssertFalse(button("2 投目の注ぎ始めの時刻").exists, "投目の数は元どおり")
    }

    /// 味わいの画面から抽出の確定へ、そこから計測中へ戻れる。終えたあとに閉じても記録は残る。計測中に閉じても続きから始まり、やめると記録は増えない。
    func testInterrupt() throws {
        try launch(Sample.full + Sample.running)
        settled(button("1 投目の注ぎ終わり"))
        finishBrew()
        let finished = Int(value(button("総抽出時間")).filter(\.isNumber))!
        turn("湯温", by: -3)
        done()
        tap("確定")
        settled(button("抽出に戻る"))
        tap(button("濃い"))
        waitUntil("「濃い」が選ばれている") { selectedTastes == ["濃い"] }
        tap("抽出に戻る")
        settled(button("総抽出時間"))
        XCTAssertEqual(value(button("湯温")), "89 度", "直した値が残る")
        tap("確定")
        settled(button("抽出に戻る"))
        waitUntil("選んだ味わいが残っている") { selectedTastes == ["濃い"] }
        tap("抽出に戻る")
        settled(button("総抽出時間"))
        tap("計測に戻る")
        settled(element("計測に戻りますか？"))
        shot("interrupt-resume")
        tap(app.alerts.buttons["計測に戻る"])
        settled(button("1 投目の注ぎ終わり"))
        let clock = element(containing: "経過時間 ").label
        XCTAssertGreaterThan(Int(clock.filter(\.isNumber))!, finished, "時計は止まらずに続いている")
        openRecordsByLink()
        waitUntil("保存した抽出が消えている") { records.count == 8 }
        openTimer()

        finishBrew()
        turn("湯温", by: -3)
        done()
        tap("確定")
        settled(button("抽出に戻る"))
        app.terminate()
        app.launch()
        settled(button("開始"))
        openRecords()
        waitUntil("終了した抽出が、味わい未記録で先頭に並ぶ") { records.count == 9 && firstRecordEnds("味わい、未記録") }
        tap(records.firstMatch)
        settledRecord()
        XCTAssertEqual(value(button("湯温")), "89 度")

        openTimer()
        let bean = value(element("使う豆")), weight = value(button("豆量"))
        tap("開始")
        tap("1 投目の注ぎ終わり")
        tap("2 投目の注ぎ始め")
        settled(button("2 投目の注ぎ終わり"))
        app.terminate()
        app.launch()
        settled(button("2 投目の注ぎ終わり"))
        tap("計測をやめる")
        settled(element("計測をやめますか？"))
        shot("interrupt-abandon")
        tap("続ける")
        settled(button("2 投目の注ぎ終わり"))
        tap("計測をやめる")
        tap("やめる")
        settled(button("開始"))
        XCTAssertEqual(value(element("使う豆")), bean)
        XCTAssertEqual(value(button("豆量")), weight)
        openRecords()
        waitUntil("記録は増えない") { records.count == 9 }
    }

    /// 「落ち切り」の保存に失敗しても、再試行するか計測に戻って、記録を残せる。読み込めないときは伝えて、読み込み直せる。
    func testFailures() throws {
        try launch(Sample.full)
        tap("開始")
        settled(button("落ち切り。終了して保存"))
        try Sample.locked {
            tap("落ち切り。終了して保存")
            waitUntil("失敗を知らせる", timeout: 30) { button("閉じる").exists }
            tap("閉じる")
            settled(button("保存を再試行"))
            shot("failure-save")
        }
        let stopped = element(containing: "経過時間 ").label
        tap("保存を再試行")
        settled(button("確定"))
        let seconds = Int(stopped.suffix(2))!
        let saved = Int(value(button("総抽出時間")).filter(\.isNumber))!
        XCTAssertTrue([seconds + 2, seconds + 3].map { $0 / 5 * 5 }.contains(saved), "終了したときの時間（最も近い 5 秒）で保存される: \(stopped) と \(saved)")
        tap("確定")
        settled(button("抽出に戻る"))
        tap("確定")

        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        try Sample.locked {
            tap("落ち切り。終了して保存")
            waitUntil("失敗を知らせる", timeout: 30) { button("閉じる").exists }
            tap("閉じる")
            settled(button("保存を再試行"))
        }
        tap("計測に戻る")
        settled(button("1 投目の注ぎ終わり"))
        let clock = element(containing: "経過時間 ").label
        waitUntil("時計が進む") { element(containing: "経過時間 ").label != clock }
        tap("1 投目の注ぎ終わり")
        finishBrew()
        openRecordsByLink()
        waitUntil("見本の 8 件に、終了した抽出の 2 件が加わる") { records.count == 10 }

        app.terminate()
        try Sample.update("UPDATE beans SET country = 'nowhere' WHERE id = 1;")
        app.launch()
        waitUntil("読み込めないと伝える") { element("タイマーを読み込めませんでした。").exists }
        shot("failure-load")
        tap(button("抽出の記録"))
        waitUntil("読み込めないと伝える") { element("記録を読み込めませんでした。").exists }
        try Sample.update("UPDATE beans SET country = 'ethiopia' WHERE id = 1;")
        tap("もう一度読み込む")
        settled(button("記録を追加"))
    }

    // MARK: 記録と豆

    /// 記録を書き換えて残し、あとから足し、書きかけを確かめてから捨て、削除する。
    func testRecords() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        let confirm = button("確定")
        // 1 投目の注ぎ始めを、注ぎ終わり（0:15）より後にする。
        turn("1 投目の注ぎ始めの時刻", by: 4)
        done()
        waitUntil("「確定」を押せない") { confirm.exists && !confirm.isEnabled }
        turn("1 投目の注ぎ終わりの時刻", by: 3)
        done()
        waitUntil("「確定」を押せる") { confirm.isEnabled }
        for (label, steps) in [("総抽出時間", -1), ("湯温", -2), ("2 投目の累計湯量", 3)] { turn(label, by: steps) }
        let expected = ["総抽出時間": "3 分 0 秒", "湯温": "90 度", "1 投目の注ぎ始めの時刻": "20 秒", "1 投目の注ぎ終わりの時刻": "30 秒", "2 投目の累計湯量": "153 グラム"]
        for (label, shown) in expected { XCTAssertEqual(value(button(label)), shown, label) }
        shot("record-edit")
        reveal(button("投目を追加"))
        tap(button("投目を追加"))
        waitUntil("投数が 3 投になる") { value(element("投数")) == "3 投" }
        // 足した行と、足し引きのボタンは、送らずに「確定」の上で押せる。
        for label in ["3 投目の注ぎ始めの時刻", "投目を追加", "最後の投目を削除"] {
            XCTAssertLessThanOrEqual(settled(button(label)).maxY, confirm.frame.minY, label)
        }
        tap(confirm)
        settled(button("記録を追加"))
        openRecord("イルガチェフェ")
        for (label, shown) in expected { XCTAssertEqual(value(button(label)), shown, label) }
        XCTAssertEqual(value(button("3 投目の注ぎ始めの時刻")), "1 分 0 秒", "足した投目が残る")

        openRecords()
        let count = records.count
        shot("records")
        tap("記録を追加")
        tap(button("濃い"))
        tap("戻る")
        tap("続ける")
        waitUntil("書きかけが残る") { selectedTastes == ["濃い"] }
        tap("戻る")
        settled(element("変更を破棄しますか？"))
        shot("record-discard")
        tap("破棄して戻る")
        settled(button("記録を追加"))
        waitUntil("記録が増えない") { records.count == count }

        tap("記録を追加")
        settled(button("この抽出の記録を削除"))
        turn("総抽出時間", by: 2)
        reveal(button("濃い"))
        tap(button("濃い"))
        tap("確定")
        settled(button("記録を追加"))
        waitUntil("記録が 1 件増える") { records.count == count + 1 }
        XCTAssertTrue(records.firstMatch.label.hasSuffix("3:10。味わい、濃い"), records.firstMatch.label)

        tap(records.firstMatch)
        tap("この抽出の記録を削除")
        tap("削除する")
        settled(button("記録を追加"))
        waitUntil("記録が 1 件減る") { records.count == count }
    }

    /// 選んでいる豆を消すと、その豆は選ばれなくなり、記録は豆なしで残る。タイマーから豆を登録すると選ばれ、書きかけは確かめてから続けられて、直した内容が残る。
    func testBeans() throws {
        try launch(Sample.full)
        openBeans()
        deleteBean("イルガチェフェ G1")
        tap("閉じる")
        settled(button("開始"))
        XCTAssertFalse(value(element("使う豆")).hasPrefix("イルガチェフェ G1"), value(element("使う豆")))

        openNewBean()
        type("新しい豆", into: "名前")
        closeKeyboard(besides: "名前")
        tap(button("生産国"))
        tap("エチオピア")
        shot("bean-new")
        tap("豆の一覧に戻る")
        tap("続ける")
        settled(button("確定"))
        XCTAssertEqual(value(field("名前")), "新しい豆")
        XCTAssertEqual(value(button("生産国")), "エチオピア")
        tap("確定")
        waitUntil("登録した豆が選ばれる") { button("開始").isHittable && value(element("使う豆")) == "新しい豆、エチオピア" }

        openBeans()
        shot("beans")
        editBean("新しい豆")
        shot("bean-edit")
        type("2", into: "名前")
        type("テスト焙煎所", into: "ロースター")
        closeKeyboard(besides: "ロースター")
        tap("確定")
        settled(element(containing: "新しい豆2。テスト焙煎所。エチオピア"))
        tap("閉じる")
        openRecords()
        waitUntil("消した豆の記録が豆なしで残る") {
            records.count == 8 && records.allElementsBoundByIndex.filter { $0.label.contains("。豆なし。") }.count == 3
        }
    }

    /// 豆の写真から焙煎度を見積もり、袋の写真から欄が埋まる。自分で書いた内容は残る。
    func testPhoto() throws {
        try launch(Sample.empty, tips: true)
        openNewBean()
        shot("photo-tip")
        type("行きつけの店", into: "ロースター")
        closeKeyboard(besides: "ロースター")
        readPhoto(2002)
        settled(element("焙煎度を「シティ」にしました"))
        tap(app.alerts.buttons["閉じる"])
        waitUntil("豆の色から焙煎度が決まる") { value(button("焙煎度")) == "シティ" }
        readPhoto(2001)
        waitUntil("袋の文字が欄に入る") { value(field("名前")) == "エチオピア イルガチェフェ コチャレ" }
        XCTAssertEqual(value(field("ロースター")), "行きつけの店", "自分で書いた内容は変わらない")
        for (label, expected) in [("地域", "イルガチェフェ"), ("農園", "コチャレ農協"), ("品種", "在来種"), ("メモ", "ジャスミン、レモン、紅茶")] {
            XCTAssertEqual(value(field(label)), expected, label)
        }
        for (label, expected) in [("生産国", "エチオピア"), ("焙煎度", "ライト"), ("精製方法", "ウォッシュド")] {
            XCTAssertEqual(value(button(label)), expected, label)
        }
        shot("photo")
        tap("確定")
        waitUntil("写真から登録した豆が選ばれる") { button("開始").isHittable && value(element("使う豆")).hasPrefix("エチオピア イルガチェフェ コチャレ") }
    }

    // MARK: 提案とプリセット

    /// 前回の味わいから次の一杯を提案し、その提案を使える。注ぎ方の提案を使うと、予定に沿って淹れられる。
    func testSuggestion() throws {
        try launch(Sample.full + "UPDATE brews SET taste_strength = -1 WHERE id = 1;")
        settled(button("提案を使う"))
        XCTAssertEqual(value(element("次の一杯")), "挽き目を 17 クリック に下げる、前回は薄くて酸っぱかった")
        shot("suggestion")
        tap(button("提案を使う"))
        waitUntil("挽き目が提案の値になる") { value(button("挽き目")) == "17 クリック" && !button("提案を使う").exists }


        try launch(Sample.full)
        settled(button("開始"))
        app.terminate()
        try Sample.update(Sample.fivePoured + Sample.rated(strength: 0, bias: 1))
        app.launch()
        settled(button("提案を使う"))
        XCTAssertEqual(value(element("次の一杯")), "注ぎ終わりを 3 分 10 秒 に早めます、前回は苦かった")
        turn("湯量", by: -2)
        done()
        settled(button("提案を使う"))
        shot("suggestion-pour")
        tap(button("提案を使う"))
        waitUntil("「提案を使う」が消える") { !button("提案を使う").exists }
        XCTAssertEqual(value(button("湯量")), "240 グラム", "手で変えた湯量は残る")
        tap("開始")
        XCTAssertEqual(value(settledButton("1 投目の注ぎ終わり")), "20 秒、累計 48 グラムまで")
        XCTAssertTrue(value(element(containing: "目安の累計湯量")).hasPrefix("48 グラム"))
    }

    /// 記録から登録したプリセットを選ぶと条件と予定が入り、予定を見ながら注げる。開き直しても予定が続き、次の一杯でも選ばれたままになる。
    func testPreset() throws {
        try launch(Sample.full)
        registerPreset(from: "サンタ・ロサ", as: "いつもの")
        choosePreset("いつもの")
        XCTAssertEqual(conditionLabels.map { value(button($0)) }, ["20 グラム", "320 グラム", "20 クリック", "90 度"])
        XCTAssertFalse(element("3 投").exists, "用意では、投の数を出さない")
        shot("preset-ready")
        tap("開始")
        XCTAssertEqual(value(settledButton("1 投目の注ぎ終わり")), "20 秒、累計 50 グラムまで")
        XCTAssertTrue(element("3 投のうち 1 投目").exists, "何投目かを告げる")
        XCTAssertTrue(element("注ぐ、目安の累計湯量").exists, "面が、注ぐことを告げる")
        shot("preset-running")
        tap("1 投目の注ぎ終わり")
        XCTAssertTrue(element("待つ、目安の累計湯量").exists, "面が、待つことを告げる")
        XCTAssertTrue(value(element(containing: "目安の累計湯量")).hasPrefix("次は 120 グラム"), "待つ間は、次の投目の累計")
        app.terminate()
        app.launch()
        XCTAssertEqual(value(settledButton("2 投目の注ぎ始め")), "40 秒、累計 120 グラムまで", "開き直しても、予定が続く")
        tap("2 投目の注ぎ始め")
        tap("2 投目の注ぎ終わり")
        tap("3 投目の注ぎ始め")
        tap("落ち切り。終了して保存")
        settled(button("確定"))
        XCTAssertEqual((1...3).map { value(button("\($0) 投目の累計湯量")) }, ["50 グラム", "120 グラム", "200 グラム"])
        tap("確定")
        settled(button("抽出に戻る"))
        tap("確定")
        settled(button("開始"))
        XCTAssertTrue(value(button("プリセット")).hasPrefix("いつもの"), value(button("プリセット")))
    }

    /// プリセットを直して消せる。書きかけは確かめてから続けられる。
    func testPresetEdit() throws {
        try launch(Sample.full)
        registerPreset(from: "サンタ・ロサ", as: "いつもの")
        choosePreset("いつもの")
        tap(button("プリセット"))
        tap("いつものを編集")
        settled(button("いつものを共有"))
        turn("2 投目の累計湯量", by: 5)
        rename(to: "")
        waitUntil("名前が空なら「確定」を押せない") { button("確定").exists && !button("確定").isEnabled }
        rename(to: "アイス")
        tap("プリセットの一覧に戻る")
        tap("続ける")
        settled(button("いつものを共有"))
        shot("preset-edit")
        tap("確定")
        settled(button("アイスを編集"))
        tap("閉じる")
        settled(button("開始"))
        XCTAssertTrue(value(button("プリセット")).hasPrefix("アイス"), value(button("プリセット")))
        tap("開始")
        tap("1 投目の注ぎ終わり")
        XCTAssertTrue(value(element(containing: "目安の累計湯量")).hasPrefix("次は 125 グラム"), "新しい予定になる")
        tap("計測をやめる")
        tap("やめる")
        settled(button("開始"))
        tap(button("プリセット"))
        tap("アイスを編集")
        tap("このプリセットを削除")
        tap("削除する")
        settled(button("開始"))
        waitUntil("プリセットがなくなる") { !element("プリセット").exists }
    }

    /// 止まっているアプリでも動いているアプリでも、リンクからレシピが出て、「追加」を押したときだけプリセットに足される。足したものは共有でき、計測中に開いても計測が続く。
    func testRecipeLink() throws {
        try launch(Sample.full)
        settled(button("開始"))
        app.terminate()
        openRecipe(recipeCode())
        settled(addRecipe)
        XCTAssertEqual(value(element("名前")), recipeName)
        XCTAssertEqual(conditionLabels.map { value(element($0)) }, ["15 グラム", "250 グラム", "18 クリック", "92.5 度"])
        XCTAssertEqual((1...2).map { value(element("\($0) 投目の予定")) }, ["0:00 から 0:10、累計 50 g", "0:40 から 0:55、累計 250 g"])
        shot("recipe")
        tap("戻る")
        settled(button("開始"))
        XCTAssertFalse(element("プリセット").exists, "開いただけでは、プリセットが増えない")
        openRecipe(recipeCode())
        tap(addRecipe)
        settled(button("開始"))
        XCTAssertEqual(presetNames(), [recipeName])

        tap(button("プリセット"))
        tap("\(recipeName)を編集")
        tap(button("\(recipeName)を共有"))
        let sheet = app.otherElements["ActivityListView"]
        waitUntil("共有の画面が出る") { sheet.exists }
        shot("recipe-share")
        // 共有の画面の外を押すと閉じる。
        tap(x: app.frame.midX, y: app.frame.height * 0.1)
        waitUntil("共有の画面が閉じる") { !sheet.exists }
        tap("プリセットの一覧に戻る")
        tap("閉じる")
        settled(button("開始"))

        func clock() -> Int { Int(element(containing: "経過時間 ").label.filter(\.isNumber))! }
        tap("開始")
        tap("1 投目の注ぎ終わり")
        settled(button("2 投目の注ぎ始め"))
        let started = clock()
        openRecipe(recipeCode())
        settled(addRecipe)
        tap("戻る")
        settled(button("2 投目の注ぎ始め"))
        XCTAssertGreaterThan(clock(), started, "時計は進み続けている")
    }

    // MARK: はじめて使う

    /// 入れた直後は最初のページが出て、用意されたプリセットで淹れられる。リンクで開いたときは、最初のページのあとにレシピが出る。
    func testWelcome() throws {
        try launch(Sample.empty, gear: false)
        settled(button("はじめる"))
        shot("welcome")
        tap("はじめる")
        settled(button("開始"))
        XCTAssertEqual(["プリセット", "湯量", "豆量"].map { value(button($0)) }, ["はじめの一杯", "160 グラム", "10 グラム"])
        XCTAssertFalse(button("挽き目").exists || button("湯温").exists, "持っていない道具の欄はない")
        shot("ready-one-row")
        app.terminate()
        app.launch()
        settled(button("開始"))
        XCTAssertFalse(button("はじめる").exists, "開き直しても出ない")
        tap("開始")
        settled(button("1 投目の注ぎ終わり"))
        XCTAssertTrue(value(element(containing: "目安の累計湯量")).hasPrefix("30 グラム"))
        shot("running-one-row")

        app.terminate()
        try Sample.install(Sample.empty, tips: false, gear: false)
        openRecipe(recipeCode(["name": "はじめの一杯"]))
        settled(button("はじめる"))
        for name in ["ミル", "温度計"] {
            tap(app.switches[name])
            waitUntil("「\(name)」がオンになる") { value(app.switches[name]) == "1" }
        }
        tap("はじめる")
        tap(addRecipe)
        settled(button("開始"))
        XCTAssertEqual(conditionLabels.map { value(button($0)) }, ["10 グラム", "160 グラム", "未設定", "90 度"])
        XCTAssertEqual(presetNames(), ["はじめの一杯 2", "はじめの一杯"])
    }

    /// 初めての一杯のあいだ、次の操作の吹き出しが 1 つずつ出て、指した操作をすると消える。
    func testTips() throws {
        try launch(Sample.empty, tips: true)
        waitForTip("number")
        shot("tips-ready")
        tap(button("豆量"))
        waitForTip("dial")
        turn("豆量", by: 1)
        waitForTip(nil)
        for label in conditionLabels.dropFirst() { tap(button(label)) }
        waitForTip(nil)
        tap(button("湯温"))
        waitForTip("start")
        tap("開始")
        waitForTip("pourEnd")
        shot("tips-running")
        tap("1 投目の注ぎ終わり")
        waitForTip("pourStart")
        tap("2 投目の注ぎ始め")
        waitForTip(nil)
        tap("2 投目の注ぎ終わり")
        waitForTip("finish")
        tap("落ち切り。終了して保存")
        waitForTip("review")
        // 数字を直している間は出ない。
        select("湯温")
        waitForTip(nil)
        tap(button("湯温"))
        waitForTip("review")
        tap("確定")
        settled(button("抽出に戻る"))
        waitForTip("taste")
        dragBall(from: "どちらもちょうどいい", to: "酸味", seconds: 0.4)
        waitForTip("savePreset")
        shot("tips-taste")
        // 豆が 1 つもなければ登録の面だけが出て、吹き出しは写真のボタンを指す。
        tap("使った豆")
        settled(field("名前"))
        shot("bean-only")
        tap("閉じる")
        app.terminate()
        app.launch()
        settled(button("開始"))
        Thread.sleep(forTimeInterval: 0.7)
        XCTAssertFalse(tip("number").exists, "済んだ吹き出しは、開き直しても出ない")
    }

    // MARK: 指の操作と数字

    /// 味わいの丸は引いても押しても選べて、本文は送られない。丸のない所を縦に引くと本文が送られる。
    func testGestures() throws {
        try launch(Sample.full)
        openRecord("ニエリ")
        let place = settled(button("どちらもちょうどいい"))
        var from = "どちらもちょうどいい"
        for (taste, seconds) in [("濃い、酸味", 0.8), ("薄い、苦味", 0.12), ("どちらもちょうどいい", 0.4)] {
            dragBall(from: from, to: taste, seconds: seconds)
            waitUntil("丸を引いて「\(taste)」を選ぶ") { selectedTastes == [taste] }
            assertSameFrame(settled(button("どちらもちょうどいい")), place, "本文が送られない")
            from = taste
        }
        shot("taste")
        tap(button("どちらもちょうどいい"))
        waitUntil("押すと取り消される") { selectedTastes == [] }
        tap(button("濃い、酸味"))
        waitUntil("押すと選ばれる") { selectedTastes == ["濃い、酸味"] }
        let start = settled(button("苦味"))
        drag(from: CGPoint(x: start.midX, y: start.midY), to: CGPoint(x: start.midX, y: start.midY - 150), seconds: 0.6)
        XCTAssertLessThan(settled(button("苦味")).midY, start.midY - 50, "本文が送られる")
        XCTAssertEqual(selectedTastes, ["濃い、酸味"])
    }

    /// 右へのスワイプは、記録、面、味わいの画面で「戻る」と同じに働く。丸やダイヤルを引いた指と、投目のボタンの上でずれた指では戻らない。
    /// 用意の画面では、右でマイページの引き出し、左で記録が開く。引き出しは、左へのスワイプと残ったタイマーで閉じる。「開始」の上から引いても開かない。
    func testSwipeBack() throws {
        try launch(Sample.full)
        swipeBack(from: element("使う豆"))
        settled(field("自分の名前"))
        XCTAssertFalse(button("開始").exists, "開いている間、後ろのタイマーは読み上げない")
        // 右へのスワイプでは閉じず、左へのスワイプと、残ったタイマーで閉じる。
        swipeBack(from: element("利用するツール"))
        Thread.sleep(forTimeInterval: 1)
        XCTAssertTrue(field("自分の名前").isHittable, "右へのスワイプでは閉じない")
        swipeBack(from: element("利用するツール"), length: -30, seconds: 0.6)
        Thread.sleep(forTimeInterval: 1)
        XCTAssertTrue(field("自分の名前").isHittable, "短いスワイプでは元に戻る")
        swipeBack(from: element("利用するツール"), length: -160)
        settled(button("開始"))
        XCTAssertFalse(field("自分の名前").exists, "閉じている間、引き出しは読み上げない")
        tap(button("マイページ"))
        settled(field("自分の名前"))
        let edge = drawerEdge!.frame
        drag(from: CGPoint(x: edge.maxX - 6, y: edge.midY), to: CGPoint(x: edge.maxX - 166, y: edge.midY), seconds: 0.4)
        settled(button("開始"))
        tap(button("マイページ"))
        settled(field("自分の名前"))
        let strip = drawerEdge!.frame
        drag(from: CGPoint(x: strip.midX, y: strip.midY), to: CGPoint(x: strip.midX, y: strip.midY + 120), seconds: 0.4)
        Thread.sleep(forTimeInterval: 1)
        XCTAssertTrue(field("自分の名前").isHittable, "残った帯を縦に払っても閉じない")
        tap(drawerEdge!)
        settled(button("開始"))
        swipeBack(from: element("使う豆"), length: -160)
        settled(button("記録を追加"))
        swipeBack(from: records.firstMatch)
        settled(button("開始"))
        // ダイヤルは指を離すと閉じるので、向きごとに選び直す。押せる行から引くと押したことになるので、円の上を引く。
        for length: CGFloat in [160, -160] {
            if !button("湯量").isSelected { select("湯量") }
            let clock = element(containing: "経過時間").frame
            let from = CGPoint(x: clock.midX - length / 2, y: clock.midY)
            drag(from: from, to: CGPoint(x: from.x + length, y: from.y), seconds: 0.4)
            Thread.sleep(forTimeInterval: 1)
            XCTAssertFalse(field("自分の名前").exists || button("記録を追加").exists, "ダイヤルを出している間は開かない")
        }
        if button("完了").exists { done() }
        // 数字を打っている間も開かない。
        select("湯量")
        tap(button("湯量"))
        waitForKeyboard(true)
        // 本文を送るとキーボードが閉じるので、送らずに円を引く。
        let typed = element(containing: "経過時間").frame
        drag(from: CGPoint(x: typed.midX - 80, y: typed.midY), to: CGPoint(x: typed.midX + 80, y: typed.midY), seconds: 0.4)
        Thread.sleep(forTimeInterval: 1)
        XCTAssertFalse(field("自分の名前").exists, "打っている間は開かない")
        XCTAssertTrue(app.keyboards.count > 0, "打ったままになる")
        done()
        // ボタンの中で離すと押したことになるので、横より小さく上へもずらして、外で離す。
        for length: CGFloat in [160, -160] {
            let start = settled(button("開始"))
            let from = CGPoint(x: start.midX - length / 2, y: start.midY)
            drag(from: from, to: CGPoint(x: from.x + length, y: from.y - 120), seconds: 0.4)
            Thread.sleep(forTimeInterval: 1)
            XCTAssertTrue(button("開始").isHittable && !field("自分の名前").exists && !button("記録を追加").exists, "「開始」の上から引いても、開かず、始まらない")
        }

        // 円は押すと始まるが、数字を選んでいる間は閉じるだけで、横に引いた指では始まらずにマイページか記録が開く。
        let circle = button("経過時間 0:00")
        select("湯量")
        circle.doubleTap()
        waitUntil("円を押すとダイヤルが閉じる") { !button("完了").exists }
        Thread.sleep(forTimeInterval: 0.7)
        XCTAssertTrue(button("開始").exists && circle.exists, "選んでいる間に円を続けて押しても、始まらない")
        swipeBack(from: circle)
        settled(field("自分の名前"))
        tap(drawerEdge!)
        settled(button("開始"))
        swipeBack(from: circle, length: -160)
        settled(button("記録を追加"))
        swipeBack(from: records.firstMatch)
        settled(button("開始"))
        XCTAssertTrue(circle.exists, "円から引いても、始まらない")

        openBeans()
        editBean("イルガチェフェ G1")
        type("X", into: "名前")
        closeKeyboard(besides: "名前")
        swipeBack(from: button("精製方法"))
        tap("続ける")
        settled(button("確定"))
        XCTAssertEqual(value(field("名前")), "イルガチェフェ G1X", "書きかけが残る")
        swipeBack(from: button("精製方法"))
        tap("破棄して戻る")
        settled(button("豆を追加"))
        XCTAssertTrue(button("イルガチェフェ G1を編集").exists, "名前は元のまま")
        XCTAssertFalse(button("イルガチェフェ G1Xを編集").exists, "書きかけは捨てられる")
        tap("閉じる")

        openRecord("ニエリ")
        swipeBack(from: element("総抽出時間"))
        settled(button("記録を追加"))

        openRecord("イルガチェフェ")
        swipeBack(from: element("使う豆"), length: 30, seconds: 0.6)
        settledRecord()
        reveal(button("どちらもちょうどいい"))
        let ball = settled(button("酸味"))
        drag(from: CGPoint(x: ball.midX, y: ball.midY), to: CGPoint(x: ball.midX + 180, y: ball.midY), seconds: 0.15)
        Thread.sleep(forTimeInterval: 1)
        XCTAssertFalse(button("続ける").exists || button("記録を追加").isHittable, "丸を動かした指では戻らない")
        select("湯量")
        let reel = settled(dial("湯量"))
        drag(from: CGPoint(x: reel.midX - 60, y: reel.midY), to: CGPoint(x: reel.midX + 100, y: reel.midY), seconds: 0.15)
        Thread.sleep(forTimeInterval: 1)
        XCTAssertFalse(button("続ける").exists || button("記録を追加").isHittable, "ダイヤルを回した指では戻らない")

        try launch(Sample.full)
        tap("開始")
        let pour = settled(button("1 投目の注ぎ終わり"))
        drag(from: CGPoint(x: pour.midX, y: pour.midY), to: CGPoint(x: pour.midX + 30, y: pour.midY), seconds: 0.2)
        waitUntil("指がずれても注ぎ終わりが記録される", timeout: 4) { button("2 投目の注ぎ始め").exists }
        XCTAssertFalse(button("続ける").exists, "確認は出ない")
        finishBrew()
        tap("確定")
        settled(button("抽出に戻る"))
        tap(button("濃い"))
        swipeBack(from: button("酸味"))
        settled(button("総抽出時間"))
    }

    /// キーボードで打った数字が値になり、打っている途中に戻っても失わない。ダイヤルは押すと 1 目盛り、払うとまとめて動く。
    func testNumberInput() throws {
        try launch(Sample.full)
        openRecord("イルガチェフェ")
        func openInput(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
            if !button(label).isSelected { select(label, file: file, line: line) }
            tap(button(label), file: file, line: line)
            waitForKeyboard(true, file: file, line: line)
            waitUntil("「\(label)」の入力欄に替わる", file: file, line: line) { field(label).exists }
        }
        /// 入っている数字を消してから打つ。
        func startTyping(_ label: String, _ text: String, file: StaticString = #filePath, line: UInt = #line) {
            openInput(label, file: file, line: line)
            field(label).typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: value(field(label)).count) + text)
        }
        func typeNumber(_ label: String, _ text: String, file: StaticString = #filePath, line: UInt = #line) {
            startTyping(label, text, file: file, line: line)
            closeKeyboard(besides: label, file: file, line: line)
            waitUntil("「\(label)」の入力が終わる", file: file, line: line) { !dial(label).exists && !button(label).isSelected }
        }
        typeNumber("豆量", "12.3")
        typeNumber("湯量", "192")
        typeNumber("豆量", "150")
        XCTAssertEqual(value(button("豆量")), "12.3 グラム", "範囲の外の値は確定しない")
        shot("number-typed")

        // 打ち直しは、いまの数字が入り、末尾から 1 字ずつ直せる。「完了」はキーボードの上にある。
        openInput("豆量")
        XCTAssertEqual(value(field("豆量")), "12.3")
        settled(doneAboveKeyboard())
        field("豆量").typeText(XCUIKeyboardKey.delete.rawValue + "4")
        XCTAssertEqual(value(field("豆量")), "12.4")
        shot("number-retype")
        // 打っている途中の「消す」は欄を空にし、キーボードは出たままで、続けて打てる。
        tap(button("豆量を未設定に戻す"))
        waitUntil("欄が空になる") { value(field("豆量")) == "" }
        XCTAssertTrue(app.keyboards.count > 0, "キーボードは出たまま")
        field("豆量").typeText("12.3")
        XCTAssertEqual(value(field("豆量")), "12.3")
        tap(doneAboveKeyboard())
        waitForKeyboard(false)
        waitUntil("「完了」で入力が終わる") { !dial("豆量").exists && !button("豆量").isSelected }
        // 打たずに閉じると変わらず、全部消して閉じると未入力。
        func closeUntouchedThenEmpty(_ shown: String, file: StaticString = #filePath, line: UInt = #line) {
            openInput("湯量", file: file, line: line)
            closeKeyboard(besides: "湯量", file: file, line: line)
            waitUntil("打たずに閉じると変わらない", file: file, line: line) { value(button("湯量")) == "\(shown) グラム" }
            typeNumber("湯量", "", file: file, line: line)
            XCTAssertEqual(value(button("湯量")), "未設定", file: file, line: line)
            typeNumber("湯量", shown, file: file, line: line)
        }
        closeUntouchedThenEmpty("192")
        tap("確定")
        settled(button("記録を追加"))
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(button("豆量")), "12.3 グラム")
        XCTAssertEqual(value(button("湯量")), "192 グラム")

        startTyping("湯量", "180")
        tap("戻る")
        settled(element("変更を破棄しますか？"))
        tap("続ける")
        waitUntil("打った数字が残る") { value(button("湯量")) == "180 グラム" }
        tap("戻る")
        tap("破棄して戻る")
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(button("湯量")), "192 グラム", "捨てた値は残らない")

        openTimer()
        typeNumber("湯量", "200")
        XCTAssertEqual(value(button("湯量")), "200 グラム", "閉じると値になる")
        closeUntouchedThenEmpty("200")
        openInput("湯量")
        shot("number-timer")
        button("経過時間 0:00").doubleTap()
        waitForKeyboard(false)
        waitUntil("打っている間に円を続けて押しても、入力が終わるだけ") { !dial("湯量").exists && button("開始").exists && button("経過時間 0:00").exists }
        turn("湯量", by: 1)
        XCTAssertEqual(value(button("湯量")), "205 グラム", "湯量は 5 g ごとに動く")
        let frame = settled(dial("湯量"))
        shot("number-dial")
        drag(from: CGPoint(x: frame.midX + 60, y: frame.midY), to: CGPoint(x: frame.midX - 60, y: frame.midY), seconds: 0.3)
        settled(dial("湯量"))
        XCTAssertGreaterThan(Int(value(button("湯量")).prefix { $0.isNumber }) ?? 0, 205, "左へ払うと増える")
        waitUntil("選んでいる間は「開始」の代わりに「完了」が出る") { button("完了").exists && !button("開始").exists }
        button("完了").doubleTap()
        waitUntil("ダイヤルが閉じて「開始」に戻る") { !dial("湯量").exists && button("開始").exists && !button("完了").exists }
        Thread.sleep(forTimeInterval: 0.7)
        XCTAssertFalse(button("落ち切り。終了して保存").exists, "「完了」を続けて押しても、計測は始まらない")
    }

    // MARK: 人と招待

    /// 招待を取り消せる。作れなければやり直せて、新しい人も招待できる。招待中の人の味わいは代わりに選べる。選んだ味わいと待っている招待は開き直しても残る。リンクをコピーすると招待の面が閉じる。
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
        choosePerson("そうた")
        tap(button("招待を取り消す"))
        tap("取り消す")
        settled(field("新しい名前"))

        server.isUp = false
        choosePerson("みなみ")
        settled(button("もう一度"))
        XCTAssertTrue(element(containing: "招待を作れませんでした").exists)
        server.isUp = true
        tap(button("もう一度"))
        waitUntil("みなみの招待ができる") { element("みなみへの招待の QR コード").exists && button("リンクを送る").exists }
        shot("invite")
        tap("閉じる")
        settled(button("みなみ"))
        XCTAssertFalse(button("そうた").exists, "取り消した人は並びから外れる")

        tap("飲んだ人を追加")
        type("ゆう", into: "新しい名前")
        tap(button("追加"))
        settled(button("リンクを送る"))
        tap("閉じる")
        settled(button("ゆう"))
        XCTAssertTrue(button("ゆう").isSelected)
        reveal(button("薄い"))
        tap(button("薄い"))
        tap("確定")
        settled(button("記録を追加"))

        app.terminate()
        app.launch()
        openRecord("イルガチェフェ")
        XCTAssertEqual(["みなみ", "ゆう"].map { value(button($0)) }, ["未記録、招待中", "薄い"])
        XCTAssertFalse(button("そうた").exists)
        tap("飲んだ人を追加")
        choosePerson("みなみ")
        settled(button("リンクを送る"))
        XCTAssertEqual(server.issued, 2, "作るのは、招待のない人の分だけ")
        tap("リンクを送る")
        let sheet = app.otherElements["ActivityListView"]
        waitUntil("共有の画面が出る") { sheet.exists }
        tap(sheet.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "コピー")).firstMatch)
        waitUntil("招待の面が閉じる") { !button("リンクを送る").exists }
        settled(button("みなみ"))
        XCTAssertEqual(value(button("みなみ")), "未記録、招待中")
    }

    /// 名前の変更はすべての記録に及ぶ。人を消すと、その人だけが記録から消える。
    func testPeople() throws {
        try launch(Sample.full)
        openMyPage()
        openPerson("はるか")
        shot("person")
        // 下の帯のない画面でも、打っている間は、キーボードの上に「完了」が出る。
        tap(field("名前"))
        waitForKeyboard(true)
        settled(doneAboveKeyboard())
        shot("person-typing")
        tap(doneAboveKeyboard())
        waitForKeyboard(false)
        rename(to: "遥")
        settled(button("遥を削除"))
        tap("戻る")
        settled(button("遥"))
        typeOwnName("けんと")
        tap("閉じる")
        settled(button("開始"))
        openRecord("イルガチェフェ")
        XCTAssertEqual(value(button("けんと")), "酸味")
        XCTAssertEqual(value(button("遥")), "濃い")

        openMyPage()
        openPerson("そうた")
        tap("そうたを削除")
        tap("削除する")
        reveal(button("みなみ"))
        waitUntil("一覧から消える") { !button("そうた").exists }
        openRecord("サンプルブレンド")
        XCTAssertEqual(value(button("みなみ")), "薄い、酸味")
        XCTAssertFalse(button("そうた").exists)
    }

    // MARK: マイページと一覧

    /// 道具の切り替えはタイマーの欄に及んで残る。外部のページとライセンスが開き、「使い方」で吹き出しがもう一度出る。
    func testMyPage() throws {
        try launch(Sample.empty)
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
        toggle("ミル", to: false)
        toggle("温度計", to: false)
        assertFields(["豆量", "湯量"])
        app.terminate()
        app.launch()
        settled(button("開始"))
        assertFields(["豆量", "湯量"])
        toggle("ミル", to: true)
        toggle("温度計", to: true)
        assertFields(conditionLabels)

        openMyPage()
        shot("my-page")
        let browser = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        for page in ["お問い合わせ", "プライバシーポリシー"] {
            reveal(button(page))
            tap(page)
            XCTAssertTrue(browser.wait(for: .runningForeground, timeout: 20), "\(page)は、ブラウザで開く")
            app.activate()
            settled(button(page))
        }
        reveal(button("ライセンス"))
        tap("ライセンス")
        settled(element("@babel/runtime"))
        shot("licenses")
        tap("戻る")
        settled(button("ライセンス"))
        XCTAssertFalse(button("開始").exists, "戻ると、引き出しは開いたまま")
        reveal(button("使い方"))
        tap("使い方")
        settled(button("開始"))
        waitUntil("吹き出しがもう一度出る") { button("タップして量を決めます").exists }
    }

    /// 記録を豆で絞り込み、並べ替えて、元に戻せる。
    func testFilter() throws {
        try launch(Sample.full)
        // 見本の記録は、総抽出時間で見分けられる。
        func times() -> [String] { records.allElementsBoundByIndex.map { String($0.label.components(separatedBy: "。味わい")[0].suffix(4)) } }
        let newest = ["3:05", "3:30", "2:50", "3:20", "2:30", "3:10", "3:40", "3:25"]
        openRecords()
        XCTAssertEqual(times(), newest)
        openFilter()
        filter("豆", by: "イルガチェフェ G1。")
        waitUntil("選んだ豆の記録だけになる") { times() == ["3:05", "3:10"] }
        shot("filter")
        tap("豆の絞り込みを解除")
        waitUntil("すべてに戻る") { times() == newest }
        filter("並び順", by: "古い順")
        waitUntil("古い順に並ぶ") { times() == newest.reversed() }
        tap(button("絞り込み"))
        waitUntil("欄を閉じると元に戻る") { !button("並び順").exists && times() == newest }
    }

    // MARK: ログインと同期

    /// ログインすると端末の記録が送られ、記録のない端末でログインすると戻る。ほかの iPhone が足した記録は、前面に戻ると出る。
    func testAccount() throws {
        try startServer()
        try launch(Sample.full)
        openMyPage()
        revealSignedOut()
        XCTAssertTrue(button("Appleで続ける").exists)
        shot("account-signed-out")
        logIn()
        let stored = ["people": 4, "beans": 5, "brews": 8, "tastes": 10]
        XCTAssertEqual(server.stored, stored)
        openAccount()
        shot("account")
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
        addFromOtherPhone("ルワンダ", number: 1)
        reopen()
        waitUntil("開いている一覧に出る") { element(containing: "ルワンダ").exists }
    }

    /// アカウントを削除すると、サーバーの記録が消え、端末の記録は残る。
    func testDeleteAccount() throws {
        try startServer()
        try launch(Sample.full)
        openMyPage()
        logIn()
        openAccount()
        tap("アカウントを削除")
        settled(button("削除する"))
        shot("account-delete")
        tap("削除する")
        revealSignedOut()
        XCTAssertEqual(server.stored, [:])
        openRecords()
        waitUntil("端末の記録は残る") { records.count == 8 }
    }

    // MARK: データの移行

    /// 版 1 のデータが、いまの版へ欠けずに移る。飲んだ人は 1 人ずつの人になり、味わいの届いていない人も人としては残る。
    func testMigration() throws {
        try launch(Sample.full + Sample.asked + Sample.running)
        settled(button("落ち切り。終了して保存"))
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
        shot("migration")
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
}
