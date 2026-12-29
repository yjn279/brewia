// レシピのリンクの、通る値と通らない値の表。アプリ（recipe.ts）と公開ページ（site/r/recipe.js）の両方のテストが読む。

const BASE = {
  v: 1, name: 'はじめの一杯', bean: 10, water: 160, grind: null, temp: 90, pours: [[0, 10, 30], [40, 50, 60], [70, 100, 160]],
};
const EMPTY = { ...BASE, bean: null, water: null, grind: null, temp: null, pours: [] };

const encode = (content: string | Uint8Array) => Buffer.from(content as string).toString('base64url');
const json = (value: unknown) => encode(JSON.stringify(value));
const change = (changes: object) => json({ ...BASE, ...changes });
const without = (key: keyof typeof BASE) => json(Object.fromEntries(Object.entries(BASE).filter(([name]) => name !== key)));
const names = (...values: string[]) => values.map((name) => change({ name }));
const pours = (...values: unknown[]) => values.map((value) => change({ pours: value }));
const amounts = (key: 'bean' | 'water' | 'grind' | 'temp', ...values: unknown[]) => values.map((value) => change({ [key]: value, pours: [] }));
/** BASE の JSON の一部を書き換えたもの。JSON.stringify では作れない数の書き方に使う。 */
const written = (from: string, to: string) => encode(JSON.stringify(BASE).replace(from, to));
/** 全体が length バイトになるように、中ほどに空白を足した JSON。 */
const padded = (length: number) => {
  const text = JSON.stringify(BASE);
  return encode(text.replace(',', `,${' '.repeat(length - Buffer.byteLength(text))}`));
};

/** 先頭の 1 文字を % の書き方にしたもの。 */
const percent = (code: string) => `%${code.charCodeAt(0).toString(16)}${code.slice(1)}`;

/** 決まりの行ごとの、「#」のあとの文字。newer は新しい版と告げるもの、bad は開けないもの。 */
export const recipeCases: Record<string, { ok: string[]; newer?: string[]; bad: string[] }> = {
  全体: {
    // % の書き方は 1 度だけ戻す。
    ok: [json(BASE), padded(3072), percent(json(BASE)), encodeURIComponent(json(BASE)).replace(/[A-Z]/g, percent)],
    bad: [
      '', padded(3073), `${json(BASE)}=`, `${json(BASE)}\n`, `${json(BASE)} `, `%${json(BASE)}`, `%25${percent(json(BASE)).slice(1)}`, `${json(BASE)}%20`, `${json(BASE)}%`, `${percent(json(BASE))}%E3%81`, 'こ', '+/+/', 'A', json(BASE).slice(0, -1),
      // 末尾の、使わないビットが立った base64url。
      padded(301).replace(/Q$/, 'R'),
      // UTF-8 でない並び: 途中で終わる、余分な続き、長すぎる書き方、サロゲート、範囲の外。
      ...[[0xe3, 0x81], [0x81], [0xc0, 0xa2], [0xed, 0xa0, 0x80], [0xf4, 0x90, 0x80, 0x80], [0xff]].map((bytes) => {
        const [before, after] = JSON.stringify(BASE).split('はじめの一杯');
        return encode(Buffer.concat([Buffer.from(`${before}a`), Buffer.from(bytes), Buffer.from(after)]));
      }),
      encode(`\ufeff${JSON.stringify(BASE)}`), encode('{'), encode('{"v":1,}'), encode('undefined'),
    ],
  },
  形: {
    ok: [encode(JSON.stringify(BASE, null, 2)), json(Object.fromEntries(Object.entries(BASE).reverse()))],
    bad: [
      json(null), json(1), json('a'), json([]), json([BASE]), json({}), change({ country: 'ethiopia' }), written('{', '{"__proto__":null,'),
      ...(['v', 'name', 'bean', 'water', 'grind', 'temp', 'pours'] as const).map(without),
    ],
  },
  v: {
    ok: [change({ v: 1 })],
    newer: [change({ v: 2 }), change({ v: 2, note: 'a' }), json({ v: 3 })],
    bad: [0, -1, 1.5, 2.5, '1', '2', null, true, [2]].map((v) => change({ v })),
  },
  name: {
    ok: names('a', 'あ'.repeat(40), '😀'.repeat(40), '👩‍🍳 の一杯', '朝の☕️', '<img src=x onerror=alert(1)>', '"\\/&', 'V60　浅煎り', '1️⃣', '🧑🏽‍🍳', '🇯🇵', 'か\u3099', 'नमस्ते', '☕'),
    bad: [
      ...names(
        '', ' ', ' a', 'a ', '　a', 'a\u00a0', 'あ'.repeat(41), '😀'.repeat(41), 'a\nb', 'a\rb', 'a\tb', 'a\u0000b', 'a\u007fb', 'a\u0085b', 'a\u2028b',
        'a\u061cb', 'a\u200eb', 'a\u202eb', 'a\u2066b', 'a\u00adb', 'a\u200bb', 'a\u200cb', 'a\u2060b', 'a\u3164b', 'a\ufeffb', 'a\u{e0061}b', 'a\ue000b', 'a\u{f0000}b', 'a\u0378b', 'a\uffffb', 'a\ufffeb', 'a\u{e0100}b', 'a\u2800b', '\u200d', '\ufe0f', '\u200d\ufe0f', '\u0301', '\u3099\u20e3', '\u0301 \u0301', 'a\ud800b', 'a\udc00',
      ),
      ...[null, 1, ['a'], {}].map((name) => change({ name })),
    ],
  },
  bean: { ok: amounts('bean', 0.1, 100, 15.5, null), bad: amounts('bean', 0, 0.05, 100.1, 15.55, -1, '10', true, [10]) },
  water: { ok: amounts('water', 1, 1000, 240.5, null), bad: [...amounts('water', 0, 0.9, 1000.1, 240.55, -1, '160', false), written('"water":160', '"water":1e400')] },
  grind: { ok: amounts('grind', 0, 500, 20.5, null), bad: amounts('grind', -0.1, 500.1, 20.55, '20') },
  temp: { ok: amounts('temp', 1, 100, 92.5, null), bad: amounts('temp', 0, 0.9, 100.1, 92.55, '90') },
  pours: {
    ok: [
      ...pours(
        [], [[0, null, null]], [[0, 10, null], [10, 10, 1], [10, null, 159.5]], [[0, null, 30], [40, null, null], [40, 50, 30]], [[5999, 5999, 160]],
        Array.from({ length: 30 }, (_, index) => [index, null, null]),
      ),
      change({ water: null, pours: [[0, 10, 1000]] }),
    ],
    bad: [
      ...pours(
        null, {}, '', [null], [0, 10, 30], [[0, 10]], [[0, 10, 30, 0]], [[null, 10, 30]], [['0', 10, 30]], [[0, '10', 30]], [[0, 10, '30']],
        [[-1, 10, 30]], [[0.5, 10, 30]], [[0, 10.5, 30]], [[5999, 6000, 30]], [[6000, null, 30]], [[0, 10, 0]], [[0, 10, 0.9]], [[0, 10, 30.55]],
        // 並び: 注ぎ終わりが注ぎ始めより前、注ぎ始めが前の投目より前、前の注ぎ終わりより前、累計湯量が減る、湯量を超える。
        [[10, 5, 30]], [[20, null, 30], [10, null, 60]], [[0, 20, 30], [10, 30, 60]], [[0, 10, 60], [20, 30, 30]], [[0, 10, 60], [20, 30, null], [40, 50, 30]], [[0, 10, 160.1]],
        Array.from({ length: 31 }, (_, index) => [index, null, null]),
      ),
      change({ water: null, pours: [[0, 10, 1000.1]] }),
    ],
  },
  中身: {
    ok: [json({ ...EMPTY, bean: 10 }), json({ ...EMPTY, grind: 0 }), json({ ...EMPTY, pours: [[0, null, null]] })],
    bad: [json(EMPTY)],
  },
};
