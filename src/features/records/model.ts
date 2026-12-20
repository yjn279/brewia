import type { Bean, Brew, BrewEdit, Lap, PourStep } from '@/domain/types';
import { conditionsForm, validateConditions, type ConditionsErrors, type ConditionsForm } from '@/components/conditions';
import { describeTaste } from '@/components/taste';
import { formatClock } from '@/logic/timer';

export type RecordEntry = { brew: Brew; bean: Bean; date: string; summary: string; taste: string };

// 記録した時刻を端末の現地時刻で表示する。年を省かず、年をまたいでも区別できる。
export function formatBrewDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) throw new RangeError('抽出の日時が正しくありません。');
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function describeBrew(brew: Brew): string {
  return `豆 ${brew.beanWeight} g ／ 湯 ${brew.waterWeight} g ／ ${formatClock(brew.durationSec)}`;
}

export function describeLap(lap: Lap): string {
  return `経過 ${formatClock(lap.seconds)}${lap.water === null ? '' : ` ／ 累計 ${lap.water} g`}`;
}

export function describePour(pour: PourStep): string {
  return `経過 ${formatClock(pour.time)} で累計 ${pour.water} g`;
}

export function recordEntry(brew: Brew, bean: Bean): RecordEntry {
  if (brew.beanId !== bean.id) throw new Error('抽出に対応する豆が正しくありません。');
  return { brew, bean, date: formatBrewDate(brew.startedAt), summary: describeBrew(brew), taste: describeTaste(brew.taste) };
}

export function recordEntries(brews: readonly Brew[], beans: readonly Bean[]): RecordEntry[] {
  const beansById = new Map(beans.map((bean) => [bean.id, bean]));
  return [...brews].sort((first, second) => second.startedAt - first.startedAt || second.id - first.id).map((brew) => {
    const bean = beansById.get(brew.beanId);
    if (!bean) throw new Error('抽出に対応する豆が見つかりません。');
    return recordEntry(brew, bean);
  });
}

export function parseRecordId(value: string | string[] | undefined): number {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('記録を指定する情報が正しくありません。記録の一覧から開き直してください。');
  }
  return Number(value);
}

export type RecordForm = { conditions: ConditionsForm; notes: string };
export type RecordFormResult = { valid: true; edit: BrewEdit } | { valid: false; errors: ConditionsErrors };

export function recordForm(brew: Brew): RecordForm {
  return { conditions: conditionsForm(brew), notes: brew.notes };
}

export function validateRecordForm(form: RecordForm): RecordFormResult {
  const result = validateConditions(form.conditions);
  return result.valid ? { valid: true, edit: { ...result.conditions, notes: form.notes } } : result;
}
