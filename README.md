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

## リリース手順

この手順は、まだ実行して確かめていません。実際に通した後に、コマンドを含めて確定させます。

方針は、本番ビルドを手元の Xcode で作り、App Store Connect の API キーで署名と送信を行うことです。EAS のクラウドビルドは回数に上限があるため使いません。

1. `expo prebuild` で `ios/` を生成する。
2. `xcodebuild archive` でアーカイブを作る。
3. `xcodebuild -exportArchive` で配布用の ipa を書き出す。署名と App Store Connect への送信には API キーを使う。

必要なもの:

- Apple Developer Program のチーム
- App Store Connect の API キー（Key ID、Issuer ID、秘密鍵 `.p8`。`.p8` はコミットしない）
- App Store Connect に登録したアプリ（bundle ID `com.yjn279.brewia`）
