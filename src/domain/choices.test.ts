import { COUNTRIES, PROCESSES, ROASTS, countryOf, isCountryId, roastOf } from './choices';

describe('choices', () => {
  it('id は一意で、保存値が選択肢の id かを見分け、選択肢にない値は例外にする', () => {
    for (const list of [COUNTRIES, ROASTS, PROCESSES]) expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
    expect(isCountryId('costa_rica')).toBe(true);
    expect(isCountryId('Brazil')).toBe(false);
    expect(() => countryOf('atlantis' as never)).toThrow(RangeError);
    expect(() => roastOf('raw' as never)).toThrow(RangeError);
  });
});
