import type { Bean, Brew, BrewEdit, Guest, InputIssue, NewBrew, Pour, Taste } from '@/domain/types';
import { defaultBeanId, defaultConditions } from '@/logic/defaults';
import type { PourIssue } from '@/logic/pours';
import { conditionsForm, pourForms, validateConditions, validatePours, type ConditionsErrors, type ConditionsForm, type PourForm } from '@/components/conditions';
import { describeTaste, sameTaste } from '@/components/taste';
import { clockText, formatClock, parseClock } from '@/logic/timer';

// bean は豆なしなら null。date は画面の短い日時、spokenDate は読み上げの日時、summary は豆量・湯量・総抽出時間の読み上げ、taste は自分の味わいの言い表し。
// spoken は一覧の行の読み上げ。「日時。豆の名前。ロースター。豆 x g、湯 y g、m:ss。味わい」で、豆なしは「豆なし」、総抽出時間を計っていなければ「未計測」。
export type RecordEntry = { brew: Brew; bean: Bean | null; date: string; spokenDate: string; summary: string; taste: string; spoken: string };

// 記録のタブの「追加」で足す抽出。開始時刻は押した時刻、総抽出時間は計っていない（null）、投目なし。豆と条件はタイマーと同じ初期値。
export function laterBrew(beans: readonly Bean[], brews: readonly Brew[], startedAt: number): NewBrew {
  const beanId = defaultBeanId(beans, brews);
  return { ...defaultConditions(brews, beanId), beanId, startedAt, durationSec: null, pours: [], notes: '' };
}

// 記録した時刻を端末の現地時刻で示す。今年なら年を省き「12/20 15:48」、年が違えば「2025/12/20 15:48」。
function brewDates(timestamp: number, now: number): { date: string; spokenDate: string } {
  const date = new Date(timestamp);
  const today = new Date(now);
  if (!Number.isFinite(date.getTime())) throw new RangeError('抽出の日時が正しくありません。');
  if (!Number.isFinite(today.getTime())) throw new RangeError('現在の日時が正しくありません。');
  const pad = (value: number) => String(value).padStart(2, '0');
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const sameYear = year === today.getFullYear();
  return {
    date: `${sameYear ? '' : `${year}/`}${month}/${day} ${time}`,
    spokenDate: `${sameYear ? '' : `${year}年`}${month}月${day}日 ${time}`,
  };
}

const spokenWeight = (label: string, value: number | null) => `${label} ${value === null ? '未設定' : `${value} g`}`;

// 総抽出時間の表示「m:ss」と読み上げ。計っていない（null）ときは表示「-」、読み上げ「未計測」。
export const durationText = (seconds: number | null) => (seconds === null ? '-' : formatClock(seconds));
export const spokenDuration = (seconds: number | null) => (seconds === null ? '未計測' : formatClock(seconds));

function spokenBrew(brew: Brew): string {
  return `${spokenWeight('豆', brew.beanWeight)}、${spokenWeight('湯', brew.waterWeight)}、${spokenDuration(brew.durationSec)}`;
}

// 投目の読み上げの値。「m:ss から m:ss」、注ぎ終わりが未記録なら「m:ss から」。累計湯量があれば「、累計 x g」を足す。
export function spokenPour(pour: Pour): string {
  const span = `${formatClock(pour.start)} から${pour.end === null ? '' : ` ${formatClock(pour.end)}`}`;
  return `${span}${pour.water === null ? '' : `、累計 ${pour.water} g`}`;
}

export function recordEntry(brew: Brew, bean: Bean | null, now: number = Date.now()): RecordEntry {
  if (brew.beanId !== (bean?.id ?? null)) throw new Error('抽出に対応する豆が正しくありません。');
  const dates = brewDates(brew.startedAt, now);
  const summary = spokenBrew(brew);
  const taste = describeTaste(brew.taste);
  const spoken = [dates.spokenDate, ...(bean ? [bean.name, bean.roaster].filter(Boolean) : ['豆なし']), summary, taste].join('。');
  return { brew, bean, ...dates, summary, taste, spoken };
}

export function recordEntries(brews: readonly Brew[], beans: readonly Bean[], now: number = Date.now()): RecordEntry[] {
  const beansById = new Map(beans.map((bean) => [bean.id, bean]));
  return [...brews].sort((first, second) => second.startedAt - first.startedAt || second.id - first.id).map((brew) => {
    if (brew.beanId === null) return recordEntry(brew, null, now);
    const bean = beansById.get(brew.beanId);
    if (!bean) throw new Error('抽出に対応する豆が見つかりません。');
    return recordEntry(brew, bean, now);
  });
}

// 記録の書き換えの元になる、いま保存されている内容。
export function brewEdit(brew: Brew): BrewEdit {
  return {
    beanId: brew.beanId, durationSec: brew.durationSec, beanWeight: brew.beanWeight, waterWeight: brew.waterWeight, grind: brew.grind, waterTemp: brew.waterTemp,
    pours: brew.pours, notes: brew.notes, taste: brew.taste, guests: brew.guests,
  };
}

export function parseRecordId(value: string | string[] | undefined): number {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('記録を指定する情報が正しくありません。記録の一覧から開き直してください。');
  }
  return Number(value);
}

// 記録の画面で書いている内容。欄は入力のままの文字で、duration は総抽出時間の「分:秒」（未計測は空欄）。guests は飲んだ人の行に並ぶゲストで、味わいを選んでいないゲスト（taste が null）を含み、
// 受け取ったメモと入力を頼んだ受け渡し口を持ち回る。
export type RecordDraft = {
  beanId: number | null; duration: string; conditions: ConditionsForm; pours: PourForm[]; notes: string; taste: Taste | null; guests: Guest[];
};
export type RecordErrors = { duration: InputIssue | null; conditions: ConditionsErrors; pour: PourIssue | null; guests: string | null };
// changed は保存済みの内容からの書き換えがあるか。edit は誤りがなければ保存する内容、誤りがあれば null。
export type RecordCheck = { changed: boolean; edit: BrewEdit | null; errors: RecordErrors };

export function recordDraft(brew: Brew): RecordDraft {
  return {
    beanId: brew.beanId, duration: clockText(brew.durationSec), conditions: conditionsForm(brew), pours: pourForms(brew.pours), notes: brew.notes,
    taste: brew.taste, guests: brew.guests.map((guest) => ({ ...guest })),
  };
}

// 保存するゲスト。味わいがあれば入力を頼んだ受け渡し口を外して保存し（以後は受け取りに行かない）、
// 味わいがなく受け渡し口があれば待っている人として保存し、どちらもなければ保存しない。メモは保つ。
function savedGuests(guests: readonly Guest[]): Guest[] {
  return guests.flatMap(({ name, taste, notes, share }): Guest[] => {
    const kept = { name: name.trim(), ...(notes === undefined ? {} : { notes }) };
    if (taste !== null) return [{ ...kept, taste }];
    return share === undefined ? [] : [{ ...kept, taste: null, share }];
  });
}

const sameGuest = (first: Guest, second: Guest) =>
  first.name === second.name && sameTaste(first.taste, second.taste) && first.notes === second.notes && first.share?.id === second.share?.id;

const sameGuests = (first: readonly Guest[], second: readonly Guest[]) =>
  first.length === second.length && first.every((guest, index) => sameGuest(guest, second[index]));

const samePour = (first: PourForm, second: PourForm) => first.start === second.start && first.end === second.end && first.water === second.water;

const samePours = (first: readonly PourForm[], second: readonly PourForm[]) =>
  first.length === second.length && first.every((pour, index) => samePour(pour, second[index]));

const pourFields = ['start', 'end', 'water'] as const;

// 保存前の抽出 before に向けて書いた下書きを、保存後の抽出 after に載せ替える。ゲスト 1 人分の保存（入力を頼んだとき、届いたとき）と、
// ほかの画面で確定した内容の読み直しのあとに使う。下書きで書き換えていない項目は保存後の値にし、書き換えた項目は残す。
// 投目は数字ごとに扱う。投目の数は書き換えで変わらないので、数が合わなければ例外。
// ゲストは 1 人ずつ扱い、保存で変わった人は保存後の内容、保存で取り除かれた人は下書きで書き換えていなければ外す。
// 並びは保存後の並び（保存していない人は後ろ）にそろえる。
export function withSaved(draft: RecordDraft, before: Brew, after: Brew): RecordDraft {
  const original = recordDraft(before);
  const saved = recordDraft(after);
  const conditions = { ...draft.conditions };
  for (const field of Object.keys(original.conditions) as (keyof ConditionsForm)[]) {
    if (draft.conditions[field] === original.conditions[field]) conditions[field] = saved.conditions[field];
  }
  if (draft.pours.length !== original.pours.length || saved.pours.length !== original.pours.length) {
    throw new Error('下書きと保存済みの抽出で、投目の数が合いません。');
  }
  const pours = draft.pours.map((pour, index) => {
    const next = { ...pour };
    for (const field of pourFields) {
      if (pour[field] === original.pours[index][field]) next[field] = saved.pours[index][field];
    }
    return next;
  });
  const savedGuests = after.guests.map((guest) => {
    const previous = before.guests.find((candidate) => candidate.name === guest.name);
    const current = draft.guests.find((candidate) => candidate.name.trim() === guest.name);
    return current !== undefined && previous !== undefined && sameGuest(previous, guest) ? current : { ...guest };
  });
  const unsaved = draft.guests.filter((guest) => {
    const name = guest.name.trim();
    if (after.guests.some((candidate) => candidate.name === name)) return false;
    const previous = before.guests.find((candidate) => candidate.name === name);
    return previous === undefined || !sameGuest(previous, guest);
  });
  return {
    beanId: draft.beanId === original.beanId ? saved.beanId : draft.beanId,
    duration: draft.duration === original.duration ? saved.duration : draft.duration,
    conditions,
    pours,
    notes: draft.notes === original.notes ? saved.notes : draft.notes,
    taste: sameTaste(draft.taste, original.taste) ? saved.taste : draft.taste,
    guests: [...savedGuests, ...unsaved],
  };
}

const takenIssue = (name: string): InputIssue => ({ text: '追加済み', spoken: `「${name}」はすでに飲んだ人にいます。` });

// 足そうとしているゲストの名前の誤り。空か、自分の名前（self）か、同じ抽出にすでにいる名前なら理由を返す。
export function guestNameIssue(guests: readonly Guest[], self: string, name: string): InputIssue | null {
  const trimmed = name.trim();
  if (trimmed === '') return { text: '未入力', spoken: '名前を入力してください。' };
  if (trimmed === self || guests.some((guest) => guest.name.trim() === trimmed)) return takenIssue(trimmed);
  return null;
}

// 決めようとしている自分の名前の誤り。同じ抽出にいるゲストの名前なら理由を返す。空は「自分」に戻すので誤りではない。
export function selfNameIssue(guests: readonly Guest[], name: string): InputIssue | null {
  const trimmed = name.trim();
  if (trimmed !== '' && guests.some((guest) => guest.name.trim() === trimmed)) return takenIssue(trimmed);
  return null;
}

// 書いている内容を、保存済みの抽出と比べて検査する。
// 投目の並びは、投目（時刻か累計湯量）か湯量を書き換えたときだけ検査する。移した記録が並びの規則を満たさなくても、ほかの書き換えは保存できる。
export function checkRecord(brew: Brew, draft: RecordDraft): RecordCheck {
  const initial = recordDraft(brew);
  const guests = savedGuests(draft.guests);
  const changed = draft.beanId !== brew.beanId || draft.duration !== initial.duration
    || (Object.keys(initial.conditions) as (keyof ConditionsForm)[]).some((field) => draft.conditions[field] !== initial.conditions[field])
    || !samePours(draft.pours, initial.pours) || draft.notes !== brew.notes
    || !sameTaste(draft.taste, brew.taste) || !sameGuests(guests, brew.guests);
  const errors: RecordErrors = { duration: null, conditions: {}, pour: null, guests: null };
  const durationSec = parseClock(draft.duration);
  if (Number.isNaN(durationSec)) errors.duration = { text: '秒は 59 まで', spoken: '総抽出時間は、秒を 59 までの「分:秒」で入力してください。' };
  const conditions = validateConditions(draft.conditions);
  if (!conditions.valid) errors.conditions = conditions.errors;
  const names = guests.map((guest) => guest.name);
  if (names.some((name) => name === '')) errors.guests = 'ゲストの名前を入力してください。';
  else if (new Set(names).size !== names.length) errors.guests = 'ゲストの名前が重なっています。';
  let pours = brew.pours;
  if (conditions.valid) {
    const poursTouched = !samePours(draft.pours, initial.pours) || conditions.conditions.waterWeight !== brew.waterWeight;
    if (poursTouched) {
      const result = validatePours(draft.pours, conditions.conditions.waterWeight);
      if (result.valid) pours = result.pours;
      else errors.pour = result.issue;
    }
  }
  if (errors.duration !== null || !conditions.valid || errors.pour !== null || errors.guests !== null) return { changed, edit: null, errors };
  return {
    changed, errors,
    edit: { ...conditions.conditions, beanId: draft.beanId, durationSec, pours, notes: draft.notes, taste: draft.taste, guests },
  };
}
