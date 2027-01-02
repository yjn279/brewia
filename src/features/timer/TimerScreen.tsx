import { Fragment, useCallback, useRef, useState, type RefObject } from 'react';
import { Animated, Keyboard, View, useWindowDimensions, type HostInstance, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useIsFocused } from 'expo-router';
import { AppText, Blank, Button, CellGroup, ConditionCells, Drawer, Fade, Fold, Header, HeaderTitle, IconButton, NoSwipeBack, NumberCell, PourTable, Screen, Tip, useDrawer } from '@/components';
import { conditionRows } from '@/components/conditions';
import { confirm as ask } from '@/components/dialog';
import { useProgress } from '@/components/Fade';
import { useGear } from '@/components/gear';
import { GlassFade } from '@/components/Glass';
import { useScreenPressGuard } from '@/components/Screen';
import { FrontContext } from '@/components/Sheet';
import { finishTip, useTip } from '@/components/tips';
import { BeanChooser } from '@/features/beans/BeanChooser';
import { MyPageScreen } from '@/features/people/MyPageScreen';
import { PresetChooser } from '@/features/presets/PresetChooser';
import { previousTaste, selectedPreset } from '@/logic/defaults';
import { dialStarts } from '@/logic/dial';
import { nextPourStep } from '@/logic/pours';
import { pastTaste } from '@/logic/suggest';
import { useTheme } from '@/theme';
import { Amount } from './Amount';
import { Clock } from './Clock';
import { KeepAwake } from './KeepAwake';
import { cardsHeight, readyLayout, runningLayout } from './layout';
import { LiveRing } from './LiveRing';
import { plannedPours, sessionPlan, timerSuggestion, timerTips, type FinishedState, type ReadyState, type RunningState, type TimerState } from './model';
import { PourButton } from './PourButton';
import { PourDots } from './PourDots';
import { pourCount, pourDots, timerRing } from './progress';
import { Ring } from './Ring';
import { StartCircle } from './StartCircle';
import { useTimerParts } from './TimerLayout';

const overlaidTop = { position: 'absolute', top: 0, left: 0, right: 0 } as const;

// 置いた View の高さ。置いたときは描く前に測り、そのあとは変わるたびに受け取る。
function useHeight() {
  const [height, setHeight] = useState(0);
  const ref = useCallback((view: HostInstance | null) => { if (view) setHeight(view.getBoundingClientRect().height); }, []);
  const onLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => setHeight(layout.height);
  return [{ ref, onLayout, collapsable: false }, height] as const;
}

// 使う豆の行と条件の面。使う豆の行（用意では前回の味わいの印を添える）の下に、プリセットの行（用意だけ。1 つもなければ出さない）を続ける。
// 抽出の確定では、下書きを書き換える面になる。
// 条件は、選んでいる豆が替わると作り直し、動きなしで入れ替える。豆の面は作り直さないので、選んでいる豆を消しても、開いている豆を選ぶ面は残る。
function Cards({ state }: { state: ReadyState | FinishedState }) {
  const theme = useTheme();
  const { timer, flight: { flying }, bean, chooseBean, tasting, mark } = useTimerParts();
  const { busy } = timer;
  const ready = state.status === 'ready' ? state : null;
  const gear = useGear();
  const brew = state.status === 'ready' ? state.conditions : tasting?.draft ?? state.brew;
  const tips = timerTips(state, gear);
  const presets = ready?.presets ?? [];
  return (
    <View style={{ gap: theme.space.gap }}>
      <View>
        <Tip id={!flying && tips.includes('bean') ? 'bean' : null} points="down" />
        <CellGroup shown={ready !== null || tasting !== null} pad={theme.space.none}>
          <BeanChooser bean={bean} beans={state.beans} brews={state.brews} previous={ready ? previousTaste(ready.brews, ready.bean?.id ?? null) : undefined}
            landing={{ ref: mark, waiting: flying }} locked={!ready && !tasting} disabled={busy || tasting?.busy} onChoose={chooseBean} onChange={(_, done) => timer.reloadBeans(done)} />
          {presets.length > 0 && (
            <PresetChooser preset={selectedPreset(presets)} presets={presets} busy={busy} onChoose={timer.selectPreset} onChange={timer.changePresets} />
          )}
        </CellGroup>
        {(['follow', 'ownWay'] as const).map((id) => (
          <Tip key={id} id={!flying && tips.includes(id) ? id : null} points="up" />
        ))}
      </View>
      <Fragment key={state.bean?.id ?? 'none'}>
        <ConditionCells conditions={brew} deltas={flying || !ready ? undefined : timerSuggestion(ready, gear)?.deltas} onChange={ready ? timer.edit : tasting?.setNumber}
          disabled={tasting !== null && (tasting.busy || busy)} commitOnClose={ready !== null} />
      </Fragment>
    </View>
  );
}

// 用意と計測中の本文。上から、円の時計、使う豆の行と条件の面。計測中は、条件の面の位置に目安の累計湯量と残り時間の面を出し、ほかは薄れて入れ替わる。
// 円の大きさと位置と下の面の位置は、readyLayout と runningLayout が決める。用意では条件の下の文と吹き出し（下の帯の高さ footerTip を含む）の分だけ、下の面が上がり、円はその上の中央に置き直す。
// 計測中は直前の用意の並びを引き継ぐ。投目の予定がない計測では、円を画面の中央へ滑らかに移し、用意に戻るときも滑らかに戻す。大きな文字では文と吹き出しの分を数えず、本文を送る。
// 前回の抽出に自分の味わいがなければ、条件の下の文の場所で、入力すれば提案することを伝える。
// 用意の円は、押すと「開始」と同じく計り始める。入力中は入力を終わらせるだけにし、終わった直後は何もしない。
// bottom は円より下の範囲、tip は用意の吹き出しで、どちらも見える位置まで送るために渡す。state は、薄れて消えるあいだも描けるように受け取る。
function Measure({ state, footerTip, bottom, tip }: {
  state: Exclude<TimerState, FinishedState>; footerTip: number; bottom: RefObject<HostInstance | null>; tip: RefObject<HostInstance | null>;
}) {
  const theme = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { timer: { busy, start, loadFailed }, flight: { flying } } = useTimerParts();
  const guard = useScreenPressGuard();
  const [cardsArea, cards] = useHeight();
  const [belowArea, below] = useHeight();
  const ready = state.status === 'ready' && !loadFailed ? state : null;
  const running = state.status === 'running' ? state : null;
  // 段の数が分からない読み込み中は、2 段にする。
  const gear = useGear();
  const conditions = ready?.conditions ?? running?.session;
  const rows = conditions ? conditionRows(gear, conditions) : 2;
  const listed = ready ? ready.presets.length > 0 : running?.listed ?? false;
  const screen = { width, height, top: insets.top, bottom: insets.bottom };
  const large = fontScale >= theme.layout.stackFontScale;
  const standby = readyLayout(screen, { rows, listed, ...(ready && !large && { cards, below, footerTip }) });
  // 直前の用意の並び。起動してすぐ計測中なら、文も吹き出しもない用意と同じ。
  const [kept, setKept] = useState<typeof standby>();
  if (ready && (kept?.card !== standby.card || kept.diameter !== standby.diameter || kept.top !== standby.top)) setKept(standby);
  const head = insets.top + theme.space.headerTop + theme.size.touch + theme.space.sm;
  const plan = running && sessionPlan(running.session);
  // 下の面の目安。湯量も行き先の秒も、経過時間によらない。
  const aim = running && plan ? timerRing(running.session.pours, plan, 0) : null;
  const amount = running && aim && (aim.water !== null || aim.target !== null) ? { ...aim, startedAt: running.session.startedAt, endedAt: running.endedAt } : null;
  const going = running && runningLayout(screen, kept ?? standby, large ? 0 : footerTip, amount !== null);
  const layout = going ?? standby;
  // 予定のある計測では、最後の投のあとに下の面が消えても、円は動かさない。
  const unplanned = plan?.length === 0;
  const centered = useProgress(unplanned);
  // 中央の位置は、用意に戻る動きの間も使う。
  const [middle, setMiddle] = useState(0);
  if (going && unplanned && middle !== going.middle) setMiddle(going.middle);
  const phase = running ? (nextPourStep(running.session.pours).phase === 'end' ? 'pour' : 'wait') : undefined;
  const clock = <Clock diameter={layout.diameter} startedAt={running?.session.startedAt ?? null} endedAt={running?.endedAt ?? null} phase={phase} failed={running?.saveFailed} />;
  const suggestion = ready && timerSuggestion(ready, gear);
  const spoken = flying ? '' : suggestion?.spoken ?? '';
  const untasted = ready !== null && previousTaste(ready.brews, ready.bean?.id ?? null) === null;
  const planText = flying ? '' : suggestion?.planText ?? '';
  return (
    <View style={{ flexGrow: 1 }}>
      <View style={{ height: layout.top - head }} />
      <Animated.View style={{ alignSelf: 'center', transform: [{ translateY: centered.interpolate({ inputRange: [0, 1], outputRange: [0, middle - layout.top] }) }] }}>
        {running && plan
          ? <LiveRing diameter={layout.diameter} pours={running.session.pours} plan={plan} startedAt={running.session.startedAt} endedAt={running.endedAt}>{clock}</LiveRing>
          : (
            <StartCircle diameter={layout.diameter} disabled={!ready} busy={busy} onPress={guard ?? start}>
              <Ring diameter={layout.diameter}>{clock}</Ring>
            </StartCircle>
          )}
      </Animated.View>
      <View style={{ flexGrow: 1, minHeight: theme.space.md }} />
      {loadFailed || state.status === 'loading' ? (
        <View style={{ minHeight: cardsHeight(rows) }}><Blank message={loadFailed ? 'タイマーを読み込めませんでした。' : undefined} /></View>
      ) : (
        <View ref={bottom} collapsable={false}>
          <View style={going ? { height: going.slot } : { minHeight: cardsHeight(rows, listed), justifyContent: 'flex-end' }}>
            {/* 薄れて消えるほうは、用意と計測中の同じ上端に重ねる。薄れて消える吹き出しは出さない。 */}
            <View {...cardsArea} style={!ready && overlaidTop}>
              <FrontContext value={ready !== null}>
                <Fade>{ready && <Cards state={ready} />}</Fade>
              </FrontContext>
            </View>
            <Fade style={ready && overlaidTop}>{going && amount && <Amount {...amount} height={going.slot} />}</Fade>
            {/* 次の一杯の読み上げは、条件の面の下の余白に置く。条件の下は、文も吹き出しもなければ高さがなく、高さのない親に置いた要素は読み上げに出ない。 */}
            {spoken !== '' && (
              <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="次の一杯" accessibilityValue={{ text: spoken }} pointerEvents="none"
                style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: theme.space.md }} />
            )}
          </View>
          {/* 計測中は場所を取らず、用意で出ていた所で消える。 */}
          <View {...belowArea} style={running && [overlaidTop, { top: Math.max(cards, cardsHeight(rows, listed)) }]}>
            <Tip ref={tip} id={ready && !flying && timerTips(ready, gear).includes('number') ? 'number' : null} points="up" />
            <Fold>
              {planText !== '' ? (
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
        <NumberCell kind="duration" variant="total" label="総抽出時間" name="総抽出時間" value={brew.durationSec} start={dialStarts.duration}
          onChange={tasting ? (value) => tasting.setNumber('durationSec', value) : undefined} disabled={disabled || loadFailed} />
      </View>
      {loadFailed ? <Blank message="タイマーを読み込めませんでした。" /> : (
        <>
          <Cards state={state} />
          <PourTable pours={brew.pours} plan={tasting ? undefined : sessionPlan(state.session)} waterWeight={brew.waterWeight}
            issue={tasting?.check.issue} onChange={tasting?.setPours} disabled={disabled} />
        </>
      )}
    </View>
  );
}

// 下の帯の右に並べる「提案を使う」の幅。用意で反映できる提案がなければ null。
function useSideButton(state: ReadyState | RunningState | FinishedState) {
  const { size } = useTheme();
  const gear = useGear();
  return state.status === 'ready' && timerTips(state, gear).includes('apply') ? size.side : null;
}

// 下の帯の吹き出し。指すボタンのすぐ上に置き、帯が上へ伸びるので、ボタンは動かない。
function TimerControlsTips({ state }: { state: ReadyState | RunningState | FinishedState }) {
  const { size, space } = useTheme();
  const { width } = useWindowDimensions();
  const { flight: { flying } } = useTimerParts();
  const side = useSideButton(state);
  const tips = timerTips(state, useGear());
  const left = (beside: number) => ({ left: (width - 2 * space.edge - space.gap - beside) / 2 });
  const last = state.status === 'ready' ? previousTaste(state.brews, state.bean?.id ?? null) : undefined;
  return (
    <>
      <Tip id={!flying && tips.includes('apply') ? 'apply' : null} points="down" at={{ right: size.side / 2 }} last={last ? pastTaste(last) : undefined} />
      <Tip id={tips.find((id) => id === 'start' || id === 'review') ?? null} points="down" at={side === null ? undefined : left(side)} />
      <Tip id={tips.find((id) => id === 'pourEnd' || id === 'pourStart') ?? null} points="down" at={left(size.finish)} />
      <Tip id={tips.includes('finish') ? 'finish' : null} points="down" at={{ right: size.finish / 2 }} />
    </>
  );
}

// 下の帯のボタン。どの状態も同じ高さと左右の端で、主ボタンが残りの幅を使う。
// 用意は「開始」と、その右に「提案を使う」。「提案を使う」の場所は、味わいの丸が飛んでいるあいだは空けておき、着いてから現す。
// 計測中は投目のボタンと「落ち切り」（お湯が落ち切ったら押して終了する）。「落ち切り」は投目のボタンより幅が狭く、1 行に収まる倍率で文字の拡大を止める。押し間違えて終了しても、抽出の確定の山形で計測に戻れる。
// 用意と計測中のボタンの上で始めた指は、横のスワイプにしない。押した指が横へずれても、淹れ始めと注ぎの記録の押しが消えない。
// 終了の保存に失敗したあとは、投目を足せないので「保存を再試行」だけを全幅で出す。
function TimerControls({ state }: { state: ReadyState | RunningState | FinishedState }) {
  const theme = useTheme();
  const { timer: { busy, start, pour, finish, apply }, flight: { flying }, tasting, confirm } = useTimerParts();
  const side = useSideButton(state);
  if (state.status === 'ready') {
    return (
      <NoSwipeBack style={{ flexDirection: 'row', gap: theme.space.gap }}>
        <View style={{ flex: 1 }}>
          <Button label="開始" busy={busy} onPress={start} accessibilityHint="計測を始め、1 投目の注ぎ始めを記録します" />
        </View>
        {side !== null && (
          <GlassFade style={{ width: side }}>
            {!flying && <Button label="提案を使う" tone="accentSurface" maxScale={1.3} onPress={apply} />}
          </GlassFade>
        )}
      </NoSwipeBack>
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
      <Button label="落ち切り" accessibilityLabel="落ち切り。終了して保存" accessibilityHint="計測を終了し、抽出を記録します"
        tone="surface" maxScale={1.2} busy={busy} onPress={finish} style={{ width: theme.size.finish }} />
    </NoSwipeBack>
  );
}

// タイマーの画面。用意・計測中・抽出の確定が、その場で入れ替わる。
// 予定のある計測では円の時計が用意と同じ位置に留まり、抽出の確定では総抽出時間の面から始まる本文に薄れて入れ替わる。
// 計測中の山形は計測をやめて用意へ、抽出の確定の山形は「落ち切り」を押す直前の計測中へ戻す。どちらも、上端の行の同じ位置に出す。
// 上端の行の左右には、用意のあいだだけ、マイページと抽出の記録の入口を置く。右へのスワイプはマイページ、左へのスワイプは記録の入口と同じ。タイマーを読み込めなくても、ほかの画面は開ける。中央には投の数と、計測中は投目の印を重ねる。
// マイページは、この画面の上に左から引き出しで重ねる。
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
  const myPage = useDrawer();
  const openMyPage = () => myPage.show(true);
  const openRecords = () => {
    Keyboard.dismiss();
    router.navigate('/records');
  };
  // 開いた画面の下に回ったら外し、続けて引いても 2 枚開かないようにする。
  const focused = useIsFocused();
  // 本文は、いまの状態で見たいものが見える位置まで送る。用意では吹き出しまで（使う豆の行の吹き出しか、吹き出しがなければ上端）、計測中は目安の面の下端まで、抽出の確定では上端。
  const bottom = useRef<HostInstance>(null);
  const tip = useRef<HostInstance>(null);
  const currentTip = useTip(null);
  const focus = running && !loadFailed ? { key: 'running', latest: bottom }
    : currentTip === 'bean' || currentTip === 'follow' || currentTip === 'ownWay' ? { key: currentTip } : ready ? { key: state.status, latest: tip } : { key: state.status };
  const [footer, footerTip] = useHeight();
  const count = ready && !loadFailed ? pourCount([], plannedPours(ready)) : running ? pourCount(running.session.pours, sessionPlan(running.session)) : null;
  const dots = running ? pourDots(running.session.pours, sessionPlan(running.session)) : [];
  // 味わいの「確定」を終えると作り直し、次の一杯の用意が薄く現れる。
  const round = leaving ? 'leaving' : tasted ?? 'first';
  const appears = tasted !== null;
  // 抽出の確定に重ねて薄れて消えるときも、用意と計測中の本文の高さを保つ。
  const { body } = readyLayout({ width, height, top: insets.top, bottom: insets.bottom });
  return (
    <Drawer drawer={myPage} panel={<MyPageScreen drawer={myPage} />}>
      <Screen focus={focus} entrances={entrance && !busy && focused ? { right: openMyPage, left: openRecords, drag: myPage.drag } : undefined}
        header={<View>
          <Header {...back} backDisabled={loadFailed} busy={busy || tasting?.busy}
            leading={entrance && <IconButton icon="myPage" label="マイページ" busy={busy} onPress={openMyPage} />}>
            <GlassFade>{entrance && <IconButton icon="records" label="抽出の記録" busy={busy} onPress={openRecords} />}</GlassFade>
          </Header>
          <View pointerEvents="none" style={{ position: 'absolute', top: theme.space.headerTop, height: theme.size.touch, left: theme.space.edge + theme.size.touch, right: theme.space.edge + theme.size.touch, justifyContent: 'center' }}>
            <Fade key={round} appears={appears}>
              {count && (
                <View>
                  <HeaderTitle below={dots.length > 0 ? theme.size.dot + theme.space.xs : undefined} accessibilityLabel={count.spoken}>{count.text}</HeaderTitle>
                  {/* 印は見出しの位置を動かさず、下に続ける。 */}
                  {dots.length > 0 && (
                    <View style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: theme.space.hair }}>
                      <PourDots dots={dots} width={width - 2 * (theme.space.edge + theme.size.touch)} />
                    </View>
                  )}
                </View>
              )}
            </Fade>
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
    </Drawer>
  );
}
