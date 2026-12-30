import { type ComponentProps, type RefObject } from 'react';
import { StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import { AppText, Fade, Tip } from '@/components';
import { formatClock } from '@/logic/timer';
import { useTheme, type TextTone } from '@/theme';
import { isCurve } from './graph';
import { plannedPours, pourTarget, sessionPlan, type PourMove, type ReadyState, type RunningState } from './model';
import { NextCup } from './NextCup';
import { PourGraph } from './PourGraph';

const overlaid = { position: 'absolute', top: 0, left: 0, right: 0 } as const;

// いま目安にする投目の時刻と累計湯量。離れた所からも読めるように、数字を条件と同じ大きさにする。
function Target({ target: { phase, time, water, spoken }, tone }: { target: NonNullable<ReturnType<typeof pourTarget>>; tone: TextTone }) {
  const { space } = useTheme();
  const parts = [...(time === null ? [] : [[formatClock(time), phase === 'end' ? 'まで' : 'から']]), ...(water === null ? [] : [[String(water), 'g']])];
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="目標" accessibilityValue={{ text: spoken }} style={{ paddingLeft: space.lg }}>
      {parts.map(([number, unit]) => (
        <View key={unit} style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs }}>
          <AppText variant="figure" tone={tone} numberOfLines={1} adjustsFontSizeToFit>{number}</AppText>
          <AppText variant="caption" tone={tone === 'accent' ? 'accent' : 'textMuted'} style={{ flexShrink: 0 }}>{unit}</AppText>
        </View>
      ))}
    </View>
  );
}

type PourGuideProps = {
  state: ReadyState | RunningState;
  // spoken は提案の全体の読み上げで、なければ空。moves は注ぎ方の変更。
  spoken: string;
  moves: readonly PourMove[];
  // applicable は反映できる提案があること、held は、味わいの丸が着くまで提案を出さずに待つこと。
  applicable: boolean;
  held: boolean;
  onApply: () => void;
  // place はグラフと左の欄の全体、tip は反映の吹き出し。
  place: RefObject<HostInstance | null>;
  tip: Pick<ComponentProps<typeof Tip>, 'ref' | 'last'>;
};

// 用意と計測中の、条件の下。予定があれば、左の欄に目標か「反映」、右に投目のグラフを並べる。「反映」が消えても、計測を始めても、グラフは動かない。
// 予定がなければ、用意では「反映」だけを、計測中は同じ場所の幅いっぱいに、注いだ間の帯を出す。
// 折れ線は、本文の残りの高さを埋めて伸びる。大きな文字では、左の欄をグラフの上に積む。
export function PourGuide({ state, spoken, moves, applicable, held, onApply, place, tip }: PourGuideProps) {
  const { layout, pourGraph, size, space } = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= layout.stackFontScale;
  const session = state.status === 'running' ? state.session : null;
  const endedAt = state.status === 'running' ? state.endedAt : null;
  const plan = state.status === 'ready' ? plannedPours(state) : sessionPlan(state.session);
  const planned = plan.length > 0;
  const stretches = isCurve(plan);
  const target = applicable || endedAt !== null ? null : pourTarget(session && session.pours, plan);
  const graph = <PourGraph plan={plan} pours={session?.pours ?? []} startedAt={session?.startedAt ?? null} endedAt={endedAt} />;
  const nextCup = applicable && !held && <NextCup moves={moves} beside={planned} onApply={onApply} />;
  return (
    <View style={stretches && { flexGrow: 1 }}>
      <View ref={place} style={stretches && { flexGrow: 1, maxHeight: stacked ? undefined : pourGraph.most }}>
        {/* ボタンの中では読まれないので、「反映」の場所に重ねる。 */}
        {spoken !== '' && (
          <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="次の一杯" accessibilityValue={{ text: spoken }} pointerEvents="none"
            style={[overlaid, { height: size.touch }, planned && !stacked && { right: undefined, width: pourGraph.aside }]} />
        )}
        {planned ? (
          <View style={{ flexGrow: 1, flexDirection: stacked ? 'column' : 'row', gap: space.md }}>
            <View style={!stacked && { width: pourGraph.aside }}>
              <Fade style={applicable && overlaid}>{target && <Target target={target} tone={session && target.phase === 'end' ? 'accent' : 'text'} />}</Fade>
              <Fade style={applicable ? { flexGrow: 1, minHeight: size.touch } : StyleSheet.absoluteFill}>{nextCup}</Fade>
            </View>
            {graph}
          </View>
        ) : (
          <>
            {/* 薄れて消えるほうは、出ているほうを押し下げないように重ねる。用意では、反映したあとも場所を空けたままにする。 */}
            <Fade style={session ? overlaid : applicable && { minHeight: size.touch }}>{nextCup}</Fade>
            <Fade style={!session && overlaid}>{session && graph}</Fade>
          </>
        )}
      </View>
      <Tip {...tip} id={applicable && !held ? 'apply' : null} points="up" at={planned && !stacked ? { left: pourGraph.aside / 2 } : undefined} />
    </View>
  );
}
