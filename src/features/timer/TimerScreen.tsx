import { Fragment, useRef, useState, type RefObject } from 'react';
import { View, useWindowDimensions, type HostInstance } from 'react-native';
import { router } from 'expo-router';
import { Blank, Button, CellGroup, ConditionCells, Fade, Header, NumberCell, PourTable, Screen, SurfaceAppears, Tip } from '@/components';
import { confirm as ask } from '@/components/dialog';
import { BeanChooser } from '@/features/beans/BeanChooser';
import { previousTaste } from '@/logic/defaults';
import { dialStarts } from '@/logic/dial';
import { pastTaste } from '@/logic/suggest';
import { useTheme } from '@/theme';
import { Clock } from './Clock';
import { KeepAwake } from './KeepAwake';
import { spokenSuggestion, suggestionDeltas, timerSuggestion, timerTip, type FinishedState, type ReadyState, type RunningState } from './model';
import { NextCup } from './NextCup';
import { PourButton } from './PourButton';
import { useTimerParts } from './TimerLayout';

const overlaid = { position: 'absolute', top: 0, left: 0, right: 0 } as const;

// 用意・計測中・抽出の確定で同じ並び。上から、使う豆（用意では前回の味わいの印を添える）、条件、その下に用意では提案の反映、計測中と抽出の確定では投目。
// 計測に入ると、豆と条件の面、前回の味わいの印、提案の動きと反映が薄れて消え、文字は同じ位置に残り、投目がその場に薄く現れる。
// 抽出の確定では、条件と投目が、下書きを書き換える面に戻る。豆は選び直せない。
// 味わいの丸が飛んでいるあいだは、印の残りと提案と吹き出しを出さず、着いてから現す。
// pours は投目の並び、tip は用意の吹き出しを、見える位置まで送るために渡す。
function TimerBody({ state, pours, tip }: { state: ReadyState | RunningState | FinishedState; pours: RefObject<HostInstance | null>; tip: RefObject<HostInstance | null> }) {
  const theme = useTheme();
  const { timer, flight: { flying }, tasting, mark } = useTimerParts();
  const { busy } = timer;
  const ready = state.status === 'ready' ? state : null;
  const suggestion = ready && !flying && timerSuggestion(ready);
  const deltas = suggestion ? suggestionDeltas(suggestion, ready.conditions, suggestion.key === ready.appliedSuggestionKey) : {};
  const brew = state.status === 'ready' ? { ...state.conditions, pours: null } : state.status === 'running' ? state.session : tasting?.draft ?? state.brew;
  const live = state.status === 'running' && state.endedAt === null;
  const next = flying ? null : timerTip(state);
  const last = ready ? previousTaste(ready.brews, ready.bean?.id ?? null) : undefined;
  return (
    <View style={{ paddingTop: theme.space.md, gap: theme.space.md }}>
      {live && <KeepAwake />}
      <BeanChooser bean={state.bean} beans={ready?.beans ?? []} brews={ready?.brews ?? []} previous={last}
        landing={{ ref: mark, waiting: flying }} locked={!ready} disabled={busy} onChoose={timer.selectBean} />
      <View>
        <ConditionCells conditions={brew} deltas={deltas} onChange={ready ? timer.edit : tasting?.setNumber} disabled={tasting !== null && (tasting.busy || busy)} />
        <Tip ref={tip} id={next === 'number' ? next : null} points="up" />
      </View>
      {/* 投目と反映は同じ場所に出る。薄れて消えるほうは、出ているほうを押し下げないように重ねる。 */}
      <View>
        <Fade style={ready && overlaid}>
          {brew.pours !== null && (
            <PourTable ref={pours} pours={brew.pours} waterWeight={brew.waterWeight} live={live} issue={tasting?.check.issue} onChange={tasting?.setPour} disabled={tasting !== null && (tasting.busy || busy)} />
          )}
        </Fade>
        <Fade style={!ready && overlaid}>
          {suggestion && (
            <>
              <NextCup spoken={spokenSuggestion(suggestion, deltas)} applicable={next === 'apply'} onApply={timer.apply} />
              <Tip ref={tip} id={next === 'apply' ? next : null} last={last ? pastTaste(last) : undefined} points="up" />
            </>
          )}
        </Fade>
      </View>
    </View>
  );
}

// 下の帯。計測中は「開始」と同じ高さと左右の端に、投目のボタン（残りの幅いっぱい）と、その右に「終了」を並べる。
// 「終了」は投目のボタンより幅が狭い。押し間違えて終了しても、抽出の確定の山形で計測に戻れる。文字が大きいときは、1 行に収まるよう「終了」の印を省く。
// 投目のボタンの吹き出しはその上に置き、帯が上へ伸びるので、ボタンは動かない。
// 終了の保存に失敗したあとは、投目を足せないので「保存を再試行」だけを全幅で出す。
function TimerControls({ state }: { state: ReadyState | RunningState | FinishedState }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const { timer: { busy, start, pour, finish }, tasting, confirm } = useTimerParts();
  if (state.status === 'ready') return <Button label="開始" busy={busy} onPress={start} accessibilityHint="計測を始め、1 投目の注ぎ始めを記録します" />;
  if (state.status === 'finished') {
    return (
      <Button label="確定" busy={busy || !tasting || tasting.busy} disabled={tasting?.check.edit === null} accessibilityHint="抽出を保存し、味わいを書く画面へ進みます"
        onPress={() => confirm(() => router.navigate('/taste'))} />
    );
  }
  if (state.saveFailed) return <Button label="保存を再試行" busy={busy} onPress={finish} />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: theme.space.md }}>
      <View style={{ flex: 1 }}>
        <Tip id={timerTip(state)} points="down" spill={theme.space.md + theme.size.finish} />
        <PourButton pours={state.session.pours} busy={busy} onPress={pour} />
      </View>
      <Button label="終了" accessibilityLabel="終了して保存" accessibilityHint="計測を終了し、抽出を記録します"
        icon={fontScale >= theme.layout.stackFontScale ? undefined : 'finish'} tone="surface" busy={busy} onPress={finish} style={{ width: theme.size.finish }} />
    </View>
  );
}

// タイマーのタブの根の画面。用意・計測中・抽出の確定が、その場で入れ替わる。
// 時計は、用意と計測中では上端の行の下に留まり、抽出の確定では総抽出時間の面になって本文と一緒に送られる。
// 計測中の山形は計測をやめて用意へ、抽出の確定の山形は「終了」を押す直前の計測中へ戻す。
export default function TimerScreen() {
  const theme = useTheme();
  const { timer, flight: { state, leaving, tasted }, tasting } = useTimerParts();
  const { busy, loadFailed } = timer;
  const running = state.status === 'running' ? state : null;
  const finished = state.status === 'finished' ? state : null;
  const back = running && !running.saveFailed ? {
    backLabel: '計測をやめる',
    onBack: () => ask({ title: '計測をやめますか？', message: 'この計測は記録に残りません。', cancel: '続ける', action: 'やめる', onConfirm: timer.abandon }),
  } : running ? { backLabel: '計測に戻る', onBack: timer.resume } : finished ? {
    backLabel: '計測に戻る',
    onBack: () => ask({ title: '計測に戻りますか？', message: '時計は進み続けています。この画面で書いたものは消えます。', action: '計測に戻る', onConfirm: timer.resume }),
  } : {};
  // 本文は、いまの状態で見たいものが見える位置まで送る。用意では吹き出しまで（なければ上端）、計測中はいちばん新しい投目まで、抽出の確定では上端。
  // 計測中は時計が本文の上に留まるので、投目が収まらなければ、豆と条件を送り切って投目だけを見せる。豆の面の文字が切れずに送れるのは、その上の余白まで。
  const pours = useRef<HostInstance>(null);
  const tip = useRef<HostInstance>(null);
  const focus = running && !loadFailed ? { key: `running-${running.session.pours.length}`, latest: pours, slack: theme.space.md + theme.size.fieldInset, pin: true }
    : state.status === 'ready' ? { key: state.status, latest: tip, slack: Infinity } : { key: state.status };
  // 味わいの「確定」を終えると作り直し、次の一杯の用意が薄く現れる。
  const round = leaving ? 'leaving' : tasted ?? 'first';
  const appears = tasted !== null;
  // 計測に戻った直後は、総抽出時間の面が時計の後ろで薄れて消える。from は、いまの状態の前の状態。
  const [seen, setSeen] = useState({ status: state.status, from: state.status });
  if (seen.status !== state.status) setSeen({ status: state.status, from: seen.status });
  return (
    <Screen edges={['top', 'left', 'right']} focus={focus}
      header={<Fragment key={round}>
        <Header {...back} backDisabled={loadFailed} busy={busy || tasting?.busy} />
        {!finished && (
          <Fade appears={appears}>
            <View style={{ paddingHorizontal: theme.space.edge }}>
              <Clock startedAt={running?.session.startedAt ?? null} endedAt={running?.endedAt ?? null} failed={running?.saveFailed ?? false}
                uncovers={running !== null && seen.from === 'finished'} />
            </View>
          </Fade>
        )}
      </Fragment>}
      footer={loadFailed ? <Button label="もう一度読み込む" busy={busy} onPress={timer.refresh} /> : state.status !== 'loading' && <TimerControls state={state} />}>
      <SurfaceAppears value={finished !== null}>
        {finished && (
          <CellGroup>
            <NumberCell kind="duration" variant="clock" label="総抽出時間" value={(tasting?.draft ?? finished.brew).durationSec} start={dialStarts.duration}
              onChange={tasting ? (value) => tasting.setNumber('durationSec', value) : undefined} disabled={busy || tasting?.busy || loadFailed} />
          </CellGroup>
        )}
        {loadFailed || state.status === 'loading' ? <Blank message={loadFailed ? 'タイマーを読み込めませんでした。' : undefined} />
          : <Fade key={round} appears={appears}><TimerBody key={state.bean?.id ?? 'none'} state={state} pours={pours} tip={tip} /></Fade>}
      </SurfaceAppears>
    </Screen>
  );
}
