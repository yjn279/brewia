import { Fragment, useRef, useState, type RefObject } from 'react';
import { Keyboard, View, useWindowDimensions, type HostInstance } from 'react-native';
import { router, type Href } from 'expo-router';
import { AppText, Blank, Button, CellGroup, ConditionCells, Fade, Fold, Header, IconButton, NoSwipeBack, NumberCell, PourTable, Screen, SurfaceAppears, Tip } from '@/components';
import { confirm as ask } from '@/components/dialog';
import { GlassFade } from '@/components/Glass';
import { useScreenDial } from '@/components/Screen';
import { finishTip, useTip } from '@/components/tips';
import { BeanChooser } from '@/features/beans/BeanChooser';
import { PresetChooser } from '@/features/presets/PresetChooser';
import { previousTaste, selectedPreset } from '@/logic/defaults';
import { dialStarts } from '@/logic/dial';
import { pastTaste } from '@/logic/suggest';
import { useTheme } from '@/theme';
import { Clock } from './Clock';
import { KeepAwake } from './KeepAwake';
import { firstCup, plannedPours, sessionPlan, timerSuggestion, timerTips, watchedPours, type FinishedState, type ReadyState, type RunningState } from './model';
import { NextCup } from './NextCup';
import { PourButton } from './PourButton';
import { useTimerParts } from './TimerLayout';

const overlaid = { position: 'absolute', top: 0, left: 0, right: 0 } as const;

// 用意・計測中・抽出の確定で同じ並び。上から、使う豆の行（左が豆で、用意では前回の味わいの印を添える。右がプリセットで、1 つもなければ出さない。大きな文字では 2 行に積む）、条件、その下に用意では提案の反映、計測中と抽出の確定では投目。
// 計測に入ると、使う豆の行と条件の面、行の印、提案の動きと反映が薄れて消え、文字は同じ位置に残り、投目がその場に薄く現れる。
// 抽出の確定では、豆と条件と投目が、下書きを書き換える面に戻り、選び直せないプリセットは出さない。
// 前回の抽出に自分の味わいがなければ、提案の場所で、入力すれば提案することを伝える。
// 味わいの丸が飛んでいるあいだは、印の残りと提案と吹き出しを出さず、着いてから現す。
// プリセットや提案による予定があれば、投目の場所に並べる。用意で反映できる提案があれば、予定はその下に続き、「反映」が消えるか計測に入ると、上に詰まって投目の場所に収まる。計測をやめて「反映」が現れるときは、同じ動きで下がる。
// 条件から下は、選んでいる豆が替わると作り直し、動きなしで入れ替える。豆の面は作り直さないので、選んでいる豆を消しても、開いている豆を選ぶ面は残る。
// pours は投目の並び、tip は用意の吹き出しを、見える位置まで送るために渡す。
function TimerBody({ state, pours, tip }: { state: ReadyState | RunningState | FinishedState; pours: RefObject<HostInstance | null>; tip: RefObject<HostInstance | null> }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const { timer, flight: { flying }, bean, chooseBean, tasting, mark } = useTimerParts();
  const { busy } = timer;
  const ready = state.status === 'ready' ? state : null;
  const suggestion = ready && timerSuggestion(ready);
  const starter = ready && firstCup(ready);
  const spoken = flying ? '' : suggestion?.spoken ?? '';
  const plan = state.status === 'ready' ? plannedPours(state) : sessionPlan(state.session);
  const planned = plan.length > 0;
  const brew = state.status === 'ready' ? { ...state.conditions, pours: null } : state.status === 'running' ? state.session : tasting?.draft ?? state.brew;
  const live = state.status === 'running' && state.endedAt === null;
  const tips = timerTips(state);
  const applicable = tips.includes('apply');
  const last = ready ? previousTaste(ready.brews, ready.bean?.id ?? null) : undefined;
  const presets = state.status === 'finished' ? [] : state.presets;
  const listed = presets.length > 0;
  const stacked = fontScale >= theme.layout.stackFontScale;
  const beside = listed && !stacked;
  return (
    <View style={{ paddingTop: theme.space.gap, gap: theme.space.gap }}>
      {live && <KeepAwake />}
      <View>
        <CellGroup shown={ready !== null || tasting !== null} pad={theme.space.none}>
          <View style={{ flexDirection: stacked ? 'column' : 'row' }}>
            <View style={!stacked && { flex: 1 }}>
              <BeanChooser bean={bean} beans={state.status === 'running' ? [] : state.beans} brews={state.status === 'running' ? [] : state.brews} previous={last}
                landing={{ ref: mark, waiting: flying }} locked={!ready && !tasting} followed={beside} disabled={busy || tasting?.busy} onChoose={chooseBean} onChange={(_, done) => timer.reloadBeans(done)} />
            </View>
            {listed && (
              <PresetChooser preset={state.status === 'running' ? state.session.preset : selectedPreset(presets)} presets={presets} locked={!ready} beside={beside} busy={busy}
                onChoose={timer.selectPreset} onChange={timer.changePresets} />
            )}
          </View>
        </CellGroup>
        <Tip id={!flying && tips.includes('bean') ? 'bean' : null} points="up" at={beside ? { left: theme.size.row } : undefined} />
        <Tip id={!flying && tips.includes('preset') ? 'preset' : null} points="up" at={beside ? { right: theme.size.touch } : undefined} />
      </View>
      <Fragment key={state.bean?.id ?? 'none'}>
        <View>
          <ConditionCells conditions={brew} deltas={flying ? undefined : suggestion?.deltas} onChange={ready ? timer.edit : tasting?.setNumber} disabled={tasting !== null && (tasting.busy || busy)} />
          <Tip ref={tip} id={!flying && tips.includes('number') ? 'number' : null} points="up" />
        </View>
        {/* 予定がなければ、投目と反映は同じ場所に出る。薄れて消えるほうは、出ているほうを押し下げないように重ねる。予定があれば、反映の下に続ける。 */}
        <View>
          {/* ボタンの中では読まれないので、「反映」の場所に重ねる。 */}
          {spoken !== '' && (
            <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="次の一杯" accessibilityValue={{ text: spoken }} pointerEvents="none"
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: theme.size.button }} />
          )}
          {/* 予定がなければ、反映したあとも場所を空けたままにする。予定があれば、反映できる提案がない間は場所を詰める。 */}
          <Fold style={!ready && !planned && overlaid}>
            {starter ? (
              <View style={{ gap: theme.space.sm }}>
                <AppText accessible={false} variant="caption" tone="textMuted" style={{ textAlign: 'center' }}>{starter.label}</AppText>
                <Button label="目安を使う" accessibilityValue={starter.label} tone="surface" onPress={timer.apply} />
              </View>
            ) : suggestion && (applicable || !planned) ? (
              <View style={{ paddingBottom: planned ? theme.space.sm : theme.space.none }}>
                {!flying && !!suggestion.planText && (
                  <AppText accessible={false} variant="label" tone="accent" style={{ textAlign: 'center', marginBottom: theme.space.sm }}>{suggestion.planText}</AppText>
                )}
                <NextCup applicable={applicable && !flying} onApply={timer.apply} />
                <Tip ref={tip} id={applicable && !flying ? 'apply' : null} last={last ? pastTaste(last) : undefined} points="up" />
              </View>
            ) : last === null && (
              <AppText variant="caption" tone="textMuted" style={{ textAlign: 'center', marginBottom: planned ? theme.space.sm : theme.space.none }}>前回の味わいを入力すると、次の一杯を提案します</AppText>
            )}
          </Fold>
          <Fade key={planned ? 'planned' : 'free'} style={ready && !planned && overlaid}>
            {(planned || brew.pours !== null) && (
              <PourTable ref={pours} pours={brew.pours ?? []} plan={tasting ? undefined : plan} waterWeight={brew.waterWeight} live={live}
                issue={tasting?.check.issue} onChange={tasting?.setPour} disabled={tasting !== null && (tasting.busy || busy)} />
            )}
          </Fade>
        </View>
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
  const pour = (width - 2 * space.edge - space.gap - size.finish) / 2;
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
    <NoSwipeBack style={{ flexDirection: 'row', gap: theme.space.gap }}>
      <View style={{ flex: 1 }}><PourButton pours={state.session.pours} plan={sessionPlan(state.session)} busy={busy} onPress={pour} /></View>
      <Button label="終了" accessibilityLabel="終了して保存" accessibilityHint="計測を終了し、抽出を記録します"
        icon={fontScale >= theme.layout.stackFontScale ? undefined : 'finish'} tone="surface" busy={busy} onPress={finish} style={{ width: theme.size.finish }} />
    </NoSwipeBack>
  );
}

// タイマーの画面。用意・計測中・抽出の確定が、その場で入れ替わる。
// 時計は、用意と計測中では上端の行の下に留まり、抽出の確定では同じ場所の総抽出時間の面になって本文と一緒に送られる。
// 計測中の山形は計測をやめて用意へ、抽出の確定の山形は「終了」を押す直前の計測中へ戻す。どちらも、上端の行の同じ位置に出す。
// 上端の行の左右には、用意のあいだだけ、マイページと抽出の記録の入口を置く。タイマーを読み込めなくても、ほかの画面は開ける。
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
  } : running ? { backLabel: '計測に戻る', onBack: timer.resume } : finished ? {
    backLabel: '計測に戻る',
    onBack: () => ask({ title: '計測に戻りますか？', message: '時計は進み続けています。この画面で書いたものは消えます。', action: '計測に戻る', onConfirm: timer.resume }),
  } : {};
  const entrance = ready !== null || (state.status === 'loading' && loadFailed);
  const open = (screen: Href) => {
    Keyboard.dismiss();
    router.navigate(screen);
  };
  // 本文は、いまの状態で見たいものが見える位置まで送る。用意では吹き出しまで（使う豆の行の吹き出しか、吹き出しがなければ上端）、計測中はいま目安にする投目と、入ればその次の予定まで、抽出の確定では上端。
  // 計測中は時計が本文の上に留まるので、投目が収まらなければ、使う豆の行と条件を送り切って投目だけを見せる。使う豆の行の文字が切れずに送れるのは、その上の余白まで。
  const pours = useRef<HostInstance>(null);
  const tip = useRef<HostInstance>(null);
  const currentTip = useTip(null);
  const watched = running && !loadFailed ? watchedPours(running.session) : null;
  const focus = watched ? {
    key: `running-${watched.target}-${watched.next}`, latest: pours, slack: theme.space.gap + theme.chooserRow.inset,
    pin: { rest: watched.total - watched.target, ahead: watched.next - watched.target },
  } : currentTip === 'bean' || currentTip === 'preset' ? { key: currentTip } : ready ? { key: state.status, latest: tip, slack: Infinity } : { key: state.status };
  // 味わいの「確定」を終えると作り直し、次の一杯の用意が薄く現れる。
  const round = leaving ? 'leaving' : tasted ?? 'first';
  const appears = tasted !== null;
  // 計測に戻った直後は、総抽出時間の面が時計の後ろで薄れて消える。from は、いまの状態の前の状態。
  const [seen, setSeen] = useState({ status: state.status, from: state.status });
  if (seen.status !== state.status) setSeen({ status: state.status, from: seen.status });
  return (
    <Screen focus={focus}
      // 時計の地は上端の行まで敷き、後ろを通る本文が数字の周りに見えないようにする。
      header={<View style={!finished && { backgroundColor: theme.colors.background }}>
        <Header {...back} backDisabled={loadFailed} busy={busy || tasting?.busy}
          leading={entrance && <IconButton icon="myPage" label="マイページ" busy={busy} onPress={() => open('/my-page')} />}>
          <GlassFade>{entrance && <IconButton icon="records" label="抽出の記録" busy={busy} onPress={() => open('/records')} />}</GlassFade>
        </Header>
        <Fade key={round} appears={appears}>
          {/* 抽出の確定では、薄れて消える場所を残さずに外し、同じ場所に本文の総抽出時間の面が出る。 */}
          <View style={{ paddingHorizontal: theme.space.edge }}>
            {!finished && (
              <Clock startedAt={running?.session.startedAt ?? null} endedAt={running?.endedAt ?? null} failed={running?.saveFailed ?? false}
                uncovers={running !== null && seen.from === 'finished'} />
            )}
          </View>
        </Fade>
      </View>}
      footer={loadFailed ? <Button label="もう一度読み込む" busy={busy} onPress={timer.refresh} /> : state.status !== 'loading' && <><TimerControlsTips state={state} /><TimerControls state={state} /></>}>
      <SurfaceAppears value={finished !== null}>
        {finished && (
          <View>
            <NumberCell kind="duration" variant="clock" label="総抽出時間" value={(tasting?.draft ?? finished.brew).durationSec} start={dialStarts.duration}
              onChange={tasting ? (value) => tasting.setNumber('durationSec', value) : undefined} disabled={busy || tasting?.busy || loadFailed} />
          </View>
        )}
        {loadFailed || state.status === 'loading' ? <Blank message={loadFailed ? 'タイマーを読み込めませんでした。' : undefined} />
          : <Fade key={round} appears={appears}><TimerBody state={state} pours={pours} tip={tip} /></Fade>}
      </SurfaceAppears>
    </Screen>
  );
}
