import { COUNTRIES, PROCESSES, ROASTS, countryLabel, isCountryId, roastLabel } from './choices';

describe('choices', () => {
  it('生産国 19 種・焙煎度 8 段階・精製方法 5 種を持つ', () => {
    expect(COUNTRIES).toHaveLength(19);
    expect(ROASTS).toHaveLength(8);
    expect(PROCESSES).toHaveLength(5);
  });

  it('id は一意で、日本語の表示に引ける', () => {
    for (const list of [COUNTRIES, ROASTS, PROCESSES]) {
      expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
    }
    expect(countryLabel('costa_rica')).toBe('コスタリカ');
    expect(roastLabel('full_city')).toBe('フルシティ');
    expect(isCountryId('Brazil')).toBe(false);
  });
});
