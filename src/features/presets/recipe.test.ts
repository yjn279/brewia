import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import easJson from '../../../eas.json';
import { SITE_URL } from '@/server';
import { isShareableName, type Recipe, readRecipe, recipeCode, recipeUrl } from './recipe';
import { recipeCases } from './recipeCases';

const site = join(__dirname, '../../../site');
const script = readFileSync(join(site, 'r/recipe.js'), 'utf8');

/** 公開ページの部品の代わり。スクリプトが使うものだけを持つ。 */
class FakeNode {
  className = '';
  href = '';
  textContent = '';
  children: (FakeNode | string)[] = [];
  attributes: Record<string, string> = {};
  constructor(readonly tag: string) {}
  append(...children: (FakeNode | string)[]) { this.children.push(...children); }
  replaceChildren(...children: (FakeNode | string)[]) { this.children = children; }
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  get text(): string { return this.textContent + this.children.map((child) => (typeof child === 'string' ? child : child.text)).join(''); }
  all(tag: string): FakeNode[] { return this.children.flatMap((child) => (typeof child === 'string' ? [] : [...(child.tag === tag ? [child] : []), ...child.all(tag)])); }
}

/** 公開ページの実行環境。スクリプトは 1 度だけ動かし、2 つ目からのリンクは「#」のあとの変化で渡す。 */
const page = { main: new FakeNode('main'), location: { hash: '' }, changed: () => {} };
runInContext(script, createContext({
  atob, btoa, TextEncoder, location: page.location,
  document: { querySelector: () => page.main, createElement: (tag: string) => new FakeNode(tag), createElementNS: (_: string, tag: string) => new FakeNode(tag) },
  addEventListener: (_: 'hashchange', listener: () => void) => { page.changed = listener; },
}));
/** スクリプトを読み込んだだけで出たもの。 */
const loaded = page.main.text;

/** 公開ページを、空の状態から開く。go は、開いたまま別のリンクへ移ること。 */
function open(code: string) {
  const main = new FakeNode('main');
  const go = (next: string) => { page.location.hash = next && `#${next}`; page.changed(); };
  page.main = main;
  go(code);
  return { main, go };
}

/** アプリの画面に届く値。expo-router の useLocalSearchParams が、「#」のあとの % の書き方を 1 度だけ戻し、戻せなければそのまま渡す。 */
function received(code: string) {
  try {
    return decodeURIComponent(code);
  } catch {
    return code;
  }
}

const appLink = (main: FakeNode) => main.all('a').find(({ className }) => className === 'button')?.href;

const RECIPE: Recipe = {
  name: 'はじめの一杯', beanWeight: 10, waterWeight: 160, grind: null, waterTemp: 90,
  pours: [{ start: 0, end: 10, water: 30 }, { start: 40, end: 50, water: 60 }, { start: 70, end: 100, water: 160 }],
};

describe('レシピのリンクの決まり', () => {
  it.each(Object.entries(recipeCases))('%s: アプリと公開ページの結果が、表のとおりに一致する', (_, { ok, newer = [], bad }) => {
    expect(ok.length).toBeGreaterThan(0);
    expect(bad.length).toBeGreaterThan(0);
    for (const code of ok) {
      const recipe = readRecipe(received(code));
      if (typeof recipe === 'string') throw new Error(`アプリが読めない: ${Buffer.from(code, 'base64url').toString()}`);
      const { main } = open(code);
      expect(main.all('h1').map(({ text }) => text)).toEqual([recipe.name]);
      expect(appLink(main)).toBe(`brewia://recipe#${recipeCode(recipe)}`);
    }
    for (const [codes, result, message] of [[newer, 'newer', '新しい版の Brewia で作られたレシピです。'], [bad, 'bad', 'このレシピは開けません。']] as const) {
      for (const code of codes) {
        expect([code, readRecipe(received(code))]).toEqual([code, result]);
        const { main } = open(code);
        expect([code, main.children.length, main.text]).toEqual([code, 1, message]);
        expect(main.all('a')).toEqual([]);
      }
    }
  });
});

describe('名前の文字の決まり', () => {
  const app = readFileSync(join(__dirname, 'recipe.ts'), 'utf8');
  it.each(['UNUSABLE', 'VISIBLE'])('%s の正規表現が、アプリと公開ページで同じ', (name) => {
    const [inApp, inPage] = [app, script].map((code) => code.match(new RegExp(`^const ${name} = /(?<source>.+)/(?<flags>[a-z]*);$`, 'm'))?.groups);
    expect(inApp?.source).toBeTruthy();
    expect({ ...inPage }).toEqual({ ...inApp });
  });
});

describe('レシピのリンクを作る', () => {
  it('決まった並びの JSON を、公開ページの「#」のあとに入れる', () => {
    const url = recipeUrl(RECIPE)!;
    const [page, code] = url.split('#');
    expect(page).toBe(`${SITE_URL}r/`);
    expect(Buffer.from(code, 'base64url').toString()).toBe(
      '{"v":1,"name":"はじめの一杯","bean":10,"water":160,"grind":null,"temp":90,"pours":[[0,10,30],[40,50,60],[70,100,160]]}',
    );
  });

  it('作って読むと元に戻る', () => {
    const recipes: Recipe[] = [
      RECIPE,
      { ...RECIPE, name: '👩‍🍳 朝の☕️', grind: 20.5 },
      { ...RECIPE, waterWeight: null, pours: [{ start: 0, end: null, water: null }, { start: 40, end: 50, water: 60 }] },
    ];
    for (const recipe of recipes) expect(readRecipe(recipeCode(recipe)!)).toEqual(recipe);
  });

  it('生産国など、ほかの項目は入れない', () => {
    const preset = { ...RECIPE, id: 3, selected: true, country: 'ethiopia' };
    expect(recipeCode(preset)).toBe(recipeCode(RECIPE));
  });

  it('名前だけは、使えない文字を除き、長ければ末尾を「…」にする', () => {
    const nameOf = (name: string) => (readRecipe(recipeCode({ ...RECIPE, name })!) as Recipe).name;
    expect(nameOf(' 朝\u202eの\n一杯\u200b ')).toBe('朝の一杯');
    expect(nameOf('😀'.repeat(40))).toBe('😀'.repeat(40));
    expect(nameOf('😀'.repeat(41))).toBe(`${'😀'.repeat(39)}…`);
  });

  it('使えない文字を除いて、見える文字が残る名前だけを、共有できる名前とする', () => {
    for (const name of ['a', ' \u202e朝 ', '👩‍🍳', '1️⃣']) expect([name, isShareableName(name)]).toEqual([name, true]);
    for (const name of ['', ' ', '\u200b', '\u200d\ufe0f', '\u3164', '\ue000']) expect([name, isShareableName(name)]).toEqual([name, false]);
  });

  it('決まりから外れる中身では作らない', () => {
    expect(recipeUrl({ ...RECIPE, name: ' \u200b' })).toBeNull();
    expect(recipeUrl({ ...RECIPE, beanWeight: 10.55 })).toBeNull();
    expect(recipeUrl({ ...RECIPE, waterWeight: 100 })).toBeNull();
    expect(recipeUrl({ name: 'a', beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [] })).toBeNull();
  });
});

describe('公開ページ /r/', () => {
  const shown = (changes: Partial<Recipe>) => open(recipeCode({ ...RECIPE, ...changes })!).main;
  const cells = (main: FakeNode) => main.all('tbody')[0].all('tr').map((row) => row.all('td').map(({ text }) => text));

  it('条件と投目を出し、決めていないものは出さない', () => {
    const main = shown({});
    expect(main.all('p')[0].text).toBe('共有されたレシピ');
    expect(main.all('dl')[0].all('div').map((item) => item.all('dt')[0].text + item.all('dd')[0].text)).toEqual(['豆量10 g', '湯量160 g', '湯温90 ℃']);
    expect(cells(main)).toEqual([['1', '0:00', '0:10', '30 g'], ['2', '0:40', '0:50', '60 g'], ['3', '1:10', '1:40', '160 g']]);
    expect(main.all('polyline')[0].attributes.points).toBe('0,100 0,100 10,81.25 40,81.25 50,62.5 70,62.5 100,0');
    expect(shown({ beanWeight: null, waterWeight: null, waterTemp: null }).all('dl')).toEqual([]);
    expect(shown({ pours: [] }).all('table')).toEqual([]);
  });

  it('挽き目があるときだけ、ミルによる違いを添える', () => {
    const note = '挽き目の数字は、ミルによって粗さが違います。';
    expect(shown({}).text).not.toContain(note);
    expect(shown({ grind: 0 }).text).toContain(`挽き目0 クリック`);
    expect(shown({ grind: 0 }).text).toContain(note);
  });

  it('時刻か累計湯量が欠けて線を引けなければ、表だけにする', () => {
    for (const pour of [{ start: 0, end: null, water: 30 }, { start: 0, end: 10, water: null }, { start: 0, end: 0, water: 30 }]) {
      const main = shown({ pours: [pour] });
      expect(main.all('svg')).toEqual([]);
      expect(cells(main)).toHaveLength(1);
    }
  });

  it('読み込んだときに、すぐに中身を確かめて出す', () => {
    expect(loaded).toBe('このレシピは開けません。');
  });

  it('開いたまま別のリンクへ移ると、中身が替わる', () => {
    const { main, go } = open(recipeCode(RECIPE)!);
    go(recipeCode({ ...RECIPE, name: '別の一杯' })!);
    expect(main.all('h1').map(({ text }) => text)).toEqual(['別の一杯']);
    go('a');
    expect(main.text).toBe('このレシピは開けません。');
  });

  it('App Store のページは、提出先のアプリのもの', () => {
    expect(shown({}).all('a').map(({ href }) => href)).toContain(`https://apps.apple.com/jp/app/id${easJson.submit.production.ios.ascAppId}`);
  });

  it('受け取った文字を HTML やスクリプトとして解釈せず、通信も保存もしない', () => {
    expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|setHTML|document\.write|createContextualFragment|DOMParser|srcdoc|\beval\b|\bFunction\b|javascript:/);
    expect(script).not.toMatch(/fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\b|\bImage\b|Storage|indexedDB|cookie|caches|serviceWorker|postMessage/);
    expect(script).not.toMatch(/location\.(href|search|assign|replace)|location\s*=|window\.open/);
  });

  it('スクリプトと見た目を、公開ページの中の決まったファイルだけから読む', () => {
    const html = readFileSync(join(site, 'r/index.html'), 'utf8');
    expect(html.match(/<(script|link|style|img|iframe)\b[^>]*>/g)).toEqual(['<link rel="stylesheet" href="../style.css">', '<script src="recipe.js" defer>']);
    expect(html).not.toMatch(/\son[a-z]+=|\sstyle=/i);
    expect(html).toContain('<meta name="format-detection" content="telephone=no,email=no,address=no,date=no">');
    expect(html).toContain('<meta property="og:title" content="コーヒーのレシピ">');
    expect(html).toContain('<meta property="og:image" content="https://brewia.catenaria.dev/og.png">');
  });

  it('/r/ の応答だけに、中身を守るヘッダーを付ける', () => {
    expect(readFileSync(join(site, '_headers'), 'utf8')).toBe(`/r/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Robots-Tag: noindex
`);
  });
});
