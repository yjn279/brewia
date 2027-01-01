import type { Preset } from '@/domain/types';
import { checkPreset, presetFrom, presetFromRecipe } from './model';

const recipe = { country: null, beanWeight: 15, waterWeight: 250, grind: 18, waterTemp: null, pours: [{ start: 0, end: 15, water: 60 }, { start: 45, end: null, water: 250 }] };
const preset = (id: number, name: string): Preset => ({ ...recipe, id, name, selected: false });

describe('登録するプリセットの初めの値', () => {
  const bean = { name: 'イルガチェフェ G1', country: 'ethiopia' } as const;
  it('一杯の条件と投目だけを取り、名前と生産国は豆のもの、豆なしなら「プリセット」と null にする', () => {
    const { country: _, ...brew } = { ...recipe, beanId: 1, durationSec: 185, notes: 'メモ', tastes: [] };
    expect(presetFrom(brew, bean, [])).toEqual({ ...recipe, ...bean });
    expect(presetFrom(brew, null, [])).toEqual({ ...recipe, name: 'プリセット' });
  });
  it('同じ名前があれば、後ろに 2 からの番号を付ける', () => {
    expect(presetFrom(recipe, bean, [preset(1, 'イルガチェフェ G1')]).name).toBe('イルガチェフェ G1 2');
    expect(presetFrom(recipe, null, [preset(1, 'プリセット'), preset(2, 'プリセット 2')]).name).toBe('プリセット 3');
  });
});

describe('受け取ったレシピから足すプリセット', () => {
  const received = { name: 'a b', beanWeight: 15, waterWeight: 250, grind: 18, waterTemp: 92.5, pours: recipe.pours };
  it('生産国は null にし、挽き目は入れると決めたときだけ残す', () => {
    expect(presetFromRecipe(received, false, [])).toEqual({ ...received, grind: null, country: null });
    expect(presetFromRecipe(received, true, [])).toEqual({ ...received, country: null });
  });
  it('同じに見える名前があれば、後ろに 2 からの番号を付ける', () => {
    expect(presetFromRecipe(received, false, [preset(1, ' a  b ')]).name).toBe('a b 2');
    expect(presetFromRecipe({ ...received, name: 'a \u200D b' }, false, [preset(1, 'a b'), preset(2, 'a b\uFE0F 2')]).name).toBe('a \u200D b 3');
    expect(presetFromRecipe({ ...received, name: '\u200D a' }, false, [preset(1, 'a')]).name).toBe('\u200D a 2');
    expect(presetFromRecipe({ ...received, name: 'が' }, false, [preset(1, 'が'.normalize('NFD'))]).name).toBe('が 2');
  });
});

describe('プリセットの検査', () => {
  const others = [preset(1, 'いつもの')];
  it('名前があり、ほかと重ならず、投目の並びが正しければ保存できる', () => {
    expect(checkPreset({ ...recipe, name: 'アイス' }, others)).toEqual({ valid: true, nameIssue: null, issue: null });
    expect(checkPreset({ ...recipe, name: 'アイス', pours: [] }, [])).toMatchObject({ valid: true });
  });
  it('空の名前は、誤りとせずに保存だけを止める', () => {
    expect(checkPreset({ ...recipe, name: '　' }, others)).toEqual({ valid: false, nameIssue: null, issue: null });
  });
  it('同じ名前（前後の空白を除いて比べる）と、投目の並びの誤りは、理由を示して保存を止める', () => {
    expect(checkPreset({ ...recipe, name: ' いつもの ' }, others)).toEqual({ valid: false, nameIssue: { text: '同じ名前', spoken: '「いつもの」はすでにあります。' }, issue: null });
    expect(checkPreset({ ...recipe, name: 'アイス', waterWeight: 200 }, others)).toMatchObject({ valid: false, issue: { index: 1, field: 'water' } });
  });
});
