import type { Bean, Brew } from '@/domain/types';
import { parseRecordId, spokenLap, spokenPour, recordEntries, recordEntry, recordForm, validateRecordForm } from './model';

const bean: Bean = {
  id: 1, name: 'ケニア', roaster: 'いつもの店', country: null, region: '', farm: '', variety: '',
  process: null, roast: null, priceJpy: null, notes: '', createdAt: 1, updatedAt: 1,
};
const brew: Brew = {
  id: 1, beanId: 1, startedAt: new Date(2026, 11, 20, 8, 5).getTime(), durationSec: 185,
  beanWeight: 15.5, waterWeight: 250, grind: null, waterTemp: null,
  pours: [{ time: 0, water: 50 }, { time: 30, water: 250 }],
  laps: [{ number: 1, seconds: 10, water: 50 }], notes: '朝の一杯\n少し冷ましてから', taste: null,
};

describe('記録の表示', () => {
  const now = new Date(2026, 11, 31, 23, 59).getTime();
  it('今年の記録は年を省いた短い日時にする', () => {
    expect(recordEntry(brew, bean, now)).toMatchObject({ date: '12/20 08:05', spokenDate: '12月20日 08:05' });
    expect(recordEntry({ ...brew, startedAt: new Date(2026, 0, 1, 0, 0).getTime() }, bean, now)).toMatchObject({ date: '1/1 00:00', spokenDate: '1月1日 00:00' });
  });
  it('年をまたいだ記録は年を付ける', () => {
    const newYear = new Date(2027, 0, 1, 0, 0).getTime();
    expect(recordEntry(brew, bean, newYear)).toMatchObject({ date: '2026/12/20 08:05', spokenDate: '2026年12月20日 08:05' });
    expect(recordEntry({ ...brew, startedAt: new Date(2024, 1, 29, 23, 59).getTime() }, bean, now)).toMatchObject({ date: '2024/2/29 23:59', spokenDate: '2024年2月29日 23:59' });
    expect(recordEntry({ ...brew, startedAt: new Date(2027, 0, 1, 0, 0).getTime() }, bean, now).date).toBe('2027/1/1 00:00');
  });
  it.each([NaN, Infinity, -Infinity, Number.MAX_VALUE])('不正な日時を代替値で表示しない: %s', (timestamp) => {
    expect(() => recordEntry({ ...brew, startedAt: timestamp }, bean)).toThrow(RangeError);
  });
  it('一覧の読み上げは豆量・湯量・総抽出時間だけをまとめる', () => {
    expect(recordEntry(brew, bean).summary).toBe('豆 15.5 g、湯 250 g、3:05');
    expect(recordEntry({ ...brew, durationSec: 0 }, bean).summary).toBe('豆 15.5 g、湯 250 g、0:00');
  });
  it('ラップの読み上げは、累計湯量の未記録と 0 を区別する', () => {
    expect(spokenLap({ number: 1, seconds: 65, water: null })).toBe('1:05');
    expect(spokenLap({ number: 2, seconds: 0, water: 0 })).toBe('0:00、累計 0 g');
    expect(spokenLap({ number: 3, seconds: 90, water: 150.5 })).toBe('1:30、累計 150.5 g');
  });
  it('予定の手順の読み上げは時刻と累計湯量', () => {
    expect(spokenPour({ time: 30, water: 50 })).toBe('0:30 で累計 50 g');
  });
  it('時刻の新しい順、同時刻なら id の大きい順にし、元の配列を変えない', () => {
    const original = [brew, { ...brew, id: 3, startedAt: brew.startedAt + 1 }, { ...brew, id: 2 }];
    const entries = recordEntries(original, [bean]);
    expect(entries.map((entry) => entry.brew.id)).toEqual([3, 2, 1]);
    expect(original.map((item) => item.id)).toEqual([1, 3, 2]);
    expect(entries[0].bean).toEqual(bean);
    expect(recordEntries([], [])).toEqual([]);
  });
  it('豆の登録順と独立して、抽出に対応する豆を結び付ける', () => {
    const otherBean = { ...bean, id: 2, name: 'エチオピア' };
    expect(recordEntries([brew], [otherBean, bean])[0].bean.name).toBe('ケニア');
  });
  it('味わい未記録・両軸 0・両軸の方向を区別する', () => {
    expect(recordEntry(brew, bean).taste).toBe('味わい未記録');
    expect(recordEntry({ ...brew, taste: { strength: 0, bias: 0 } }, bean).taste).toBe('ちょうどいい');
    expect(recordEntry({ ...brew, taste: { strength: 1, bias: -1 } }, bean).taste).toBe('濃い・酸味');
  });
  it('対応する豆がない記録を黙って除外しない', () => {
    expect(() => recordEntries([brew], [])).toThrow('豆が見つかりません');
    expect(() => recordEntry(brew, { ...bean, id: 2 })).toThrow('豆が正しくありません');
  });
});

describe('詳細での条件とメモの編集', () => {
  it('編集用の値を複製し、元の手順を変えない', () => {
    const form = recordForm(brew);
    expect(form.conditions.grind).toBe('');
    expect(form.notes).toBe(brew.notes);
    form.conditions.pours[0].water = '60';
    expect(brew.pours[0].water).toBe(50);
  });
  it('数値と任意項目を検証し、条件とメモだけを書き込み対象にする', () => {
    const form = recordForm(brew);
    const result = validateRecordForm({
      conditions: { ...form.conditions, beanWeight: '１６．５', grind: '0', waterTemp: '９２' },
      notes: '  改行を残す\n二行目  ',
    });
    expect(result).toEqual({ valid: true, edit: {
      beanWeight: 16.5, waterWeight: 250, grind: 0, waterTemp: 92,
      pours: brew.pours, notes: '  改行を残す\n二行目  ',
    } });
    expect(brew.taste).toBeNull();
    expect(brew.laps).toEqual([{ number: 1, seconds: 10, water: 50 }]);
  });
  it('任意項目と手順・メモを空に戻せる', () => {
    const form = recordForm({ ...brew, grind: 10, waterTemp: 92 });
    expect(validateRecordForm({ conditions: { ...form.conditions, grind: '', waterTemp: '', pours: [] }, notes: '' })).toEqual({
      valid: true, edit: { beanWeight: 15.5, waterWeight: 250, grind: null, waterTemp: null, pours: [], notes: '' },
    });
  });
  it('不正な条件を編集の保存値へ変換しない', () => {
    const form = recordForm(brew);
    expect(validateRecordForm({ ...form, conditions: { ...form.conditions, beanWeight: '0', waterTemp: '101' } })).toMatchObject({
      valid: false, errors: { beanWeight: expect.any(String), waterTemp: expect.any(String) },
    });
    expect(validateRecordForm({ ...form, conditions: { ...form.conditions, waterWeight: '100' } })).toMatchObject({
      valid: false, errors: { pours: expect.any(String) },
    });
  });
});

describe('詳細の記録番号', () => {
  it('正の安全な整数だけを受け取る', () => {
    expect(parseRecordId('12')).toBe(12);
  });
  it.each([undefined, [], ['1'], '', '0', '-1', '1.5', '1e2', '01', '１２', 'NaN', 'Infinity', '9007199254740992'])('不正な番号を拒否する: %j', (value) => {
    expect(() => parseRecordId(value)).toThrow('記録の一覧から開き直してください');
  });
});
