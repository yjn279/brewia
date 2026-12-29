import type { Pour, PresetInput } from '@/domain/types';
import { base64url } from '@/logic/base64url';
import { pourIssue } from '@/logic/pours';
import { isRecord, SITE_URL } from '@/server';

// レシピのリンクの決まり。リンクはだれでも書けるので、読むときは 1 つでも外れたら中身を使わない。
// 公開ページ（site/r/recipe.js）も同じ決まりで読み、結果が一致することを recipeCases.ts の表で確かめる。

/** リンクで送る淹れ方。プリセットから生産国を除いたもの。 */
export type Recipe = Omit<PresetInput, 'country'>;

const VERSION = 1;
const NAME_MAX_LENGTH = 40;
const POURS_MAX = 30;
const TIME_MAX = 5999;
const CODE = /^[A-Za-z0-9_-]{1,4096}$/;
const KEYS = 'bean,grind,name,pours,temp,v,water';
// 名前に使えない、制御文字、改行と段落の区切り、向きを変える文字、幅のない文字、対になっていないサロゲート、私用領域。実行環境の Unicode の版で結果が変わらないように、範囲で書く。
const UNUSABLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u17b4\u17b5\u180b-\u180f\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\ud800-\udfff\ue000-\uf8ff\ufe00-\ufe0e\ufeff\ufff9-\ufffb\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}\u{f0000}-\u{10ffff}]/gu;
// 名前に 1 つは要る、空白と、絵文字をつなぐ U+200D と、絵文字の形を選ぶ U+FE0F のほかの文字。
const VISIBLE = /[^\u0020\u00a0\u115f\u1160\u1680\u2000-\u200a\u200d\u202f\u205f\u2800\u3000\u3164\ufe0f\uffa0]/u;

const isNumber = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && value >= min && value <= max && Math.round(value * 10) / 10 === value;
const isAmount = (value: unknown, min: number, max: number): value is number | null => value === null || isNumber(value, min, max);
const isTime = (value: unknown): value is number => isNumber(value, 0, TIME_MAX) && Number.isInteger(value);
const isName = (value: unknown): value is string =>
  typeof value === 'string' && value === value.trim() && VISIBLE.test(value) && [...value].length <= NAME_MAX_LENGTH && value.search(UNUSABLE) === -1;
const isPour = (value: unknown): value is [number, number | null, number | null] =>
  Array.isArray(value) && value.length === 3 && isTime(value[0]) && (value[1] === null || isTime(value[1])) && isAmount(value[2], 1, 1000);

const encode = (text: string) => base64url(new TextEncoder().encode(text));

/** base64url の中身の JSON。読めなければ undefined。 */
function parse(code: string): unknown {
  if (!CODE.test(code)) return undefined;
  try {
    const bytes = atob(code.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(code.length / 4) * 4, '='));
    const text = decodeURIComponent([...bytes].map((byte) => `%${byte.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
    // 書き直して元と同じになるものだけを、正しい base64url と UTF-8 とする。
    return encode(text) === code ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

/** リンクの「#」のあとを、% の書き方を戻した形で受け取って読む。決まりから外れていれば 'bad'、新しい版のアプリが作ったものなら 'newer'。 */
export function readRecipe(code: string): Recipe | 'newer' | 'bad' {
  const data = parse(code);
  if (!isRecord(data) || Array.isArray(data)) return 'bad';
  if (Number.isInteger(data.v) && Number(data.v) > VERSION) return 'newer';
  const { v, name, bean, water, grind, temp, pours } = data;
  if (Object.keys(data).sort().join() !== KEYS || v !== VERSION || !isName(name)) return 'bad';
  if (!isAmount(bean, 0.1, 100) || !isAmount(water, 1, 1000) || !isAmount(grind, 0, 500) || !isAmount(temp, 1, 100)) return 'bad';
  if (!Array.isArray(pours) || pours.length > POURS_MAX || !pours.every(isPour)) return 'bad';
  if (pours.length === 0 && [bean, water, grind, temp].every((value) => value === null)) return 'bad';
  const steps = pours.map(([start, end, total]): Pour => ({ start, end, water: total }));
  if (pourIssue(steps, water) !== null) return 'bad';
  return { name, beanWeight: bean, waterWeight: water, grind, waterTemp: temp, pours: steps };
}

/** 名前から使えない文字を除き、長ければ末尾を「…」にする。 */
function usableName(name: string): string {
  const usable = [...name.replace(UNUSABLE, '').trim()];
  return usable.length <= NAME_MAX_LENGTH ? usable.join('') : `${usable.slice(0, NAME_MAX_LENGTH - 1).join('')}…`;
}

/** 使えない文字を除いて、共有できる名前になるか。 */
export const isShareableName = (name: string) => isName(usableName(name));

/** リンクの「#」のあとに入れる文字。名前のほかに決まりから外れるものがあれば null。 */
export function recipeCode({ name, beanWeight, waterWeight, grind, waterTemp, pours }: Recipe): string | null {
  const code = encode(JSON.stringify({
    v: VERSION, name: usableName(name), bean: beanWeight, water: waterWeight, grind, temp: waterTemp, pours: pours.map(({ start, end, water }) => [start, end, water]),
  }));
  return typeof readRecipe(code) === 'string' ? null : code;
}

/** 共有するリンク。「#」のあとはサーバーに送られない。送れない中身なら null。 */
export function recipeUrl(recipe: Recipe): string | null {
  const code = recipeCode(recipe);
  return code === null ? null : `${SITE_URL}r/#${code}`;
}
