import { useCallback, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as db from '@/db';
import type { Taste, TimerSession } from '@/domain/types';
import { FIRST_POUR } from '@/logic/pours';
import { durationSeconds } from '@/logic/timer';
import { validateConditions, type ConditionsForm } from '@/components/conditions';
import { describeTaste } from '@/components/taste';
import { advanceSession, applySuggestion, prepareTimer, previousBrew, restoreTimer, type TimerState } from './model';
import { finishTimer, readTimer, SAVED_NOTICE } from './storage';

export function useTimer() {
  const [state, setState] = useState<TimerState>({ status: 'loading' });
  const current = useRef<TimerState>(state);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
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
      const { snapshot, notice: restoredNotice } = await readTimer(db);
      update(restoreTimer(snapshot, current.current));
      setLoadFailed(false);
      if (restoredNotice) setNotice(restoredNotice);
    }, 'タイマーを読み込めませんでした。もう一度読み込んでください。');
  }, [enqueue, update]);

  useFocusEffect(useCallback(() => {
    refresh();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]));

  const edit = (form: ConditionsForm) => {
    const value = current.current;
    if (pending.current || value.status !== 'ready') return;
    update({ ...value, form });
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
    setNotice(null);
  };
  const apply = () => {
    const value = current.current;
    if (pending.current || value.status !== 'ready') return;
    const next = applySuggestion(value);
    if (next !== value) { update(next); haptic('selection'); }
  };
  const start = () => {
    const value = current.current;
    if (pending.current || loadFailed || value.status !== 'ready') return;
    const result = validateConditions(value.form);
    if (!result.valid) { setError('抽出条件の入力を確認してください。'); return; }
    // 開始は 1 投目の注ぎ始めを兼ねる。
    const session: TimerSession = { ...result.conditions, beanId: value.bean?.id ?? null, startedAt: Date.now(), pours: [FIRST_POUR] };
    enqueue(async () => {
      await db.saveTimerSession(session);
      update({ status: 'running', bean: value.bean, session, endedAt: null });
      setNotice(null);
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
      await finishTimer(db, value.session, endedAt);
      setNotice(SAVED_NOTICE);
      haptic('impact');
      AccessibilityInfo.announceForAccessibility(SAVED_NOTICE);
      // 保存完了後の読み込み失敗では、再度終了できないようにする。
      setLoadFailed(true);
      const { snapshot } = await readTimer(db);
      update(restoreTimer(snapshot));
      setLoadFailed(false);
    }, '終了処理を完了できませんでした。「保存を再試行」または「もう一度読み込む」を押してください。');
  };
  const saveTaste = (taste: Taste) => {
    const value = current.current;
    if (pending.current || loadFailed || value.status !== 'ready') return;
    const brew = previousBrew(value);
    if (!brew || brew.taste !== null) return;
    enqueue(async () => {
      const saved = await db.setBrewTaste(brew.id, taste);
      update({ ...value, brews: value.brews.map((candidate) => candidate.id === saved.id ? saved : candidate) });
      setNotice(null);
      haptic('selection');
      AccessibilityInfo.announceForAccessibility(`前回の味わい、${describeTaste(taste)}を記録しました`);
    }, '味わいを保存できませんでした。もう一度図をタップしてください。');
  };

  return { state, busy, error, loadFailed, notice, refresh, edit, selectBean, apply, start, pour, finish, saveTaste, report };
}
