import { sameNameIssue, SELF_ID } from '@/domain/people';
import type { Bean, Brew, Invite, PersonTaste, Taste } from '@/domain/types';
import { ALL_GEAR } from '@/logic/defaults';
import { checkRecord, durationText, laterBrew, parseRecordId, recordDraft, recordEntries, recordEntry, spokenDuration, withSaved, type RecordDraft } from './model';

const bean: Bean = {
  id: 1, name: 'ケニア', roaster: 'いつもの店', country: null, region: '', farm: '', variety: '',
  process: null, roast: null, priceJpy: null, notes: '', createdAt: 1, updatedAt: 1,
};
const brew: Brew = {
  id: 1, beanId: 1, startedAt: new Date(2026, 11, 20, 8, 5).getTime(), durationSec: 185,
  beanWeight: 15.5, waterWeight: 250, grind: null, waterTemp: null,
  pours: [{ start: 0, end: 20, water: 50 }, { start: 30, end: 45, water: 250 }],
  notes: '朝の一杯\n少し冷ましてから', tastes: [{ personId: 2, taste: { strength: -1, bias: 1 }, notes: '' }], invites: [],
};
const rated = (personId: number, taste: Taste, notes = ''): PersonTaste => ({ personId, taste, notes });

describe('記録の表示', () => {
  const now = new Date(2026, 11, 31, 23, 59).getTime();
  it('今年の記録は年を省いた短い日付にし、時刻は分ける', () => {
    expect(recordEntry(brew, bean, now)).toMatchObject({ date: '12/20', time: '08:05', spokenDate: '12月20日 08:05' });
    expect(recordEntry({ ...brew, startedAt: new Date(2026, 0, 1, 0, 0).getTime() }, bean, now)).toMatchObject({ date: '1/1', time: '00:00', spokenDate: '1月1日 00:00' });
  });
  it('年をまたいだ記録は年を付ける', () => {
    const newYear = new Date(2027, 0, 1, 0, 0).getTime();
    expect(recordEntry(brew, bean, newYear)).toMatchObject({ date: '2026/12/20', time: '08:05', spokenDate: '2026年12月20日 08:05' });
    expect(recordEntry({ ...brew, startedAt: new Date(2024, 1, 29, 23, 59).getTime() }, bean, now)).toMatchObject({ date: '2024/2/29', time: '23:59', spokenDate: '2024年2月29日 23:59' });
    expect(recordEntry({ ...brew, startedAt: new Date(2027, 0, 1, 0, 0).getTime() }, bean, now).date).toBe('2027/1/1');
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
    expect(recordEntry(brew, { ...bean, country: 'kenya' }, now).spoken).toContain('。いつもの店。ケニア。豆 15.5 g');
    const bare = { ...brew, beanId: null, beanWeight: null, waterWeight: null, tastes: [rated(SELF_ID, { strength: 1, bias: -1 })] };
    expect(recordEntry(bare, null, now).spoken).toBe('12月20日 08:05。豆なし。豆 未設定、湯 未設定、3:05。味わい、濃い、酸味');
  });
  it('味わいは自分の味わいだけを言い表す（未記録・両軸 0・両軸の方向を区別する）', () => {
    expect(recordEntry(brew, bean).taste).toBe('未記録');
    expect(recordEntry({ ...brew, tastes: [rated(SELF_ID, { strength: 0, bias: 0 })] }, bean).taste).toBe('どちらもちょうどいい');
    expect(recordEntry({ ...brew, tastes: [rated(2, { strength: 0, bias: 0 }), rated(SELF_ID, { strength: 1, bias: -1 })] }, bean).taste).toBe('濃い、酸味');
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
  const waters = (values: number[]) => draft.pours.map((pour, index) => ({ ...pour, water: values[index] }));

  const other = { personId: 2, taste: { strength: -1, bias: 1 } };

  it('下書きは自分を先頭に置き、未記録でも並べる', () => {
    expect(draft.tastes).toEqual([{ personId: SELF_ID, taste: null }, other]);
    expect(recordDraft({ ...brew, tastes: [...brew.tastes, rated(SELF_ID, taste)] }).tastes).toEqual([{ personId: SELF_ID, taste }, other]);
  });
  it('書き換えがなければ、誤りもなく、保存する味わいもない', () => {
    expect(check({})).toEqual({ changed: false, edit: { ...draft, tastes: [] }, issue: null });
  });
  it.each<[string, Partial<RecordDraft>]>([
    ['豆', { beanId: null }],
    ['総抽出時間', { durationSec: 190 }],
    ['総抽出時間を未計測に戻す', { durationSec: null }],
    ['条件', { grind: 12 }],
    ['投目の注ぎ始め', { pours: pourAt(1, { start: 25 }) }],
    ['投目の注ぎ終わり', { pours: pourAt(0, { end: 25 }) }],
    ['投目の累計湯量', { pours: waters([60, 250]) }],
    ['メモ', { notes: '' }],
    ['自分の味わい', { tastes: [{ personId: SELF_ID, taste }, other] }],
    ['ゲストの味わい', { tastes: [draft.tastes[0], { personId: 2, taste }] }],
    ['ゲストを取り除く（味わいを消す）', { tastes: [draft.tastes[0], { personId: 2, taste: null }] }],
    ['人を足して味わいを選ぶ', { tastes: [...draft.tastes, { personId: 3, taste }] }],
  ])('%sの書き換えを数える', (_, change) => {
    expect(check(change)).toMatchObject({ changed: true, edit: expect.any(Object) });
  });
  it('味わいを選んでいない人は書き換えに数えず、保存もしない', () => {
    expect(check({ tastes: [...draft.tastes, { personId: 3, taste: null }] })).toMatchObject({ changed: false, edit: { tastes: [] } });
  });
  it('すべてを 1 つの保存する内容にまとめ、味わいは書き換えた人だけにする', () => {
    const change = {
      beanId: null, durationSec: 160, beanWeight: 16.5, waterWeight: 300, grind: 0, waterTemp: 92,
      pours: [{ start: 0, end: 25, water: null }, { start: 40, end: null, water: 280 }], notes: '二行\nのメモ',
    };
    expect(check({ ...change, tastes: [{ personId: SELF_ID, taste }, other, { personId: 3, taste: null }] }).edit).toEqual({ ...change, tastes: [{ personId: SELF_ID, taste }] });
  });
  it('条件を未入力に戻せる', () => {
    const bare = { beanWeight: null, waterWeight: null, grind: null, waterTemp: null };
    const tested = { ...brew, pours: [], grind: 10, waterTemp: 92 };
    expect(checkRecord(tested, { ...recordDraft(tested), ...bare }).edit).toMatchObject(bare);
  });
  it.each<[string, Partial<RecordDraft>, number]>([
    ['0', { pours: waters([50, 0]) }, 1],
    ['前の投目より少ない', { pours: waters([200, 150]) }, 1],
    ['湯量より多い', { pours: waters([50, 260]) }, 1],
    ['湯量を減らして累計湯量を下回る', { waterWeight: 200 }, 1],
  ])('投目の累計湯量の誤り（%s）を、その投目の位置で返す', (_, change, index) => {
    expect(check(change)).toMatchObject({ edit: null, issue: { index, field: 'water', spoken: expect.stringContaining(`${index + 1} 投目の累計湯量`) } });
  });
  it.each<[string, Partial<RecordDraft>, number, 'start' | 'end']>([
    ['注ぎ終わりが注ぎ始めより前', { pours: pourAt(0, { end: 0, start: 10 }) }, 0, 'end'],
    ['注ぎ始めが前の投目の注ぎ始めより前', { pours: pourAt(1, { start: 0, end: 10 }) }, 1, 'start'],
    ['注ぎ始めが前の投目の注ぎ終わりより前', { pours: pourAt(1, { start: 15 }) }, 1, 'start'],
  ])('投目の時刻の誤り（%s）を、その投目のその数字で返し、保存しない', (_, change, index, field) => {
    expect(check(change)).toMatchObject({ changed: true, edit: null, issue: { index, field } });
  });
  it('計っていない総抽出時間は、入れれば書き換えに数えて保存する', () => {
    const unmeasured = { ...brew, durationSec: null };
    expect(checkRecord(unmeasured, recordDraft(unmeasured)).changed).toBe(false);
    expect(checkRecord(unmeasured, { ...recordDraft(unmeasured), durationSec: 150 })).toMatchObject({ changed: true, edit: { durationSec: 150 } });
  });
  it('時刻を直しても、書き換える前と同じ値なら書き換えに数えない', () => {
    expect(check({ durationSec: 185, pours: pourAt(0, { end: 20 }) }).changed).toBe(false);
  });
  it('移した記録の投目が並びの規則を満たさなくても、投目と湯量を変えなければ保存できる', () => {
    const migrated = { ...brew, pours: [{ start: 0, end: null, water: 300 }, { start: 20, end: null, water: 100 }] };
    const result = checkRecord(migrated, { ...recordDraft(migrated), notes: '' });
    expect(result).toMatchObject({ changed: true, issue: null });
    expect(result.edit?.pours).toEqual(migrated.pours);
    const migratedDraft = recordDraft(migrated);
    expect(checkRecord(migrated, { ...migratedDraft, pours: migratedDraft.pours.map((pour, index) => (index === 1 ? { ...pour, water: 320 } : pour)) }).edit).toBeNull();
  });
  it('保存済みの時刻が前後逆の記録は、時刻に触れなければ累計湯量と湯量も書き換えて保存でき、時刻を書き換えると前後逆の欄を誤りにする', () => {
    const reversed = { ...brew, pours: [{ start: 0, end: 40, water: 50 }, { start: 30, end: 45, water: 200 }] };
    const reversedDraft = recordDraft(reversed);
    const watered = checkRecord(reversed, {
      ...reversedDraft, waterWeight: 260, pours: reversedDraft.pours.map((pour, index) => (index === 1 ? { ...pour, water: 240 } : pour)),
    });
    expect(watered).toMatchObject({ changed: true, issue: null, edit: { waterWeight: 260, pours: [reversed.pours[0], { ...reversed.pours[1], water: 240 }] } });
    expect(checkRecord(reversed, { ...reversedDraft, pours: reversedDraft.pours.map((pour, index) => (index === 1 ? { ...pour, end: 50 } : pour)) }))
      .toMatchObject({ edit: null, issue: { index: 1, field: 'start' } });
  });
  it('画面に出る名前が同じ人がいれば、その誤りを返す。名前を決めていない自分は「自分」', () => {
    const people = [{ id: SELF_ID, name: '', counts: [] }, { id: 2, name: 'ゆい', counts: [] }];
    expect(sameNameIssue(people, 'ゆい')).toEqual({ text: '同じ名前', spoken: '「ゆい」はすでにいます。' });
    expect(sameNameIssue(people, '自分')).toMatchObject({ text: '同じ名前' });
    expect(sameNameIssue(people, 'はるか')).toBeNull();
  });
});

describe('招待を出しているあいだの下書き', () => {
  const taste = { strength: 1, bias: -1 };
  const retasted = { strength: 0, bias: 0 };
  const NOW = 5_000;
  const invite = (personId: number, extra: Partial<Invite> = {}): Invite =>
    ({ personId, id: String(personId).repeat(64), url: 'https://example.com/i#token', key: 'key', expiresAt: 10_000, receivedAt: 0, ...extra });
  const waiting: Brew = { ...brew, invites: [invite(4), invite(5)] };
  const idsOf = ({ tastes }: RecordDraft) => tastes.map(({ personId }) => personId);

  it('回答を待っている人を未記録で並びに加え、書き換えには数えない', () => {
    const draft = recordDraft(waiting, NOW);
    expect(draft.tastes).toEqual([{ personId: SELF_ID, taste: null }, { personId: 2, taste: brew.tastes[0].taste }, { personId: 4, taste: null }, { personId: 5, taste: null }]);
    expect(checkRecord(waiting, draft).changed).toBe(false);
  });

  it('期限が切れた人と、届いた味わいを消して取り除いた人は加えない。味わいのある人は 1 度だけ並べる', () => {
    expect(idsOf(recordDraft(waiting, 10_000))).toEqual([SELF_ID, 2]);
    expect(idsOf(recordDraft({ ...brew, invites: [invite(4, { receivedAt: 100 }), invite(2)] }, NOW))).toEqual([SELF_ID, 2]);
  });

  it('下書きで足した人に招待を出しても、並びと書きかけは変わらない', () => {
    const edited: RecordDraft = { ...recordDraft(brew, NOW), notes: '書きかけ', tastes: [...recordDraft(brew, NOW).tastes, { personId: 5, taste: null }, { personId: 4, taste }] };
    expect(withSaved(edited, brew, waiting, NOW)).toEqual(edited);
  });

  it('あとから招待した人の回答が先に届いても、並びは変わらず、その人の味わいだけが入る', () => {
    const after: Brew = { ...waiting, tastes: [...brew.tastes, rated(5, taste, '届いたメモ')], invites: [invite(4), invite(5, { receivedAt: 100 })] };
    const edited: RecordDraft = { ...recordDraft(waiting, NOW), notes: '書きかけ', tastes: recordDraft(waiting, NOW).tastes.map((item) => (item.personId === 2 ? { ...item, taste: retasted } : item)) };
    const next = withSaved(edited, waiting, after, NOW);
    expect(next).toEqual({ ...edited, tastes: [...edited.tastes.slice(0, 3), { personId: 5, taste }] });
    expect(checkRecord(after, next).edit?.tastes).toEqual([{ personId: 2, taste: retasted }]);
    expect(checkRecord(after, withSaved(recordDraft(waiting, NOW), waiting, after, NOW)).changed).toBe(false);
  });

  it('招待を取り消すと、待っていた人だけが並びから外れ、味わいを選んでいる人、届いている人、書きかけは残る', () => {
    const invited: Brew = { ...waiting, invites: [invite(2, { receivedAt: 100 }), ...waiting.invites] };
    const edited: RecordDraft = { ...recordDraft(invited, NOW), notes: '書きかけ', tastes: recordDraft(invited, NOW).tastes.map((item) => (item.personId === 5 ? { ...item, taste } : item)) };
    const cancelled = (...ids: number[]): Brew => ({ ...invited, invites: invited.invites.filter(({ personId }) => !ids.includes(personId)) });
    expect(withSaved(edited, invited, cancelled(4), NOW)).toEqual({ ...edited, tastes: edited.tastes.filter(({ personId }) => personId !== 4) });
    expect(withSaved(edited, invited, cancelled(5), NOW)).toEqual(edited);
    expect(withSaved(edited, invited, cancelled(2), NOW)).toEqual(edited);
  });

  it('開いているあいだに期限が切れても、待っていた人は並びに残る', () => {
    const draft = recordDraft(waiting, NOW);
    expect(withSaved(draft, waiting, waiting, 10_000)).toEqual(draft);
  });

  it('取り除いた人の書き直しが届いたら、並びの後ろに戻る', () => {
    const removed: Brew = { ...brew, invites: [invite(4, { receivedAt: 100 })] };
    const after: Brew = { ...removed, tastes: [...brew.tastes, rated(4, taste)], invites: [invite(4, { receivedAt: 200 })] };
    expect(withSaved(recordDraft(removed, NOW), removed, after, NOW).tastes.at(-1)).toEqual({ personId: 4, taste });
  });

  it('書き直しが届いた人は、下書きで触れていなければ新しい味わいにし、書き換えていれば残す', () => {
    const after = { ...brew, tastes: [rated(2, taste)] };
    expect(withSaved(recordDraft(brew), brew, after).tastes[1]).toEqual({ personId: 2, taste });
    const edited = { ...recordDraft(brew), tastes: [{ personId: SELF_ID, taste: null }, { personId: 2, taste: retasted }] };
    expect(withSaved(edited, brew, after).tastes[1]).toEqual({ personId: 2, taste: retasted });
  });

});

describe('ほかの画面で確定した内容の反映', () => {
  const taste = { strength: 1, bias: -1 };
  const after: Brew = { ...brew, grind: 5, notes: 'ほかで書いた', tastes: [rated(SELF_ID, taste)], pours: [{ start: 0, end: 20, water: 60 }, { start: 30, end: 45, water: 250 }] };

  it('書き換えていない項目は保存後の値にし、書き換えた項目は残す', () => {
    const edited: RecordDraft = { ...recordDraft(brew), notes: '書きかけ' };
    expect(withSaved(edited, brew, after)).toEqual({ ...recordDraft(after), notes: '書きかけ' });
    expect(withSaved(recordDraft(brew), brew, after)).toEqual(recordDraft(after));
  });
  it('総抽出時間と投目の時刻は、直していなければ保存後の値にし、直したものは残す', () => {
    const fixed: Brew = { ...brew, durationSec: 200, pours: [{ start: 0, end: 25, water: 50 }, { start: 35, end: 45, water: 250 }] };
    const untouched = withSaved(recordDraft(brew), brew, fixed);
    expect(untouched).toMatchObject({ durationSec: 200, pours: fixed.pours });
    const edited: RecordDraft = {
      ...recordDraft(brew), durationSec: 180,
      pours: [{ start: 0, end: 20, water: 50 }, { start: 40, end: 45, water: 250 }],
    };
    expect(withSaved(edited, brew, fixed)).toMatchObject({
      durationSec: 180,
      pours: [{ start: 0, end: 25, water: 50 }, { start: 40, end: 45, water: 250 }],
    });
  });
  it('保存済みの豆が消えて豆なしになると、選び直していなければ豆なしになり、書き換えには数えない。選び直した豆は残る', () => {
    const beanless = { ...brew, beanId: null };
    const dropped = withSaved(recordDraft(brew), brew, beanless);
    expect(dropped.beanId).toBeNull();
    expect(checkRecord(beanless, dropped).changed).toBe(false);
    expect(withSaved({ ...recordDraft(brew), beanId: 99 }, brew, beanless).beanId).toBe(99);
  });
  it('投目の数が合わなければ例外', () => {
    expect(() => withSaved(recordDraft(brew), brew, { ...brew, pours: [brew.pours[0]] })).toThrow('投目の数');
  });
  it('保存で取り除かれた人は、書き換えていなければ外し、書き換えていれば残す', () => {
    expect(withSaved(recordDraft(brew), brew, after).tastes).toEqual([{ personId: SELF_ID, taste }]);
    const edited = { ...recordDraft(brew), tastes: [{ personId: SELF_ID, taste: null }, { personId: 2, taste }] };
    expect(withSaved(edited, brew, after).tastes).toEqual([{ personId: SELF_ID, taste }, { personId: 2, taste }]);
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
    expect(laterBrew([bean], [brew], [], ALL_GEAR, 1000)).toEqual({
      beanId: 1, beanWeight: 15.5, waterWeight: 250, grind: null, waterTemp: null,
      startedAt: 1000, durationSec: null, pours: [], notes: '',
    });
  });
  it('抽出がなければ、条件はタイマーで選んでいるプリセットから', () => {
    const preset = { id: 1, name: 'いつもの', country: null, beanWeight: 18, waterWeight: 280, grind: null, waterTemp: 91, pours: [], selected: true };
    expect(laterBrew([bean], [], [preset], ALL_GEAR, 1000)).toMatchObject({ beanId: 1, beanWeight: 18, waterWeight: 280, grind: null, waterTemp: 91 });
    expect(laterBrew([bean], [], [preset], { grinder: true, thermometer: false }, 1000)).toMatchObject({ waterWeight: 280, waterTemp: null });
  });
  it('抽出も豆もなければ、豆なし・条件すべて未入力', () => {
    expect(laterBrew([], [], [], ALL_GEAR, 1000)).toEqual({
      beanId: null, beanWeight: null, waterWeight: null, grind: null, waterTemp: null,
      startedAt: 1000, durationSec: null, pours: [], notes: '',
    });
  });
});
