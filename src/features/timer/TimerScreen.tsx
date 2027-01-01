import { Fragment, useCallback, useRef, useState, type RefObject } from 'react';
import { Keyboard, View, useWindowDimensions, type HostInstance, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { AppText, Blank, Button, CellGroup, ConditionCells, Fade, Fold, Header, IconButton, NoSwipeBack, NumberCell, PourTable, Screen, Tip } from '@/components';
import { conditionRows } from '@/components/conditions';
import { confirm as ask } from '@/components/dialog';
import { useGear } from '@/components/gear';
import { GlassFade } from '@/components/Glass';
import { useScreenDial } from '@/components/Screen';
import { FrontContext } from '@/components/Sheet';
import { finishTip, useTip } from '@/components/tips';
import { BeanChooser } from '@/features/beans/BeanChooser';
import { PresetChooser } from '@/features/presets/PresetChooser';
import { previousTaste, selectedPreset } from '@/logic/defaults';
import { dialStarts } from '@/logic/dial';
import { nextPourStep } from '@/logic/pours';
import { pastTaste } from '@/logic/suggest';
import { useTheme } from '@/theme';
import { Amount } from './Amount';
import { Clock } from './Clock';
import { KeepAwake } from './KeepAwake';
import { cardsHeight, timerLayout, timerSpace } from './layout';
import { LiveRing } from './LiveRing';
import { firstCup, plannedPours, sessionPlan, timerSuggestion, timerTips, type FinishedState, type ReadyState, type RunningState, type TimerState } from './model';
import { PourButton } from './PourButton';
import { PourDots } from './PourDots';
import { pourDots, timerRing } from './progress';
import { Ring } from './Ring';
import { useTimerParts } from './TimerLayout';

const overlaidTop = { position: 'absolute', top: 0, left: 0, right: 0 } as const;
const overlaidBottom = { position: 'absolute', bottom: 0, left: 0, right: 0 } as const;

// 置いた View の高さ。置いたときは描く前に測り、そのあとは変わるたびに受け取る。
function useHeight() {
  const [height, setHeight] = useState(0);
  const ref = useCallback((view: HostInstance | null) => { if (view) setHeight(view.getBoundingClientRect().height); }, []);
  const onLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => setHeight(layout.height);
  return [{ ref, onLayout, collapsable: false }, height] as const;
}

// 使う豆の行と条件の面。使う豆の行は、左が豆（用意では前回の味わいの印を添える）、右がプリセット（用意だけ。1 つもなければ出さない）で、大きな文字では 2 行に積む。
// 抽出の確定では、下書きを書き換える面になる。
// 条件は、選んでいる豆が替わると作り直し、動きなしで入れ替える。豆の面は作り直さないので、選んでいる豆を消しても、開いている豆を選ぶ面は残る。
function Cards({ state }: { state: ReadyState | FinishedState }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const { timer, flight: { flying }, bean, chooseBean, tasting, mark } = useTimerParts();
  const { busy } = timer;
  const ready = state.status === 'ready' ? state : null;
  const gear = useGear();
  const brew = state.status === 'ready' ? state.conditions : tasting?.draft ?? state.brew;
  const tips = timerTips(state, gear);
  const presets = ready?.presets ?? [];
  const listed = presets.length > 0;
  const stacked = fontScale >= theme.layout.stackFontScale;
  const beside = listed && !stacked;
  return (
    <View style={{ gap: theme.space.gap }}>
      <View>
        <CellGroup shown={ready !== null || tasting !== null} pad={theme.space.none}>
          <View style={{ flexDirection: stacked ? 'column' : 'row' }}>
            <View style={!stacked && { flex: 1 }}>
              <BeanChooser bean={bean} beans={state.beans} brews={state.brews} previous={ready ? previousTaste(ready.brews, ready.bean?.id ?? null) : undefined}
                landing={{ ref: mark, waiting: flying }} locked={!ready && !tasting} followed={beside} disabled={busy || tasting?.busy} onChoose={chooseBean} onChange={(_, done) => timer.reloadBeans(done)} />
            </View>
            {listed && (
              <PresetChooser preset={selectedPreset(presets)} presets={presets} beside={beside} busy={busy}
                onChoose={timer.selectPreset} onChange={timer.changePresets} />
            )}
          </View>
        </CellGroup>
        <Tip id={!flying && tips.includes('bean') ? 'bean' : null} points="up" at={beside ? { left: theme.size.row } : undefined} />
        <Tip id={!flying && tips.includes('preset') ? 'preset' : null} points="up" at={beside ? { right: theme.size.touch } : undefined} />
      </View>
      <Fragment key={state.bean?.id ?? 'none'}>
        <ConditionCells conditions={brew} deltas={flying || !ready ? undefined : timerSuggestion(ready, gear)?.deltas} onChange={ready ? timer.edit : tasting?.setNumber}
          disabled={tasting !== null && (tasting.busy || busy)} />
      </Fragment>
    </View>
  );
}

// 用意と計測中の本文。上から、円の時計、使う豆の行と条件の面。計測中は、条件の面の位置に目安の累計湯量の面を出し、ほかは薄れて入れ替わる。
// 円の大きさと位置は timerLayout が決める。用意では条件の下の文と吹き出し（下の帯の高さ footerTip を含む）の分だけ、円が上へ動くか縮む。計測中は、下の帯の吹き出しが出入りしても円は動かない。大きな文字では縮めず、本文を送る。
// 前回の抽出に自分の味わいがなければ、条件の下の文の場所で、入力すれば提案することを伝える。
// bottom は円より下の範囲、tip は用意の吹き出しで、どちらも見える位置まで送るために渡す。state は、薄れて消えるあいだも描けるように受け取る。
function Measure({ state, footerTip, bottom, tip }: {
  state: Exclude<TimerState, FinishedState>; footerTip: number; bottom: RefObject<HostInstance | null>; tip: RefObject<HostInstance | null>;
}) {
  const theme = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { timer: { loadFailed }, flight: { flying } } = useTimerParts();
  const [cardsArea, cards] = useHeight();
  const [belowArea, below] = useHeight();
  const ready = state.status === 'ready' && !loadFailed ? state : null;
  const running = state.status === 'running' ? state : null;
  // 段の数が分からない読み込み中は、2 段にする。
  const gear = useGear();
  const conditions = ready?.conditions ?? running?.session;
  const rows = conditions ? conditionRows(gear, conditions) : 2;
  const { slot, extra } = timerSpace({ running: running !== null, rows, cards, below, footerTip });
  const layout = timerLayout({ width, height, top: insets.top, bottom: insets.bottom, rows, extra: fontScale >= theme.layout.stackFontScale ? 0 : extra });
  const head = insets.top + theme.space.headerTop + theme.size.touch + theme.space.sm;
  const plan = running && sessionPlan(running.session);
  const water = running && plan && timerRing(running.session.pours, plan, 0).water;
  const phase = running ? (nextPourStep(running.session.pours).phase === 'end' ? 'pour' : 'wait') : undefined;
  const clock = <Clock diameter={layout.diameter} startedAt={running?.session.startedAt ?? null} endedAt={running?.endedAt ?? null} phase={phase} failed={running?.saveFailed} />;
  const suggestion = ready && timerSuggestion(ready, gear);
  const spoken = flying ? '' : suggestion?.spoken ?? '';
  const starter = ready && firstCup(ready, gear);
  const untasted = ready !== null && previousTaste(ready.brews, ready.bean?.id ?? null) === null;
  const planText = flying ? '' : suggestion?.planText ?? '';
  return (
    <View style={{ flexGrow: 1 }}>
      <View style={{ height: layout.top - head }} />
      <View style={{ alignSelf: 'center' }}>
        {running && plan
          ? <LiveRing diameter={layout.diameter} pours={running.session.pours} plan={plan} startedAt={running.session.startedAt} endedAt={running.endedAt}>{clock}</LiveRing>
          : <Ring diameter={layout.diameter}>{clock}</Ring>}
      </View>
      <View style={{ flexGrow: 1, minHeight: theme.space.md }} />
      {loadFailed || state.status === 'loading' ? (
        <View style={{ minHeight: cardsHeight(rows) }}><Blank message={loadFailed ? 'タイマーを読み込めませんでした。' : undefined} /></View>
      ) : (
        <View ref={bottom} collapsable={false}>
          <View {...cardsArea} style={{ minHeight: slot, justifyContent: 'flex-end' }}>
            {/* 薄れて消えるほうの吹き出しは出さない。 */}
            <FrontContext value={ready !== null}>
              <Fade style={!ready && overlaidBottom}>{ready && <Cards state={ready} />}</Fade>
            </FrontContext>
            <Fade style={ready && overlaidBottom}>{running && water != null && <Amount water={water} pouring={phase === 'pour'} />}</Fade>
            {/* 次の一杯の読み上げは、条件の面の下の余白に置く。条件の下は、文も吹き出しもなければ高さがなく、高さのない親に置いた要素は読み上げに出ない。 */}
            {spoken !== '' && (
              <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="次の一杯" accessibilityValue={{ text: spoken }} pointerEvents="none"
                style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: theme.space.md }} />
            )}
          </View>
          <View {...belowArea}>
            <Tip ref={tip} id={ready && !flying && timerTips(ready, gear).includes('number') ? 'number' : null} points="up" />
            <Fold>
              {starter ? (
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ paddingTop: theme.space.gap }}>
                  <AppText variant="caption" tone="textMuted" style={{ textAlign: 'center' }}>{starter.label}</AppText>
                </View>
              ) : planText !== '' ? (
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ paddingTop: theme.space.gap }}>
                  <AppText variant="label" tone="accent" style={{ textAlign: 'center' }}>{planText}</AppText>
                </View>
              ) : untasted && (
                <View style={{ paddingTop: theme.space.gap }}>
                  <AppText variant="caption" tone="textMuted" style={{ textAlign: 'center' }}>前回の味わいを入力すると、次の一杯を提案します</AppText>
                </View>
              )}
            </Fold>
          </View>
        </View>
      )}
    </View>
  );
}

// 抽出の確定の本文。総抽出時間の面、使う豆の行、条件の面、投目の表。
function Confirmation({ state }: { state: FinishedState }) {
  const { space } = useTheme();
  const { timer: { busy, loadFailed }, tasting } = useTimerParts();
  const brew = tasting?.draft ?? state.brew;
  const disabled = busy || tasting?.busy;
  return (
    <View style={{ flexGrow: 1, gap: space.gap }}>
      {/* 数字の面は置かれた場所の余りへ伸びるので、伸びない枠に置き、決まった高さにする。 */}
      <View>
        <NumberCell kind="duration" variant="total" label="総抽出時間" value={brew.durationSec} start={dialStarts.duration}
          onChange={tasting ? (value) => tasting.setNumber('durationSec', value) : undefined} disabled={disabled || loadFailed} />
      </View>
      {loadFailed ? <Blank message="タイマーを読み込めませんでした。" /> : (
        <>
          <Cards state={state} />
          <PourTable pours={brew.pours} plan={tasting ? undefined : sessionPlan(state.session)} waterWeight={brew.waterWeight}
            issue={tasting?.check.issue} onChange={tasting?.setPour} disabled={disabled} />
        </>
      )}
    </View>
  );
}

// 下の帯の右に並べるボタン。用意では「目安を使う」か「反映」で、なければ null。
function useSideButton(state: ReadyState | RunningState | FinishedState) {
  const { size } = useTheme();
  const gear = useGear();
  if (state.status !== 'ready') return null;
  if (firstCup(state, gear)) return size.guide;
  return timerTips(state, gear).includes('apply') ? size.finish : null;
}

// 下の帯の吹き出し。指すボタンのすぐ上に置き、帯が上へ伸びるので、ボタンは動かない。ダイヤルを出している間は、ダイヤルが動かないように、閉じるまで待たせる。
function TimerControlsTips({ state }: { state: ReadyState | RunningState | FinishedState }) {
  const { size, space } = useTheme();
  const { width } = useWindowDimensions();
  const { flight: { flying } } = useTimerParts();
  const held = useScreenDial().selected !== null;
  const side = useSideButton(state);
  const tips = timerTips(state, useGear());
  const left = (beside: number) => ({ left: (width - 2 * space.edge - space.gap - beside) / 2 });
  const last = state.status === 'ready' ? previousTaste(state.brews, state.bean?.id ?? null) : undefined;
  return (
    <>
      <Tip id={!flying && tips.includes('apply') ? 'apply' : null} held={held} points="down" at={{ right: size.finish / 2 }} last={last ? pastTaste(last) : undefined} />
      <Tip id={tips.find((id) => id === 'start' || id === 'review') ?? null} held={held} points="down" at={side === null ? undefined : left(side)} />
      <Tip id={tips.find((id) => id === 'pourEnd' || id === 'pourStart') ?? null} held={held} points="down" at={left(size.finish)} />
      <Tip id={tips.includes('finish') ? 'finish' : null} held={held} points="down" at={{ right: size.finish / 2 }} />
    </>
  );
}

// 下の帯のボタン。どの状態も同じ高さと左右の端で、主ボタンが残りの幅を使う。
// 用意は「開始」と、その右に「目安を使う」か「反映」。「反映」の場所は、味わいの丸が飛んでいるあいだは空けておき、着いてから現す。
// 計測中は投目のボタンと「終了」。「終了」は投目のボタンより幅が狭い。押し間違えて終了しても、抽出の確定の山形で計測に戻れる。文字が大きいときは、1 行に収まるよう「終了」の印を省く。
// 注いでいる手元はぶれるので、計測中のボタンの上で始めた指では戻らない。
// 終了の保存に失敗したあとは、投目を足せないので「保存を再試行」だけを全幅で出す。
function TimerControls({ state }: { state: ReadyState | RunningState | FinishedState }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const { timer: { busy, start, pour, finish, apply }, flight: { flying }, tasting, confirm } = useTimerParts();
  const side = useSideButton(state);
  const gear = useGear();
  // 「目安を使う」は、決まった幅に全部の字（全角は 1 字が文字の大きさと同じ幅）が入るところで、拡大を止める。
  const guide = '目安を使う';
  const guideScale = (theme.size.guide - 2 * theme.space.lg) / (guide.length * theme.typography.button.fontSize);
  if (state.status === 'ready') {
    const starter = firstCup(state, gear);
    return (
      <View style={{ flexDirection: 'row', gap: theme.space.gap }}>
        <View style={{ flex: 1 }}><Button label="開始" busy={busy} onPress={start} accessibilityHint="計測を始め、1 投目の注ぎ始めを記録します" /></View>
        {side !== null && (
          <GlassFade style={{ width: side }}>
            {starter ? <Button label={guide} maxScale={guideScale} accessibilityValue={starter.label} tone="surface" onPress={apply} />
              : !flying && <Button label="反映" accessibilityLabel="提案を反映" tone="accentSurface" onPress={apply} />}
          </GlassFade>
        )}
      </View>
    );
  }
  if (state.status === 'finished') {
    return (
      <Button label="確定" busy={busy || !tasting || tasting.busy} disabled={tasting?.check.edit === null} accessibilityHint="抽出を保存し、味わいを書く画面へ進みます"
        onPress={() => confirm(() => { finishTip('review'); router.navigate('/taste'); })} />
    );
  }
  if (state.saveFailed) return <Button label="保存を再試行" busy={busy} onPress={finish} />;
  return (
    <NoSwipeBack style={{ flexDirection: 'row', gap: theme.space.gap }}>
      <View style={{ flex: 1 }}><PourButton pours={state.session.pours} plan={sessionPlan(state.session)} busy={busy} onPress={pour} /></View>
      <Button label="終了" accessibilityLabel="終了して保存" accessibilityHint="計測を終了し、抽出を記録します"
        icon={fontScale >= theme.layout.stackFontScale ? undefined : 'finish'} tone="surface" busy={busy} onPress={finish} style={{ width: theme.size.finish }} />
    </NoSwipeBack>
  );
}

// タイマーの画面。用意・計測中・抽出の確定が、その場で入れ替わる。
// 用意と計測中では円の時計が同じ位置に留まり、抽出の確定では総抽出時間の面から始まる本文に薄れて入れ替わる。
// 計測中の山形は計測をやめて用意へ、抽出の確定の山形は「終了」を押す直前の計測中へ戻す。どちらも、上端の行の同じ位置に出す。
// 上端の行の左右には、用意のあいだだけ、マイページと抽出の記録の入口を置く。タイマーを読み込めなくても、ほかの画面は開ける。中央には投目の丸を重ねる。
export default function TimerScreen() {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { timer, flight: { state, leaving, tasted }, tasting } = useTimerParts();
  const { busy, loadFailed } = timer;
  const ready = state.status === 'ready' ? state : null;
  const running = state.status === 'running' ? state : null;
  const finished = state.status === 'finished' ? state : null;
  const back = running && !running.saveFailed ? {
    backLabel: '計測をやめる',
    onBack: () => ask({ title: '計測をやめますか？', message: 'この計測は記録に残りません。', cancel: '続ける', action: 'やめる', onConfirm: timer.abandon }),
  } : running ? { backLabel: '計測に戻る', onBack: timer.resume } : finished ? {
    backLabel: '計測に戻る',
    onBack: () => ask({ title: '計測に戻りますか？', message: '時計は進み続けています。この画面で書いたものは消えます。', action: '計測に戻る', onConfirm: timer.resume }),
  } : {};
  const entrance = ready !== null || (state.status === 'loading' && loadFailed);
  const open = (screen: Href) => {
    Keyboard.dismiss();
    router.navigate(screen);
  };
  // 本文は、いまの状態で見たいものが見える位置まで送る。用意では吹き出しまで（使う豆の行の吹き出しか、吹き出しがなければ上端）、計測中は目安の面の下端まで、抽出の確定では上端。
  const bottom = useRef<HostInstance>(null);
  const tip = useRef<HostInstance>(null);
  const currentTip = useTip(null);
  const focus = running && !loadFailed ? { key: 'running', latest: bottom }
    : currentTip === 'bean' || currentTip === 'preset' ? { key: currentTip } : ready ? { key: state.status, latest: tip } : { key: state.status };
  const [footer, footerTip] = useHeight();
  const dots = ready && !loadFailed ? pourDots([], plannedPours(ready)) : running ? pourDots(running.session.pours, sessionPlan(running.session)) : [];
  // 味わいの「確定」を終えると作り直し、次の一杯の用意が薄く現れる。
  const round = leaving ? 'leaving' : tasted ?? 'first';
  const appears = tasted !== null;
  // 抽出の確定に重ねて薄れて消えるときも、用意と計測中の本文の高さを保つ。
  const { body } = timerLayout({ width, height, top: insets.top, bottom: insets.bottom, extra: 0 });
  return (
    <Screen focus={focus} bodyEnd={finished ? undefined : theme.space.gap - theme.space.md}
      header={<View>
        <Header {...back} backDisabled={loadFailed} busy={busy || tasting?.busy}
          leading={entrance && <IconButton icon="myPage" label="マイページ" busy={busy} onPress={() => open('/my-page')} />}>
          <GlassFade>{entrance && <IconButton icon="records" label="抽出の記録" busy={busy} onPress={() => open('/records')} />}</GlassFade>
        </Header>
        <View pointerEvents="none" style={{ position: 'absolute', top: theme.space.headerTop, height: theme.size.touch, left: theme.space.edge + theme.size.touch, right: theme.space.edge + theme.size.touch, justifyContent: 'center' }}>
          <Fade key={round} appears={appears}><PourDots dots={dots} /></Fade>
        </View>
      </View>}
      footer={loadFailed ? <Button label="もう一度読み込む" busy={busy} onPress={timer.refresh} />
        : state.status !== 'loading' && <><View {...footer}><TimerControlsTips state={state} /></View><TimerControls state={state} /></>}>
      {running && running.endedAt === null && <KeepAwake />}
      <Fade key={round} appears={appears} style={{ flexGrow: 1 }}>
        <Fade style={finished ? [overlaidTop, { height: body }] : { flexGrow: 1 }}>{state.status !== 'finished' && <Measure state={state} footerTip={footerTip} bottom={bottom} tip={tip} />}</Fade>
        <Fade style={finished ? { flexGrow: 1 } : overlaidTop}>{finished && <Confirmation state={finished} />}</Fade>
      </Fade>
    </Screen>
  );
}
