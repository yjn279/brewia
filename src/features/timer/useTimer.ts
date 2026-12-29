import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as db from '@/db';
import type { Bean } from '@/domain/types';
import { selectedPreset } from '@/logic/defaults';
import { durationSeconds } from '@/logic/timer';
import type { ConditionField } from '@/components/conditions';
import { failed } from '@/components/dialog';
import { decideGear, gearAnswer, useGearAnswer } from '@/components/gear';
import { haptic } from '@/components/haptic';
import { useHoldImport } from '@/components/imports';
import { finishTip, loadTips } from '@/components/tips';
import { usePageLoad } from '@/components/usePageLoad';
import { advanceSession, applySuggestion, chooseBean, choosePreset, editCondition, knownTips, pourTip, prepareTimer, restoreTimer, startSession, type TimerState } from './model';
import { abandonTimer, finishTimer, nextTimer, readTimer, resumeTimer, SAVED_NOTICE } from './storage';

// タイマーが読み書きする、端末の中のデータ。
const storage = { ...db, decideGear };

export function useTimer() {
  const [state, setState] = useState<TimerState>({ status: 'loading' });
  const current = useRef<TimerState>(state);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const queue = useRef(Promise.resolve());
  const pending = useRef(0);
  const update = useCallback((next: TimerState) => { current.current = next; setState(next); }, []);

  // 読み直しと書き込みを直列にし、途中の状態で次の操作を受け付けない。失敗は onFail が受け取る。
  const enqueue = useCallback((operation: () => Promise<void>, onFail: (cause: unknown) => void) => {
    pending.current += 1;
    setBusy(true);
    queue.current = queue.current.then(async () => {
      try { await operation(); }
      catch (cause) { onFail(cause); }
      finally {
        pending.current -= 1;
        setBusy(pending.current > 0);
      }
    });
  }, []);

  // 端末から読んだ状態にする。読めなければ、次に読めるまで計測の操作を受け付けない。
  const load = useCallback((read: () => Promise<TimerState>) => {
    enqueue(async () => {
      update(await read());
      setLoadFailed(false);
    }, (cause) => {
      console.error('タイマーを読み込めませんでした。', cause);
      setLoadFailed(true);
    });
  }, [enqueue, update]);
  const refresh = useCallback(() => load(async () => {
    const snapshot = await readTimer(storage, current.current);
    // 最初のページが重なっているあいだは、下の吹き出しを出さない。
    if (gearAnswer() !== null) await loadTips(knownTips(snapshot));
    return restoreTimer(snapshot, current.current);
  }), [load]);

  usePageLoad(refresh);
  // 用意のあいだに、道具の答えが替わったら読み直す。
  const gear = useGearAnswer();
  useEffect(() => { if (current.current.status === 'ready') refresh(); }, [gear, refresh]);
  // 計測を始めてから味わいを書き終えるまでは、同期で届いた記録を取り込まない。読み込むまでは、計測の途中かどうかが分からないので待つ。
  useHoldImport(state.status !== 'ready');

  const edit = (field: ConditionField, value: number | null) => {
    const next = editCondition(current.current, field, value);
    if (next === current.current) return;
    update(next);
    finishTip('number', 'ownWay');
  };
  // bean が null なら豆なし。beans は、選ぶ面で登録した豆も含む一覧。読み直しの途中に選んでも、読み直したあとの状態で選ぶ。
  // 抽出の確定では、選んだ豆を下書きに書く（write）。
  const selectBean = (bean: Bean | null, beans: Bean[], write: (beanId: number | null) => void) => {
    enqueue(async () => {
      update(chooseBean(current.current, bean, beans));
      if (current.current.status === 'finished') write(bean?.id ?? null);
      if (bean) finishTip('bean');
    }, (cause) => failed('豆を選べませんでした', 'もう一度選んでください。', cause));
  };
  // 選ぶ面で豆を直したか消したあとに、用意か抽出の確定をいまの豆の内容にして、done を行う。
  const reloadBeans = (done: () => void) => {
    refresh();
    void queue.current.then(done);
  };
  // id が null なら、プリセットを外す。
  const selectPreset = (id: number | null) => {
    enqueue(async () => {
      await db.selectPreset(id);
      const before = current.current;
      update(choosePreset(before, id));
      if (id !== null) finishTip('preset');
      if (before.status === 'ready' && id !== (selectedPreset(before.presets)?.id ?? null)) finishTip('ownWay');
    }, (cause) => failed('プリセットを選べませんでした', 'もう一度選んでください。', cause));
  };
  // プリセットを書き換え（write。直すか消す）、用意の一覧と予定をその内容にして done を行う。条件は変えない。
  const changePresets = (write: () => Promise<void>, done: () => void, failure: [title: string, message: string]) => {
    enqueue(async () => {
      await write();
      const presets = await db.listPresets();
      const state = current.current;
      if (state.status === 'ready') update(prepareTimer({ ...state, presets }, state.bean, state));
      done();
    }, (cause) => failed(...failure, cause));
  };
  const apply = () => {
    const value = current.current;
    if (pending.current || value.status !== 'ready') return;
    const next = applySuggestion(value);
    if (next === value) return;
    update(next);
    finishTip('apply');
    haptic(Haptics.selectionAsync());
    AccessibilityInfo.announceForAccessibility('提案を反映しました');
  };
  const start = () => {
    const value = current.current;
    if (pending.current || loadFailed || value.status !== 'ready') return;
    const session = startSession(value, Date.now());
    enqueue(async () => {
      await db.saveTimerSession(session);
      update({ status: 'running', presets: value.presets, bean: value.bean, session, endedAt: null, saveFailed: false });
      finishTip('start', 'follow', 'ownWay');
      haptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    }, (cause) => failed('計測の開始を保存できませんでした', 'もう一度開始してください。', cause));
  };
  const pour = () => {
    const value = current.current;
    if (pending.current || loadFailed || value.status !== 'running' || value.endedAt !== null) return;
    const now = Date.now();
    enqueue(async () => {
      const session = advanceSession(value.session, now);
      await db.saveTimerSession(session);
      update({ ...value, session });
      finishTip(pourTip(value.session.pours));
      haptic(Haptics.selectionAsync());
    }, (cause) => failed('投目を保存できませんでした', '時刻を確認して、もう一度押してください。', cause));
  };
  const finish = () => {
    const value = current.current;
    if (pending.current || loadFailed || value.status !== 'running') return;
    const ended = { ...value, endedAt: value.endedAt ?? Date.now() };
    try { durationSeconds(ended.session.startedAt, ended.endedAt); }
    catch (cause) { failed('終了時刻が開始時刻より前です', '端末の日時を確認してください。', cause); return; }
    update(ended);
    enqueue(async () => {
      const brew = await finishTimer(storage, ended.session, ended.endedAt);
      // 同じ画面のまま、保存した抽出の内容を直す抽出の確定にする。読み込めなければ「保存を再試行」で読み直す（抽出は開始時刻で見つかり、二重に保存しない）。
      const { beans, brews, people, presets } = await readTimer(storage);
      update({ status: 'finished', beans, brews, presets, bean: ended.bean, brew, people, session: ended.session });
      finishTip('finish');
      haptic(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
      AccessibilityInfo.announceForAccessibility(SAVED_NOTICE);
    }, (cause) => {
      update({ ...ended, saveFailed: true });
      failed('終了処理を完了できませんでした', '「保存を再試行」を押してください。', cause);
    });
  };
  // 計測をやめて、開始する前の用意に戻す。
  const abandon = () => enqueue(async () => {
    const value = current.current;
    if (value.status !== 'running') return;
    update(await abandonTimer(storage, value));
    AccessibilityInfo.announceForAccessibility('計測をやめました');
  }, (cause) => failed('計測をやめられませんでした', 'もう一度押してください。', cause));
  // 終了を取り消して、「終了」を押す直前の計測中に戻す。
  const resume = () => enqueue(async () => {
    const value = current.current;
    if (value.status !== 'running' && value.status !== 'finished') return;
    update(await resumeTimer(storage, value));
  }, (cause) => failed('計測に戻れませんでした', 'もう一度押してください。', cause));
  // 終了後の状態から、次の一杯の用意に戻す。先に積まれた読み直しを待ってから、そのときの状態で決める。
  const next = () => {
    if (current.current.status === 'finished') load(() => nextTimer(storage, current.current));
  };
  return { state, busy, loadFailed, refresh, edit, selectBean, reloadBeans, selectPreset, changePresets, apply, start, pour, finish, abandon, resume, next };
}
