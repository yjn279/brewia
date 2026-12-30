import { Fragment, useRef, type RefObject } from 'react';
import { Keyboard, View, useWindowDimensions, type HostInstance } from 'react-native';
import { router, type Href } from 'expo-router';
import { Blank, Button, CellGroup, ConditionCells, Divider, Fade, Fold, Header, IconButton, NoSwipeBack, NumberCell, PourTable, Screen, SurfaceAppears, Tip } from '@/components';
import { confirm as ask } from '@/components/dialog';
import { GlassFade } from '@/components/Glass';
import { useScreenDial } from '@/components/Screen';
import { finishTip, useTip, type TipId } from '@/components/tips';
import { BeanChooser } from '@/features/beans/BeanChooser';
import { PresetChooser } from '@/features/presets/PresetChooser';
import { previousTaste, selectedPreset } from '@/logic/defaults';
import { dialStarts } from '@/logic/dial';
import { pastTaste } from '@/logic/suggest';
import { useTheme } from '@/theme';
import { Clock } from './Clock';
import { KeepAwake } from './KeepAwake';
import { sessionPlan, timerSuggestion, timerTips, type FinishedState, type ReadyState, type RunningState } from './model';
import { PourButton } from './PourButton';
import { PourGuide } from './PourGuide';
import { useTimerParts } from './TimerLayout';

// プリセットの面を指す吹き出し。
const presetTips: readonly TipId[] = ['preset', 'follow', 'ownWay'];

const overlaid = { position: 'absolute', top: 0, left: 0, right: 0 } as const;

// 用意・計測中・抽出の確定で同じ並び。上から、使う豆（用意では前回の味わいの印を添える）、プリセット（1 つもなければ出さない）、条件、その下に、用意と計測中では投目のグラフと、目標か提案の反映、抽出の確定では投目の表。
// 計測に入ると、豆とプリセットと条件の面、前回の味わいの印、提案の動きと反映が薄れて消え、文字とグラフは同じ位置に残る。
// 抽出の確定では、豆と条件が、下書きを書き換える面に戻り、グラフが投目の表に替わり、選び直せないプリセットは場所を詰めて消える。
// 味わいの丸が飛んでいるあいだは、印の残りと提案と吹き出しを出さず、着いてから現す。
// 条件から下は、選んでいる豆が替わると作り直し、動きなしで入れ替える。豆の面は作り直さないので、選んでいる豆を消しても、開いている豆を選ぶ面は残る。
// graph は投目のグラフ、tip は用意の吹き出しを、見える位置まで送るために渡す。
function TimerBody({ state, graph, tip }: { state: ReadyState | RunningState | FinishedState; graph: RefObject<HostInstance | null>; tip: RefObject<HostInstance | null> }) {
  const theme = useTheme();
  const { timer, flight: { flying }, bean, chooseBean, tasting, mark } = useTimerParts();
  const { busy } = timer;
  const ready = state.status === 'ready' ? state : null;
  const suggestion = ready && timerSuggestion(ready);
  const brew = state.status === 'ready' ? { ...state.conditions, pours: [] } : state.status === 'running' ? state.session : tasting?.draft ?? state.brew;
  const live = state.status === 'running' && state.endedAt === null;
  const tips = timerTips(state);
  const last = ready ? previousTaste(ready.brews, ready.bean?.id ?? null) : undefined;
  const presets = state.status === 'finished' ? [] : state.presets;
  return (
    <View style={{ flexGrow: 1, paddingTop: theme.space.sm, gap: theme.space.sm }}>
      {live && <KeepAwake />}
      <View>
        <CellGroup shown={ready !== null || tasting !== null}>
          {/* 豆との間の線を、プリセットの行と一緒に出し入れする。 */}
          <View>
            <BeanChooser inline bean={bean} beans={state.status === 'running' ? [] : state.beans} brews={state.status === 'running' ? [] : state.brews} previous={last}
              landing={{ ref: mark, waiting: flying }} locked={!ready && !tasting} disabled={busy || tasting?.busy} onChoose={chooseBean} onChange={(_, done) => timer.reloadBeans(done)} />
            <Fold>
              {presets.length > 0 && (
                <View>
                  <Divider />
                  <PresetChooser preset={state.status === 'running' ? state.session.preset : selectedPreset(presets)} presets={presets} locked={!ready} busy={busy}
                    onChoose={timer.selectPreset} onChange={timer.changePresets} />
                </View>
              )}
            </Fold>
          </View>
        </CellGroup>
        <Tip id={flying ? null : tips.find((id) => id === 'preset' || id === 'follow') ?? null} points="up" />
        <Tip id={!flying && tips.includes('ownWay') ? 'ownWay' : null} points="up" />
      </View>
      <Fragment key={state.bean?.id ?? 'none'}>
        <View>
          <ConditionCells conditions={brew} deltas={flying ? undefined : suggestion?.deltas} onChange={ready ? timer.edit : tasting?.setNumber} disabled={tasting !== null && (tasting.busy || busy)} />
          <Tip ref={tip} id={!flying && tips.includes('number') ? 'number' : null} points="up" />
        </View>
        {state.status === 'finished' ? (
          <Fade appears>
            <PourTable pours={brew.pours} waterWeight={brew.waterWeight} issue={tasting?.check.issue} onChange={tasting?.setPour} disabled={tasting !== null && (tasting.busy || busy)} />
          </Fade>
        ) : (
          <PourGuide state={state} spoken={flying ? '' : suggestion?.spoken ?? ''} moves={suggestion?.pourMoves ?? []} applicable={tips.includes('apply')} held={flying} onApply={timer.apply}
            place={graph} tip={{ ref: tip, last: last ? pastTaste(last) : undefined }} />
        )}
      </Fragment>
    </View>
  );
}

// 下の帯の吹き出し。指すボタンのすぐ上に置き、帯が上へ伸びるので、ボタンは動かない。ダイヤルを出している間は、ダイヤルが動かないように、閉じるまで待たせる。
function TimerControlsTips({ state }: { state: ReadyState | RunningState | FinishedState }) {
  const { size, space } = useTheme();
  const { width } = useWindowDimensions();
  const held = useScreenDial().selected !== null;
  const tips = timerTips(state);
  const pour = (width - 2 * space.edge - space.md - size.finish) / 2;
  return (
    <>
      <Tip id={tips.find((id) => id === 'start' || id === 'review') ?? null} held={held} points="down" />
      <Tip id={tips.find((id) => id === 'pourEnd' || id === 'pourStart') ?? null} held={held} points="down" at={{ left: pour }} />
      <Tip id={tips.includes('finish') ? 'finish' : null} held={held} points="down" at={{ right: size.finish / 2 }} />
    </>
  );
}

// 下の帯のボタン。計測中は「開始」と同じ高さと左右の端に、投目のボタン（残りの幅いっぱい）と、その右に「終了」を並べる。
// 「終了」は投目のボタンより幅が狭い。押し間違えて終了しても、抽出の確定の山形で計測に戻れる。文字が大きいときは、1 行に収まるよう「終了」の印を省く。
// 注いでいる手元はぶれるので、計測中のボタンの上で始めた指では戻らない。
// 終了の保存に失敗したあとは、投目を足せないので「保存を再試行」だけを全幅で出す。
function TimerControls({ state }: { state: ReadyState | RunningState | FinishedState }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const { timer: { busy, start, pour, finish }, tasting, confirm } = useTimerParts();
  if (state.status === 'ready') return <Button label="開始" busy={busy} onPress={start} accessibilityHint="計測を始め、1 投目の注ぎ始めを記録します" />;
  if (state.status === 'finished') {
    return (
      <Button label="確定" busy={busy || !tasting || tasting.busy} disabled={tasting?.check.edit === null} accessibilityHint="抽出を保存し、味わいを書く画面へ進みます"
        onPress={() => confirm(() => { finishTip('review'); router.navigate('/taste'); })} />
    );
  }
  if (state.saveFailed) return <Button label="保存を再試行" busy={busy} onPress={finish} />;
  return (
    <NoSwipeBack style={{ flexDirection: 'row', gap: theme.space.md }}>
      <View style={{ flex: 1 }}><PourButton pours={state.session.pours} plan={sessionPlan(state.session)} busy={busy} onPress={pour} /></View>
      <Button label="終了" accessibilityLabel="終了して保存" accessibilityHint="計測を終了し、抽出を記録します"
        icon={fontScale >= theme.layout.stackFontScale ? undefined : 'finish'} tone="surface" busy={busy} onPress={finish} style={{ width: theme.size.finish }} />
    </NoSwipeBack>
  );
}

// タイマーの画面。用意・計測中・抽出の確定が、その場で入れ替わる。
// 時計は、用意と計測中では上端に留まり、左右の丸いボタンを時計の高さの中に重ねる。抽出の確定では、時計がそのまま総抽出時間の面になって本文と一緒に送られ、幅いっぱいの面に山形が掛からないように、山形の行の分だけ本文ごと下がる。
// 計測中の山形は計測をやめて用意へ、抽出の確定の山形は「終了」を押す直前の計測中へ戻す。どちらも、上端の行の同じ位置に出す。
// 用意では、時計の左右に、マイページと抽出の記録の入口を置く。計ることと書くことに集中できるように、計測中と抽出の確定では消す。タイマーを読み込めなくても、ほかの画面は開ける。
export default function TimerScreen() {
  const theme = useTheme();
  const { timer, flight: { state, leaving, tasted }, tasting } = useTimerParts();
  const { busy, loadFailed } = timer;
  const ready = state.status === 'ready' ? state : null;
  const running = state.status === 'running' ? state : null;
  const finished = state.status === 'finished' ? state : null;
  const back = running && !running.saveFailed ? {
    backLabel: '計測をやめる',
    onBack: () => ask({ title: '計測をやめますか？', message: 'この計測は記録に残りません。', cancel: '続ける', action: 'やめる', onConfirm: timer.abandon }),
  } : running ? { backLabel: '計測に戻る', onBack: timer.resume } : finished && !leaving ? {
    backLabel: '計測に戻る',
    onBack: () => ask({ title: '計測に戻りますか？', message: '時計は進み続けています。この画面で書いたものは消えます。', action: '計測に戻る', onConfirm: timer.resume }),
  } : {};
  const entrance = ready !== null || (state.status === 'loading' && loadFailed);
  const open = (screen: Href) => {
    Keyboard.dismiss();
    router.navigate(screen);
  };
  // 本文は、いまの状態で見たいものの下端が見える位置まで送る。用意では吹き出しまで（プリセットの面の吹き出しか、吹き出しがなければ上端）、計測中は投目のグラフまで、抽出の確定では上端。
  const graph = useRef<HostInstance>(null);
  const tip = useRef<HostInstance>(null);
  const currentTip = useTip(null);
  const latest = running ? graph : ready ? tip : undefined;
  const focus = ready && currentTip && presetTips.includes(currentTip) ? { key: currentTip } : { key: state.status, latest };
  // 味わいの「確定」を終えると作り直し、次の一杯の用意が薄く現れる。上端は、場所が詰まる動きを付けずに戻す。丸の着地の位置を、詰まる途中で測らないためである。
  const round = leaving ? 'leaving' : tasted ?? 'first';
  const appears = tasted !== null;
  return (
    <Screen focus={focus}
      header={<>
        <View key={round} style={{ paddingTop: theme.space.sm }}>
          <Fade appears={appears}>
            <Fold>{finished && <View style={{ height: theme.size.touch + theme.space.sm }} />}</Fold>
            {!finished && <Clock startedAt={running?.session.startedAt ?? null} endedAt={running?.endedAt ?? null} failed={running?.saveFailed ?? false} />}
          </Fade>
        </View>
        <View pointerEvents="box-none" style={overlaid}>
          <Header {...back} backDisabled={loadFailed} busy={busy || tasting?.busy}
            leading={entrance && <IconButton icon="myPage" label="マイページ" busy={busy} onPress={() => open('/my-page')} />}>
            <GlassFade>{entrance && <IconButton icon="records" label="抽出の記録" busy={busy} onPress={() => open('/records')} />}</GlassFade>
          </Header>
        </View>
      </>}
      footer={loadFailed ? <Button label="もう一度読み込む" busy={busy} onPress={timer.refresh} /> : state.status !== 'loading' && <><TimerControlsTips state={state} /><TimerControls state={state} /></>}>
      <SurfaceAppears value={finished !== null}>
        {finished && (
          <View>
            <NumberCell kind="duration" variant="clock" label="総抽出時間" value={(tasting?.draft ?? finished.brew).durationSec} start={dialStarts.duration}
              onChange={tasting ? (value) => tasting.setNumber('durationSec', value) : undefined} disabled={busy || tasting?.busy || loadFailed} />
          </View>
        )}
        {loadFailed || state.status === 'loading' ? <Blank message={loadFailed ? 'タイマーを読み込めませんでした。' : undefined} />
          : <Fade key={round} appears={appears} style={{ flexGrow: 1 }}><TimerBody state={state} graph={graph} tip={tip} /></Fade>}
      </SurfaceAppears>
    </Screen>
  );
}
