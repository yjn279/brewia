#!/bin/bash
# いまの作業ツリーのアプリをシミュレータに入れ、主な操作のテストを流す。使い方は e2e/README.md にある。
set -euo pipefail
export LANG=en_US.UTF-8 CI=1

fail() {
  echo "$1" >&2
  exit 1
}

simulator=${E2E_SIMULATOR:-Brewia iPhone 17}
[[ $simulator == 'Brewia iPhone '* ]] || fail "シミュレータの名前は「Brewia iPhone 」で始めてください: $simulator"

# ビルドとシミュレータは、すべての実行で同じものを使うので、別の実行が終わるまで待つ。
cache=$HOME/Library/Caches/brewia-e2e
mkdir -p "$cache"
[[ -n ${E2E_LOCKED:-} ]] || E2E_LOCKED=1 exec lockf -k "$cache/lock" "$0" "$@"

cd "$(dirname "$0")/.."
results=$cache/results
rm -rf "$results"
mkdir -p "$results/shots"

# 名前を渡したときは、そのテストだけを流す。
tests=e2e/BrewiaUITests/BrewiaUITests.swift
only=()
if (($#)); then
  for name in "$@"; do
    grep -qF "func $name()" "$tests" || fail "テスト $name はありません。"
    only+=("-only-testing:BrewiaUITests/BrewiaUITests/$name")
  done
  total=$(printf '%s\n' "$@" | sort -u | wc -l)
else
  total=$(grep -cE '^    func test[A-Za-z0-9_]*\(\)' "$tests")
fi

# 名前には ( ) も入るので、正規表現にせず、行の頭の文字列として比べる。すぐ後ろが 36 字の ID の行だけを取る。
udid=$(xcrun simctl list devices available | awk -v name="$simulator" '{ sub(/^ +/, ""); split(substr($0, length(name) + 3), id, ")") } index($0, name " (") == 1 && length(id[1]) == 36 { print id[1] }' | head -1)
if [[ -z $udid ]]; then
  echo "シミュレータ「${simulator}」を作ります。"
  udid=$(xcrun simctl create "$simulator" "${simulator#Brewia }")
  # キーボードをなぞって打つ方法の案内は、キーボードに重なるので、見たことにしておく。
  xcrun simctl bootstatus "$udid" -b > /dev/null
  xcrun simctl spawn "$udid" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
  xcrun simctl shutdown "$udid"
fi

# アプリの中身になるファイル（コミットしていない変更を含む）の写しと、その内容のハッシュ。ビルドの設定を持つこのファイルも含める。
cp "$(git rev-parse --git-path index)" "$cache/index"
tree=$(
  export GIT_INDEX_FILE=$cache/index
  git add -A && git rm -rq --cached --ignore-unmatch -- e2e docs '*.md' ':!e2e/run.sh' && git write-tree
)

if [[ $(cat "$cache/built" 2> /dev/null) != "$tree" ]]; then
  echo "アプリをビルドします。ログ: $cache/build.log"
  rm -f "$cache/built"
  mkdir -p "$cache/src"
  find "$cache/src" -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} +
  git archive "$tree" | tar -x -C "$cache/src"
  # 公開中のサーバーと Google に触れないよう、テストの中の代わりのサーバー（FakeServer.swift）へつなぐ。
  printf '%s\n' 'EXPO_PUBLIC_SITE_URL=http://localhost:18787/' 'EXPO_PUBLIC_GOOGLE_LOGIN_URL=http://localhost:18787/google' > "$cache/src/.env"
  # iPhone の鍵の保管場所は、署名のないアプリには使えないので、手元だけで通る署名（-）を付ける。
  (
    cd "$cache/src" &&
      pnpm install --frozen-lockfile &&
      pnpm exec expo prebuild --platform ios --clean &&
      xcodebuild build -workspace ios/Brewia.xcworkspace -scheme Brewia -configuration Release \
        -destination "id=$udid" -derivedDataPath "$cache/DerivedData" ONLY_ACTIVE_ARCH=YES CODE_SIGN_IDENTITY=-
  ) > "$cache/build.log" 2>&1 || fail "ビルドに失敗しました。ログ: $cache/build.log"
  echo "$tree" > "$cache/built"
  echo "ビルドしました（${SECONDS} 秒）。"
fi

# xcodebuild は project の中に控えを書くので、写しで流す。中身が変わったファイルだけを今の時刻で写し、テストのビルドに変更を気づかせる。
rsync -rc --delete e2e/ "$cache/e2e/"

xcrun simctl bootstatus "$udid" -b > /dev/null
xcrun simctl ui "$udid" content_size "${E2E_TEXT_SIZE:-large}"
xcrun simctl install "$udid" "$cache/DerivedData/Build/Products/Release-iphonesimulator/Brewia.app"
# 前の実行で入れたテストの本体が残っていると、テストを書き換えたあとの 1 回目に、書き換える前のものが動く。
xcrun simctl uninstall "$udid" com.yjn279.brewia.uitests.xctrunner
data=$(xcrun simctl get_app_container "$udid" com.yjn279.brewia data)

# 写真から読み取るテストが選ぶ写真を、シミュレータの写真に入れる。入れ直すと増えるので、同じ写真を入れてあれば飛ばす。
# 「書類」フォルダの中のファイルを渡すと、macOS の許可を待って止まるので、写しを渡す。それでも返ってこなければ 60 秒で切る。
photos=$(cat e2e/photos/*.jpg | shasum)
if [[ $(cat "$cache/photos-$udid" 2> /dev/null) != "$photos" ]]; then
  perl -e 'alarm 60; exec @ARGV' xcrun simctl addmedia "$udid" "$cache"/e2e/photos/*.jpg ||
    fail "シミュレータに見本の写真を入れられません。xcrun simctl shutdown '${simulator}' で止めてから流し直してください。"
  echo "$photos" > "$cache/photos-$udid"
fi

SECONDS=0
rm -f "$cache"/DerivedData-e2e/Build/Products/*.xctestrun
xcodebuild build-for-testing -project "$cache/e2e/BrewiaUITests.xcodeproj" -scheme BrewiaUITests -destination "id=$udid" \
  -derivedDataPath "$cache/DerivedData-e2e" > "$results/test.log" 2>&1 || fail "テストのビルドに失敗しました。ログ: $results/test.log"
xctestrun=$(echo "$cache"/DerivedData-e2e/Build/Products/*.xctestrun)

echo "テストを流します。途中のログ: $results/test.log"
status=0
TEST_RUNNER_APP_DATA=$data TEST_RUNNER_SHOTS=$results/shots \
  xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$udid" \
  -resultBundlePath "$results/result.xcresult" -parallel-testing-enabled NO \
  -test-timeouts-enabled YES -default-test-execution-time-allowance 1200 ${only[@]+"${only[@]}"} >> "$results/test.log" 2>&1 || status=1

sed -nE "s/^Test Case '-\[.* (test.*)\]' passed \((.*) seconds\)\.$/通過 \1（\2 秒）/p; s/^Test Case '-\[.* (test.*)\]' failed \((.*) seconds\)\.$/失敗 \1（\2 秒）/p" \
  "$results/test.log" | sort -k2 | tee "$results/summary.txt"
count=$(wc -l < "$results/summary.txt")
echo "テストの時間: ${SECONDS} 秒"
echo "画像: $results/shots"
echo "ログ: $results/test.log"
if ((count != total)); then
  echo "流すテストは $((total)) 件ですが、結果があるのは $((count)) 件です。" >&2
  status=1
fi
if [[ $status != 0 ]]; then
  grep -F 'error: ' "$results/test.log" | cut -c 1-300 | head -20 >&2 || true
  fail "通っていないテストがあります。"
fi
echo "すべて通りました。"
