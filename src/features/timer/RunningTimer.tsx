import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AppText, Badge, ConditionFacts, OrdinalBadge } from '@/components';
import { elapsedSeconds, formatClock } from '@/logic/timer';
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

// 計測中の 1 行。番号の丸・経過時刻・累計湯量を並べる。
function PourLine({ number, seconds, water, tone, label, value }: { number: number; seconds: number; water: number | null; tone: 'text' | 'accent'; label: string; value: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} accessibilityValue={{ text: value }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.lg, minHeight: theme.size.control }}>
      <OrdinalBadge number={number} tone={tone === 'accent' ? 'accent' : 'textMuted'} />
      <AppText variant="figure" tone={tone} style={{ flex: 1 }}>{formatClock(seconds)}</AppText>
      {water !== null && (
        <AppText>
          <AppText variant="figure" tone={tone}>{water}</AppText>
          <AppText variant="caption" tone="textMuted"> g</AppText>
        </AppText>
      )}
    </View>
  );
}

export function RunningTimer({ state, report }: { state: RunningState; report: (message: string, cause: unknown) => void }) {
  const theme = useTheme();
  const { session, endedAt } = state;
  const nextPour = session.pours[session.laps.length];
  const nextNumber = session.laps.length + 1;
  return (
    <View style={{ gap: theme.space.xl }}>
      {endedAt === null && <KeepAwake report={report} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm, minHeight: theme.size.touch }}>
        <Badge label={endedAt === null ? '計測中' : '保存待ち'} tone="accent" hideLabel={endedAt === null} />
        <AppText variant="caption" tone="textMuted" numberOfLines={1}>{state.bean.name}</AppText>
      </View>
      <Clock startedAt={session.startedAt} endedAt={endedAt} />
      <View>
        {nextPour && endedAt === null && (
          <PourLine number={nextNumber} seconds={nextPour.time} water={nextPour.water} tone="accent"
            label={`次は ${nextNumber} 投目`} value={`${formatClock(nextPour.time)} で累計 ${nextPour.water} g まで`} />
        )}
        {[...session.laps].reverse().map((lap) => (
          <PourLine key={lap.number} number={lap.number} seconds={lap.seconds} water={lap.water} tone="text"
            label={`${lap.number} 投目`} value={`${formatClock(lap.seconds)}${lap.water === null ? '' : `、累計 ${lap.water} g`}`} />
        ))}
      </View>
      <ConditionFacts conditions={session} />
    </View>
  );
}
