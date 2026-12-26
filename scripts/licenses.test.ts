import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect, nativeParts } from './licenses';

const directory = mkdtempSync(join(tmpdir(), 'licenses-'));
afterAll(() => rmSync(directory, { recursive: true }));

// 部品を置き、その中のファイルの場所を返す。text がなければ、文を同梱していない部品。
function install(name: string, text?: string) {
  const root = join(directory, 'node_modules', name);
  mkdirSync(root, { recursive: true });
  if (text !== undefined) writeFileSync(join(root, 'LICENSE'), text);
  return join(root, 'lib/index.js');
}

describe('著作権表示を集める', () => {
  it('文が同じ部品を 1 つにまとめ、名前の順に並べる。自分のコードは数えない', () => {
    const paths = [install('c', 'MIT\n\nCopyright C'), install('@b/b', 'MIT\n\nCopyright A'), install('a', 'MIT\n\nCopyright A\n'), join(directory, 'src/app.tsx')];
    expect(collect(paths, [])).toEqual([{ names: ['@b/b', 'a'], data: ['MIT', 'Copyright A'] }, { names: ['c'], data: ['MIT', 'Copyright C'] }]);
  });

  it('文のない部品があれば、その名前を伝えて失敗する', () => {
    expect(() => collect([install('nameless')], [])).toThrow('「nameless」の著作権表示の文が');
    expect(() => collect([], ['NewLibrary'])).toThrow('「NewLibrary」の著作権表示の文が');
  });

  it('文を同梱していない部品には、本体の部品か licenses/ の文を使い、中に組み込まれた部品も載せる', () => {
    const names = collect([install('expo-router'), install('@react-native/js-polyfills'), install('standard-navigation')], ['boost']).flatMap((group) => group.names);
    expect(names).toEqual(['@react-native/js-polyfills', 'boost', 'expo-router', 'Node.js', 'React Navigation', 'standard-navigation']);
  });

  it('紙の幅に合わせた改行だけを空白に替える', () => {
    const text = 'Copyright (c) 2016 A\nCopyright (c) 2017 B\n\nRedistribution and use in source and binary forms, with or without\nmodification, are permitted:\n\n'
      + '    * Redistributions of source code must retain the above copyright\n      notice.\n    * Redistributions in binary form must reproduce the above notice.\n';
    expect(collect([install('wrapped', text)], [])[0].data).toEqual([
      'Copyright (c) 2016 A\nCopyright (c) 2017 B',
      'Redistribution and use in source and binary forms, with or without modification, are permitted:',
      '* Redistributions of source code must retain the above copyright notice.\n* Redistributions in binary form must reproduce the above notice.',
    ]);
  });
});

it('Podfile.lock から、npm の部品の場所と、npm の部品ではない部品の名前を読む', () => {
  const lock = [
    'PODS:\n  - boost (1.84.0)\n  - ExpoImage (1.0.0):\n    - SDWebImage', 'SPEC REPOS:\n  trunk:\n    - SDWebImage',
    'EXTERNAL SOURCES:\n  boost:\n    :path: build/rndeps-facades/boost\n  ExpoImage:\n    :path: "../node_modules/expo-image/ios"', 'COCOAPODS: 1.17.0\n',
  ].join('\n\n');
  const { paths, libraries } = nativeParts(lock);
  expect(paths).toContain(join(__dirname, '../node_modules/expo-image/ios'));
  expect(libraries).toEqual(['hermes-engine', 'LLVH', 'dtoa', 'boost', 'SDWebImage']);
});
