// @ts-check
// レシピのリンクの決まり（作る、読む、名前の扱い）。リンクはだれでも書けるので、1 つでも外れた中身は使わない。
// アプリと公開ページが同じこのファイルを読むので、DOM も、ほかのファイルも使わない。

/** @typedef {{ start: number, end: number | null, water: number | null }} Pour */
/** @typedef {{ name: string, beanWeight: number | null, waterWeight: number | null, grind: number | null, waterTemp: number | null, pours: Pour[] }} Recipe */

/** 数の下限と上限。時刻は整数の秒で、ほかは 0.1 刻み。 */
export const LIMITS = /** @type {const} */ ({
  beanWeight: [0.1, 100],
  waterWeight: [1, 1000],
  grind: [0, 500],
  waterTemp: [1, 100],
  pourTime: [0, 5999],
  pourWater: [1, 1000],
});

const VERSION = 1;
const KEYS = 'bean,grind,name,pours,temp,v,water';
const CODE = /^[A-Za-z0-9_-]{1,4096}$/;
const NAME_MAX = 40;
const POURS_MAX = 30;

// 見えない文字と、表示を乱す文字。Node、Hermes、ブラウザで結果が変わらないように、\p{...} ではなく範囲で書く。
const UNUSABLE = /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200C\u200E\u200F\u2028-\u202E\u2060-\u206F\u2800\u3164\uD800-\uDFFF\uE000-\uF8FF\uFE00-\uFE0E\uFEFF\uFFA0\uFFF0-\uFFFB\u{16FE4}\u{1BCA0}-\u{1BCA3}\u{1D159}\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}\u{F0000}-\u{10FFFF}]/u;
// NFC でまとまらずに残り、重ねて書ける結合記号。囲みの数字に使う U+20E3 は残す。
const STACKING = /[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20E2\u20E4-\u20FF\u3099\u309A\uFE20-\uFE2F]/gu;
const SPACES = /[\u0020\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+/gu;
// 絵文字をつなぐ U+200D と U+FE0F。名前には使えるが、あるかないかでは名前を区別しない。
const JOINERS = /[\u200D\uFE0F]/gu;

// 対のないサロゲートを含む正規表現は、ビルドの変換を通すと直前の文字まで一致するので、1 文字ずつ確かめる。
/** @param {string} text */
const tidy = (text) => Array.from(text).filter((char) => !UNUSABLE.test(char)).join('').normalize('NFC').replace(STACKING, '').replace(SPACES, ' ').replace(/^ | $/g, '');

/**
 * 名前を正しい形にする。結合記号を除くと前後の文字がまとまることがあるので、変わらなくなるまで整える。
 * @param {string} text
 * @returns {string}
 */
export function cleanName(text) {
  const next = tidy(text);
  return next === text ? text : cleanName(next);
}

/**
 * 同じ名前かを比べる形。この値が等しい名前は、同じ名前とする。
 * @param {string} name
 */
export const nameKey = (name) => cleanName(name.replace(JOINERS, ''));

/** @param {unknown} value */
const isName = (value) => typeof value === 'string' && tidy(value) === value && [...value].length <= NAME_MAX && nameKey(value) !== '';

/**
 * @param {unknown} value
 * @param {readonly [number, number]} limits
 * @returns {value is number}
 */
const isNumber = (value, [min, max]) => typeof value === 'number' && value >= min && value <= max && Math.round(value * 10) / 10 === value;

/**
 * @param {unknown} value
 * @param {readonly [number, number]} limits
 * @returns {value is number | null}
 */
const isAmount = (value, limits) => value === null || isNumber(value, limits);

/**
 * @param {unknown} value
 * @returns {value is number}
 */
const isTime = (value) => isNumber(value, LIMITS.pourTime) && Number.isInteger(value);

/**
 * 投目を読む。時刻は前の投目から戻らず、累計湯量は減らず、湯量を超えない。外れていれば null。
 * @param {unknown} list
 * @param {number | null} waterWeight
 */
function readPours(list, waterWeight) {
  if (!Array.isArray(list) || list.length > POURS_MAX) return null;
  /** @type {Pour[]} */
  const pours = [];
  let time = 0;
  let poured = 0;
  for (const item of list) {
    if (!Array.isArray(item) || item.length !== 3) return null;
    const [start, end, water] = item;
    if (!isTime(start) || start < time || !(end === null || (isTime(end) && end >= start))) return null;
    if (!isAmount(water, LIMITS.pourWater) || (water !== null && (water < poured || (waterWeight !== null && water > waterWeight)))) return null;
    time = end ?? start;
    poured = water ?? poured;
    pours.push({ start, end, water });
  }
  return pours;
}

/**
 * リンクの「#」のあとを読む。新しい版で作られたものは 'newer'、ほかに読めないものは 'bad'。
 * @param {string} code
 * @returns {Recipe | 'newer' | 'bad'}
 */
export function readRecipe(code) {
  if (!CODE.test(code)) return 'bad';
  let data;
  try {
    const bytes = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
    // decodeURIComponent は、UTF-8 として正しくないバイトの並びを例外にする。
    data = JSON.parse(decodeURIComponent(Array.from(bytes, (byte) => `%${byte.charCodeAt(0).toString(16).padStart(2, '0')}`).join('')));
  } catch {
    return 'bad';
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return 'bad';
  if (Number.isInteger(data.v) && data.v > VERSION) return 'newer';
  const { v, name, bean, water, grind, temp } = data;
  if (Object.keys(data).sort().join() !== KEYS || v !== VERSION || !isName(name)) return 'bad';
  if (!isAmount(bean, LIMITS.beanWeight) || !isAmount(water, LIMITS.waterWeight) || !isAmount(grind, LIMITS.grind) || !isAmount(temp, LIMITS.waterTemp)) return 'bad';
  const pours = readPours(data.pours, water);
  // 挽き目だけのレシピは、挽き目を入れないと空のプリセットになる。
  if (pours === null || (pours.length === 0 && bean === null && water === null && temp === null)) return 'bad';
  return { name, beanWeight: bean, waterWeight: water, grind, waterTemp: temp, pours };
}

/**
 * リンクの「#」のあとを作る。名前は正しい形に直して 40 文字に収め、数と投目は直さない。読めない中身になるなら null。
 * @param {Recipe} recipe ほかの項目があっても入れない。
 * @returns {string | null}
 */
export function writeRecipe({ name, beanWeight, waterWeight, grind, waterTemp, pours }) {
  const chars = [...cleanName(name)];
  const data = {
    v: VERSION,
    name: chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX - 1).join('')}…` : chars.join(''),
    bean: beanWeight,
    water: waterWeight,
    grind,
    temp: waterTemp,
    pours: pours.map(({ start, end, water }) => [start, end, water]),
  };
  // NaN と無限大は JSON で null に化けるので、文字にして、読むときに外す。
  const json = JSON.stringify(data, (_, value) => (typeof value === 'number' && !Number.isFinite(value) ? String(value) : value));
  const code = btoa(String.fromCharCode(...new TextEncoder().encode(json))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return typeof readRecipe(code) === 'string' ? null : code;
}
