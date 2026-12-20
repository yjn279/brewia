import { COUNTRIES, PROCESSES, ROASTS, isCountryId } from './choices';

describe('choices', () => {
  it('生産国 19 種・焙煎度 8 段階・精製方法 5 種を持つ', () => {
    expect(COUNTRIES).toHaveLength(19);
    expect(ROASTS).toHaveLength(8);
    expect(PROCESSES).toHaveLength(5);
  });

  it('id は一意で、保存値が選択肢の id かを見分けられる', () => {
    for (const list of [COUNTRIES, ROASTS, PROCESSES]) {
      expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
    }
    expect(isCountryId('costa_rica')).toBe(true);
    expect(isCountryId('Brazil')).toBe(false);
  });
});
