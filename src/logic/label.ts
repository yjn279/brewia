import type { CountryId, ProcessId, RoastId } from '../domain/choices';
import type { BeanInput } from '../domain/types';
import {
  BLEND, COFFEE, COUNTRY_WORDS, FARM, FLAVORS, FLAVORS_OF, KEYS, NOISE, OTHER_GOODS, PROCESS_WORDS, ROAST_DEPTHS, ROAST_NAMES, ROASTER, ROASTER_ONLY, SENTENCE, VARIETIES,
} from './labelWords';

// 豆の袋の写真から読んだ文字を、豆の欄に振り分ける。袋に書かれていないことは決めず、迷うものは入れない。

type Point = readonly [x: number, y: number];

/** 写真から読んだ 1 行。角は、文字の向きから見た左上・右上・左下で、単位は写真の幅。縦書きでは、1 列が 1 行で、左上から右上が下向きになる。 */
export type LabelLine = { text: string; topLeft: Point; topRight: Point; bottomLeft: Point };

/** 袋から読み取れた欄。読み取れなかった欄は持たない。 */
export type LabelBean = Partial<Omit<{ [Key in keyof BeanInput]: NonNullable<BeanInput[Key]> }, 'priceJpy'>>;

/** 文字の向きをそろえた行。left から right が文字の進む向き、top から bottom が行の進む向き。 */
type Line = { text: string; left: number; right: number; top: number; bottom: number; height: number };
type Key = keyof typeof KEYS;

const middle = (line: Line) => (line.top + line.bottom) / 2;
const isJapanese = (text: string) => /[ぁ-んァ-ヶー一-龠]/.test(text);

/** 全角の英数字と記号を半角にそろえ、続いた空白を 1 つにする。 */
const tidy = (text: string) => text.normalize('NFKC').replace(/\s+/g, ' ').trim();

/** 2 つの行の文字をつなぐ。日本語の途中で折り返した行は、空白を挟まない。 */
const join = (first: string, second: string) => (isJapanese(first.slice(-1)) && isJapanese(second[0]) ? first + second : `${first} ${second}`);

/** いちばん多くの文字が進む向きに合わせて、行の位置を回す。斜めの写真も縦書きも、上から下への行の並びになる。 */
function straighten(lines: readonly LabelLine[]): Line[] {
  const directions = lines.map(({ topLeft: [x, y], topRight }) => [topRight[0] - x, topRight[1] - y] as const);
  const long = directions.reduce((best, direction) => (Math.hypot(...direction) > Math.hypot(...best) ? direction : best), [0, 0]);
  // いちばん長い行と同じ向きの行だけを足して、向きを決める。長い行ほど重くなる。
  const aligned = directions.filter(([x, y]) => x * long[0] + y * long[1] > 0.9 * Math.hypot(x, y) * Math.hypot(...long));
  const [dx, dy] = aligned.reduce<readonly [number, number]>((sum, [x, y]) => [sum[0] + x, sum[1] + y], [0, 0]);
  const length = Math.hypot(dx, dy) || 1;
  const turn = ([x, y]: Point): Point => [(x * dx + y * dy) / length, (y * dx - x * dy) / length];
  return lines.map(({ text, ...corners }) => {
    const [topLeft, topRight, bottomLeft] = [turn(corners.topLeft), turn(corners.topRight), turn(corners.bottomLeft)];
    const height = Math.hypot(bottomLeft[0] - topLeft[0], bottomLeft[1] - topLeft[1]);
    const center = (topLeft[1] + topRight[1] + bottomLeft[1] - topLeft[1]) / 2;
    return { text: tidy(text), left: topLeft[0], right: topRight[0], top: center - height / 2, bottom: center + height / 2, height };
  }).filter((line) => line.text !== '').sort((a, b) => a.top - b.top);
}

const keyPatterns = (Object.entries(KEYS) as [Key, string][]).map(([key, words]) => {
  const any = Object.values(KEYS).join('|');
  // 欄の名前だけの行（「品種 / Variety」を含む）か、区切りに続けて値のある行。空白だけで区切るのは、日本語の名前か、前に印があるとき。
  return [key, new RegExp(`^([^A-Za-z0-9ぁ-んァ-ヶー一-龠]*)(${words})(?: ?[/|・(]? ?(?:${any})\\)?)?(?:[\\]】〉》>]? ?[:：.]? ?$| ?(?:[\\]】〉》>:：]+) ?(.+)$|( )(.+)$)`, 'i')] as const;
});

/** 行の初めの欄の名前と、続けて書かれた値。欄の名前でなければ null。 */
function keyOf(text: string): { key: Key; value: string } | null {
  for (const [key, pattern] of keyPatterns) {
    const match = pattern.exec(text);
    if (!match) continue;
    const [, mark, name, value, space, spaced] = match;
    if (space && !mark && !isJapanese(name)) continue;
    // 名前の一部になりやすい語は、値が続くときだけ欄の名前とみなす。
    if (!value && !spaced && /^(?:estate|from)$/i.test(name)) continue;
    return { key, value: value ?? spaced ?? '' };
  }
  return null;
}

/** 欄の名前と値の組。値は、名前に続けて書かれているか、同じ行の右か、すぐ下にある。使った行は used に入れる。 */
function readKeys(lines: readonly Line[], used: Set<Line>): Partial<Record<Key, string>> {
  const values: Partial<Record<Key, string>> = {};
  const edge = rightmost(lines);
  const keys = new Map(lines.flatMap((line) => { const key = keyOf(line.text); return key ? [[line, key] as const] : []; }));
  for (const [line, { key, value: inline }] of keys) {
    if (inline) {
      used.add(line);
      let text = inline;
      for (let last = line, next: Line | undefined; (next = lines.find((other) => !keys.has(other) && !used.has(other) && wraps(last, other, edge))); last = next) {
        used.add(next);
        text = join(text, next.text);
      }
      values[key] ??= text;
      continue;
    }
    const beside = lines.filter((other) => other !== line && other.left >= line.right - line.height && Math.abs(middle(other) - middle(line)) < 0.7 * line.height)
      .sort((a, b) => a.left - b.left)[0];
    const below = lines.filter((other) => middle(other) > line.bottom && other.top - line.bottom < 1.5 * line.height && Math.abs(other.left - line.left) < 2 * line.height)[0];
    // 欄の名前は、値より大きな文字にならない（名前の一部の「origin」などと見分ける）。
    const found = [beside, below].find((other) => other && !keys.has(other) && !used.has(other) && other.height > 0.7 * line.height);
    if (!found) continue;
    used.add(line).add(found);
    // 値が折り返しているときは、左端がそろい、ほかの欄の名前と並ばない、すぐ上と下の行をつなぐ。
    const value = [found];
    const follows = (upper: Line, lower: Line) => middle(lower) > upper.bottom && lower.top - upper.bottom < 0.5 * upper.height
      && Math.abs(lower.left - upper.left) < upper.height && Math.abs(lower.height - upper.height) < 0.35 * upper.height;
    const loose = lines.filter((other) => !used.has(other) && !keys.has(other)
      && ![...keys.keys()].some((name) => name.left < other.left && Math.abs(middle(name) - middle(other)) < 0.7 * name.height));
    for (const other of loose) if (follows(value.at(-1)!, other)) value.push(other);
    if (found === beside) for (const other of loose.reverse()) if (follows(other, value[0])) value.unshift(other);
    for (const part of value) used.add(part);
    values[key] ??= value.map((part) => part.text).reduce(join);
  }
  return values;
}

const rightmost = (lines: readonly Line[]) => Math.max(...lines.map((line) => line.right));

/** 折り返した文章の続きか。長い行のすぐ下に、左端か中央のそろった同じ大きさの行が続くとき、続きとみなす。英語の大文字で始まる行は、その 1 語目が前の行の余り（いちばん右の文字 edge まで）に入らないときだけ。 */
const wraps = (last: Line, next: Line, edge: number) => last.right - last.left > 14 * last.height && middle(next) > last.bottom && next.top - last.bottom < 0.9 * last.height
  && (Math.abs(next.left - last.left) < last.height || Math.abs(next.left + next.right - last.left - last.right) < last.height) && Math.abs(next.height - last.height) < 0.35 * last.height
  && (!/^[A-Z]/.test(next.text) || last.right + (last.right - last.left) * (next.text.split(' ')[0].length / last.text.length) > edge);

/** 折り返した文章を 1 行につなぐ。 */
function paragraphs(lines: readonly Line[]): Line[] {
  const joined: Line[] = [];
  const edge = rightmost(lines);
  let last: Line | undefined;
  for (const line of lines) {
    const whole = joined.at(-1);
    if (whole && last && wraps(last, line, edge)) joined[joined.length - 1] = { ...whole, text: join(whole.text, line.text), right: Math.max(whole.right, line.right), bottom: line.bottom };
    else joined.push(line);
    last = line;
  }
  return joined;
}

const countriesIn = (text: string) => (Object.keys(COUNTRY_WORDS) as (keyof typeof COUNTRY_WORDS)[])
  .filter((id) => COUNTRY_WORDS[id].country.test(text) || COUNTRY_WORDS[id].regions?.test(text));

/** 生産国。origins は、国や産地の欄の値を、確かなものから順に並べたもの。初めに国の書かれた値から決め、国が 2 つ以上あればブレンド。欄から決まらなければ、袋の全体（text）に 1 つだけ書かれた国にする。 */
function readCountry(origins: readonly string[], text: string): CountryId | undefined {
  const origin = origins.find((value) => countriesIn(value).length > 0 || BLEND.test(value)) ?? '';
  const [listed, written] = [countriesIn(origin), countriesIn(text)];
  if (listed.length === 1) return listed[0];
  if (listed.length > 1 || BLEND.test(origin) || BLEND.test(text)) return 'blended';
  return written.length === 1 ? written[0] : undefined;
}

function readRegion(country: CountryId | undefined, texts: readonly string[]): string | undefined {
  const words = country && country !== 'blended' ? COUNTRY_WORDS[country].regions : undefined;
  if (!words) return undefined;
  // 続けて書かれた地域（「Sumatra Lintong」）は、ひと続きのまま取る。
  const run = new RegExp(`(?:${words.source})(?:[ ,、]+(?:${words.source}))*`, 'i');
  return firstMatch(run, texts);
}

/** 欄の値から国の名前を除いた残り（「パナマ ボケテ地区」のボケテ地区）。 */
function withoutCountry(value: string, country: CountryId | undefined): string {
  if (!country || country === 'blended') return value;
  return value.replace(COUNTRY_WORDS[country].country, '').replace(/^[^A-Za-zぁ-んァ-ヶー一-龠]+|[^A-Za-zぁ-んァ-ヶー一-龠)]+$/g, '');
}

/** 産地か国の欄に、国の名前と並べて書かれた地域。国の欄は、知らない国の名前かもしれないので、国の名前と並ぶときだけ使う。 */
function readPlace({ place, origin }: Partial<Record<Key, string>>, country: CountryId | undefined): string | undefined {
  if (!country || country === 'blended') return undefined;
  const written = place ?? (origin && COUNTRY_WORDS[country].country.test(origin) ? origin : undefined);
  return written && !FARM.test(written) ? withoutCountry(written, country) : undefined;
}

/** 精製方法。2 つ以上並ぶとき（ブレンドの「Washed / Natural」）は決めない。 */
function readProcess(texts: readonly string[]): ProcessId | undefined {
  const found = (Object.keys(PROCESS_WORDS) as ProcessId[]).filter((id) => texts.some((text) => PROCESS_WORDS[id].test(text)));
  return found.includes('anaerobic') ? 'anaerobic' : found.length === 1 ? found[0] : undefined;
}

/** 焙煎度。名前が 1 つだけあればそれに、なければ煎りの深さの言い方が 1 つだけあればそれに決める。目盛りのように 2 つ以上並ぶときは決めない。 */
function readRoast(texts: readonly string[]): RoastId | undefined {
  // 「Medium」だけの行は、「roast」を補って読む。
  const says = (words: RegExp | undefined) => texts.some((text) => words && (words.test(text) || [`${text}ロースト`, `${text} roast`].some((whole) => words.exec(whole)?.[0] === whole)));
  const [names, depths] = [ROAST_NAMES, ROAST_DEPTHS].map((all) => (Object.keys(all) as RoastId[]).filter((id) => says(all[id])));
  const found = names.length > 0 ? names : depths;
  return found.length === 1 ? found[0] : undefined;
}

function firstMatch(words: RegExp, texts: readonly string[]): string | undefined {
  for (const text of texts) {
    const match = words.exec(text);
    if (match) return match[0].trim();
  }
  return undefined;
}

const flavorsIn = (text: string) => new Set(text.match(FLAVORS)?.map((word) => word.toLowerCase())).size;

/** 「ニエリ / Nyeri」のように 2 つの言葉で並べた値は、日本語のほうを取る。 */
function inJapanese(value: string): string {
  const parts = value.split(/ ?[/|] ?/);
  return parts.length === 2 && isJapanese(parts[0]) !== isJapanese(parts[1]) ? parts[isJapanese(parts[0]) ? 0 : 1] : value;
}

/** 製造者の欄から、名前のあとの住所と電話番号を除く。 */
const withoutAddress = (value: string) => value.split(/ (?=\S*[都道府県市区町村])|〒|住所|\bTEL\b/i)[0].trim();

/** 名前にも店にも味わいにもしない行か。数字と記号ばかりの行（バーコードの数字など）も含む。 */
const isNoise = (text: string) => NOISE.test(text) || text.replace(/[^A-Za-zぁ-んァ-ヶー一-龠]/g, '').length <= text.replace(/\D/g, '').length / 2;

/** コーヒー豆の袋ではないと分かるか。一括表示の名称と原材料、ほかの品物の言葉、量のない値段が並ぶこと（メニューやレシート）から決める。 */
function isOtherGoods(lines: readonly Line[], { kind, materials }: Partial<Record<Key, string>>): boolean {
  const priced = lines.filter(({ text }) => /\d ?円|¥ ?\d/.test(text) && !/\d ?g\b/.test(text));
  return priced.length > 1 || lines.some(({ text }) => OTHER_GOODS.test(text))
    || ((kind ?? materials) !== undefined && !COFFEE.test(`${kind}\n${materials}`));
}

/** 読んだ行から、豆の欄に入るものを決める。コーヒー豆の袋と分かる言葉がなければ、何も決めない。 */
export function readLabel(photographed: readonly LabelLine[]): LabelBean {
  const lines = straighten(photographed);
  const used = new Set<Line>();
  const keyed = readKeys(lines, used);
  if (isOtherGoods(lines, keyed)) return {};
  const free = paragraphs(lines.filter((line) => !used.has(line)));

  // 味わいの説明は、欄になければ、「Notes of 〜」の後ろか、風味の言葉がいちばん多い行か文から取る。
  // 残りの文字（written）からは外す。精製の「ハニー」や焙煎の「シナモン」と紛れるため。
  const sentences = free.flatMap((line) => line.text.split(/(?<=。)|(?<=[a-z]\.) (?=[A-Z])/).map((text) => ({ text, line })));
  const told = sentences.flatMap(({ text, line }) => { const match = FLAVORS_OF.exec(text); return match ? [{ text: match[1], line }] : []; })[0]
    ?? sentences.filter(({ text }) => !isNoise(text) && !BLEND.test(text) && flavorsIn(text) > 1).sort((a, b) => flavorsIn(b.text) - flavorsIn(a.text))[0];
  const notes = keyed.notes ?? told?.text.replace(/[。.]$/, '');
  const rest = free.filter((line) => line !== told?.line);
  const written = [...rest.map((line) => line.text), ...(told ? [told.line.text.replace(told.text, '')] : [])];

  const origins = [keyed.origin, keyed.place, keyed.materials, keyed.region, keyed.farm].filter((value) => value !== undefined);
  const country = readCountry(origins, written.join('\n'));
  const process = readProcess(keyed.process !== undefined ? [keyed.process] : written);
  const roast = readRoast(keyed.roast !== undefined ? [keyed.roast, `${keyed.roast}ロースト`, `${keyed.roast} roast`] : written);
  const variety = keyed.variety ?? firstMatch(VARIETIES, written);
  const region = keyed.region ?? readRegion(country, [...origins, ...written]) ?? readPlace(keyed, country);
  const farmed = keyed.farm !== undefined ? withoutCountry(keyed.farm, country) : firstMatch(FARM, [...origins, ...written]);
  const facts = [country, process, roast, variety, farmed, notes].filter(Boolean).length;
  if (!lines.some((line) => COFFEE.test(line.text)) && [country, region, process, variety].filter(Boolean).length < 2) return {};

  const { shop, title } = readNames(rest.filter(({ text }) => !isNoise(text) && !(SENTENCE.test(text) && !isBean(text)) && text.length <= 40), lines, facts);
  const name = keyed.name ?? title;
  const roaster = keyed.roaster ? withoutAddress(keyed.roaster) : shop;
  const farm = farmed ?? (name && firstMatch(FARM, [name]));
  const values = { name, roaster, country, region: region && inJapanese(region), farm: farm && inJapanese(farm), variety: variety && inJapanese(variety), process, roast, notes };
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value));
}

/**
 * 店の名前と豆の名前。間違ったものを入れるより空のままにするため、手がかりが足りなければ決めない。
 * 店を表す言葉も、国や品種などの豆の言葉もない行は、際立って大きいか、名前のすぐ上のいちばん初めの行で、ほかに豆のことが 2 つ以上（facts）分かっているときだけ名前とみなす。
 */
function readNames(candidates: readonly Line[], lines: readonly Line[], facts: number): { shop?: string; title?: string } {
  const heights = lines.map((line) => line.height).sort((a, b) => a - b);
  const usual = heights[Math.floor(heights.length / 2)];

  // 店は、店を表す言葉のある行。その言葉だけの行（「COFFEE ROASTERS」）は、すぐ上の行とつなぎ、上になければ店とみなさない。
  let shop: string | undefined;
  let others = candidates;
  for (const sign of candidates.filter((line) => ROASTER.test(line.text) && !BLEND.test(line.text))) {
    const logo = ROASTER_ONLY.test(sign.text) ? candidates.filter((line) => line.bottom <= sign.top && sign.top - line.bottom < 2 * sign.height).at(-1) : undefined;
    others = others.filter((line) => line !== sign && line !== logo);
    if (ROASTER_ONLY.test(sign.text) && !logo) continue;
    shop ??= logo ? join(logo.text, sign.text) : sign.text;
  }

  // 名前は、精製方法と焙煎度だけの行を除いた、いちばん大きな行。豆の言葉がなければ、写真の上半分にあるときだけ。
  others = others.filter((line) => isBean(line.text) || !isOnlyKnown(line.text));
  const title = readTitle(others, usual);
  if (!title) return { shop };
  const prominent = facts > 1 && title.first.height > 1.25 * usual && title.first.top <= lines[Math.floor(lines.length / 2)].top;
  if (shop === undefined && facts > 1) {
    const above = others[0].bottom <= title.first.top + title.first.height / 2 && !isBean(others[0].text) ? others[0] : undefined;
    if (above) shop = above.text;
    // 上に何もなく、いちばん大きな行に豆の言葉がなければ、それは店の名前で、国や品種の言葉に続きのある行が豆の名前。
    const named = others.find((line) => isBean(line.text) && !isOnlyKnown(line.text));
    if (!above && prominent && !isBean(title.text) && named) return { shop: title.text, title: named.text };
  }
  if (isBean(title.text) || prominent) return { shop, title: title.text };
  const named = others.filter((line) => isBean(line.text)).reduce<Line | undefined>((best, line) => (best && 1.1 * best.height > line.height ? best : line), undefined);
  return { shop, title: named?.text };
}

const beanWords = [...Object.values(COUNTRY_WORDS).flatMap(({ country, regions }) => (regions ? [country, regions] : [country])), VARIETIES, FARM, BLEND];
const known = [...beanWords, ...Object.values(PROCESS_WORDS), ...Object.values(ROAST_NAMES), ...Object.values(ROAST_DEPTHS)];

/** 豆の名前に使われる言葉（国・地域・品種・農園・ブレンド）があるか。 */
const isBean = (text: string) => beanWords.some((words) => words.test(text));
/** それらと、精製方法と焙煎度の言葉だけの行か。 */
const isOnlyKnown = (text: string) => known.some((words) => words.test(text)) && known.reduce((left, words) => left.replace(new RegExp(words.source, 'gi'), ''), text)
  .replace(/[^A-Za-zぁ-んァ-ヶー一-龠]|\b(?:process(?:ed)?|roast(?:ed)?)\b|精製|焙煎|り$/gi, '').length < 2;

/** いちばん大きな文字の行（ほぼ同じ大きさなら上の行）と、それが際立って大きいときは、同じ大きさの上下の行。first は初めの行。 */
function readTitle(candidates: readonly Line[], usual: number): { text: string; first: Line } | undefined {
  const largest = candidates.reduce<Line | undefined>((best, line) => (best && 1.1 * best.height > line.height ? best : line), undefined);
  if (!largest) return undefined;
  const title = [largest];
  if (largest.height > 1.25 * usual) {
    const follows = (upper: Line, lower: Line) => lower.top - upper.bottom < 0.9 * largest.height && Math.abs(upper.height - lower.height) < 0.3 * largest.height;
    const index = candidates.indexOf(largest);
    for (let i = index - 1; i >= 0 && follows(candidates[i], title[0]); i -= 1) title.unshift(candidates[i]);
    for (let i = index + 1; i < candidates.length && follows(title.at(-1)!, candidates[i]); i += 1) title.push(candidates[i]);
  }
  return { text: title.map((line) => line.text).join(' '), first: title[0] };
}
