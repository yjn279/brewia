# Brewia

Brewia は、コーヒーの抽出を計り、味わいを 1 タップで記録し、次の一杯の条件を提案する iOS アプリです。データは端末内の SQLite に保存し、アカウントや通信は使いません。

- 画面、データ構造、提案の考え方は [docs/app.md](docs/app.md) にあります。
- 技術は Expo（React Native、TypeScript）と Expo Router、`expo-sqlite` です。対象は iPhone（縦向き、明るい表示と暗い表示）です。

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

テストは Node 上で動きます。データ層のテストは Node 組み込みの `node:sqlite` を使うため、端末やシミュレータは要りません。

シミュレータでの起動は、手元でネイティブビルドを作って行います。シェルに UTF-8 の言語設定がないと CocoaPods が失敗するため、`LANG=en_US.UTF-8` を付けます。

```sh
LANG=en_US.UTF-8 pnpm exec expo run:ios --configuration Release
```

`ios/` は `expo prebuild` が生成する成果物です。コミットしません（`.expo/` も同様です）。

コードの書き方（セミコロンあり、シングルクォート）は `pnpm lint` が確かめます。色・余白・文字の規則は `src/theme/` に集め、画面に直書きしません。

## 公開用の素材

- アイコン `assets/icon.png`（1024×1024、透過なし、sRGB）とスプラッシュ `assets/splash.png`（明るい表示）・`assets/splash-dark.png`（暗い表示）は、タイマーを表す円弧と、しずくを 1 つにまとめた図形です。アイコンは銅色の地に白、スプラッシュは透過の地に銅色（暗い表示では明るい銅色）で描いています。スプラッシュの背景色は `app.json` で `src/theme/tokens.ts` の背景色に合わせています。
- プライバシーポリシー（`site/privacy/`）とサポート（`site/index.html`）は静的な HTML で、`wrangler.jsonc` の設定で Cloudflare Workers が `site/` を配信します。公開は `pnpm dlx wrangler deploy` です（初回は Cloudflare へのログインが要ります）。公開先は `https://brewia.yjn279.workers.dev/` です。アプリの動作（端末内だけに保存、通信なし）に合わせて書いており、動作を変えたら一緒に直します。
- App Store の掲載文は `store.config.json`（EAS Metadata）です。`eas metadata:lint` で検証し、`eas metadata:push` で反映します。どちらも、`eas.json` の提出設定が読む App Store Connect の API キーの環境変数 `ASC_KEY_PATH`（キーのファイルの場所）・`ASC_KEY_ID`・`ASC_ISSUER_ID` が要ります。`eas.json` の `ascAppId` は、App Store Connect にアプリを登録したあとで、そのアプリの ID を数字で書きます。スクリーンショットは `store/apple/screenshot/ja/` に画面サイズごと（`APP_IPHONE_67` は 1320×2868、`APP_IPHONE_61` は 1206×2622）に 5 枚ずつ置き、`store.config.json` の `screenshots` に登録しています。
