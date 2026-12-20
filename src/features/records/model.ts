import type { Bean, Brew, BrewEdit, Pour } from '@/domain/types';
import { conditionsForm, validateConditions, type ConditionsErrors, type ConditionsForm } from '@/components/conditions';
import { describeTaste } from '@/components/taste';
import { pourIssue } from '@/logic/pours';
import { formatClock } from '@/logic/timer';

// bean は豆なしなら null。date は画面の短い日時、spokenDate は読み上げの日時、summary は豆量・湯量・総抽出時間の読み上げ、taste は自分の味わいの言い表し。
export type RecordEntry = { brew: Brew; bean: Bean | null; date: string; spokenDate: string; summary: string; taste: string };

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

function spokenBrew(brew: Brew): string {
  return `${spokenWeight('豆', brew.beanWeight)}、${spokenWeight('湯', brew.waterWeight)}、${formatClock(brew.durationSec)}`;
}

// 投目の読み上げの値。「m:ss から m:ss」、注ぎ終わりが未記録なら「m:ss から」。累計湯量があれば「、累計 x g」を足す。
export function spokenPour(pour: Pour): string {
  const span = `${formatClock(pour.start)} から${pour.end === null ? '' : ` ${formatClock(pour.end)}`}`;
  return `${span}${pour.water === null ? '' : `、累計 ${pour.water} g`}`;
}

export function recordEntry(brew: Brew, bean: Bean | null, now: number = Date.now()): RecordEntry {
  if (brew.beanId !== (bean?.id ?? null)) throw new Error('抽出に対応する豆が正しくありません。');
  return { brew, bean, ...brewDates(brew.startedAt, now), summary: spokenBrew(brew), taste: describeTaste(brew.taste) };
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
    beanId: brew.beanId, beanWeight: brew.beanWeight, waterWeight: brew.waterWeight, grind: brew.grind, waterTemp: brew.waterTemp,
    pours: brew.pours, notes: brew.notes, taste: brew.taste, guests: brew.guests,
  };
}

export function parseRecordId(value: string | string[] | undefined): number {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('記録を指定する情報が正しくありません。記録の一覧から開き直してください。');
  }
  return Number(value);
}

export type RecordForm = { conditions: ConditionsForm; notes: string };
type RecordErrors = ConditionsErrors & { pours?: string };
type RecordFormResult = { valid: true; edit: BrewEdit } | { valid: false; errors: RecordErrors };

export function recordForm(brew: Brew): RecordForm {
  return { conditions: conditionsForm(brew), notes: brew.notes };
}

// 条件とメモを書き換えた内容にする。投目の累計湯量は新しい湯量以下でなければならない。
export function validateRecordForm(brew: Brew, form: RecordForm): RecordFormResult {
  const result = validateConditions(form.conditions);
  if (!result.valid) return result;
  const issue = pourIssue(brew.pours, result.conditions.waterWeight);
  if (issue) return { valid: false, errors: { pours: issue.message } };
  return { valid: true, edit: { ...brewEdit(brew), ...result.conditions, notes: form.notes } };
}
