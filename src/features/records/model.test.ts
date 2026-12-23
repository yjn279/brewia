import type { Bean, Brew } from '@/domain/types';
import { brewEdit, checkRecord, durationText, guestNameIssue, laterBrew, parseRecordId, recordDraft, recordEntries, recordEntry, selfNameIssue, spokenDuration, withSaved, type RecordDraft } from './model';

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
  it('総抽出時間を計っていない記録は、表示が「-」、読み上げが「未計測」', () => {
    expect(durationText(null)).toBe('-');
    expect(spokenDuration(null)).toBe('未計測');
    expect(durationText(185)).toBe('3:05');
    expect(spokenDuration(0)).toBe('0:00');
    const entry = recordEntry({ ...brew, durationSec: null }, bean);
    expect(entry.summary).toBe('豆 15.5 g、湯 250 g、未計測');
    expect(entry.spoken).toContain('豆 15.5 g、湯 250 g、未計測');
  });
  it('ロースターが空の豆は、読み上げで名前のあとにロースターを挟まない', () => {
    expect(recordEntry(brew, { ...bean, roaster: '' }).spoken).toContain(`。${bean.name}。豆 15.5 g`);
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
  it('一覧の行の読み上げは、日時・豆・条件・味わいをつなぎ、豆なしと未入力を言葉にする', () => {
    expect(recordEntry(brew, bean, now).spoken).toBe('12月20日 08:05。ケニア。いつもの店。豆 15.5 g、湯 250 g、3:05。味わい、未記録');
    const bare = { ...brew, beanId: null, beanWeight: null, waterWeight: null, taste: { strength: 1, bias: -1 } };
    expect(recordEntry(bare, null, now).spoken).toBe('12月20日 08:05。豆なし。豆 未設定、湯 未設定、3:05。味わい、濃い、酸味');
  });
  it('味わいは自分の味わいだけを言い表す（未記録・両軸 0・両軸の方向を区別する）', () => {
    expect(recordEntry(brew, bean).taste).toBe('未記録');
    expect(recordEntry({ ...brew, taste: { strength: 0, bias: 0 } }, bean).taste).toBe('どちらもちょうどいい');
    expect(recordEntry({ ...brew, taste: { strength: 1, bias: -1 } }, bean).taste).toBe('濃い、酸味');
  });
  it('対応する豆がない記録を黙って除外しない', () => {
    expect(() => recordEntries([brew], [])).toThrow('豆が見つかりません');
    expect(() => recordEntry(brew, { ...bean, id: 2 })).toThrow('豆が正しくありません');
  });
});

describe('記録の画面の検査', () => {
  const draft = recordDraft(brew);
  const check = (change: Partial<RecordDraft>) => checkRecord(brew, { ...draft, ...change });
  const taste = { strength: 1, bias: -1 };
  const pourAt = (index: number, change: Partial<RecordDraft['pours'][number]>) =>
    draft.pours.map((pour, position) => (position === index ? { ...pour, ...change } : pour));
  const waters = (values: string[]) => draft.pours.map((pour, index) => ({ ...pour, water: values[index] }));

  it('書き換えがなければ、誤りもなく保存する内容は保存済みと同じ', () => {
    expect(draft).toMatchObject({
      beanId: 1, duration: '3:05', notes: brew.notes, taste: null,
      pours: [{ start: '0:00', end: '0:20', water: '50' }, { start: '0:30', end: '0:45', water: '250' }],
    });
    expect(draft.conditions.grind).toBe('');
    expect(recordDraft({ ...brew, durationSec: null }).duration).toBe('');
    expect(check({})).toEqual({ changed: false, edit: brewEdit(brew), errors: { duration: null, conditions: {}, pour: null, guests: null } });
  });
  it.each<[string, Partial<RecordDraft>]>([
    ['豆', { beanId: null }],
    ['総抽出時間', { duration: '3:10' }],
    ['総抽出時間を空欄に戻す', { duration: '' }],
    ['条件', { conditions: { ...draft.conditions, grind: '12' } }],
    ['投目の注ぎ始め', { pours: pourAt(1, { start: '0:25' }) }],
    ['投目の注ぎ終わり', { pours: pourAt(0, { end: '0:25' }) }],
    ['投目の累計湯量', { pours: waters(['60', '250']) }],
    ['メモ', { notes: '' }],
    ['自分の味わい', { taste }],
    ['ゲストの味わい', { guests: [{ name: 'ゲストA', taste }] }],
    ['ゲストを取り除く（味わいを消す）', { guests: [{ name: 'ゲストA', taste: null }] }],
    ['ゲストを足して味わいを選ぶ', { guests: [...draft.guests, { name: 'ゲストB', taste }] }],
  ])('%sの書き換えを数える', (_, change) => {
    expect(check(change)).toMatchObject({ changed: true, edit: expect.any(Object) });
  });
  it('味わいを選んでいないゲストは書き換えに数えず、保存もしない', () => {
    const result = check({ guests: [...draft.guests, { name: 'ゲストB', taste: null }] });
    expect(result.changed).toBe(false);
    expect(result.edit?.guests).toEqual(brew.guests);
  });
  it('すべてを 1 つの保存する内容にまとめ、ゲストの名前の前後の空白を除く', () => {
    expect(check({
      beanId: null, duration: '2:40', conditions: { beanWeight: '１６．５', waterWeight: '300', grind: '0', waterTemp: '９２' },
      pours: [{ start: '0:00', end: '0:25', water: '' }, { start: '0:40', end: '', water: '280' }], notes: '二行\nのメモ',
      taste, guests: [{ name: ' ゲストA ', taste: { strength: 0, bias: 0 } }, { name: 'ゲストB', taste: null }],
    }).edit).toEqual({
      beanId: null, durationSec: 160, beanWeight: 16.5, waterWeight: 300, grind: 0, waterTemp: 92, notes: '二行\nのメモ', taste,
      pours: [{ start: 0, end: 25, water: null }, { start: 40, end: null, water: 280 }],
      guests: [{ name: 'ゲストA', taste: { strength: 0, bias: 0 } }],
    });
  });
  it('条件を空欄に戻せる', () => {
    const tested = { ...brew, pours: [], grind: 10, waterTemp: 92 };
    expect(checkRecord(tested, { ...recordDraft(tested), conditions: { beanWeight: '', waterWeight: '', grind: '', waterTemp: '' } }).edit).toMatchObject({
      beanWeight: null, waterWeight: null, grind: null, waterTemp: null,
    });
  });
  it('条件の誤りは欄ごとに返し、保存しない', () => {
    expect(check({ conditions: { ...draft.conditions, beanWeight: '0', waterTemp: '101' } })).toMatchObject({
      changed: true, edit: null, errors: { conditions: { beanWeight: { text: '0 より大きい数', spoken: '豆量は 0 より大きい数で入力してください。' }, waterTemp: { text: '1〜100 ℃', spoken: '湯温は 1〜100 ℃ で入力してください。' } } },
    });
  });
  it.each<[string, Partial<RecordDraft>, number]>([
    ['数でない', { pours: waters(['abc', '250']) }, 0],
    ['0', { pours: waters(['50', '0']) }, 1],
    ['前の投目より少ない', { pours: waters(['200', '150']) }, 1],
    ['湯量より多い', { pours: waters(['50', '260']) }, 1],
    ['湯量を減らして累計湯量を下回る', { conditions: { ...draft.conditions, waterWeight: '200' } }, 1],
  ])('投目の累計湯量の誤り（%s）を、その投目の位置で返す', (_, change, index) => {
    expect(check(change)).toMatchObject({ edit: null, errors: { pour: { index, field: 'water', text: expect.any(String), spoken: expect.stringContaining(`${index + 1} 投目の累計湯量`) } } });
  });
  it.each<[string, Partial<RecordDraft>, number, 'start' | 'end']>([
    ['注ぎ終わりが注ぎ始めより前', { pours: pourAt(0, { end: '0:00', start: '0:10' }) }, 0, 'end'],
    ['注ぎ始めが前の投目の注ぎ始めより前', { pours: pourAt(1, { start: '0:00', end: '0:10' }) }, 1, 'start'],
    ['注ぎ始めが前の投目の注ぎ終わりより前', { pours: pourAt(1, { start: '0:15' }) }, 1, 'start'],
    ['注ぎ始めが空欄', { pours: pourAt(1, { start: '' }) }, 1, 'start'],
    ['注ぎ終わりの秒が 60 以上', { pours: pourAt(1, { end: '0:75' }) }, 1, 'end'],
  ])('投目の時刻の誤り（%s）を、その投目のその数字で返し、保存しない', (_, change, index, field) => {
    expect(check(change)).toMatchObject({ changed: true, edit: null, errors: { pour: { index, field } } });
  });
  it('総抽出時間の秒が 60 以上なら誤りで保存しない。空欄は未計測として保存する', () => {
    expect(check({ duration: '3:75' })).toMatchObject({
      changed: true, edit: null, errors: { duration: { text: '秒は 59 まで', spoken: '総抽出時間は、秒を 59 までの「分:秒」で入力してください。' } },
    });
    expect(check({ duration: '' }).edit).toMatchObject({ durationSec: null });
    const unmeasured = { ...brew, durationSec: null };
    expect(checkRecord(unmeasured, { ...recordDraft(unmeasured), duration: '2:30' })).toMatchObject({ changed: true, edit: { durationSec: 150 } });
  });
  it('時刻を直しても、書き換える前と同じ値なら書き換えに数えない', () => {
    expect(check({ duration: '3:05', pours: pourAt(0, { end: '0:20' }) }).changed).toBe(false);
  });
  it('移した記録の投目が並びの規則を満たさなくても、投目と湯量を変えなければ保存できる', () => {
    const migrated = { ...brew, pours: [{ start: 0, end: null, water: 300 }, { start: 20, end: null, water: 100 }] };
    const result = checkRecord(migrated, { ...recordDraft(migrated), taste });
    expect(result).toMatchObject({ changed: true, errors: { pour: null } });
    expect(result.edit?.pours).toEqual(migrated.pours);
    const migratedDraft = recordDraft(migrated);
    expect(checkRecord(migrated, { ...migratedDraft, pours: migratedDraft.pours.map((pour, index) => (index === 1 ? { ...pour, water: '320' } : pour)) }).edit).toBeNull();
  });
  it('保存済みの時刻が前後逆の記録は、時刻に触れなければ累計湯量と湯量も書き換えて保存でき、時刻を書き換えると前後逆の欄を誤りにする', () => {
    const reversed = { ...brew, pours: [{ start: 0, end: 40, water: 50 }, { start: 30, end: 45, water: 200 }] };
    const reversedDraft = recordDraft(reversed);
    const watered = checkRecord(reversed, {
      ...reversedDraft, conditions: { ...reversedDraft.conditions, waterWeight: '260' }, pours: reversedDraft.pours.map((pour, index) => (index === 1 ? { ...pour, water: '240' } : pour)),
    });
    expect(watered).toMatchObject({ changed: true, errors: { pour: null }, edit: { waterWeight: 260, pours: [reversed.pours[0], { ...reversed.pours[1], water: 240 }] } });
    expect(checkRecord(reversed, { ...reversedDraft, pours: reversedDraft.pours.map((pour, index) => (index === 1 ? { ...pour, end: '0:50' } : pour)) }))
      .toMatchObject({ edit: null, errors: { pour: { index: 1, field: 'start' } } });
  });
  it('待っている人は確定しても受け渡し口ごと保存に残り、書き換えに数えない', () => {
    const share = { id: 'a'.repeat(64), key: 'k', expiresAt: 10_000 };
    const shared = { ...brew, guests: [...brew.guests, { name: 'ゲストB', taste: null, share }, { name: 'ゲストC', taste: null, notes: 'メモ C', share }] };
    const result = checkRecord(shared, { ...recordDraft(shared), taste });
    expect(result).toMatchObject({ changed: true, edit: { guests: shared.guests } });
    expect(checkRecord(shared, recordDraft(shared))).toMatchObject({ changed: false, edit: { guests: shared.guests } });
  });
  it('待っている人に手で味わいを入れると、受け渡し口を外して保存し、メモは残す', () => {
    const share = { id: 'a'.repeat(64), key: 'k', expiresAt: 10_000 };
    const shared = { ...brew, guests: [{ name: 'ゲストB', taste: null, notes: 'メモ B', share }] };
    const result = checkRecord(shared, { ...recordDraft(shared), guests: [{ ...shared.guests[0], taste }] });
    expect(result).toMatchObject({ changed: true });
    expect(result.edit?.guests).toEqual([{ name: 'ゲストB', taste, notes: 'メモ B' }]);
  });
  it('届いた人のメモは確定しても残る', () => {
    const received = { ...brew, guests: [{ name: 'ゲストA', taste, notes: 'メモ A' }] };
    expect(checkRecord(received, { ...recordDraft(received), notes: '' }).edit?.guests).toEqual(received.guests);
  });
  it('ゲストの名前の重なり（前後の空白を除いて）は保存しない', () => {
    expect(check({ guests: [{ name: 'ゲストA', taste }, { name: ' ゲストA', taste }] })).toMatchObject({ edit: null, errors: { guests: expect.any(String) } });
  });
  it('足そうとしているゲストの名前は、空と、自分の名前と、すでにいる名前を拒否する', () => {
    expect(guestNameIssue(draft.guests, '自分', 'ゲストB')).toBeNull();
    expect(guestNameIssue(draft.guests, '自分', '  ')).toEqual({ text: '未入力', spoken: '名前を入力してください。' });
    expect(guestNameIssue(draft.guests, '自分', ' ゲストA ')).toEqual({ text: '追加済み', spoken: '「ゲストA」はすでに飲んだ人にいます。' });
    expect(guestNameIssue(draft.guests, 'ゆう', ' ゆう')).toEqual({ text: '追加済み', spoken: '「ゆう」はすでに飲んだ人にいます。' });
  });
  it('決めようとしている自分の名前は、空を受け入れ、すでにいるゲストの名前を拒否する', () => {
    expect(selfNameIssue(draft.guests, 'ゆう')).toBeNull();
    expect(selfNameIssue(draft.guests, '  ')).toBeNull();
    expect(selfNameIssue(draft.guests, 'ゲストA ')).toEqual({ text: '追加済み', spoken: '「ゲストA」はすでに飲んだ人にいます。' });
  });
});

describe('1 人分の保存の反映', () => {
  const taste = { strength: 1, bias: -1 };
  const shareX = { id: 'a'.repeat(64), key: 'kx', expiresAt: 10_000 };
  const shareY = { id: 'b'.repeat(64), key: 'ky', expiresAt: 10_000 };

  it('入力を頼んだ人を保存済みにし、足した順と違う順に頼んでも書き換えに数えず、ほかの書き換えは残す', () => {
    const edited: RecordDraft = { ...recordDraft(brew), notes: '書きかけ', taste, guests: [...brew.guests, { name: 'X', taste: null }, { name: 'Y', taste: null }] };
    const afterY = { ...brew, guests: [...brew.guests, { name: 'Y', taste: null, share: shareY }] };
    const afterX = { ...afterY, guests: [...afterY.guests, { name: 'X', taste: null, share: shareX }] };
    const reflected = withSaved(withSaved(edited, brew, afterY), afterY, afterX);
    expect(reflected).toEqual({ ...edited, guests: afterX.guests });
    expect(checkRecord(afterX, reflected)).toMatchObject({ changed: true, edit: { notes: '書きかけ', taste, guests: afterX.guests } });
    expect(checkRecord(afterX, { ...reflected, notes: brew.notes, taste: null }).changed).toBe(false);
  });

  it('届いた人の味わいとメモを下書きに入れ、ほかの人の未確定の味わいは残す', () => {
    const before = { ...brew, guests: [...brew.guests, { name: 'X', taste: null, share: shareX }] };
    const after = { ...brew, guests: [...brew.guests, { name: 'X', taste, notes: 'X のメモ' }] };
    const edited: RecordDraft = { ...recordDraft(before), guests: [{ name: 'ゲストA', taste: { strength: 0, bias: 0 } }, { name: 'X', taste: null, share: shareX }] };
    const reflected = withSaved(edited, before, after);
    expect(reflected.guests).toEqual([{ name: 'ゲストA', taste: { strength: 0, bias: 0 } }, { name: 'X', taste, notes: 'X のメモ' }]);
    expect(checkRecord(after, { ...reflected, guests: recordDraft(after).guests }).changed).toBe(false);
    expect(checkRecord(after, reflected).edit?.guests).toEqual([{ name: 'ゲストA', taste: { strength: 0, bias: 0 } }, { name: 'X', taste, notes: 'X のメモ' }]);
  });
});

describe('ほかの画面で確定した内容の反映', () => {
  const taste = { strength: 1, bias: -1 };
  const after: Brew = { ...brew, grind: 5, notes: 'ほかで書いた', taste, pours: [{ start: 0, end: 20, water: 60 }, { start: 30, end: 45, water: 250 }], guests: [] };

  it('書き換えていない項目は保存後の値にし、書き換えた項目は残す', () => {
    const edited: RecordDraft = { ...recordDraft(brew), notes: '書きかけ' };
    expect(withSaved(edited, brew, after)).toEqual({ ...recordDraft(after), notes: '書きかけ' });
    expect(withSaved(recordDraft(brew), brew, after)).toEqual(recordDraft(after));
  });
  it('総抽出時間と投目の時刻は、直していなければ保存後の値にし、直したものは残す', () => {
    const fixed: Brew = { ...brew, durationSec: 200, pours: [{ start: 0, end: 25, water: 50 }, { start: 35, end: 45, water: 250 }] };
    const untouched = withSaved(recordDraft(brew), brew, fixed);
    expect(untouched).toMatchObject({ duration: '3:20', pours: recordDraft(fixed).pours });
    const edited: RecordDraft = {
      ...recordDraft(brew), duration: '3:00',
      pours: [{ start: '0:00', end: '0:20', water: '50' }, { start: '0:40', end: '0:45', water: '250' }],
    };
    expect(withSaved(edited, brew, fixed)).toMatchObject({
      duration: '3:00',
      pours: [{ start: '0:00', end: '0:25', water: '50' }, { start: '0:40', end: '0:45', water: '250' }],
    });
  });
  it('投目の数が合わなければ例外', () => {
    expect(() => withSaved(recordDraft(brew), brew, { ...brew, pours: [brew.pours[0]] })).toThrow('投目の数');
  });
  it('ゲストは、保存で足された人を入れ、取り除かれた人は書き換えていなければ外し、書き換えていれば残す', () => {
    const added = { ...brew, guests: [...brew.guests, { name: 'X', taste }] };
    expect(withSaved(recordDraft(brew), brew, added).guests).toEqual(added.guests);
    expect(withSaved(recordDraft(brew), brew, after).guests).toEqual([]);
    const retasted: RecordDraft = { ...recordDraft(brew), guests: [{ name: 'ゲストA', taste }] };
    expect(withSaved(retasted, brew, after).guests).toEqual([{ name: 'ゲストA', taste }]);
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

describe('あとから足す記録', () => {
  it('総抽出時間は null、投目なし。豆と条件は直近の抽出から', () => {
    expect(laterBrew([bean], [brew], 1000)).toEqual({
      beanId: 1, beanWeight: 15.5, waterWeight: 250, grind: null, waterTemp: null,
      startedAt: 1000, durationSec: null, pours: [], notes: '',
    });
  });
  it('抽出も豆もなければ、豆なし・条件すべて未入力', () => {
    expect(laterBrew([], [], 1000)).toEqual({
      beanId: null, beanWeight: null, waterWeight: null, grind: null, waterTemp: null,
      startedAt: 1000, durationSec: null, pours: [], notes: '',
    });
  });
});
