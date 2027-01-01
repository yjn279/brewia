import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dialSpecs, type DialKind } from '@/logic/dial';
import { pourIssue } from '@/logic/pours';
import { SITE_URL } from '@/server';
import { themes } from '@/theme/tokens';
import { recipeUrl } from './recipe';
import { cleanName, LIMITS, nameKey, readRecipe, writeRecipe, type Recipe } from '../../../site/r/recipe';

const recipe: Recipe = { name: 'いつもの', beanWeight: 15, waterWeight: 250, grind: 18, waterTemp: 92.5, pours: [{ start: 0, end: 15, water: 60 }, { start: 45, end: null, water: null }] };
const data = { v: 1, name: 'いつもの', bean: 15, water: 250, grind: 18, temp: 92.5, pours: [[0, 15, 60], [45, null, null]] };
const encode = (bytes: string | number[]) => Buffer.from(bytes as string).toString('base64url');
const read = (changes: object) => readRecipe(encode(JSON.stringify({ ...data, ...changes })));
const opens = (changes: object) => typeof read(changes) === 'object';
const chars = (...codes: number[]) => codes.map((code) => String.fromCodePoint(code));

describe('リンクの中身を読む', () => {
  it('作って読むと、元に戻る', () => {
    expect(read({})).toEqual(recipe);
    expect(readRecipe(writeRecipe(recipe)!)).toEqual(recipe);
    const empty = { ...recipe, beanWeight: null, grind: null, waterTemp: null, pours: [] };
    expect(readRecipe(writeRecipe(empty)!)).toEqual(empty);
  });
  it('決めた 64 種の文字で 4096 文字まで読む', () => {
    const json = JSON.stringify(data);
    const padded = (length: number) => encode(json + ' '.repeat((length / 4) * 3 - Buffer.byteLength(json)));
    expect(padded(4096)).toHaveLength(4096);
    expect(readRecipe(padded(4096))).toEqual(recipe);
    expect(readRecipe(padded(4100))).toBe('bad');
    for (const code of ['', `${encode(json)}=`, ` ${encode(json)}`, '+/', '%7B']) expect(readRecipe(code)).toBe('bad');
  });
  it('base64url、UTF-8、JSON として読めなければ、開けない', () => {
    const [head, tail] = JSON.stringify({ ...data, name: '|' }).split('|').map((part) => [...Buffer.from(part)]);
    const named = (...bytes: number[]) => readRecipe(encode([...head, ...bytes, ...tail]));
    expect(named(0x61)).toMatchObject({ name: 'a' });
    // 長すぎる符号、サロゲート、途中で切れた文字。
    for (const bytes of [[0xc0, 0xaf], [0xed, 0xa0, 0x80], [0xe3, 0x81], [0xff]]) expect(named(...bytes)).toBe('bad');
    for (const code of ['A', encode('{'), encode(`\uFEFF${JSON.stringify(data)}`)]) expect(readRecipe(code)).toBe('bad');
  });
  it('項目は 7 つだけで、過不足があれば開けない', () => {
    for (const value of [null, 1, 'a', [data]]) expect(readRecipe(encode(JSON.stringify(value)))).toBe('bad');
    for (const key of Object.keys(data)) expect(read({ [key]: undefined })).toBe('bad');
    for (const key of ['country', 'beanId', 'taste', 'person']) expect(read({ [key]: null })).toBe('bad');
    expect(readRecipe(encode(`{"__proto__":{},${JSON.stringify(data).slice(1)}`))).toBe('bad');
  });
  it('1 より大きい整数の版は、項目が違っても新しい版とし、ほかの版は開けない', () => {
    expect(read({ v: 2 })).toBe('newer');
    expect(readRecipe(encode('{"v":3}'))).toBe('newer');
    for (const v of [0, -1, 1.5, '1', '2', null]) expect(read({ v })).toBe('bad');
  });
  it.each([['bean', 'beanWeight'], ['water', 'waterWeight'], ['grind', 'grind'], ['temp', 'waterTemp']] as const)('%s は、範囲の中の 0.1 刻みか null', (key, field) => {
    const [min, max] = LIMITS[field];
    const alone = { pours: [] };
    for (let tenth = Math.round(min * 10); tenth <= max * 10; tenth += 1) expect(opens({ ...alone, [key]: tenth / 10 })).toBe(true);
    expect(opens({ [key]: null, pours: [] })).toBe(true);
    for (const value of [Math.round((min - 0.1) * 10) / 10, max + 0.1, min + 0.05, String(min), true]) expect(read({ ...alone, [key]: value })).toBe('bad');
    expect(readRecipe(encode(JSON.stringify(data).replace(`"${key}":${data[key]}`, `"${key}":1e999`)))).toBe('bad');
  });
  it('投目は 30 個までで、1 個は 3 つの数の組', () => {
    const pours = (count: number) => Array.from({ length: count }, (_, index) => [index, null, null]);
    expect(opens({ pours: pours(30) })).toBe(true);
    expect(read({ pours: pours(31) })).toBe('bad');
    expect(opens({ water: null, pours: [[0, 5999, 1], [5999, null, 1000]] })).toBe(true);
    for (const pour of [[0, null], [0, null, null, null], { start: 0, end: null, water: null }, [null, null, null], [-1, null, null], [0.5, null, null], [6000, null, null], [0, 6000, null], [0, 1.5, null], [0, null, 0.9], [0, null, 1000.1], [0, null, 1.05], ['0', null, null]]) {
      expect(read({ water: null, pours: [pour] })).toBe('bad');
    }
    for (const value of [null, {}, '']) expect(read({ pours: value })).toBe('bad');
  });
  it.each<[number | null, [number, number | null, number | null][]]>([
    [250, [[0, 30, 60], [30, 60, 60], [60, null, 250]]],
    [250, [[10, null, null], [10, null, null]]],
    [null, [[0, null, 900]]],
    [250, [[30, null, null], [29, null, null]]],
    [250, [[0, 30, null], [29, null, null]]],
    [250, [[10, 9, null]]],
    [250, [[0, null, 100], [10, null, null], [20, null, 99]]],
    [250, [[0, null, 250.1]]],
  ])('投目の並びが読めるかは、pourIssue と一致する（湯量 %p、%j）', (water, pours) => {
    const issue = pourIssue(pours.map(([start, end, poured]) => ({ start, end, water: poured })), water);
    expect(opens({ water, pours })).toBe(issue === null);
  });
  it('豆量、湯量、湯温、投目のどれもなければ、開けない', () => {
    const none = { bean: null, water: null, grind: null, temp: null, pours: [] };
    expect(read({ ...none, grind: 18 })).toBe('bad');
    expect(read(none)).toBe('bad');
    for (const changes of [{ bean: 15 }, { water: 250 }, { temp: 90 }, { pours: [[0, null, null]] }]) expect(opens({ ...none, ...changes })).toBe(true);
  });
  it('数の下限と上限は、目盛りと数字のキーボードの範囲と一致する。投目の時刻の上限は、刻みに合わない値も運ぶ 99:59', () => {
    const range = (kind: DialKind) => [dialSpecs[kind].direct?.min ?? dialSpecs[kind].min, dialSpecs[kind].max];
    expect(LIMITS).toEqual({ beanWeight: range('beanWeight'), waterWeight: range('waterWeight'), grind: range('grind'), waterTemp: range('waterTemp'), pourTime: [dialSpecs.pourTime.min, 5999], pourWater: range('pourWater') });
  });
});

describe('名前の扱い', () => {
  const unusable = chars(
    0x0000, 0x001f, 0x007f, 0x009f, 0x00ad, 0x034f, 0x061c, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x180b, 0x180f, 0x200b, 0x200c, 0x200e, 0x200f, 0x2028, 0x202e, 0x2060, 0x206f, 0x2800, 0x3164,
    0xd800, 0xdfff, 0xe000, 0xf8ff, 0xfe00, 0xfe0e, 0xfeff, 0xffa0, 0xfff0, 0xfffb, 0x16fe4, 0x1bca0, 0x1bca3, 0x1d159, 0x1d173, 0x1d17a, 0xe0000, 0xe0fff, 0xf0000, 0x10ffff,
  );
  const stacking = chars(0x0300, 0x036f, 0x1ab0, 0x1aff, 0x1dc0, 0x1dff, 0x20d0, 0x20e2, 0x20e4, 0x20ff, 0x3099, 0x309a, 0xfe20, 0xfe2f);
  const spaces = chars(0x00a0, 0x1680, 0x2000, 0x200a, 0x202f, 0x205f, 0x3000);

  it('除く文字と、重なる結合記号がある名前は開けず、作るときは除く', () => {
    for (const char of [...unusable, ...stacking]) {
      expect(read({ name: `1${char}` })).toBe('bad');
      expect(cleanName(`1${char}`)).toBe('1');
    }
  });
  it('除く範囲のすぐ外の文字、まとまる濁点とアクセント、絵文字は使える', () => {
    for (const name of [...chars(0x007e, 0x2010, 0x2027, 0x2070, 0x2801, 0xfa0e, 0x1d15a), 'が ぱ é', '1️⃣', '👩‍🍳 朝の☕️']) {
      expect(read({ name })).toMatchObject({ name });
    }
  });
  it('正しい形でない名前は開けない', () => {
    for (const name of ['が'.normalize('NFD'), ' a', 'a ', 'a  b', ...spaces.map((space) => `a${space}b`), '', 1, null]) expect(read({ name })).toBe('bad');
    expect(cleanName(`${spaces.join('')}a${spaces.join('')}b `)).toBe('a b');
  });
  it('整え直しは、2 回通しても変わらない', () => {
    for (const name of ['\u1100\u0300\u1161', `a ${unusable.join('')} b`, 'が'.normalize('NFD'), `${stacking.join('')} x`]) {
      expect(cleanName(cleanName(name))).toBe(cleanName(name));
    }
    expect(cleanName('\u1100\u0300\u1161')).toBe('가');
  });
  it('40 文字（コードポイント）まで読み、作るときは超える分を「…」にする', () => {
    const name = '𠮷'.repeat(40);
    expect(read({ name })).toMatchObject({ name });
    expect(read({ name: `${name}a` })).toBe('bad');
    expect(readRecipe(writeRecipe({ ...recipe, name })!)).toMatchObject({ name });
    expect(readRecipe(writeRecipe({ ...recipe, name: `${name}a` })!)).toMatchObject({ name: `${'𠮷'.repeat(39)}…` });
  });
  it('U+200D と U+FE0F の有無と、そのまわりの空白では、名前を区別しない', () => {
    expect(nameKey('a \u200D b')).toBe(nameKey('a b'));
    expect(nameKey('\u200D a')).toBe(nameKey('a'));
    expect(nameKey('a\uFE0F')).toBe(nameKey('a'));
    expect(nameKey('が'.normalize('NFD'))).toBe(nameKey('が'));
    expect(nameKey('\u1100\u200D\u1161')).toBe(nameKey('가'));
    expect(nameKey('a b')).not.toBe(nameKey('ab'));
    for (const name of ['\u200D', '\uFE0F \u200D']) expect(read({ name })).toBe('bad');
  });
});

describe('リンクの中身を作る', () => {
  it('プリセットの id、選んでいること、生産国は入れない', () => {
    const code = writeRecipe({ ...recipe, id: 3, selected: true, country: 'ethiopia' } as Recipe)!;
    expect(JSON.parse(Buffer.from(code, 'base64url').toString('utf8'))).toEqual(data);
  });
  it('決まりから外れる数、投目、名前は、直さずに null にする', () => {
    for (const changes of [
      { beanWeight: 0 }, { waterWeight: NaN }, { grind: Infinity }, { waterTemp: 92.55 }, { name: '\u3000\u200B' },
      { pours: [{ start: 0, end: NaN, water: null }] }, { pours: [{ start: 10, end: 5, water: null }] },
    ]) {
      expect(writeRecipe({ ...recipe, ...changes })).toBeNull();
    }
  });
});

describe('アプリが送るリンク', () => {
  const preset = { ...recipe, country: 'colombia' as const };
  it('SITE_URL の r/ の「#」のあとに、名前、条件、投目を入れ、生産国は入れない', () => {
    const url = recipeUrl(preset)!;
    expect(url.startsWith(`${SITE_URL}r/#`)).toBe(true);
    expect(readRecipe(url.slice(url.indexOf('#') + 1))).toEqual(recipe);
  });
  it('送れない内容は null', () => {
    expect(recipeUrl({ ...preset, name: '' })).toBeNull();
    expect(recipeUrl({ ...preset, waterWeight: 30 })).toBeNull();
  });
});

describe('公開ページ /r/', () => {
  const file = (name: string) => readFileSync(join(__dirname, '../../../site', name), 'utf8');
  const html = file('r/index.html');
  const css = file('r/recipe.css');

  type Fake = { tag: string; textContent?: string; href?: string; children: Fake[]; append: (...nodes: (Fake | string)[]) => void; replaceChildren: (...nodes: Fake[]) => void };
  const fake = (tag: string): Fake => {
    const node: Fake = {
      tag,
      children: [],
      append: (...nodes) => node.children.push(...nodes.map((child) => (typeof child === 'string' ? { ...fake('#text'), textContent: child } : child))),
      replaceChildren: (...nodes) => { node.children = nodes; },
    };
    return node;
  };
  const all = (node: Fake): Fake[] => [node, ...node.children.flatMap(all)];
  // document などの代わりを置いて、page.js を読み込む。
  const open = (code: string) => {
    const main = fake('main');
    const location = { hash: `#${code}` };
    let changed = () => {};
    Object.assign(globalThis, {
      location,
      document: { createElement: fake, querySelector: () => main },
      addEventListener: (type: string, listener: () => void) => { if (type === 'hashchange') changed = listener; },
    });
    jest.isolateModules(() => { jest.requireActual('../../../site/r/page'); });
    return {
      texts: () => all(main).flatMap((node) => node.textContent ?? []),
      links: () => all(main).filter((node) => node.tag === 'a' || node.tag === 'button').map((node) => node.href),
      move: (next: string) => { location.hash = `#${next}`; changed(); },
    };
  };
  const guide = '開かないときは、この iPhone に Brewia が入っていないか、版が古いかです。Brewia は App Store での公開を準備しています。';
  const tail = ['Brewia で開く', guide, 'サポート', 'プライバシーポリシー'];
  const hrefs = (code: string) => [`brewia://recipe#${code}`, '../', '../privacy/'];

  it('読める中身は、名前、条件、投目の表、アプリで開くリンク、案内を出す', () => {
    const code = writeRecipe(recipe)!;
    const page = open(code);
    expect(page.texts()).toEqual([
      '共有されたレシピ', 'いつもの', '豆量', '15 g', '湯量', '250 g', '挽き目', '18 クリック', '湯温', '92.5 ℃', '挽き目の数字は、ミルによって粗さが違います。',
      '投目', '注ぎ始め', '注ぎ終わり', '累計湯量', '1', '0:00', '0:15', '60 g', '2', '0:45', '-', '-', ...tail,
    ]);
    expect(page.links()).toEqual(hrefs(code));
  });
  it('決めていない条件と、投目がないときの表は出さない', () => {
    const bean = open(writeRecipe({ ...recipe, waterWeight: null, grind: null, waterTemp: null, pours: [] })!);
    expect(bean.texts()).toEqual(['共有されたレシピ', 'いつもの', '豆量', '15 g', ...tail]);
    const pours = open(writeRecipe({ ...recipe, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [{ start: 600, end: null, water: null }] })!);
    expect(pours.texts()).toEqual(['共有されたレシピ', 'いつもの', '投目', '注ぎ始め', '注ぎ終わり', '累計湯量', '1', '10:00', '-', '-', ...tail]);
  });
  it('開けない中身と新しい版は、文 1 つだけでリンクを出さず、「#」のあとが変わると中身を替える', () => {
    const page = open('');
    expect(page.texts()).toEqual(['このレシピは開けません。']);
    expect(page.links()).toEqual([]);
    const code = writeRecipe(recipe)!;
    page.move(code);
    expect(page.links()).toEqual(hrefs(code));
    page.move(encode('{"v":2}'));
    expect(page.texts()).toEqual(['アプリを更新すると開けます。']);
    expect(page.links()).toEqual([]);
  });
  it('受け取った文字を HTML として解釈せず、通信も、保存も、別の場所への移動もしない', () => {
    for (const script of [file('r/page.js'), file('r/recipe.js')]) {
      expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|setHTML|document\.write|createContextualFragment|DOMParser|srcdoc|\beval\b|new Function|\bimport\(/);
      expect(script).not.toMatch(/\bfetch\b|XMLHttpRequest|WebSocket|EventSource|sendBeacon|new Image|\.src\b/);
      expect(script).not.toMatch(/localStorage|sessionStorage|indexedDB|cookie/);
      expect(script).not.toMatch(/location\.(assign|replace|reload|href)|location\s*=|\bopen\(|\.click\(|\.submit\(/);
    }
  });
  it('ページは同じ場所の 2 つだけを読み、HTML に中身、style、on... の属性を置かない', () => {
    expect(html.match(/<(link|script|img|iframe|style)\b[^>]*>/g)).toEqual(['<link rel="stylesheet" href="recipe.css">', '<script type="module" src="page.js">']);
    expect(html).not.toMatch(/\son[a-z]+=|\sstyle=|javascript:/i);
    expect(html).toContain('<main></main>');
    expect(css).not.toMatch(/@import|url\(/i);
  });
  it('/r/ の応答に付けるヘッダー', () => {
    expect(file('_headers')).toBe([
      '/r/*',
      "  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      '  Referrer-Policy: no-referrer',
      '  X-Content-Type-Options: nosniff',
      '  X-Robots-Tag: noindex',
      '',
    ].join('\n'));
  });
  it('明暗の色が、アプリの色と一致する', () => {
    const names = { bg: 'background', text: 'text', muted: 'textMuted', fill: 'surface', primary: 'primary', 'on-primary': 'onPrimary' } as const;
    const blocks = { light: /^:root\{color-scheme:light dark;([^}]+)\}$/m, dark: /^@media\(prefers-color-scheme:dark\)\{:root\{([^}]+)\}\}$/m };
    for (const scheme of ['light', 'dark'] as const) {
      const { colors } = themes[scheme];
      const actual = Object.fromEntries([...css.match(blocks[scheme])![1].matchAll(/--([a-z-]+):(#[0-9A-F]{6})/g)].map(([, name, color]) => [name, color]));
      expect(actual).toEqual(Object.fromEntries(Object.entries(names).map(([name, key]) => [name, colors[key]])));
      expect(html).toContain(`<meta name="theme-color" content="${colors.background}" media="(prefers-color-scheme: ${scheme})">`);
    }
  });
});
