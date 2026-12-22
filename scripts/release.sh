#!/bin/bash
# origin/main の先頭を TestFlight へ送り、GitHub のタグとリリースを付ける。
# 使い方と必要な環境変数は README.md の「リリース」にある。
set -euo pipefail
export LANG=en_US.UTF-8
cd "$(dirname "$0")/.."

fail() {
  echo "$1" >&2
  exit 1
}

version=${1:-}
[[ $version =~ ^0(\.(0|[1-9][0-9]*)){2}$ ]] || fail '使い方: scripts/release.sh 0.<minor>.<patch>'
: "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}" "${ASC_KEY_PATH:?}" "${EXPO_APPLE_TEAM_ID:?}"

latest=$(git ls-remote --refs --tags --sort=-v:refname origin 'refs/tags/v*' | sed -n '1s#.*/v##p')
[[ $version != "$latest" && $(printf '%s\n' "$latest" "$version" | sort -V | tail -1) == "$version" ]] ||
  fail "最新のタグ v${latest} より大きい版を指定してください"
[[ $(gh api 'repos/{owner}/{repo}' --jq .permissions.push) == true ]] || fail 'gh に、このリポジトリへ書き込む権限がありません'

git fetch --quiet origin main
sha=$(git rev-parse origin/main)
build=$(node scripts/asc.mjs next-build)

work=$(realpath "$(mktemp -d)")
trap '(($? == 0)) || echo "失敗しました。途中のファイルとログ: $work" >&2' EXIT
echo "v${version}（ビルド ${build}、${sha}）をビルドして送ります。ログ: $work/build.log"

git archive "$sha" | tar -x -C "$work"
git show "$sha:app.json" |
  jq --arg version "$version" --arg build "$build" '.expo.version = $version | .expo.ios.buildNumber = $build' > "$work/app.json"

# xcodebuild は鍵の ID を出力に含めるため、出力は画面に出さずファイルに残す。
(
  cd "$work"
  pnpm install --frozen-lockfile
  pnpm exec expo prebuild --platform ios --clean

  cat > ExportOptions.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>upload</string>
<key>signingStyle</key><string>automatic</string>
<key>teamID</key><string>${EXPO_APPLE_TEAM_ID}</string>
<key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
  auth=(-allowProvisioningUpdates -authenticationKeyPath "$ASC_KEY_PATH"
    -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
  xcodebuild archive -workspace ios/Brewia.xcworkspace -scheme Brewia -configuration Release \
    -destination generic/platform=iOS -archivePath Brewia.xcarchive "${auth[@]}" \
    DEVELOPMENT_TEAM="$EXPO_APPLE_TEAM_ID"
  xcodebuild -exportArchive -archivePath Brewia.xcarchive -exportPath export \
    -exportOptionsPlist ExportOptions.plist "${auth[@]}"
) > "$work/build.log" 2>&1

echo "ビルド ${build} を送りました。App Store Connect の処理を待ちます。"
node scripts/asc.mjs wait "$version" "$build"
url=$(gh release create "v$version" --target "$sha" --title "v$version" --generate-notes)

rm -rf "$work"
echo "版: $version"
echo "ビルド番号: $build"
echo "SHA: $sha"
echo "リリース: $url"
