import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AccessibilityInfo, Alert, Keyboard, Modal, Pressable, StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AppText, BeanChooser, Button, ConditionFacts, ConditionsEditor, Fade, Icon, Loading, Screen, TasteGlyph, useReduceMotion } from '@/components';
import { describeTaste } from '@/components/taste';
import * as db from '@/db';
import type { Brew } from '@/domain/types';
import { TastingNotes, TastingPeople, TastingSheets, useTasting } from '@/features/records/Tasting';
import { nextPourStep } from '@/logic/pours';
import { useTheme } from '@/theme';
import { validateConditions } from '@/components/conditions';
import { Clock } from './Clock';
import { previousBrew, spokenSuggestion, suggestionDeltas, timerSuggestion, type FinishedState, type ReadyState, type RunningState } from './model';
import { RunningTimer } from './RunningTimer';
import { saveTasting } from './storage';
import { useTimer } from './useTimer';

type Timer = ReturnType<typeof useTimer>;

// 条件の調整を下から出す。見出しは置かず、閉じるのは「完了」か下へのスワイプ。
function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Screen footer={<Button label="完了" accessibilityLabel="条件の調整を閉じる" variant="secondary" onPress={onClose} />}>
          {children}
        </Screen>
      </SafeAreaProvider>
    </Modal>
  );
}

// 前回の抽出の自分の味わいの小さな図。提案の理由になり、押すとその抽出の記録の画面が開く。
function PreviousTaste({ previous, disabled }: { previous: Brew; disabled: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel="前回の味わい"
      accessibilityValue={{ text: describeTaste(previous.taste) }}
      accessibilityHint="記録を開きます"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => router.push({ pathname: '/records/[id]', params: { id: previous.id } })}
      style={({ pressed }) => ({
        minWidth: theme.size.touch, minHeight: theme.size.touch, alignItems: 'center', justifyContent: 'center',
        opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
      })}
    >
      <TasteGlyph value={previous.taste} />
    </Pressable>
  );
}

// 前回の味わいと次の一杯。続けるときは続ける印、反映できる変更があれば反映のボタンを添える。
// 変える量は条件の数字の近くの矢印が示すので、「次の一杯」の読み上げの要素は場所を取らずに行の下に重ねる。
function NextCup({ previous, suggestion, applied, disabled, onApply }: {
  previous: Brew; suggestion: ReturnType<typeof timerSuggestion>; applied: boolean; disabled: boolean; onApply: () => void;
}) {
  const theme = useTheme();
  const keep = suggestion?.kind === 'keep';
  const applicable = suggestion !== null && !keep && suggestion.changes.some((change) => change.applied);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.lg, minHeight: theme.size.control }}>
      {suggestion && (
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="次の一杯" accessibilityValue={{ text: spokenSuggestion(suggestion, applied) }}
          pointerEvents="none" style={StyleSheet.absoluteFill} />
      )}
      <PreviousTaste previous={previous} disabled={disabled} />
      {keep && <Icon name="keep" tone="accent" />}
      {applicable && !applied && <Button label="反映" accessibilityLabel="提案を反映" variant="secondary" disabled={disabled} onPress={onApply} />}
    </View>
  );
}

// 用意・計測中・味わいの状態で同じ 1 つの並び。上から、使う豆、時計、条件、その下に用意では前回の味わいと提案の行、計測中と味わいの状態は投目。
// 「開始」と「終了」を押しても、豆の名前・時計・条件・投目は同じ部品のまま同じ位置と大きさに留まる。
// 計測に入ると、豆の山形・条件の調整の印と提案の動き・提案の行は薄れて消え、投目の並びはその場に薄く現れる。
// 味わいの状態の豆・時計・条件・投目は、保存した抽出と終了の時刻から描く。
// left は、この画面で計測に入る直前の用意の状態。開き直して計測中から始まったときは null で、動きなしで計測中の並びを出す。
// fade は、計測に入る動きを付けるか（この画面で計測に入り、「視差効果を減らす」がオフのとき）。head と tail は、計測中に本文を送って見せる範囲の上端（時計と条件）と下端（投目の並び）。
function TimerBody({ state, left, fade, timer, editing, setEditing, head, tail }: {
  state: ReadyState | RunningState | FinishedState; left: ReadyState | null; fade: boolean; timer: Timer; editing: boolean; setEditing: (open: boolean) => void; head: RefObject<HostInstance | null>; tail: RefObject<HostInstance | null>;
}) {
  const theme = useTheme();
  const ready = state.status === 'ready' ? state : null;
  const running = state.status === 'running' ? state : null;
  const finished = state.status === 'finished' ? state : null;
  const pours = running?.session.pours ?? finished?.brew.pours;
  const source = ready ?? left;
  const previous = source && previousBrew(source);
  const suggestion = source && timerSuggestion(source);
  const applied = suggestion !== null && source !== null && suggestion.key === source.appliedSuggestionKey;
  const deltas = suggestion ? suggestionDeltas(suggestion, applied) : undefined;
  const disabled = timer.busy || timer.loadFailed;
  const validated = state.status === 'ready' ? validateConditions(state.form) : { valid: true as const, conditions: state.status === 'running' ? state.session : state.brew };
  return (
    <>
      <BeanChooser bean={state.bean} beans={ready?.beans ?? []} locked={!ready} disabled={disabled}
        onChoose={(bean) => timer.selectBean(bean === null ? null : String(bean.id))} />
      <View ref={head} style={{ gap: theme.space.xl }}>
        <Clock startedAt={running?.session.startedAt ?? finished?.brew.startedAt ?? null} endedAt={running?.endedAt ?? finished?.endedAt ?? null}
          failed={running !== null && running.endedAt !== null && !timer.busy} fixed={running !== null} />
        {validated.valid
          ? <ConditionFacts conditions={validated.conditions} deltas={deltas} onPress={ready ? () => setEditing(true) : undefined} disabled={disabled} fixed={running !== null} />
          : <Button label="入力内容を確認してください。" variant="destructive" disabled={disabled} onPress={() => setEditing(true)} />}
      </View>
      {ready && previous && <NextCup previous={previous} suggestion={suggestion} applied={applied} disabled={disabled} onApply={timer.apply} />}
      {pours && (
        <View ref={tail}>
          <Fade shown initial={!fade}>
            <RunningTimer pours={pours} live={running?.endedAt === null} report={timer.report} />
          </Fade>
          {fade && previous && (
            <Fade shown={false} initial style={StyleSheet.absoluteFill}>
              <NextCup previous={previous} suggestion={suggestion} applied={applied} disabled onApply={timer.apply} />
            </Fade>
          )}
        </View>
      )}
      {ready && (
        <Sheet open={editing} onClose={() => { Keyboard.dismiss(); setEditing(false); }}>
          <ConditionsEditor form={ready.form} onChange={timer.edit} disabled={disabled} />
        </Sheet>
      )}
    </>
  );
}

// 下の帯の「確定」の見え方。押したときの処理は、味わいの部分が ref に置く。
type Confirm = { saving: boolean; disabled: boolean };

// 味わいの状態で、投目の下に現れる味わいの部分。記録の画面と同じ部品で、飲んだ人と図、メモ、名前の面を続けて置く。pad は図の全体の範囲。
// 下の帯の「確定」は、書き換えがあれば 1 回で保存して知らせ、なければ保存せずに、次の一杯の用意に戻す。
// 保存するのはタイマーで書き換えた項目だけで、記録の画面で先に確定した内容は残す。
function FinishedTasting({ state, timer, confirmRef, setConfirm, pad }: {
  state: FinishedState; timer: Timer; confirmRef: RefObject<() => void>; setConfirm: (confirm: Confirm) => void; pad: RefObject<HostInstance | null>;
}) {
  const theme = useTheme();
  const tasting = useTasting(state.brew, state.selfName);
  const { brew, draft, check, operation, busy, begin, end } = tasting;
  const blocked = check.changed && check.edit === null;

  async function confirm() {
    if (busy) return;
    Keyboard.dismiss();
    if (!check.changed) { timer.next(); return; }
    if (check.edit === null || !begin('save')) return;
    try {
      await saveTasting(db, brew, draft);
    } catch (cause) {
      console.error('抽出の記録を保存できませんでした。', cause);
      Alert.alert('保存できませんでした', '書き換えた内容はそのままです。もう一度「確定」を押してください。', [{ text: '閉じる' }]);
      end();
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
    AccessibilityInfo.announceForAccessibility('保存しました');
    timer.next();
    end();
  }
  useEffect(() => { confirmRef.current = () => { void confirm(); }; });
  useEffect(() => { setConfirm({ saving: operation === 'save', disabled: busy || blocked }); }, [operation, busy, blocked, setConfirm]);

  return (
    <Fade shown initial={false} style={{ gap: theme.space.xl }}>
      <TastingPeople tasting={tasting} padRef={pad} />
      <TastingNotes tasting={tasting} />
      <TastingSheets tasting={tasting} guestNames={state.guestNames} />
    </Fade>
  );
}

// 計測中の下の帯。投目のボタン（主、残りの幅いっぱい）と、その横に輪郭の「終了」を置く。
// 投目のボタンは注ぎ始めが塗りと注ぐ印、注ぎ終わりが輪郭と一時停止の印で、画面をほとんど見ずに見分けられる。押すたびに注いでいる投目の注ぎ終わりか、次の投目の注ぎ始めを記録する。
// 保存の間の押下は useTimer が受け流すので、投目のボタンは押せない見た目にしない。
// 「終了」は投目のボタンより小さく、続けて投目を押しても誤って押さないよう間を大きく空ける。文字が大きいときは投目のボタンの下に右寄せで積む。
// 保存に失敗したあとは、同じ場所が「保存を再試行」になる。
function RunningControls({ state, disabled, onPour, onFinish }: { state: RunningState; disabled: boolean; onPour: () => void; onFinish: () => void }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const step = nextPourStep(state.session.pours);
  const starting = step.phase === 'start';
  const saving = state.endedAt !== null;
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'stretch' : 'center', gap: theme.space.xxl }}>
      <Button label={`${step.number}投目`} accessibilityLabel={`${step.number} 投目の${starting ? '注ぎ始め' : '注ぎ終わり'}`}
        icon={starting ? 'pourStart' : 'pourEnd'} variant={starting ? 'primary' : 'secondary'} size="pour"
        disabled={disabled || saving} onPress={onPour} style={{ flex: stacked ? undefined : 1 }} />
      <Button label={saving ? '保存を再試行' : '終了'} accessibilityLabel={saving ? '保存を再試行' : '終了して保存'} icon="finish" variant="secondary"
        disabled={disabled} onPress={onFinish} accessibilityHint="計測を終了し、抽出を記録します" style={{ alignSelf: stacked ? 'flex-end' : 'center' }} />
    </View>
  );
}

export default function TimerScreen() {
  const timer = useTimer();
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const { state, busy, loadFailed } = timer;
  const disabled = busy || loadFailed;
  // 用意から計測中へ移った瞬間の用意の状態を覚え、計測中のあいだ持つ。計測中でなくなれば手放す。
  const [shown, setShown] = useState(state);
  const [left, setLeft] = useState<ReadyState | null>(null);
  if (shown !== state) {
    setShown(state);
    setLeft(state.status !== 'running' ? null : shown.status === 'ready' ? shown : left);
  }
  const confirmRef = useRef<() => void>(() => {});
  const [confirm, setConfirm] = useState<Confirm>({ saving: false, disabled: false });
  const still = useReduceMotion();
  const fade = left !== null && !still;
  // 本文は、いまの状態で操作するものが見える位置まで送る。用意は上端、計測中は時計からいちばん新しい投目まで、味わいは図の全体。
  const head = useRef<HostInstance>(null);
  const tail = useRef<HostInstance>(null);
  const pad = useRef<HostInstance>(null);
  const focus = state.status === 'ready' ? { key: 'ready', range: null, animated: false }
    : state.status === 'running' ? { key: `running-${state.session.pours.length}`, range: [head, tail] as const, animated: false }
    : state.status === 'finished' ? { key: `finished-${state.brew.id}`, range: [pad, pad] as const, animated: !still }
    : undefined;
  const startControl = state.status === 'ready' && (
    <Button label="開始" size="large" busy={busy} disabled={disabled} onPress={() => {
      Keyboard.dismiss();
      setEditing(!validateConditions(state.form).valid);
      timer.start();
    }} accessibilityHint="計測を始め、1 投目の注ぎ始めを記録します" />
  );
  const runningControl = state.status === 'running' && (
    <Fade shown initial={!fade}><RunningControls state={state} disabled={loadFailed} onPour={timer.pour} onFinish={timer.finish} /></Fade>
  );
  const finishedControl = state.status === 'finished' && (
    <Button label="確定" size="large" busy={confirm.saving || busy} disabled={confirm.disabled || busy} onPress={() => confirmRef.current()}
      accessibilityHint="書いたものを保存し、次の一杯の用意に戻ります" />
  );
  return (
    <Screen edges={['top', 'left', 'right']} footer={startControl || runningControl || finishedControl || undefined} focus={focus} contentStyle={{ gap: theme.space.lg, paddingBottom: theme.space.lg }}>
      {timer.error && <View style={{ gap: theme.space.sm }}>
        <AppText tone="danger" accessibilityRole="alert">{timer.error}</AppText>
        <Button label="もう一度読み込む" variant="secondary" disabled={busy} onPress={timer.refresh} />
      </View>}
      {state.status === 'loading' && !timer.error && <Loading />}
      {state.status !== 'loading' && <TimerBody key={state.bean?.id ?? 'none'} state={state} left={left} fade={fade} timer={timer} editing={editing} setEditing={setEditing} head={head} tail={tail} />}
      {state.status === 'finished' && <FinishedTasting key={state.brew.id} state={state} timer={timer} confirmRef={confirmRef} setConfirm={setConfirm} pad={pad} />}
    </Screen>
  );
}
