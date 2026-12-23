import { useEffect, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, Alert, Keyboard, StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AppText, BeanChooser, Button, ClockField, ConditionFacts, Fade, Icon, IconButton, Loading, PourList, Screen, TasteGlyph, useReduceMotion } from '@/components';
import { describeTaste } from '@/components/taste';
import * as db from '@/db';
import type { Brew } from '@/domain/types';
import { TastingNotes, TastingPeople, TastingSheets, useTasting, type Tasting } from '@/features/records/Tasting';
import { nextPourStep } from '@/logic/pours';
import { useTheme } from '@/theme';
import { conditionsForm, validateConditions, type ConditionField } from '@/components/conditions';
import { Clock } from './Clock';
import { previousBrew, spokenSuggestion, suggestionApplicable, suggestionDeltas, timerSuggestion, type FinishedState, type ReadyState, type RunningState } from './model';
import { RunningTimer } from './RunningTimer';
import { saveTasting } from './storage';
import { useTimer } from './useTimer';

type Timer = ReturnType<typeof useTimer>;

// 前回の抽出の自分の味わいの小さな図。提案の理由として読むだけで、押せない。
function PreviousTaste({ previous }: { previous: Brew }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      accessibilityLabel="前回の味わい"
      accessibilityValue={{ text: describeTaste(previous.taste) }}
      style={{ minWidth: theme.size.touch, minHeight: theme.size.touch, alignItems: 'center', justifyContent: 'center' }}
    >
      <TasteGlyph value={previous.taste} />
    </View>
  );
}

// 前回の味わいと次の一杯。続けるときは続ける印、反映すると欄が変わるときは反映のボタンを添える。
// 変わる項目と値は条件の数字の下の矢印が示すので、「次の一杯」の読み上げの要素は場所を取らずに行の下に重ねる。
function NextCup({ previous, suggestion, applied, applicable, disabled, onApply }: {
  previous: Brew; suggestion: ReturnType<typeof timerSuggestion>; applied: boolean; applicable: boolean; disabled: boolean; onApply: () => void;
}) {
  const theme = useTheme();
  const keep = suggestion?.kind === 'keep';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.lg, minHeight: theme.size.control }}>
      {suggestion && (
        <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="次の一杯" accessibilityValue={{ text: spokenSuggestion(suggestion, applied) }}
          pointerEvents="none" style={StyleSheet.absoluteFill} />
      )}
      <PreviousTaste previous={previous} />
      {keep && <Icon name="keep" tone="accent" />}
      {applicable && <Button label="反映" accessibilityLabel="提案を反映" variant="secondary" disabled={disabled} onPress={onApply} />}
    </View>
  );
}

// 用意・計測中・抽出の確定で同じ 1 つの並び。上から、使う豆、時計、条件、その下に用意では前回の味わいと提案の行、計測中と抽出の確定は投目。
// 「開始」と「終了」を押しても、豆の名前・時計・条件・投目は同じ部品のまま同じ位置と大きさに留まる。
// 用意では条件の 4 つの数字をその場で書き換えられ、計測中は同じ数字が読むだけになる。
// 抽出の確定（tasting がある）では、時計が総抽出時間の欄になり、条件と投目の数字とともに、tasting の下書きをその場で書き換える欄になる。豆は選び直せない。
// 計測に入ると、豆の山形・提案の動き・提案の行は薄れて消え、投目の並びはその場に薄く現れる。
// left は、この画面で計測に入る直前の用意の状態。開き直して計測中から始まったときは null で、動きなしで計測中の並びを出す。
// fade は、計測に入る動きを付けるか（この画面で計測に入り、「視差効果を減らす」がオフのとき）。head と tail は、計測中と抽出の確定で本文を送って見せる範囲の上端（時計と条件）と下端（投目の並び）。
function TimerBody({ state, left, fade, timer, head, tail, tasting }: {
  state: ReadyState | RunningState | FinishedState; left: ReadyState | null; fade: boolean; timer: Timer; head: RefObject<HostInstance | null>; tail: RefObject<HostInstance | null>;
  tasting?: Tasting;
}) {
  const theme = useTheme();
  const ready = state.status === 'ready' ? state : null;
  const running = state.status === 'running' ? state : null;
  const source = ready ?? left;
  const previous = source && previousBrew(source);
  const suggestion = source && timerSuggestion(source);
  const applied = suggestion !== null && source !== null && suggestion.key === source.appliedSuggestionKey;
  const deltas = suggestion && source ? suggestionDeltas(suggestion, source.form, applied) : undefined;
  const applicable = suggestion !== null && source !== null && suggestionApplicable(suggestion, source.form, applied);
  const disabled = timer.busy || timer.loadFailed;
  const editable = tasting !== undefined && !tasting.busy && !disabled;
  const setDraft = tasting?.setDraft;
  const form = tasting?.draft.conditions ?? (state.status === 'ready' ? state.form : conditionsForm(state.status === 'running' ? state.session : state.brew));
  const onCondition = ready ? timer.edit
    : editable && setDraft ? (field: ConditionField, value: string) => setDraft((current) => ({ ...current, conditions: { ...current.conditions, [field]: value } }))
    : undefined;
  return (
    <>
      <BeanChooser bean={state.bean} beans={ready?.beans ?? []} locked={!ready} disabled={disabled}
        onChoose={(bean) => timer.selectBean(bean === null ? null : String(bean.id))} />
      <View ref={head} style={{ gap: theme.space.xl }}>
        {tasting
          ? (
            <View style={{ alignItems: 'center' }}>
              <ClockField label="総抽出時間" value={tasting.draft.duration} variant="clock" editable={editable} error={tasting.check.errors.duration ?? undefined}
                onChange={(value) => setDraft?.((current) => ({ ...current, duration: value }))} />
            </View>
          )
          : <Clock startedAt={running?.session.startedAt ?? null} endedAt={running?.endedAt ?? null}
            failed={running !== null && running.endedAt !== null && !timer.busy} fixed={running !== null} />}
        <ConditionFacts form={form} deltas={deltas} onChange={onCondition} fixed={running !== null} />
      </View>
      {ready && previous && <NextCup previous={previous} suggestion={suggestion} applied={applied} applicable={applicable} disabled={disabled} onApply={timer.apply} />}
      {(running || tasting) && (
        <View ref={tail}>
          <Fade shown initial={!fade}>
            {tasting
              ? <PourList pours={tasting.draft.pours} issue={tasting.check.errors.pour}
                onChange={editable && setDraft ? (index, field, value) => setDraft((current) => ({
                  ...current, pours: current.pours.map((pour, at) => (at === index ? { ...pour, [field]: value } : pour)),
                })) : undefined} />
              : running && <RunningTimer pours={running.session.pours} live={running.endedAt === null} report={timer.report} />}
          </Fade>
          {fade && previous && (
            <Fade shown={false} initial style={StyleSheet.absoluteFill}>
              <NextCup previous={previous} suggestion={suggestion} applied={applied} applicable={applicable} disabled onApply={timer.apply} />
            </Fade>
          )}
        </View>
      )}
    </>
  );
}

// 下の帯の「確定」の見え方。押したときの処理は、終了後の状態が ref に置く。
type Confirm = { saving: boolean; disabled: boolean };

// 終了して抽出を保存したあとの状態。抽出の内容（総抽出時間・条件・投目）と味わいを 1 つの下書きで持ち、2 つのページで分けて書く。
// 抽出の確定（page が brew）は、計測中と同じ並びで抽出の内容を直す。味の評価のページ（page が taste）は、左上の「抽出に戻る」の山形の下に、
// 記録の画面と同じ味わいの部分（飲んだ人と図、メモ、名前の面）を置く。
// 下の帯の「確定」は、書き換えがあれば下書き全体を保存して知らせ、なければ保存せずに、抽出の確定なら味の評価のページへ、味の評価のページなら次の一杯の用意へ移す。
// 誤りのある欄がある間と、処理中は押せない。保存するのはタイマーで書き換えた項目だけで、記録の画面で先に確定した内容は残す。
// 抽出の確定で保存した抽出は、以後の比べの基準にする。
function FinishedBrew({ state, timer, page, setPage, head, tail, confirmRef, setConfirm }: {
  state: FinishedState; timer: Timer; page: 'brew' | 'taste'; setPage: (page: 'brew' | 'taste') => void;
  head: RefObject<HostInstance | null>; tail: RefObject<HostInstance | null>;
  confirmRef: RefObject<() => void>; setConfirm: (confirm: Confirm) => void;
}) {
  const theme = useTheme();
  const tasting = useTasting(state.brew, state.selfName);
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

  if (page === 'brew') return <TimerBody state={state} left={null} fade={false} timer={timer} head={head} tail={tail} tasting={tasting} />;
  return (
    <>
      <View style={{ flexDirection: 'row', marginHorizontal: -theme.space.sm }}>
        <IconButton icon="back" label="抽出に戻る" disabled={busy} onPress={() => { Keyboard.dismiss(); setPage('brew'); }} />
      </View>
      <TastingPeople tasting={tasting} />
      <TastingNotes tasting={tasting} />
      <TastingSheets tasting={tasting} guestNames={state.guestNames} />
    </>
  );
}

// 計測中の下の帯。「開始」と同じ高さと左右の端に、投目のボタン（主、残りの幅いっぱい）と、その右に輪郭の「終了」を並べる。
// 投目のボタンは注ぎ始めが塗りと注ぐ印、注ぎ終わりが輪郭と一時停止の印で、画面をほとんど見ずに見分けられる。文字が大きいときは印を出さず、塗りと輪郭で見分ける。押すたびに注いでいる投目の注ぎ終わりか、次の投目の注ぎ始めを記録する。
// 保存の間の押下は useTimer が受け流すので、投目のボタンは押せない見た目にしない。
// 「終了」は投目のボタンより幅が狭く、続けて投目を押しても誤って押さないよう間を大きく空ける。文字が大きいときは、1 行に収まるよう「終了」を停止の印だけにする。
// 保存に失敗したあとは、同じ場所が「保存を再試行」になる。
function RunningControls({ state, disabled, onPour, onFinish }: { state: RunningState; disabled: boolean; onPour: () => void; onFinish: () => void }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= theme.layout.stackFontScale;
  const step = nextPourStep(state.session.pours);
  const starting = step.phase === 'start';
  const saving = state.endedAt !== null;
  return (
    <View style={{ flexDirection: 'row', gap: theme.space.xxl }}>
      <Button label={`${step.number}投目`} accessibilityLabel={`${step.number} 投目の${starting ? '注ぎ始め' : '注ぎ終わり'}`}
        icon={large ? undefined : starting ? 'pourStart' : 'pourEnd'} variant={starting ? 'primary' : 'secondary'} size="large"
        disabled={disabled || saving} onPress={onPour} style={{ flex: 1 }} />
      <Button label={saving ? '保存を再試行' : '終了'} accessibilityLabel={saving ? '保存を再試行' : '終了して保存'} icon="finish" iconOnly={large} variant="secondary" size="large"
        disabled={disabled} onPress={onFinish} accessibilityHint="計測を終了し、抽出を記録します" />
    </View>
  );
}

export default function TimerScreen() {
  const timer = useTimer();
  const theme = useTheme();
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
  // 味の評価のページを開いている抽出の id。抽出の確定のあいだと、ほかの状態では null。
  const [tasteOf, setTasteOf] = useState<number | null>(null);
  const page = state.status === 'finished' && tasteOf === state.brew.id ? 'taste' : 'brew';
  // 本文は、いまの状態で操作するものが見える位置まで送る。用意と味の評価のページは上端、計測中と抽出の確定は時計からいちばん新しい投目まで。
  const head = useRef<HostInstance>(null);
  const tail = useRef<HostInstance>(null);
  const focus = state.status === 'ready' ? { key: 'ready', range: null, animated: false }
    : state.status === 'running' ? { key: `running-${state.session.pours.length}`, range: [head, tail] as const, animated: false }
    : state.status === 'finished' ? (page === 'taste'
      ? { key: `taste-${state.brew.id}`, range: null, animated: false }
      : { key: `finished-${state.brew.id}`, range: [head, tail] as const, animated: false })
    : undefined;
  const startControl = state.status === 'ready' && (
    <Button label="開始" size="large" busy={busy} disabled={disabled || !validateConditions(state.form).valid} onPress={() => {
      Keyboard.dismiss();
      timer.start();
    }} accessibilityHint="計測を始め、1 投目の注ぎ始めを記録します" />
  );
  const runningControl = state.status === 'running' && (
    <Fade shown initial={!fade}><RunningControls state={state} disabled={loadFailed} onPour={timer.pour} onFinish={timer.finish} /></Fade>
  );
  const finishedControl = state.status === 'finished' && (
    <Button label="確定" size="large" busy={confirm.saving || busy} disabled={confirm.disabled || busy} onPress={() => confirmRef.current()}
      accessibilityHint={page === 'brew' ? '抽出を保存し、味わいを書くページへ進みます' : '味わいを保存し、次の一杯の用意に戻ります'} />
  );
  return (
    <Screen edges={['top', 'left', 'right']} footer={startControl || runningControl || finishedControl || undefined} focus={focus} contentStyle={{ gap: theme.space.lg, paddingBottom: theme.space.lg }}>
      {timer.error && <View style={{ gap: theme.space.sm }}>
        <AppText tone="danger" accessibilityRole="alert">{timer.error}</AppText>
        <Button label="もう一度読み込む" variant="secondary" disabled={busy} onPress={timer.refresh} />
      </View>}
      {state.status === 'loading' && !timer.error && <Loading />}
      {state.status === 'finished'
        ? <FinishedBrew key={state.brew.id} state={state} timer={timer} page={page} setPage={(next) => setTasteOf(next === 'taste' ? state.brew.id : null)}
          head={head} tail={tail} confirmRef={confirmRef} setConfirm={setConfirm} />
        : state.status !== 'loading' && <TimerBody key={state.bean?.id ?? 'none'} state={state} left={left} fade={fade} timer={timer} head={head} tail={tail} />}
    </Screen>
  );
}
