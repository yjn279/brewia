# 画面での自動確認

`e2e/run.sh` は、いまの作業ツリーのアプリ（コミットしていない変更を含む）をシミュレータに入れ、主な操作のテスト（XCUITest）を流します。1 つでも通らなければ 0 以外で終わります。

```sh
e2e/run.sh                        # すべて
e2e/run.sh testMainButtons testScreens   # 名前を渡したテストだけ
```

- リポジトリの `README.md` の「開発手順」にある道具と、CocoaPods が要ります。
- 使うシミュレータは `Brewia iPhone 17` だけです。なければ作ります。別のシミュレータで流すときは、`E2E_SIMULATOR='Brewia iPhone 17 Pro Max'` のように「Brewia 」のあとに機種の名前を付けて渡します。幅 375 pt・高さ 667 pt の小さい画面は、`E2E_SIMULATOR='Brewia iPhone SE (3rd generation)'` で確かめます。
- 中のアプリのデータは、テストのたびに消して見本に入れ替えます。
- 招待、ログイン、同期は、テストの中で動く代わりのサーバー（`BrewiaUITests/FakeServer.swift`）につなぎ、公開中のサーバーと、Apple、Google には触れません。Google のログインの画面も、このサーバーが出す偽のページです。Apple のログインと紐付けは、iPhone の標準の画面が Apple と直接やり取りし、代わりを置けないので、テストではボタンと行の見た目と位置だけを確かめ、押しません。押したあとの動きは、単体テスト（`src/features/account/`）で確かめます。
- 同時に起動すると、先の実行が終わるまで待ちます。

## 結果

結果は `~/Library/Caches/brewia-e2e/results/` に置き、次の実行で消します。

- `summary.txt`: 通ったテストと落ちたテスト
- `shots/`: 主な画面の画像（`testScreens` と、吹き出しの `testTipScreens` 、プリセットの `testPresetScreens` 、提案の `testSuggestionScreens` 、一覧の絞り込みの `testFilterScreens`、ログインの `testAccountScreens` 、ライセンスの `testLicenses` 、最初のページの `testWelcomeScreens` 、レシピの `testRecipeScreens` が、明るい表示と暗い表示で撮る）と、落ちたときの画面（`failed-<テスト名>.png`）
- `test.log`・`result.xcresult`: 落ちた理由の全文

画像は、操作のテストでは分からない見た目の崩れ（重なり、はみ出し、読めない色）を見て確かめるためのものです。文字サイズ最大の画像は、次のように撮ります。操作のテストは標準の文字サイズで流します。

```sh
E2E_TEXT_SIZE=accessibility-extra-extra-extra-large e2e/run.sh testScreens testTipScreens testPresetScreens testSuggestionScreens testFilterScreens testAccountScreens testLicenses testWelcomeScreens testRecipeScreens
```

画面を撮るテストが「dark の表示、になりません」で落ちたら、シミュレータが外観の切り替えを受け付けていません。`xcrun simctl shutdown 'Brewia iPhone 17'` で止めてから流し直します。

テストは全部で 35 分ほどです。アプリの中身が変わっていれば、その前にビルドが 4〜9 分かかります。前のビルドと同じなら飛ばします。どうしても作り直すときは `~/Library/Caches/brewia-e2e/` を消します。

## テストの直し方

- テストは `BrewiaUITests/BrewiaUITests.swift` にあり、要素を読み上げのラベルで探します。画面の言葉や流れを変えたら、同じ変更でテストも直します。
- 写真から読み取るテストの見本は `photos/` にあります。自分で描いた架空の袋（`bag.jpg`）と豆（`beans.jpg`）で、写真を選ぶ画面で見分けるために、撮影日を 2001 年と 2002 年にしてあります。`run.sh` がシミュレータの写真に入れます。
- 見本のデータは `BrewiaUITests/Sample.swift` にあります。版 1 の形で書いてあり、いまの版へはアプリが起動時に移すので、データベースの版を上げても書き換えません。
