# Brewia

Brewia は、コーヒーの抽出を投目ごとに計り、味わいを図の上で選ぶと、次の一杯の淹れ方を提案する iPhone アプリです。データは端末内に保存し、アカウントなしで使えます。Apple か Google でログインすると、記録の写しをサーバーに置き、ほかの iPhone でも同じ記録が出ます。

- アプリとサーバーの仕様は [docs/app.md](docs/app.md) にあります。
- 提案の数理モデルは [docs/suggest.md](docs/suggest.md) にあります。
- Expo（React Native、TypeScript）で作り、サーバーは Cloudflare Workers です。

## 開発手順

必要なもの: Node.js、pnpm、Xcode（iOS シミュレータを含む）。

```sh
pnpm install
```

検証は次の 4 つで、すべて成功が前提です。`expo-doctor` を除く 3 つは、Pull Request と `main` への取り込みのたびに GitHub Actions でも流れます。テストは Node 上で動き、シミュレータは要りません。

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm exec expo-doctor
```

主な操作の流れ（約 20 件）は、`e2e/run.sh` がシミュレータ 1 台で全部を流して確かめます。使い方は [e2e/README.md](e2e/README.md) にあります。

シミュレータでの起動は、手元でネイティブビルドを作って行います。シェルに UTF-8 の言語設定がないと CocoaPods が失敗するため、`LANG=en_US.UTF-8` を付けます。

```sh
LANG=en_US.UTF-8 pnpm exec expo run:ios --configuration Release
```

`ios/` と `.expo/` は生成されるもので、コミットしません。

アプリに入る部品の著作権表示は、`ios/Podfile.lock` を読んでバンドルのたびに集めるので、`expo prebuild` のあとでなければバンドルを作れません。「著作権表示の文が、…にもありません」でビルドが止まったら、`scripts/licenses.js` に沿って文の在りかを足します。

色、余白、文字の規則は `src/theme/` に集め、画面に直書きしません。

## リリース

`scripts/release.sh` は、`origin/main` の先頭をビルドして TestFlight へ送り、App Store Connect の処理が終わってから GitHub のタグとリリースを付けます。

```sh
scripts/release.sh 0.2.0
```

- 版は `0.<minor>.<patch>` の形で、最新のタグより大きいものを指定します。版の正は GitHub のタグ、ビルド番号の正は App Store Connect で、`app.json` と `package.json` には書きません。
- `jq` と、リポジトリに書き込めるアカウントでログインした `gh` が要ります。環境変数は、App Store Connect の API キーの `ASC_KEY_ID`・`ASC_ISSUER_ID`・`ASC_KEY_PATH`（キーのファイルの絶対パス）と、Apple のチーム ID の `EXPO_APPLE_TEAM_ID` です。
- 失敗すると止まり、途中のファイルとログの場所を出します。リリースが付くまでは、同じ版でやり直せます。ログには API キーの ID が入るため、公開の場所に貼りません。

## 公開と外のサービス

- アイコンの元の絵は `assets/icon.svg` です。
- 公開ページ（`site/`）と Worker（`worker/`）は `pnpm dlx wrangler deploy` で `https://brewia.catenaria.dev/` に公開します。Cloudflare の Free プランを使います。
- Durable Object のクラスを足す・消すデプロイをまたいで `wrangler rollback` では戻せません。クラスと `migrations` を残したまま、直した版をデプロイします。
- プライバシーポリシー（`site/privacy/`）はアプリの動作に合わせて書いています。データの扱いを変えたら一緒に直します。
- サーバーの失敗は、Cloudflare の Workers & Pages の Observability の Logs で見ます。Free プランの 1 日の上限を超えるとログインと同期が失敗するので、Metrics の数も確かめます。
- Google のログインのクライアント ID は、公開してよい値で、`app.json` の `expo.extra.googleClientId` に書きます。
- Apple のログインは、App ID の「Sign in with Apple」を有効にして秘密鍵を作り、鍵のファイル（`.p8`）の中身と Key ID を Worker の秘密として入れます。リポジトリには書きません。入れるとすぐに反映されます。

  ```sh
  pnpm dlx wrangler secret put APPLE_PRIVATE_KEY < <鍵のファイル>.p8
  pnpm dlx wrangler secret put APPLE_KEY_ID
  ```

- App Store の掲載文は `store.config.json` で、`eas metadata:lint` で検証し、`eas metadata:push` で反映します。環境変数 `ASC_KEY_PATH`・`ASC_KEY_ID`・`ASC_ISSUER_ID` が要ります。スクリーンショットは `store/apple/screenshot/ja/` に置きます。
