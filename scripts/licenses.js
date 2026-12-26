// アプリに入る部品の著作権表示を、導入済みの部品から集める。metro.config.js が、バンドルを作るたびに呼ぶ。
const { existsSync, readdirSync, readFileSync } = require('node:fs');
const { basename, dirname, join } = require('node:path');

const root = dirname(require.resolve('../package.json'));

// 文を同梱していない部品のうち、大きなリポジトリから分けて配られているもの。文は、そのリポジトリの本体の部品が持っている。
const MAIN_PACKAGES = {
  '@react-native/asset-utils': 'react-native',
  '@react-native/js-polyfills': 'react-native',
  '@react-native/normalize-colors': 'react-native',
  '@react-native/virtualized-lists': 'react-native',
  'expo-router': 'expo',
};
// ほかの部品の中に写して組み込まれていて、部品の一覧に現れないもの。バンドルに入ったファイルの先頭に、元の著作権者の名前がある。
// SQLite（expo-sqlite の中）は、著作権が放棄されていて表示が要らないので、載せない。
const CONTAINED = {
  '@expo/metro-runtime': ['Deno'],
  '@react-native/js-polyfills': ['Node.js'],
  expo: ['web-streams-polyfill'],
  'expo-router': ['React Navigation'],
  'react-native': ['abort-controller', 'bezier-easing'],
};
// Hermes のソースの external/ に写されて、iOS の hermesvm.framework に組み込まれる部品（facebook/hermes の同じ版の CMakeLists.txt が hermesvm_a に束ねるもの）。名前は hermes-engine と同じく、npm の部品ではないものとして載せる。
// 載せないもの。boost（hoost に改名した Boost.Context）と fast_float は、React Native の同名の部品として載っている。dragonbox は Boost Software License で使えて、バイナリの配布に表示が要らない。
// zip（miniz を含む）は、著作権が放棄されている。asmjit は JIT を切った既定のビルドに入らない。MD5 と SHA1 は、著作権が放棄されている。
const HERMES_PARTS = ['LLVH', 'dtoa'];
// どこにも文が入っていない部品の文は、その部品の版の配布元から写して、licenses/<名前>.txt に置く。

// 部品の場所と licenses/ の順に文を探す。どちらにもなければ失敗させる。
function textOf(name, directory) {
  const files = existsSync(directory) ? readdirSync(directory).filter((file) => /^(licen[cs]e|copying|notice)/i.test(file)).map((file) => join(directory, file)) : [];
  if (files.length === 0) files.push(join(root, 'licenses', `${name}.txt`));
  if (!existsSync(files[0])) throw new Error(`「${name}」の著作権表示の文が、${directory} にも licenses/ にもありません。scripts/licenses.js の決まりに沿って足してください。`);
  return files.map((file) => readFileSync(file, 'utf8')).join('\n\n');
}

// 文を段落に分ける。段落の中の、紙の幅に合わせた改行は空白に替え、画面の幅で折り返すようにする。見出しなどの短い行と、箇条書きの行は分けたままにする。
const paragraphsOf = (text) => text.split(/\n\s*\n/).map((block) => block.split('\n').map((line) => line.trim()).filter(Boolean).join('\n')
  .replace(/(.{40,})\n(?![*•-]|\d+\.|\(\w\)|Copyright)/g, '$1 ')).filter(Boolean);

// iOS のアプリに組み込まれる部品。CocoaPods が書く ios/Podfile.lock の中身から求める。
// paths は取り込み元の場所。libraries は npm の部品ではないもので、React Native に組み込み済みの部品と、公開の一覧（SPEC REPOS）から取った部品。
function nativeParts(lock) {
  const section = (title) => lock.split('\n\n').find((part) => part.startsWith(`${title}:`)) ?? '';
  const paths = [...section('EXTERNAL SOURCES').matchAll(/:(?:path|podspec): "?([^"\n]+)/g)].map(([, path]) => join(root, 'ios', path));
  const published = [...section('SPEC REPOS').matchAll(/^ {4}- "?([^"\n]+)/gm)].map(([, name]) => name);
  return { paths, libraries: ['hermes-engine', ...HERMES_PARTS, ...paths.filter((path) => path.includes('/rndeps-facades/')).map((path) => basename(path)), ...published] };
}

// paths のファイルを持つ npm の部品と、libraries の部品の著作権表示を、名前の順に並べる。同じ文の部品は 1 つにまとめる。
function collect(paths, libraries) {
  const groups = new Map();
  const add = (name, directory) => {
    const data = paragraphsOf(textOf(name, directory));
    const key = data.join('\n');
    if (!groups.has(key)) groups.set(key, { names: new Set(), data });
    groups.get(key).names.add(name);
  };
  const packages = new Map(paths.map((path) => path.match(/^.*\/node_modules\/((?:@[^/]+\/)?[^/]+)/)).filter(Boolean));
  for (const [directory, name] of packages) {
    add(name, MAIN_PACKAGES[name] ? dirname(require.resolve(`${MAIN_PACKAGES[name]}/package.json`)) : directory);
    for (const contained of CONTAINED[name] ?? []) add(contained, join(directory, contained));
  }
  for (const name of libraries) add(name, join(root, 'ios/Pods', name));
  const order = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
  return [...groups.values()].map(({ names, data }) => ({ names: [...names].sort(order), data })).sort((a, b) => order(a.names[0], b.names[0]));
}

// バンドルに入ったファイル（bundled）の部品と、iOS のアプリに組み込まれる部品の著作権表示。
function licensesOf(bundled) {
  const { paths, libraries } = nativeParts(readFileSync(join(root, 'ios/Podfile.lock'), 'utf8'));
  return collect([...bundled, ...paths], libraries);
}

module.exports = { collect, licensesOf, nativeParts };
