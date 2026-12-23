import { useEffect, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, Alert, Keyboard, StyleSheet, View, Pressable, useWindowDimensions, type HostInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AppText, BackBar, BeanChooser, Button, CellGroup, ConditionCells, Fade, Icon, Loading, NumberCell, PourTable, Screen, SurfaceAppears, TasteMark } from '@/components';
import { describeTaste } from '@/components/taste';
import * as db from '@/db';
import { SELF_ID, tasteOf } from '@/domain/people';
import type { Brew } from '@/domain/types';
import { TastingNotes, TastingPeople, useTasting, type Tasting } from '@/features/records/Tasting';
import { dialStarts } from '@/logic/dial';
import { nextPourStep } from '@/logic/pours';
import { useTheme } from '@/theme';
import { Clock } from './Clock';
import { KeepAwake } from './KeepAwake';
import { previousBrew, spokenSuggestion, suggestionDeltas, timerSuggestion, type FinishedState, type ReadyState, type RunningState } from './model';
import { saveTasting } from './storage';
import { useTimer } from './useTimer';

type Timer = ReturnType<typeof useTimer>;

// 前回の味わいの小さな印と、提案の反映。反映できる変更があるときは、印を中に置いた全幅のボタンにする。反映すると面と文字が薄れて消え、印だけが残る。
// 提案どおりに続けるときは、続けるアイコンを添える。変わる項目と値は条件の面が示す。
// 印と「次の一杯」の読み上げの要素は、ボタンの中では読まれないので、場所を取らずに重ねる。
function NextCup({ previous, spoken, keep, applicable, onApply }: { previous: Brew; spoken: string; keep: boolean; applicable: boolean; onApply: () => void }) {
  const theme = useTheme();
  const taste = tasteOf(previous, SELF_ID);
  return (
    <View style={{ minHeight: theme.size.apply, justifyContent: 'center' }}>
      {([['次の一杯', spoken], ['前回の味わい', describeTaste(taste)]] as const).map(([label, value]) => value !== '' && (
        <View key={label} accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} accessibilityValue={{ text: value }} pointerEvents="none" style={StyleSheet.absoluteFill} />
      ))}
      <Fade style={StyleSheet.absoluteFill}>
        {applicable && (
          <Pressable accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel="提案を反映" onPress={onApply}
            style={({ pressed }) => ({ flex: 1, borderRadius: theme.radius.full, backgroundColor: theme.colors.accentSurface, opacity: pressed ? theme.opacity.pressed : theme.opacity.resting })} />
        )}
      </Fade>
      <View pointerEvents="none" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.md }}>
        <TasteMark value={taste} tinted={applicable} />
        {keep && <Icon name="keep" tone="accent" />}
        <Fade>{applicable && <AppText variant="button" tone="accent" accessibilityElementsHidden>反映</AppText>}</Fade>
      </View>
    </View>
  );
}

// 用意・計測中・抽出の確定で同じ並び。上から、使う豆、条件、その下に用意では前回の味わいと提案、計測中と抽出の確定では投目。
// 計測に入ると、豆と条件の面、提案の動き、前回の味わいと提案が薄れて消え、文字は同じ位置に残り、投目がその場に薄く現れる。
// 抽出の確定（tasting がある）では、条件と投目が、tasting の下書きを書き換える面に戻る。豆は選び直せない。
function TimerBody({ state, timer, pours, tasting }: { state: ReadyState | RunningState | FinishedState; timer: Timer; pours: RefObject<HostInstance | null>; tasting?: Tasting }) {
  const theme = useTheme();
  const ready = state.status === 'ready' ? state : null;
  const disabled = timer.busy || timer.loadFailed;
  const previous = ready && previousBrew(ready);
  const suggestion = ready && timerSuggestion(ready);
  const deltas = suggestion ? suggestionDeltas(suggestion, ready.conditions, suggestion.key === ready.appliedSuggestionKey) : {};
  const brew = state.status === 'ready' ? { ...state.conditions, pours: null } : state.status === 'running' ? state.session : tasting?.draft ?? state.brew;
  const live = state.status === 'running' && state.endedAt === null;
  return (
    <View style={{ paddingTop: theme.space.edge, gap: theme.space.sm }}>
      {live && <KeepAwake report={timer.report} />}
      <BeanChooser bean={state.bean} beans={ready?.beans ?? []} locked={!ready} disabled={disabled} onChoose={(bean) => timer.selectBean(bean === null ? null : String(bean.id))} />
      <ConditionCells conditions={brew} deltas={deltas} onChange={ready ? timer.edit : tasting?.setNumber} disabled={tasting && (tasting.busy || disabled)} />
      <View style={{ marginTop: theme.space.xs }}>
        <Fade>
          {brew.pours !== null && (
            <PourTable ref={pours} pours={brew.pours} waterWeight={brew.waterWeight} live={live} issue={tasting?.check.issue} onChange={tasting?.setPour} disabled={tasting && (tasting.busy || disabled)} />
          )}
        </Fade>
        <Fade style={!ready && { position: 'absolute', top: 0, left: 0, right: 0 }}>
          {previous && (
            <NextCup previous={previous} spoken={suggestion ? spokenSuggestion(suggestion, deltas) : ''} keep={suggestion?.kind === 'keep'}
              applicable={Object.values(deltas).some((delta) => delta.look === 'pending')} onApply={timer.apply} />
          )}
        </Fade>
      </View>
    </View>
  );
}

// 下の帯の「確定」の見え方。押したときの処理は、終了後の状態が ref に置く。
type Confirm = { saving: boolean; disabled: boolean };

// 終了して抽出を保存したあとの状態。抽出の内容（総抽出時間・条件・投目）と味わいを 1 つの下書きで持ち、2 つのページで分けて書く。
// 抽出の確定（page が brew）は、計測中と同じ並びで抽出の内容を直す。味の評価のページ（page が taste）は、左上の「抽出に戻る」の山形の下に、
// 記録の画面と同じ味わいの部分（飲んだ人と図、メモ）を置く。
// 下の帯の「確定」は、書き換えがあれば下書き全体を保存して知らせ、なければ保存せずに、抽出の確定なら味の評価のページへ、味の評価のページなら次の一杯の用意へ移す。
// 誤りのある欄がある間と、処理中は押せない。保存するのはタイマーで書き換えた項目だけで、記録の画面で先に確定した内容は残す。
// 抽出の確定で保存した抽出は、以後の比べの基準にする。
function FinishedBrew({ state, timer, page, setPage, pours, confirmRef, setConfirm }: {
  state: FinishedState; timer: Timer; page: 'brew' | 'taste'; setPage: (page: 'brew' | 'taste') => void; pours: RefObject<HostInstance | null>;
  confirmRef: RefObject<() => void>; setConfirm: (confirm: Confirm) => void;
}) {
  const theme = useTheme();
  const tasting = useTasting(state.brew, state.people);
  const { brew, applySaved, draft, check, operation, busy, begin, end } = tasting;
  const blocked = check.changed && check.edit === null;
  const leave = () => (page === 'brew' ? setPage('taste') : timer.next());

  async function confirm() {
    if (busy) return;
    Keyboard.dismiss();
    if (!check.changed) { leave(); return; }
    if (check.edit === null || !begin('save')) return;
    let saved: Brew;
    try {
      saved = await saveTasting(db, brew, draft);
    } catch (cause) {
      console.error('抽出の記録を保存できませんでした。', cause);
      Alert.alert('保存できませんでした', '書き換えた内容はそのままです。もう一度「確定」を押してください。', [{ text: '閉じる' }]);
      end();
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
    AccessibilityInfo.announceForAccessibility('保存しました');
    applySaved(saved);
    leave();
    end();
  }
  useEffect(() => { confirmRef.current = () => { void confirm(); }; });
  useEffect(() => { setConfirm({ saving: operation === 'save', disabled: busy || blocked }); }, [operation, busy, blocked, setConfirm]);

  if (page === 'brew') {
    return (
      <SurfaceAppears value>
        <View style={{ paddingTop: theme.size.clockTop }}>
          <CellGroup>
            <NumberCell kind="duration" variant="clock" label="総抽出時間" value={draft.durationSec} start={dialStarts.duration}
              onChange={(value) => tasting.setNumber('durationSec', value)} disabled={busy || timer.busy || timer.loadFailed} />
          </CellGroup>
        </View>
        <TimerBody state={state} timer={timer} pours={pours} tasting={tasting} />
      </SurfaceAppears>
    );
  }
  return (
    <>
      <BackBar label="抽出に戻る" disabled={busy} onBack={() => { Keyboard.dismiss(); setPage('brew'); }} />
      <View style={{ gap: theme.space.edge }}>
        <TastingPeople tasting={tasting} bean={state.bean} />
        <TastingNotes tasting={tasting} />
      </View>
    </>
  );
}

// 計測中の下の帯。「開始」と同じ高さと左右の端に、投目のボタン（残りの幅いっぱい）と、その右に「終了」を並べる。
// 投目のボタンは、押すたびに注いでいる投目の注ぎ終わりか、次の投目の注ぎ始めを記録する。注いでいる最中だけ強調色にし、画面をほとんど見ずに見分けられるようにする。
// 「終了」は投目のボタンより幅が狭く、続けて投目を押しても誤って押さないよう間を大きく空ける。文字が大きいときは、1 行に収まるよう「終了」の印を省く。
// 保存の間の押下は useTimer が受け流すので、押せない見た目にしない。保存に失敗したあとは、投目を足せないので「保存を再試行」だけを全幅で出す。
function RunningControls({ state, failed, disabled, onPour, onFinish }: { state: RunningState; failed: boolean; disabled: boolean; onPour: () => void; onFinish: () => void }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= theme.layout.stackFontScale;
  if (failed) return <Button label="保存を再試行" disabled={disabled} onPress={onFinish} />;
  const { number, phase } = nextPourStep(state.session.pours);
  const starting = phase === 'start';
  return (
    <View style={{ flexDirection: 'row', gap: theme.space.xxl }}>
      <Button label={`${number}投目`} accessibilityLabel={`${number} 投目の${starting ? '注ぎ始め' : '注ぎ終わり'}`}
        icon={starting ? 'pourStart' : 'pourEnd'} tone={starting ? 'primary' : 'accent'} disabled={disabled} onPress={onPour} style={{ flex: 1 }} />
      <Button label="終了" accessibilityLabel="終了して保存" accessibilityHint="計測を終了し、抽出を記録します"
        icon={large ? undefined : 'finish'} tone="surface" disabled={disabled} onPress={onFinish} style={{ width: theme.size.finish }} />
    </View>
  );
}

export default function TimerScreen() {
  const timer = useTimer();
  const theme = useTheme();
  const { state, busy, loadFailed } = timer;
  const confirmRef = useRef<() => void>(() => {});
  const [confirm, setConfirm] = useState<Confirm>({ saving: false, disabled: false });
  // 味の評価のページを開いている抽出の id。抽出の確定のあいだと、ほかの状態では null。
  const [tasteOf, setTasteOf] = useState<number | null>(null);
  const page = state.status === 'finished' && tasteOf === state.brew.id ? 'taste' : 'brew';
  const running = state.status === 'running' ? state : null;
  // 終了の保存に失敗した。
  const failed = running !== null && running.endedAt !== null && !busy;
  // 本文は、いまの状態で見たいものが見える位置まで送る。用意と味の評価のページと、失敗の知らせがあるときは上端、計測中と抽出の確定は、いちばん新しい投目まで。
  // 計測中は時計が本文の上に留まるので、投目が収まらなければ、豆と条件を送り切って投目だけを見せる。豆の名前が切れずに送れるのは、名前の上の余白まで。
  const pours = useRef<HostInstance>(null);
  const focus = timer.error ? { key: 'error' } : running ? { key: `running-${running.session.pours.length}`, latest: pours, slack: theme.space.edge + theme.space.lg, pin: true }
    : state.status === 'finished' ? (page === 'taste' ? { key: `taste-${state.brew.id}` } : { key: `finished-${state.brew.id}`, latest: pours, slack: theme.size.clockTop })
    : { key: state.status };
  const footer = running ? <RunningControls state={running} failed={failed} disabled={loadFailed} onPour={timer.pour} onFinish={timer.finish} />
    : state.status === 'ready' ? <Button label="開始" busy={busy} disabled={loadFailed} onPress={timer.start} accessibilityHint="計測を始め、1 投目の注ぎ始めを記録します" />
    : state.status === 'finished' && (
      <Button label="確定" busy={confirm.saving || busy} disabled={confirm.disabled} onPress={() => confirmRef.current()}
        accessibilityHint={page === 'brew' ? '抽出を保存し、味わいを書くページへ進みます' : '味わいを保存し、次の一杯の用意に戻ります'} />
    );
  const clock = (running || state.status === 'ready') && (
    <View style={{ paddingTop: theme.size.clockTop }}>
      <Clock startedAt={running?.session.startedAt ?? null} endedAt={running?.endedAt ?? null} failed={failed} />
    </View>
  );
  return (
    <Screen edges={['top', 'left', 'right']} header={clock} footer={footer} focus={focus}>
      {timer.error && <View style={{ gap: theme.space.sm, paddingTop: theme.space.lg }}>
        <AppText tone="danger" accessibilityRole="alert">{timer.error}</AppText>
        <Button label="もう一度読み込む" tone="surface" disabled={busy} onPress={timer.refresh} />
      </View>}
      {state.status === 'loading' && !timer.error && <Loading />}
      {state.status === 'finished'
        ? <FinishedBrew key={state.brew.id} state={state} timer={timer} page={page} setPage={(next) => setTasteOf(next === 'taste' ? state.brew.id : null)}
          pours={pours} confirmRef={confirmRef} setConfirm={setConfirm} />
        : state.status !== 'loading' && <TimerBody key={state.bean?.id ?? 'none'} state={state} timer={timer} pours={pours} />}
    </Screen>
  );
}
