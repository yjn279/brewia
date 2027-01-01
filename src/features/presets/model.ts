import { availableName } from '@/domain/people';
import type { Bean, BrewConditions, InputIssue, Pour, Preset, PresetInput } from '@/domain/types';
import { pourIssue, type PourIssue } from '@/logic/pours';
import { nameKey, type Recipe } from '../../../site/r/recipe';

/** 一杯の淹れ方から登録するプリセットの、初めの値。名前と生産国は豆のもの（豆なしは「プリセット」と null）で、同じ名前があれば後ろに番号を付ける。 */
export function presetFrom({ beanWeight, waterWeight, grind, waterTemp, pours }: BrewConditions & { pours: Pour[] }, bean: Pick<Bean, 'name' | 'country'> | null, presets: readonly Preset[]): PresetInput {
  const name = availableName(bean?.name ?? 'プリセット', (candidate) => presets.some((preset) => preset.name === candidate));
  return { name, country: bean?.country ?? null, beanWeight, waterWeight, grind, waterTemp, pours };
}

/** 受け取ったレシピから足すプリセット。生産国は分からないので null。挽き目は、ミルによって粗さが違うので、withGrind のときだけ入れる。同じに見える名前があれば後ろに番号を付ける。 */
export function presetFromRecipe(recipe: Recipe, withGrind: boolean, presets: readonly Preset[]): PresetInput {
  const name = availableName(recipe.name, (candidate) => presets.some((preset) => nameKey(preset.name) === nameKey(candidate)));
  return { ...recipe, name, country: null, grind: withGrind ? recipe.grind : null };
}

/** valid は保存できるか。nameIssue は、ほかのプリセットと同じ名前の誤り（空の名前は誤りでなく未入力）、issue は投目の並びの誤り。 */
export type PresetCheck = { valid: boolean; nameIssue: InputIssue | null; issue: PourIssue | null };

/** 登録か書き直しの入力を検査する。others はほかのプリセット。 */
export function checkPreset({ name: written, waterWeight, pours }: PresetInput, others: readonly Preset[]): PresetCheck {
  const name = written.trim();
  const nameIssue = others.some((preset) => preset.name === name) ? { text: '同じ名前', spoken: `「${name}」はすでにあります。` } : null;
  const issue = pourIssue(pours, waterWeight);
  return { valid: name !== '' && nameIssue === null && issue === null, nameIssue, issue };
}
