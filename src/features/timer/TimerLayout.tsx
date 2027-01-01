import { createContext, useContext, useEffect, useRef, type RefObject } from 'react';
import { Keyboard, View, type HostInstance } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import * as db from '@/db';
import type { Bean, Brew, Person } from '@/domain/types';
import { useTasting, type Tasting } from '@/features/records/Tasting';
import { findBean } from './model';
import { saveTasting } from './storage';
import { useFlight } from './useFlight';
import { useTimer } from './useTimer';

type TimerParts = {
  timer: ReturnType<typeof useTimer>;
  flight: ReturnType<typeof useFlight>;
  // bean は、いま出す使う豆（豆なしは null）。抽出の確定と味わいでは、下書きで選んだ豆。chooseBean で選び直す。
  bean: Bean | null;
  chooseBean: (bean: Bean | null, beans: Bean[]) => void;
  // tasting は、終了した抽出の下書き。終了後でない間と、終了した直後に下書きを始めるまでの間は null。
  tasting: Tasting | null;
  // 「確定」。書き換えがあれば下書き全体を保存して知らせ、保存できたか、書き換えがなければ then を行う。
  confirm: (then: () => void) => void;
  // bead は味わいの図の自分の丸、mark は使う豆の行の前回の味わいの印の中の丸。
  bead: RefObject<HostInstance | null>;
  mark: RefObject<HostInstance | null>;
};

const TimerContext = createContext<TimerParts | null>(null);

// タイマーの 2 つの画面（用意・計測中・抽出の確定と、味わい）が使う、共通の状態。
export function useTimerParts() {
  const parts = useContext(TimerContext);
  if (!parts) throw new Error('タイマーの画面は TimerLayout の中に置いてください。');
  return parts;
}

// 終了した抽出がない間に、下書きの元にする空の抽出。画面には出さない。
const NO_BREW: Brew = {
  id: 0, beanId: null, startedAt: 0, durationSec: null, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [], notes: '', tastes: [], invites: [],
};
const NO_PEOPLE: Person[] = [];

// アプリの起点。用意・計測中・抽出の確定の画面の上に、味わいの画面が右からすべって入り、右へのスワイプで戻る。
// 状態と、終了した抽出の内容（豆・総抽出時間・条件・投目）と味わいの 1 つの下書きはここで持つので、2 つの画面を行き来しても、ほかの画面を上に開いても残る。味わいの画面は、終了した抽出があるあいだだけある。
// 「確定」で保存するのはタイマーで書き換えた項目だけで、記録の画面で先に確定した内容は残す。保存した抽出は、以後の比べの基準にする。
export default function TimerLayout() {
  const timer = useTimer();
  // 起動の画像は、最初の読み込みが済むか失敗するまで出しておく。最初のページを出すかどうかは、その読み込みで決まる。
  const loaded = timer.state.status !== 'loading' || timer.loadFailed;
  useEffect(() => { if (loaded) SplashScreen.hide(); }, [loaded]);
  const screen = useRef<HostInstance>(null);
  const bead = useRef<HostInstance>(null);
  const mark = useRef<HostInstance>(null);
  const flight = useFlight(timer.state, { screen, bead, mark });
  const { state, flying, tasted, land, flyingBead } = flight;
  const finished = state.status === 'finished' ? state : null;
  const latest = useTasting(finished?.brew ?? NO_BREW, finished?.people ?? NO_PEOPLE, finished?.beans);
  const tasting = latest.brew.id === finished?.brew.id ? latest : null;
  // 選んだ豆がほかの画面で消されていれば、下書きが保存済みの豆に戻るまでの間も、保存済みの豆を出す。
  const chosen = finished && tasting ? findBean(finished.beans, tasting.draft.beanId) : undefined;
  const bean = chosen !== undefined ? chosen : state.status === 'loading' ? null : state.bean;
  const chooseBean = (chosen: Bean | null, beans: Bean[]) => timer.selectBean(chosen, beans, (beanId) => latest.setDraft((current) => ({ ...current, beanId })));

  async function save({ brew, draft: written, check, begin, end, applySaved }: Tasting, then: () => void) {
    if (check.changed) {
      if (!begin()) return;
      try {
        applySaved(await saveTasting(db, brew, written));
      } catch (cause) {
        failed('保存できませんでした', '書き換えた内容はそのままです。もう一度「確定」を押してください。', cause);
        return;
      } finally {
        end();
      }
      succeeded('保存しました');
    }
    then();
  }
  const confirm = (then: () => void) => {
    if (!tasting || tasting.busy) return;
    Keyboard.dismiss();
    void save(tasting, then);
  };

  return (
    <TimerContext value={{ timer, flight, bean, chooseBean, tasting, confirm, bead, mark }}>
      <View ref={screen} style={{ flex: 1 }} onTouchStart={flying ? land : undefined}>
        <Stack screenOptions={{ headerShown: false, gestureEnabled: false }}>
          <Stack.Screen name="index" options={{ title: 'タイマー' }} />
          <Stack.Protected guard={finished !== null}>
            <Stack.Screen name="taste" options={{ title: '味わい', animation: finished?.brew.id === tasted ? 'none' : 'default' }} />
          </Stack.Protected>
        </Stack>
        {flyingBead}
      </View>
    </TimerContext>
  );
}
