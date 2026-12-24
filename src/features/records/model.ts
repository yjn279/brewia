import { countryOf } from '@/domain/choices';
import { SELF_ID, tasteOf } from '@/domain/people';
import type { Bean, Brew, BrewEdit, NewBrew, Pour, Preset } from '@/domain/types';
import { defaultBeanId, defaultConditions, selectedPreset } from '@/logic/defaults';
import { pourIssue, type PourField, type PourIssue } from '@/logic/pours';
import { conditionFields, spokenWeights } from '@/components/conditions';
import { describeTaste, sameTaste } from '@/components/taste';
import { formatClock } from '@/logic/timer';
import { isWaiting, liveInvites } from './invite';

// bean は豆なしなら null。date と time は画面の短い日付と時刻、spokenDate は読み上げの日時、summary は豆量・湯量・総抽出時間の読み上げ、taste は自分の味わいの言い表し。
// spoken は一覧の行の読み上げ。「日時。豆の名前。ロースター。生産国。豆 x g、湯 y g、m:ss。味わい」で、豆なしは「豆なし」、総抽出時間を計っていなければ「未計測」。
export type RecordEntry = { brew: Brew; bean: Bean | null; date: string; time: string; spokenDate: string; summary: string; taste: string; spoken: string };

// 記録のタブの「追加」で足す抽出。開始時刻は押した時刻、総抽出時間は計っていない（null）、投目なし。豆と条件はタイマーと同じ初期値。
export function laterBrew(beans: readonly Bean[], brews: readonly Brew[], presets: readonly Preset[], startedAt: number): NewBrew {
  const beanId = defaultBeanId(beans, brews);
  return { ...defaultConditions(brews, beanId, selectedPreset(presets)), beanId, startedAt, durationSec: null, pours: [], notes: '' };
}

// 記録した日付と時刻を端末の現地時刻で示す。日付は、今年なら年を省き「12/20」、年が違えば「2025/12/20」。
function brewDates(timestamp: number, now: number): { date: string; time: string; spokenDate: string } {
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
    date: `${sameYear ? '' : `${year}/`}${month}/${day}`,
    time,
    spokenDate: `${sameYear ? '' : `${year}年`}${month}月${day}日 ${time}`,
  };
}

// 総抽出時間の表示「m:ss」と読み上げ。計っていない（null）ときは表示「-」、読み上げ「未計測」。
export const durationText = (seconds: number | null) => (seconds === null ? '-' : formatClock(seconds));
export const spokenDuration = (seconds: number | null) => (seconds === null ? '未計測' : formatClock(seconds));

function spokenBrew(brew: Brew): string {
  return `${spokenWeights(brew)}、${spokenDuration(brew.durationSec)}`;
}

export function recordEntry(brew: Brew, bean: Bean | null, now: number = Date.now()): RecordEntry {
  if (brew.beanId !== (bean?.id ?? null)) throw new Error('抽出に対応する豆が正しくありません。');
  const dates = brewDates(brew.startedAt, now);
  const summary = spokenBrew(brew);
  const taste = describeTaste(tasteOf(brew, SELF_ID));
  const spoken = [dates.spokenDate, ...(bean ? [bean.name, bean.roaster, bean.country && countryOf(bean.country).label].filter(Boolean) : ['豆なし']), summary, `味わい、${taste}`].join('。');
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

// 記録の画面で書いている内容。保存する内容と同じ形で、tastes は飲んだ人の並び（自分が先頭）。まだ味わいを選んでいない人（null）も含む。
export type RecordDraft = BrewEdit;

// 書き始めの下書き。いま保存されている内容に、未記録の自分と、期限内の招待の回答を待っている人も加える。
export function recordDraft(brew: Brew, now: number = Date.now()): RecordDraft {
  const { beanId, durationSec, beanWeight, waterWeight, grind, waterTemp, pours, notes } = brew;
  const waiting = liveInvites(brew, now).filter(isWaiting);
  const drinkers = new Set([SELF_ID, ...brew.tastes.map(({ personId }) => personId), ...waiting.map(({ personId }) => personId)]);
  return {
    beanId, durationSec, beanWeight, waterWeight, grind, waterTemp, pours, notes,
    tastes: [...drinkers].map((personId) => ({ personId, taste: tasteOf(brew, personId) })),
  };
}

export function parseRecordId(value: string | string[] | undefined): number {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('記録を指定する情報が正しくありません。記録の一覧から開き直してください。');
  }
  return Number(value);
}

// changed は保存済みの内容からの書き換えがあるか。edit は誤りがなければ保存する内容（味わいは書き換えた人だけ）、誤りがあれば null。issue は投目の並びの誤り。
export type RecordCheck = { changed: boolean; edit: BrewEdit | null; issue: PourIssue | null };

const samePours = (first: readonly Pour[], second: readonly Pour[]) =>
  first.length === second.length && first.every(({ start, end, water }, index) => start === second[index].start && end === second[index].end && water === second[index].water);

// 1 つの数字か文字の項目。投目と味わいは中身を見て比べる。
const plainFields = ['beanId', 'durationSec', ...conditionFields.map(({ field }) => field), 'notes'] as const;

// 保存前の抽出 before に向けて書いた下書きを、保存後の抽出 after に載せ替える。招待の回答を取り込んだときと、
// ほかの画面で確定した内容を読み直したときに使う。下書きで書き換えていない項目は保存後の値にし、書き換えた項目は残す。
// 投目は数字ごとに扱う。投目の数は書き換えで変わらないので、数が合わなければ例外。
// 味わいは人ごとに扱う。人の並びは下書きのままにし、保存後の抽出に加わった人は後ろに足す。
export function withSaved(draft: RecordDraft, before: Brew, after: Brew, now: number = Date.now()): RecordDraft {
  const original = recordDraft(before, now);
  const saved = recordDraft(after, now);
  if (draft.pours.length !== original.pours.length || saved.pours.length !== original.pours.length) {
    throw new Error('下書きと保存済みの抽出で、投目の数が合いません。');
  }
  const pours = draft.pours.map((pour, index): Pour => {
    const kept = <Field extends PourField>(field: Field) => (pour[field] === original.pours[index][field] ? saved.pours[index][field] : pour[field]);
    return { start: kept('start'), end: kept('end'), water: kept('water') };
  });
  const rewritten = Object.fromEntries(plainFields.filter((field) => draft[field] !== original[field]).map((field) => [field, draft[field]]));
  const entryOf = (tastes: RecordDraft['tastes'], id: number) => tastes.find(({ personId }) => personId === id);
  const tastes = draft.tastes.flatMap((item) => {
    if (!sameTaste(item.taste, tasteOf(before, item.personId))) return item;
    // 書き換えていない人は、保存後の味わいにする。保存で取り除かれていれば外し、下書きで足しただけの人は残す。
    return entryOf(saved.tastes, item.personId) ?? (entryOf(original.tastes, item.personId) ? [] : item);
  });
  return {
    ...saved,
    ...rewritten,
    pours,
    tastes: [...tastes, ...saved.tastes.filter(({ personId }) => !entryOf(draft.tastes, personId))],
  };
}

// 書いている内容を、保存済みの抽出と比べて検査する。
// 投目の並びは、投目（時刻か累計湯量）か湯量を書き換えたときだけ検査し、時刻の規則は時刻を書き換えたときだけ検査する。
// 保存済みの投目が並びの規則を満たさない記録でも、触れていない数字の規則には止められず、ほかの書き換えを保存できる。
export function checkRecord(brew: Brew, draft: RecordDraft): RecordCheck {
  const tastes = draft.tastes.filter(({ personId, taste }) => !sameTaste(taste, tasteOf(brew, personId)));
  const poursChanged = !samePours(draft.pours, brew.pours);
  const changed = plainFields.some((field) => draft[field] !== brew[field]) || poursChanged || tastes.length > 0;
  const times = draft.pours.some((pour, index) => pour.start !== brew.pours[index]?.start || pour.end !== brew.pours[index]?.end);
  const issue = poursChanged || draft.waterWeight !== brew.waterWeight ? pourIssue(draft.pours, draft.waterWeight, times) : null;
  return { changed, edit: issue === null ? { ...draft, tastes } : null, issue };
}
