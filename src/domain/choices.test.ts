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

  it('すべての生産国が自分の国旗を持ち、ブレンドは虹の旗を持つ', () => {
    const codes: Record<string, string> = {
      brazil: 'BR', burundi: 'BI', colombia: 'CO', costa_rica: 'CR', el_salvador: 'SV', ethiopia: 'ET',
      guatemala: 'GT', honduras: 'HN', indonesia: 'ID', jamaica: 'JM', kenya: 'KE', nicaragua: 'NI',
      panama: 'PA', papua_new_guinea: 'PG', rwanda: 'RW', tanzania: 'TZ', vietnam: 'VN', yemen: 'YE',
    };
    // 国旗の絵文字は、国の 2 文字の符号を地域指示記号（U+1F1E6 が A）に置き換えたもの。
    const flagOf = (code: string) => String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
    // 虹の旗は、白旗（U+1F3F3 U+FE0F）と虹（U+1F308）を U+200D でつないだ 1 つの絵文字。
    const rainbow = String.fromCodePoint(0x1f3f3, 0xfe0f, 0x200d, 0x1f308);
    for (const { id, flag } of COUNTRIES) expect(flag).toBe(id === 'blended' ? rainbow : flagOf(codes[id]));
    expect(Object.keys(codes)).toHaveLength(COUNTRIES.length - 1);
  });

  it('生産国は地域ごとに続けて五十音順で並び、地域のないブレンドが最後に来る', () => {
    const areas = [...new Set(COUNTRIES.map(({ area }) => area))];
    expect(areas).toEqual(['アフリカ・中東', '中南米', 'アジア・太平洋', null]);
    expect(COUNTRIES.map(({ id, area }) => [areas.indexOf(area), id])).toEqual([...COUNTRIES]
      .sort((a, b) => areas.indexOf(a.area) - areas.indexOf(b.area) || a.label.localeCompare(b.label, 'ja'))
      .map(({ id, area }) => [areas.indexOf(area), id]));
    expect(COUNTRIES.filter(({ area }) => area === null).map(({ id }) => id)).toEqual(['blended']);
  });

  it('識別子から選択肢を引き、選択肢にない値は例外にする', () => {
    expect(countryOf('kenya').label).toBe('ケニア');
    expect(roastOf('city').label).toBe('シティ');
    expect(() => countryOf('atlantis' as never)).toThrow(RangeError);
    expect(() => roastOf('raw' as never)).toThrow(RangeError);
  });
});
