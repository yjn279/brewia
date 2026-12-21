import { COUNTRIES, PROCESSES, ROASTS, countryOf, isCountryId, roastOf } from './choices';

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

  it('ブレンド以外のすべての生産国が自分の国旗を持ち、ブレンドは国旗を持たない', () => {
    const codes: Record<string, string> = {
      brazil: 'BR', burundi: 'BI', colombia: 'CO', costa_rica: 'CR', el_salvador: 'SV', ethiopia: 'ET',
      guatemala: 'GT', honduras: 'HN', indonesia: 'ID', jamaica: 'JM', kenya: 'KE', nicaragua: 'NI',
      panama: 'PA', papua_new_guinea: 'PG', rwanda: 'RW', tanzania: 'TZ', vietnam: 'VN', yemen: 'YE',
    };
    // 国旗の絵文字は、国の 2 文字の符号を地域指示記号（U+1F1E6 が A）に置き換えたもの。
    const flagOf = (code: string) => String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
    for (const country of COUNTRIES) {
      if (country.id === 'blended') expect(country.flag).toBeNull();
      else expect(country.flag).toBe(flagOf(codes[country.id]));
    }
    expect(Object.keys(codes)).toHaveLength(COUNTRIES.length - 1);
  });

  it('識別子から選択肢を引き、選択肢にない値は例外にする', () => {
    expect(countryOf('kenya').label).toBe('ケニア');
    expect(roastOf('city').label).toBe('シティ');
    expect(() => countryOf('atlantis' as never)).toThrow(RangeError);
    expect(() => roastOf('raw' as never)).toThrow(RangeError);
  });
});
