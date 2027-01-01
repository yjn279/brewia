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
# テストごとにかかった秒数の控え。前の実行で通ったテストの分を書き足してから、結果を消す。
touch "$cache/times"
if [[ -f $results/summary.txt ]]; then
  sed -nE 's/^通過 (test[A-Za-z0-9_]*)（([0-9.]+) 秒）$/\1 \2/p' "$results/summary.txt" |
    awk '{ seconds[$1] = $2 } END { for (name in seconds) print name, seconds[name] }' "$cache/times" - > "$cache/times.new"
  mv "$cache/times.new" "$cache/times"
fi
rm -rf "$results"
mkdir -p "$results/shots"

# 名前を渡したときは 1 台で流す。すべてを流すときは 2 台に分け、1 台目には only-testing で、2 台目には残り全部を skip-testing で指定する。
first=()
second=()
names=("$simulator")
if (($#)); then
  for name in "$@"; do
    grep -qF "func $name()" e2e/BrewiaUITests/BrewiaUITests.swift || fail "テスト $name はありません。"
    first+=("-only-testing:BrewiaUITests/BrewiaUITests/$name")
  done
  total=$(printf '%s\n' "$@" | sort -u | wc -l)
else
  names+=("$simulator 2")
  # テストの名前と、サーバーの代わりを使うか（使えば 1）。
  tests=$(awk '
    /^    func test[A-Za-z0-9_]*\(\)/ { name = substr($2, 1, index($2, "(") - 1); order[++count] = name }
    /^        try startServer\(\)$/ { uses[name] = 1 }
    END { for (i = 1; i <= count; i++) print order[i], uses[order[i]] + 0 }
  ' e2e/BrewiaUITests/BrewiaUITests.swift)
  total=$(wc -l <<< "$tests")
  [[ $(grep -c 'startServer()' e2e/BrewiaUITests/BrewiaUITests.swift) == $(grep -c ' 1$' <<< "$tests") ]] ||
    fail "startServer() は、テストの本文の中に 1 行で 1 回だけ書いてください。"
  # サーバーの代わりを使うテストを 1 台目に置き、残りを長いものから、合計の短いほうへ足す。控えにないテストは、控えの平均の長さとみなす。
  plan=$(awk '
    FILENAME == ARGV[1] { seconds[$1] = $2; sum += $2; known++; next }
    { print $2, ($1 in seconds ? seconds[$1] : known ? sum / known : 1), $1 }
  ' "$cache/times" - <<< "$tests" | sort -k1,1nr -k2,2nr -k3 |
    awk '{ group = $1 || load[1] <= load[2] ? 1 : 2; load[group] += $2; print group, $3 }')
  while read -r group name; do
    [[ $group == 1 ]] || continue
    first+=("-only-testing:BrewiaUITests/BrewiaUITests/$name")
    second+=("-skip-testing:BrewiaUITests/BrewiaUITests/$name")
  done <<< "$plan"
  echo "2 台に分けて流します（$(grep -c '^1 ' <<< "$plan") 件と $(grep -c '^2 ' <<< "$plan") 件）。"
fi

udids=()
runtime=
for name in "${names[@]}"; do
  udid=$(xcrun simctl list devices available | sed -nE "s/^ *$name \(([0-9A-F-]{36})\) .*/\1/p" | head -1)
  if [[ -z $udid ]]; then
    echo "シミュレータ「${name}」を作ります。"
    udid=$(xcrun simctl create "$name" "${simulator#Brewia }" ${runtime:+"$runtime"})
    # 作ったばかりのシミュレータは、暗い表示を一度設定して起動し直すまで、画面の外観が切り替わらない。
    # キーボードをなぞって打つ方法の案内は、キーボードに重なるので、見たことにしておく。
    xcrun simctl bootstatus "$udid" -b > /dev/null
    xcrun simctl ui "$udid" appearance dark
    xcrun simctl spawn "$udid" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
    xcrun simctl shutdown "$udid"
  fi
  udids+=("$udid")
  # 2 台目は、1 台目と同じ版の iOS で作る。
  runtime=$(xcrun simctl list devices available | awk -v udid="($udid)" '
    $1 == "--" { version = $3 }
    index($0, udid) { gsub(/\./, "-", version); print "com.apple.CoreSimulator.SimRuntime.iOS-" version }')
done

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
        -destination "id=${udids[0]}" -derivedDataPath "$cache/DerivedData" ONLY_ACTIVE_ARCH=YES CODE_SIGN_IDENTITY=-
  ) > "$cache/build.log" 2>&1 || fail "ビルドに失敗しました。ログ: $cache/build.log"
  echo "$tree" > "$cache/built"
  echo "ビルドしました（${SECONDS} 秒）。"
fi

# xcodebuild は project の中に控えを書くので、写しで流す。中身が変わったファイルだけを今の時刻で写し、テストのビルドに変更を気づかせる。
rsync -rc --delete e2e/ "$cache/e2e/"

photos=$(cat e2e/photos/*.jpg | shasum)
data=()
for i in "${!udids[@]}"; do
  udid=${udids[i]}
  xcrun simctl bootstatus "$udid" -b > /dev/null
  xcrun simctl ui "$udid" content_size "${E2E_TEXT_SIZE:-large}"
  xcrun simctl install "$udid" "$cache/DerivedData/Build/Products/Release-iphonesimulator/Brewia.app"
  # 前の実行で入れたテストの本体が残っていると、テストを書き換えたあとの 1 回目に、書き換える前のものが動く。
  xcrun simctl uninstall "$udid" com.yjn279.brewia.uitests.xctrunner
  container=$(xcrun simctl get_app_container "$udid" com.yjn279.brewia data)
  data+=("$container")

  # 写真から読み取るテストが選ぶ写真を、シミュレータの写真に入れる。入れ直すと増えるので、同じ写真を入れてあれば飛ばす。
  # 「書類」フォルダの中のファイルを渡すと、macOS の許可を待って止まるので、写しを渡す。それでも返ってこなければ 60 秒で切る。
  if [[ $(cat "$cache/photos-$udid" 2> /dev/null) != "$photos" ]]; then
    perl -e 'alarm 60; exec @ARGV' xcrun simctl addmedia "$udid" "$cache"/e2e/photos/*.jpg ||
      fail "シミュレータに見本の写真を入れられません。xcrun simctl shutdown '${names[i]}' で止めてから流し直してください。"
    echo "$photos" > "$cache/photos-$udid"
  fi
done

# テストは 1 回だけビルドして、同じものを各シミュレータで流す。
SECONDS=0
rm -f "$cache"/DerivedData-e2e/Build/Products/*.xctestrun
xcodebuild build-for-testing -project "$cache/e2e/BrewiaUITests.xcodeproj" -scheme BrewiaUITests -destination "id=${udids[0]}" \
  -derivedDataPath "$cache/DerivedData-e2e" > "$results/test.log" 2>&1 || fail "テストのビルドに失敗しました。ログ: $results/test.log"
xctestrun=$(echo "$cache"/DerivedData-e2e/Build/Products/*.xctestrun)

# run_group <何台目か（0 から）> <流すテストを選ぶ引数>...
run_group() {
  local i=$1
  shift
  TEST_RUNNER_APP_DATA=${data[i]} TEST_RUNNER_SHOTS=$results/shots \
    exec xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=${udids[i]}" \
    -resultBundlePath "$results/result-$((i + 1)).xcresult" -parallel-testing-enabled NO \
    -test-timeouts-enabled YES -default-test-execution-time-allowance 1200 "$@" > "$results/test-$((i + 1)).log" 2>&1
}

echo "テストを流します。途中のログ: $results/test-*.log"
pids=()
# 裏で動かしたものには Ctrl-C が届かないので、止めるときはここで止める。
trap 'kill "${pids[@]}" 2> /dev/null; exit 130' INT TERM
run_group 0 ${first[@]+"${first[@]}"} &
pids+=($!)
if ((${#udids[@]} == 2)); then
  run_group 1 "${second[@]}" &
  pids+=($!)
fi
# 片方が落ちても、もう片方は最後まで流す。
status=0
for pid in "${pids[@]}"; do
  wait "$pid" || status=1
done
cat "$results"/test-*.log >> "$results/test.log"
rm "$results"/test-*.log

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
