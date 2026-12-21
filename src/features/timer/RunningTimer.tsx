import { useEffect, useState } from 'react';
import { AppState, View, useWindowDimensions } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AppText, Badge, Button, ConditionFacts, StepLine, useTextScale } from '@/components';
import { elapsedSeconds, formatClock } from '@/logic/timer';
import { spokenPour } from '@/features/records/model';
import { useTheme } from '@/theme';
import { ClockFace } from './ClockFace';
import type { RunningState } from './model';

const AWAKE_TAG = 'brewia-timer';
const CLOCK_REFRESH_MS = 250;

function KeepAwake({ report }: { report: (message: string, cause: unknown) => void }) {
  useEffect(() => {
    const activation = activateKeepAwakeAsync(AWAKE_TAG);
    void activation.catch((cause: unknown) => report('画面の消灯を防止できませんでした。', cause));
    return () => {
      void activation.then(() => deactivateKeepAwake(AWAKE_TAG), () => deactivateKeepAwake(AWAKE_TAG))
        .catch((cause: unknown) => report('画面の消灯防止を解除できませんでした。', cause));
    };
  }, [report]);
  return null;
}

function Clock({ startedAt, endedAt }: { startedAt: number; endedAt: number | null }) {
  const [clock, setClock] = useState<{ text: string; error: string | null }>({ text: '', error: null });
  useEffect(() => {
    const tick = () => {
      try { setClock({ text: formatClock(elapsedSeconds(startedAt, endedAt ?? Date.now())), error: null }); }
      catch (cause) {
        setClock({ text: '', error: cause instanceof Error ? cause.message : '経過時間を計算できませんでした。' });
      }
    };
    tick();
    const interval = setInterval(tick, CLOCK_REFRESH_MS);
    const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') tick(); });
    return () => { clearInterval(interval); subscription.remove(); };
  }, [startedAt, endedAt]);
  if (clock.error) return <AppText tone="danger" accessibilityRole="alert">{clock.error} 端末の日時を確認してください。</AppText>;
  return <ClockFace text={clock.text} caption={endedAt === null ? undefined : '終了時の経過時間'} label={`経過時間 ${clock.text}`} />;
}

// 上から、計測中の点と豆の名前の行（右端に「終了」）、時計、条件、投目（新しい順）。
// 条件は変わらないので上に固定し、増えていく投目を下へ伸ばす。
// 大きな文字では条件が縦に長くなり投目を下の帯の下へ押し出すので、投目を条件の上に置き、いちばん新しい投目を時計のすぐ下に見せる。
// 「終了」は何度も押す投目のボタン（下の帯）から離した上端の文字だけのボタンで、保存に失敗したあとは同じ場所で「保存を再試行」になる。
export function RunningTimer({ state, report, finishDisabled, onFinish }: {
  state: RunningState; report: (message: string, cause: unknown) => void; finishDisabled: boolean; onFinish: () => void;
}) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  // 豆の名前が折り返しても、点を名前の 1 行目の高さの中央に置く。
  const nameLine = theme.typography.caption.lineHeight * useTextScale('caption');
  const { session, endedAt } = state;
  const conditions = <ConditionFacts conditions={session} />;
  const pours = (
    <View>
      {session.pours.map((pour, index) => ({ pour, number: index + 1 })).reverse().map(({ pour, number }) => (
        <StepLine key={number} number={number} start={pour.start} end={pour.end} water={pour.water} live={pour.end === null && endedAt === null}
          label={`${number} 投目`} value={spokenPour(pour)} />
      ))}
    </View>
  );
  return (
    <View style={{ gap: theme.space.xl }}>
      {endedAt === null && <KeepAwake report={report} />}
      <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'stretch' : 'center', gap: theme.space.sm }}>
        <View style={{ flex: stacked ? undefined : 1, flexDirection: 'row', alignItems: stacked ? 'flex-start' : 'center', gap: theme.space.sm, minHeight: theme.size.touch }}>
          <View style={{ minHeight: nameLine, justifyContent: 'center' }}>
            <Badge label={endedAt === null ? '計測中' : '保存待ち'} tone="accent" hideLabel={endedAt === null} />
          </View>
          {state.bean && <AppText variant="caption" tone="textMuted" oneLine style={{ flexShrink: 1 }}>{state.bean.name}</AppText>}
        </View>
        <Button label={endedAt === null ? '終了' : '保存を再試行'} accessibilityLabel={endedAt === null ? '終了して保存' : '保存を再試行'} variant="quiet"
          disabled={finishDisabled} onPress={onFinish} accessibilityHint="計測を終了し、抽出を記録します" style={{ alignSelf: stacked ? 'flex-end' : 'center' }} />
      </View>
      <Clock startedAt={session.startedAt} endedAt={endedAt} />
      {stacked ? pours : conditions}
      {stacked ? conditions : pours}
    </View>
  );
}
