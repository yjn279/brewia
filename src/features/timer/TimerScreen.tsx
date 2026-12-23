import { useEffect, useRef, useState, type ComponentProps, type RefObject } from 'react';
import { AccessibilityInfo, Alert, Keyboard, View, useWindowDimensions, type HostInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AppText, BackBar, BeanChooser, Button, CellGroup, ConditionCells, Fade, Loading, NumberCell, PourTable, Screen, SurfaceAppears } from '@/components';
import { haptic } from '@/components/haptic';
import * as db from '@/db';
import type { Brew } from '@/domain/types';
import { TastingPart, useTasting, type Tasting } from '@/features/records/Tasting';
import { previousTaste } from '@/logic/defaults';
import { dialStarts } from '@/logic/dial';
import { useTheme } from '@/theme';
import { Clock } from './Clock';
import { KeepAwake } from './KeepAwake';
import { spokenSuggestion, suggestionDeltas, timerSuggestion, type FinishedState, type ReadyState, type RunningState } from './model';
import { NextCup } from './NextCup';
import { PourButton } from './PourButton';
import { saveTasting } from './storage';
import { useFlight } from './useFlight';
import { useTimer } from './useTimer';

type Timer = ReturnType<typeof useTimer>;

// 用意・計測中・抽出の確定で同じ並び。上から、使う豆（用意では前回の味わいの印を添える）、条件、その下に用意では提案の反映、計測中と抽出の確定では投目。
// 計測に入ると、豆と条件の面、前回の味わいの印、提案の動きと反映が薄れて消え、文字は同じ位置に残り、投目がその場に薄く現れる。
// 抽出の確定（tasting がある）では、条件と投目が、tasting の下書きを書き換える面に戻る。豆は選び直せない。
// landing は、味の評価のページから粒が飛んでくる印。飛んでいるあいだは、印の残りと提案を出さず、着いてから現す。
function TimerBody({ state, timer, pours, landing, tasting }: {
  state: ReadyState | RunningState | FinishedState; timer: Timer; pours: RefObject<HostInstance | null>;
  landing?: ComponentProps<typeof BeanChooser>['landing']; tasting?: Tasting;
}) {
  const theme = useTheme();
  const ready = state.status === 'ready' ? state : null;
  const disabled = timer.busy || timer.loadFailed;
  const suggestion = ready && !landing?.waiting && timerSuggestion(ready);
  const deltas = suggestion ? suggestionDeltas(suggestion, ready.conditions, suggestion.key === ready.appliedSuggestionKey) : {};
  const brew = state.status === 'ready' ? { ...state.conditions, pours: null } : state.status === 'running' ? state.session : tasting?.draft ?? state.brew;
  const live = state.status === 'running' && state.endedAt === null;
  return (
    <View style={{ paddingTop: theme.space.md, gap: theme.space.sm }}>
      {live && <KeepAwake report={timer.report} />}
      <BeanChooser bean={state.bean} beans={ready?.beans ?? []} brews={ready?.brews ?? []} previous={ready ? previousTaste(ready.brews, ready.bean?.id ?? null) : undefined}
        landing={landing} locked={!ready} disabled={disabled} onChoose={(bean) => timer.selectBean(bean === null ? null : String(bean.id))} />
      <ConditionCells conditions={brew} deltas={deltas} onChange={ready ? timer.edit : tasting?.setNumber} disabled={tasting && (tasting.busy || disabled)} />
      <View style={{ marginTop: theme.space.xs }}>
        <Fade>
          {brew.pours !== null && (
            <PourTable ref={pours} pours={brew.pours} waterWeight={brew.waterWeight} live={live} issue={tasting?.check.issue} onChange={tasting?.setPour} disabled={tasting && (tasting.busy || disabled)} />
          )}
        </Fade>
        <Fade style={!ready && { position: 'absolute', top: 0, left: 0, right: 0 }}>
          {suggestion && <NextCup spoken={spokenSuggestion(suggestion, deltas)} applicable={Object.values(deltas).some((delta) => delta.look === 'pending')} onApply={timer.apply} />}
        </Fade>
      </View>
    </View>
  );
}

// 下の帯の「確定」の見え方。blocked は誤りがあって保存できないこと。押したときの処理は、終了後の状態が ref に置く。
type Confirm = { busy: boolean; blocked: boolean };

// 終了して抽出を保存したあとの状態。抽出の内容（総抽出時間・条件・投目）と味わいを 1 つの下書きで持ち、2 つのページで分けて書く。
// 抽出の確定（page が brew）は、計測中と同じ並びで抽出の内容を直す。味の評価のページ（page が taste）は、左上の「抽出に戻る」の山形の下に、
// 記録の画面と同じ味わいの部分（飲んだ人、図、メモ）を置く。
// 下の帯の「確定」は、書き換えがあれば下書き全体を保存して知らせ、なければ保存せずに、抽出の確定なら味の評価のページへ、味の評価のページなら次の一杯の用意へ移す。
// 誤りのある欄がある間と、処理中は押せない。保存するのはタイマーで書き換えた項目だけで、記録の画面で先に確定した内容は残す。
// 抽出の確定で保存した抽出は、以後の比べの基準にする。2 つのページを行き来すると、新しいページの中身が薄く現れる。
// onTasted は、味の評価のページの「確定」を終えたときに呼ぶ。bead はそのページの図の自分の粒。
function FinishedBrew({ state, timer, page, setPage, onTasted, pours, bead, confirmRef, setConfirm }: {
  state: FinishedState; timer: Timer; page: 'brew' | 'taste'; setPage: (page: 'brew' | 'taste') => void; onTasted: () => void;
  pours: RefObject<HostInstance | null>; bead: RefObject<HostInstance | null>;
  confirmRef: RefObject<() => void>; setConfirm: (confirm: Confirm) => void;
}) {
  const theme = useTheme();
  const tasting = useTasting(state.brew, state.people);
  const { brew, applySaved, draft, check, busy, begin, end } = tasting;
  const blocked = check.changed && check.edit === null;
  // ページを移ったことがあるか。終了の直後は、計測中と同じ位置の文字を動かさないよう、面だけを現す。
  const [turned, setTurned] = useState(false);
  const turn = (next: 'brew' | 'taste') => { setTurned(true); setPage(next); };
  const leave = () => (page === 'brew' ? turn('taste') : onTasted());

  async function confirm() {
    if (busy) return;
    Keyboard.dismiss();
    if (!check.changed) { leave(); return; }
    if (check.edit === null || !begin()) return;
    let saved: Brew;
    try {
      saved = await saveTasting(db, brew, draft);
    } catch (cause) {
      console.error('抽出の記録を保存できませんでした。', cause);
      Alert.alert('保存できませんでした', '書き換えた内容はそのままです。もう一度「確定」を押してください。', [{ text: '閉じる' }]);
      end();
      return;
    }
    haptic(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    AccessibilityInfo.announceForAccessibility('保存しました');
    applySaved(saved);
    leave();
    end();
  }
  useEffect(() => { confirmRef.current = () => { void confirm(); }; });
  useEffect(() => { setConfirm({ busy, blocked }); }, [busy, blocked, setConfirm]);

  if (page === 'brew') {
    return (
      <Fade key={page} appears={turned}>
        <SurfaceAppears value={!turned}>
          <View style={{ paddingTop: theme.size.clockTop }}>
            <CellGroup>
              <NumberCell kind="duration" variant="clock" label="総抽出時間" value={draft.durationSec} start={dialStarts.duration}
                onChange={(value) => tasting.setNumber('durationSec', value)} disabled={busy || timer.busy || timer.loadFailed} />
            </CellGroup>
          </View>
          <TimerBody state={state} timer={timer} pours={pours} tasting={tasting} />
        </SurfaceAppears>
      </Fade>
    );
  }
  return (
    <Fade key={page} appears>
      <BackBar label="抽出に戻る" busy={busy} onBack={() => { Keyboard.dismiss(); turn('brew'); }} />
      <TastingPart tasting={tasting} bean={state.bean} bead={bead} />
    </Fade>
  );
}

// 計測中の下の帯。「開始」と同じ高さと左右の端に、投目のボタン（残りの幅いっぱい）と、その右に「終了」を並べる。
// 「終了」は投目のボタンより幅が狭く、続けて投目を押しても誤って押さないよう間を大きく空ける。文字が大きいときは、1 行に収まるよう「終了」の印を省く。
// 保存の間の押下は useTimer が受け流すので、押せない見た目にしない。保存に失敗したあとは、投目を足せないので「保存を再試行」だけを全幅で出す。
function RunningControls({ state, failed, disabled, onPour, onFinish }: { state: RunningState; failed: boolean; disabled: boolean; onPour: () => void; onFinish: () => void }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= theme.layout.stackFontScale;
  if (failed) return <Button label="保存を再試行" disabled={disabled} onPress={onFinish} />;
  return (
    <View style={{ flexDirection: 'row', gap: theme.space.xxl }}>
      <PourButton pours={state.session.pours} disabled={disabled} onPress={onPour} style={{ flex: 1 }} />
      <Button label="終了" accessibilityLabel="終了して保存" accessibilityHint="計測を終了し、抽出を記録します"
        icon={large ? undefined : 'finish'} tone="surface" disabled={disabled} onPress={onFinish} style={{ width: theme.size.finish }} />
    </View>
  );
}

export default function TimerScreen() {
  const timer = useTimer();
  const theme = useTheme();
  const screen = useRef<HostInstance>(null);
  const bead = useRef<HostInstance>(null);
  const mark = useRef<HostInstance>(null);
  const { state, leaving, flying, appears, takeOff, land, flyingBead } = useFlight(timer.state, { screen, bead, mark });
  const { busy, loadFailed } = timer;
  const confirmRef = useRef<() => void>(() => {});
  const [confirm, setConfirm] = useState<Confirm>({ busy: false, blocked: false });
  // 味の評価のページを開いている抽出の id。抽出の確定のあいだと、ほかの状態では null。
  const [tasteOf, setTasteOf] = useState<number | null>(null);
  const page = state.status === 'finished' && tasteOf === state.brew.id ? 'taste' : 'brew';
  const running = state.status === 'running' ? state : null;
  // 終了の保存に失敗した。
  const failed = running !== null && running.endedAt !== null && !busy;
  // 本文は、いまの状態で見たいものが見える位置まで送る。用意と味の評価のページと、失敗の知らせがあるときは上端、計測中と抽出の確定は、いちばん新しい投目まで。
  // 計測中は時計が本文の上に留まるので、投目が収まらなければ、豆と条件を送り切って投目だけを見せる。豆の面の文字が切れずに送れるのは、その上の余白まで。
  const pours = useRef<HostInstance>(null);
  const focus = timer.error ? { key: 'error' } : running ? { key: `running-${running.session.pours.length}`, latest: pours, slack: theme.space.md + theme.size.fieldInset, pin: true }
    : state.status === 'finished' ? (page === 'taste' ? { key: `taste-${state.brew.id}` } : { key: `finished-${state.brew.id}`, latest: pours, slack: theme.size.clockTop })
    : { key: state.status };
  const footer = running ? <RunningControls state={running} failed={failed} disabled={loadFailed} onPour={timer.pour} onFinish={timer.finish} />
    : state.status === 'ready' ? <Button label="開始" busy={busy} disabled={loadFailed} onPress={timer.start} accessibilityHint="計測を始め、1 投目の注ぎ始めを記録します" />
    : state.status === 'finished' && (
      <Button label="確定" busy={confirm.busy || busy || leaving} disabled={confirm.blocked} onPress={() => confirmRef.current()}
        accessibilityHint={page === 'brew' ? '抽出を保存し、味わいを書くページへ進みます' : '味わいを保存し、次の一杯の用意に戻ります'} />
    );
  const clock = (running || state.status === 'ready') && (
    <Fade appears={appears}>
      <View style={{ paddingTop: theme.size.clockTop }}>
        <Clock startedAt={running?.session.startedAt ?? null} endedAt={running?.endedAt ?? null} failed={failed} />
      </View>
    </Fade>
  );
  return (
    <View ref={screen} style={{ flex: 1 }} onTouchStart={flying ? land : undefined}>
      <Screen edges={['top', 'left', 'right']} header={clock} footer={footer} focus={focus}>
        {timer.error && <View style={{ gap: theme.space.sm, paddingTop: theme.space.lg }}>
          <AppText tone="danger" accessibilityRole="alert">{timer.error}</AppText>
          <Button label="もう一度読み込む" tone="surface" onPress={timer.refresh} />
        </View>}
        {state.status === 'loading' && !timer.error && <Loading />}
        {state.status === 'finished' ? (
          <Fade key={state.brew.id}>
            {!leaving && <FinishedBrew state={state} timer={timer} page={page} setPage={(next) => setTasteOf(next === 'taste' ? state.brew.id : null)}
              onTasted={() => { takeOff(state); timer.next(); }} pours={pours} bead={bead} confirmRef={confirmRef} setConfirm={setConfirm} />}
          </Fade>
        ) : state.status !== 'loading' && (
          <Fade key="timer" appears={appears}>
            <TimerBody key={state.bean?.id ?? 'none'} state={state} timer={timer} pours={pours} landing={{ ref: mark, waiting: flying }} />
          </Fade>
        )}
      </Screen>
      {flyingBead}
    </View>
  );
}
