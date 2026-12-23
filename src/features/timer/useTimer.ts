import { useCallback, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import * as Haptics from 'expo-haptics';
import SelfNameStorage from 'expo-sqlite/kv-store';
import * as db from '@/db';
import type { TimerSession } from '@/domain/types';
import { FIRST_POUR } from '@/logic/pours';
import { durationSeconds } from '@/logic/timer';
import { validateConditions, type ConditionField } from '@/components/conditions';
import { readSelfName } from '@/features/records/selfName';
import { useHoldPage, usePageLoad } from '@/components/TabPager';
import { advanceSession, applySuggestion, editCondition, prepareTimer, restoreTimer, type TimerState } from './model';
import { finishTimer, nextTimer, readTimer, SAVED_NOTICE } from './storage';

export function useTimer() {
  const [state, setState] = useState<TimerState>({ status: 'loading' });
  const current = useRef<TimerState>(state);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const queue = useRef(Promise.resolve());
  const pending = useRef(0);
  const update = useCallback((next: TimerState) => { current.current = next; setState(next); }, []);
  const report = useCallback((message: string, cause: unknown) => {
    console.error(message, cause);
    setError(message);
  }, []);
  const haptic = (kind: 'impact' | 'selection') => {
    const feedback = kind === 'impact' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) : Haptics.selectionAsync();
    void feedback.catch((cause: unknown) => report('触覚の反応を返せませんでした。', cause));
  };

  // 読み直しと書き込みを直列にし、途中の状態で次の操作を受け付けない。
  const enqueue = useCallback((operation: () => Promise<void>, failure: string) => {
    pending.current += 1;
    setBusy(true);
    queue.current = queue.current.then(async () => {
      setError(null);
      try { await operation(); }
      catch (cause) { report(failure, cause); }
      finally {
        pending.current -= 1;
        setBusy(pending.current > 0);
      }
    });
  }, [report]);

  const refresh = useCallback(() => {
    enqueue(async () => {
      setLoadFailed(true);
      update(restoreTimer(await readTimer(db), current.current));
      setLoadFailed(false);
    }, 'タイマーを読み込めませんでした。もう一度読み込んでください。');
  }, [enqueue, update]);

  usePageLoad(refresh);
  // 計測中は、注ぐ途中の手元のぶれでボタンが画面から消えないよう、スワイプでページを変えない。
  // 終了後の状態（抽出の確定と味の評価のページ）も、書いている途中に指が横へ動いたときに隣のタブへ移らないよう、同じくページを変えない。
  useHoldPage(state.status === 'running' || state.status === 'finished');

  const edit = (field: ConditionField, value: string) => {
    const next = editCondition(current.current, field, value);
    if (next !== current.current) update(next);
  };
  // id が null なら豆なし。
  const selectBean = (id: string | null) => {
    const value = current.current;
    if (pending.current || value.status !== 'ready') return;
    const bean = id === null ? null : value.beans.find((candidate) => String(candidate.id) === id);
    if (bean === undefined) throw new Error('選択した豆が見つかりません。');
    if ((bean?.id ?? null) === (value.bean?.id ?? null)) return;
    update(prepareTimer(value.beans, value.brews, bean));
    setError(null);
  };
  const apply = () => {
    const value = current.current;
    if (pending.current || value.status !== 'ready') return;
    const next = applySuggestion(value);
    if (next === value) return;
    update(next);
    haptic('selection');
    AccessibilityInfo.announceForAccessibility('提案を反映しました');
  };
  const start = () => {
    const value = current.current;
    if (pending.current || loadFailed || value.status !== 'ready') return;
    const result = validateConditions(value.form);
    if (!result.valid) return;
    // 開始は 1 投目の注ぎ始めを兼ねる。
    const session: TimerSession = { ...result.conditions, beanId: value.bean?.id ?? null, startedAt: Date.now(), pours: [FIRST_POUR] };
    enqueue(async () => {
      await db.saveTimerSession(session);
      update({ status: 'running', bean: value.bean, session, endedAt: null });
      haptic('impact');
    }, '計測の開始を保存できませんでした。もう一度開始してください。');
  };
  const pour = () => {
    const value = current.current;
    if (pending.current || loadFailed || value.status !== 'running' || value.endedAt !== null) return;
    const now = Date.now();
    enqueue(async () => {
      const session = advanceSession(value.session, now);
      await db.saveTimerSession(session);
      update({ ...value, session });
      haptic('selection');
    }, '投目を保存できませんでした。時刻を確認して、もう一度押してください。');
  };
  const finish = () => {
    const value = current.current;
    if (pending.current || loadFailed || value.status !== 'running') return;
    const endedAt = value.endedAt ?? Date.now();
    try { durationSeconds(value.session.startedAt, endedAt); }
    catch (cause) { report('終了時刻が開始時刻より前です。端末の日時を確認してください。', cause); return; }
    update({ ...value, endedAt });
    enqueue(async () => {
      const brew = await finishTimer(db, value.session, endedAt);
      haptic('impact');
      AccessibilityInfo.announceForAccessibility(SAVED_NOTICE);
      // 同じ画面のまま、保存した抽出の内容を直す抽出の確定にする。読み込めなければ「保存を再試行」で読み直す（抽出は開始時刻で見つかり、二重に保存しない）。
      const [guestNames, selfName] = await Promise.all([db.listGuestNames(), readSelfName(SelfNameStorage)]);
      update({ status: 'finished', bean: value.bean, brew, guestNames, selfName });
    }, '終了処理を完了できませんでした。「保存を再試行」または「もう一度読み込む」を押してください。');
  };
  // 終了後の状態から、次の一杯の用意に戻す。先に積まれた読み直しを待ってから、そのときの状態で決める。
  const next = () => {
    if (current.current.status !== 'finished') return;
    enqueue(async () => {
      setLoadFailed(true);
      update(await nextTimer(db, current.current));
      setLoadFailed(false);
    }, 'タイマーを読み込めませんでした。もう一度読み込んでください。');
  };
  return { state, busy, error, loadFailed, refresh, edit, selectBean, apply, start, pour, finish, next, report };
}
