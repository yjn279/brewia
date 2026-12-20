import type { Bean, Brew, BrewEdit, Lap, PourStep } from '@/domain/types';
import { conditionsForm, validateConditions, type ConditionsErrors, type ConditionsForm } from '@/components/conditions';
import { describeTaste } from '@/components/taste';
import { formatClock } from '@/logic/timer';

// date は画面の短い日時、spokenDate は読み上げの日時、summary は豆量・湯量・総抽出時間の読み上げ、taste は味わいの言い表し。
export type RecordEntry = { brew: Brew; bean: Bean; date: string; spokenDate: string; summary: string; taste: string };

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

function spokenBrew(brew: Brew): string {
  return `豆 ${brew.beanWeight} g、湯 ${brew.waterWeight} g、${formatClock(brew.durationSec)}`;
}

// ラップの読み上げの値。画面には番号・時刻・湯量だけを並べる。
export function spokenLap(lap: Lap): string {
  return `${formatClock(lap.seconds)}${lap.water === null ? '' : `、累計 ${lap.water} g`}`;
}

// 注湯の手順の読み上げの値。
export function spokenPour(pour: PourStep): string {
  return `${formatClock(pour.time)} で累計 ${pour.water} g`;
}

export function recordEntry(brew: Brew, bean: Bean, now: number = Date.now()): RecordEntry {
  if (brew.beanId !== bean.id) throw new Error('抽出に対応する豆が正しくありません。');
  return { brew, bean, ...brewDates(brew.startedAt, now), summary: spokenBrew(brew), taste: describeTaste(brew.taste) };
}

export function recordEntries(brews: readonly Brew[], beans: readonly Bean[], now: number = Date.now()): RecordEntry[] {
  const beansById = new Map(beans.map((bean) => [bean.id, bean]));
  return [...brews].sort((first, second) => second.startedAt - first.startedAt || second.id - first.id).map((brew) => {
    const bean = beansById.get(brew.beanId);
    if (!bean) throw new Error('抽出に対応する豆が見つかりません。');
    return recordEntry(brew, bean, now);
  });
}

export function parseRecordId(value: string | string[] | undefined): number {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('記録を指定する情報が正しくありません。記録の一覧から開き直してください。');
  }
  return Number(value);
}

export type RecordForm = { conditions: ConditionsForm; notes: string };
type RecordFormResult = { valid: true; edit: BrewEdit } | { valid: false; errors: ConditionsErrors };

export function recordForm(brew: Brew): RecordForm {
  return { conditions: conditionsForm(brew), notes: brew.notes };
}

export function validateRecordForm(form: RecordForm): RecordFormResult {
  const result = validateConditions(form.conditions);
  return result.valid ? { valid: true, edit: { ...result.conditions, notes: form.notes } } : result;
}
