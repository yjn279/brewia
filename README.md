# Brewia

Brewia は、コーヒーの抽出を投目ごとに計り、終わったら続けて味わいを図の上で選び、次の一杯の淹れ方を提案する iOS アプリです。豆の登録も条件の入力もなしで計り始められ、ゲスト（一緒に飲んだ人）の味わいも同じ記録に残せます。データは端末内の SQLite に保存し、アカウントなしで使えます。Apple か Google でログインすると、記録の写しをサーバーに置き、ほかの iPhone でも同じ記録が出ます。通信するのは、ゲストに Web ページで味わいを書いてもらう招待と、ログインした人の同期だけで、どちらも Cloudflare Worker が受け持ちます。

- 画面、データ構造、提案の考え方は [docs/app.md](docs/app.md) にあります。
- 提案の数理モデルは [docs/suggest.md](docs/suggest.md) にあります。図を動かしながら読める説明は [docs/suggest/next-cup.html](docs/suggest/next-cup.html) で、ブラウザで開きます。
- 技術は Expo（React Native、TypeScript）と Expo Router、`expo-sqlite` です。アイコンは `expo-symbols`（SF Symbols）、上端と下の帯のボタンのガラスは `expo-glass-effect`、触覚は `expo-haptics`、計測中の画面の点灯は `expo-keep-awake`、写真を撮る・選ぶのは `expo-image-picker`、ログインは `expo-apple-authentication`（標準の Apple のボタンと画面）、`expo-web-browser`（標準のログイン用ブラウザ）と `expo-crypto`、ログインの鍵の保管は `expo-secure-store` を使います。写真の文字と色は、手元の Expo モジュール（`modules/photo-reader`、Swift）が Apple の Vision で、端末の中だけで読みます。右へのスワイプで戻る動きも、手元の Expo モジュール（`modules/back-swipe`、Swift）で作っています。数字のダイヤルと味わいの図の動きは React Native の標準の部品（横のスクロール、`Animated`）で作り、依存を足していません。対象は iPhone（縦向き、明るい表示と暗い表示）です。

## 開発手順

必要なもの: Node.js、pnpm、Xcode（iOS シミュレータを含む）。

```sh
pnpm install
```

検証は次の 4 つで、すべて成功が前提です。

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm exec expo-doctor
```

検証のうち `expo-doctor` を除く 3 つは、Pull Request と `main` への取り込みのたびに GitHub Actions でも自動で流れます。

テストは Node 上で動きます。データ層のテストは Node 組み込みの `node:sqlite` を使うため、端末やシミュレータは要りません。

主な操作は、`e2e/run.sh` がシミュレータの画面で自動で確かめます。使い方は [e2e/README.md](e2e/README.md) にあります。

シミュレータでの起動は、手元でネイティブビルドを作って行います。シェルに UTF-8 の言語設定がないと CocoaPods が失敗するため、`LANG=en_US.UTF-8` を付けます。

```sh
LANG=en_US.UTF-8 pnpm exec expo run:ios --configuration Release
```

`ios/` は `expo prebuild` が生成する成果物です。コミットしません（`.expo/` も同様です）。

アプリに入る部品の著作権表示（「ライセンス」の画面）は、バンドルを作るたびに、導入済みの部品から集めます。`ios/Podfile.lock` を読むので、`expo prebuild` のあとでなければバンドルを作れません。「著作権表示の文が、…にもありません」と出てビルドが止まったら、足した部品が文を同梱していないので、`scripts/licenses.js` に沿って文の在りかを足します。

コードの書き方（セミコロンあり、シングルクォート）は `pnpm lint` が確かめます。色・余白・文字の規則は `src/theme/` に集め、画面に直書きしません。

## リリース

`scripts/release.sh` は、`origin/main` の先頭をビルドして TestFlight へ送り、App Store Connect の処理が終わってから GitHub のタグとリリースを付けます。

```sh
scripts/release.sh 0.2.0
```

- 版は `0.<minor>.<patch>` の形で、最新のタグより大きいものを指定します。ビルド番号は、App Store Connect にあるビルドの最大の番号 + 1 になります。版の正は GitHub のタグ、ビルド番号の正は App Store Connect で、`app.json` と `package.json` には書きません。
- `jq` と、リポジトリに書き込めるアカウントでログインした `gh` が要ります。環境変数は、App Store Connect の API キーの `ASC_KEY_ID`・`ASC_ISSUER_ID`・`ASC_KEY_PATH`（キーのファイルの絶対パス）と、Apple のチーム ID の `EXPO_APPLE_TEAM_ID` です。
- 失敗するとそこで止まり、途中のファイルとログの場所を出します。リリースが付くまでは、同じ版でやり直せます。ログには API キーの ID が入るため、公開の場所に貼りません。

## 公開用の素材

- アイコン（1024×1024、透過なし、sRGB）は、明るい表示の `assets/icon.png`、暗い表示の `assets/icon-dark.png`、色合いを合わせた表示の `assets/icon-tinted.png` です。スプラッシュ（1024×1024、地は透過）は、明るい表示の `assets/splash.png` と暗い表示の `assets/splash-dark.png` で、背景色は `app.json` で `src/theme/tokens.ts` の背景色に合わせています。リンクの画像 `site/og.png`（1200×630）は、文字の右に、明るい表示のアイコンと同じ絵を置いています。
- どれも同じ形で、元の絵は `assets/icon.svg` です。1024 の正方形の真ん中に、半径 `318`・太さ `52.4` の円の線を、真上から時計回りに 300 度、丸い端で描き（左 60 度から真上までの 60 度は切れ目で、両端の丸の中心はちょうど真上と左 60 度に置く）、その中心に高さ `307`・幅 `184` のしずくを置きます。色は次のとおりです。スプラッシュは、円としずくを同じ 1 色で描きます。

  | 画像 | 地 | 円としずく |
  | --- | --- | --- |
  | アイコン（明るい表示） | `#94501F` | `#FFF8F0` |
  | アイコン（暗い表示） | `#15100C` | `#FFF8F0` |
  | アイコン（色合いを合わせた表示） | `#000000` | 円 `#B8B8B8`、しずく `#FFFFFF` |
  | スプラッシュ（明るい表示） | 透過 | `#94501F` |
  | スプラッシュ（暗い表示） | 透過 | `#D9A577` |

- プライバシーポリシー（`site/privacy/`）とサポート（`site/index.html`）は静的な HTML です。レシピの公開ページ（`site/r/`）は、リンクの「#」のあとを端末の中で読んで表示する静的なページで、応答のヘッダーは `site/_headers` で付けます。`wrangler.jsonc` の設定で、Cloudflare Workers が `site/` の配信と、味わいの受け渡し口と、ログインと同期の受け口（`worker/`）を受け持ちます。Durable Objects（SQLite）と Rate Limiting を使います。Workers の Free プランで使います。Durable Object のクラスを足す・消すデプロイ（`wrangler.jsonc` の `migrations`）をまたいで `wrangler rollback` では戻せないので、戻すときは、クラスと `migrations` を残したまま直した版をデプロイします。公開は `pnpm dlx wrangler deploy` です（初回は Cloudflare へのログインが要ります）。公開先は `https://brewia.catenaria.dev/` です。配信済みのアプリと渡し終えた招待のために、`https://brewia.yjn279.workers.dev/` でも同じものが動き続けます。プライバシーポリシーはアプリの動作（記録は端末内に保存し、ログインした人の記録だけをサーバーにも置き、写真は端末の中だけで読み取って残さず、招待を使ったときだけ、招待された人が書いた内容を受け渡す）に合わせて書いており、動作を変えたら一緒に直します。
- サーバーの失敗は、Cloudflare の画面の Workers & Pages で Brewia を開き、Observability の Logs で見ます。`kind`（`exception`・`failure`・`limit`）と `route` で絞れます。記録は 7 日で消えます。Free プランの上限（1 日に、Workers と Durable Objects へのリクエストがそれぞれ 100,000 回、書き込みが 100,000 行。0:00 UTC に戻ります）を超えると、ログインと同期が失敗します。近づいていないかは、Metrics の数で確かめます。
- Google のログインには、Google Cloud で作った iOS 用のクライアント ID が要ります。公開してよい値で、`app.json` の `expo.extra.googleClientId` に書きます。
- Apple のログインには、Apple Developer で、Brewia の App ID の「Sign in with Apple」を有効にし、その秘密鍵を作ることが要ります。鍵のファイル（`.p8`）の中身と、鍵の番号（Key ID）を、Worker の秘密として入れます。リポジトリには書きません。入れるとすぐに公開中の Worker に反映され、デプロイし直しても残ります。

  ```sh
  pnpm dlx wrangler secret put APPLE_PRIVATE_KEY < <鍵のファイル>.p8
  pnpm dlx wrangler secret put APPLE_KEY_ID
  ```

- App Store の掲載文は `store.config.json`（EAS Metadata）です。`eas metadata:lint` で検証し、`eas metadata:push` で反映します。どちらも、`eas.json` の提出設定が読む App Store Connect の API キーの環境変数 `ASC_KEY_PATH`（キーのファイルの場所）・`ASC_KEY_ID`・`ASC_ISSUER_ID` が要ります。`eas.json` の `ascAppId` は、App Store Connect に登録したアプリの ID です。スクリーンショットは `store/apple/screenshot/ja/` に画面サイズごと（`APP_IPHONE_67` は 1320×2868、`APP_IPHONE_61` は 1206×2622）に 5〜10 枚ずつ置き、`store.config.json` の `screenshots` に登録しています。
