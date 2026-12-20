import type { Bean, Brew } from '@/domain/types';
import { brewEdit, parseRecordId, spokenPour, recordEntries, recordEntry, recordForm, validateRecordForm } from './model';

const bean: Bean = {
  id: 1, name: 'ケニア', roaster: 'いつもの店', country: null, region: '', farm: '', variety: '',
  process: null, roast: null, priceJpy: null, notes: '', createdAt: 1, updatedAt: 1,
};
const brew: Brew = {
  id: 1, beanId: 1, startedAt: new Date(2026, 11, 20, 8, 5).getTime(), durationSec: 185,
  beanWeight: 15.5, waterWeight: 250, grind: null, waterTemp: null,
  pours: [{ start: 0, end: 20, water: 50 }, { start: 30, end: 45, water: 250 }],
  notes: '朝の一杯\n少し冷ましてから', taste: null, guests: [{ name: 'ゲストA', taste: { strength: -1, bias: 1 } }],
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
  it('一覧の読み上げは豆量・湯量・総抽出時間だけをまとめ、未入力は「未設定」', () => {
    expect(recordEntry(brew, bean).summary).toBe('豆 15.5 g、湯 250 g、3:05');
    expect(recordEntry({ ...brew, durationSec: 0 }, bean).summary).toBe('豆 15.5 g、湯 250 g、0:00');
    expect(recordEntry({ ...brew, beanWeight: null, waterWeight: null }, bean).summary).toBe('豆 未設定、湯 未設定、3:05');
  });
  it('投目の読み上げは「m:ss から m:ss」、注ぎ終わりが未記録なら「m:ss から」、累計湯量があれば足す', () => {
    expect(spokenPour({ start: 0, end: 20, water: null })).toBe('0:00 から 0:20');
    expect(spokenPour({ start: 65, end: null, water: null })).toBe('1:05 から');
    expect(spokenPour({ start: 30, end: 90, water: 150.5 })).toBe('0:30 から 1:30、累計 150.5 g');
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
    expect(recordEntries([brew], [otherBean, bean])[0].bean?.name).toBe('ケニア');
  });
  it('豆なしの抽出は豆なしの記録になる', () => {
    const bare = { ...brew, id: 2, beanId: null };
    expect(recordEntries([bare, brew], [bean]).map((entry) => entry.bean)).toEqual([null, bean]);
    expect(() => recordEntry(bare, bean)).toThrow('豆が正しくありません');
  });
  it('味わいは自分の味わいだけを言い表す（未記録・両軸 0・両軸の方向を区別する）', () => {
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
  it('編集用の値は空欄で未入力を示す', () => {
    const form = recordForm(brew);
    expect(form.conditions.grind).toBe('');
    expect(form.notes).toBe(brew.notes);
  });
  it('数値と任意項目を検証し、条件とメモを書き換え、ほかは保存されている内容のまま', () => {
    const form = recordForm(brew);
    const result = validateRecordForm(brew, {
      conditions: { ...form.conditions, beanWeight: '１６．５', grind: '0', waterTemp: '９２' },
      notes: '  改行を残す\n二行目  ',
    });
    expect(result).toEqual({ valid: true, edit: {
      ...brewEdit(brew), beanWeight: 16.5, waterWeight: 250, grind: 0, waterTemp: 92, notes: '  改行を残す\n二行目  ',
    } });
  });
  it('条件とメモを空に戻せる', () => {
    const tested = { ...brew, grind: 10, waterTemp: 92 };
    const form = recordForm(tested);
    expect(validateRecordForm(tested, { conditions: { beanWeight: '', waterWeight: '', grind: '', waterTemp: '' }, notes: '' })).toEqual({
      valid: true, edit: { ...brewEdit(tested), beanWeight: null, waterWeight: null, grind: null, waterTemp: null, notes: '' },
    });
    expect(form.conditions.grind).toBe('10');
  });
  it('誤った条件を編集の保存値へ変換しない', () => {
    const form = recordForm(brew);
    expect(validateRecordForm(brew, { ...form, conditions: { ...form.conditions, beanWeight: '0', waterTemp: '101' } })).toMatchObject({
      valid: false, errors: { beanWeight: expect.any(String), waterTemp: expect.any(String) },
    });
    expect(validateRecordForm(brew, { ...form, conditions: { ...form.conditions, waterWeight: '100' } })).toMatchObject({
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
