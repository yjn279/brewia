import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AppText, Badge, ConditionFacts, ListRow, SectionHeading } from '@/components';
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

export function RunningTimer({ state, report }: { state: RunningState; report: (message: string, cause: unknown) => void }) {
  const theme = useTheme();
  const { session, endedAt } = state;
  const nextPour = session.pours[session.laps.length];
  return (
    <View style={{ gap: theme.space.xl }}>
      {endedAt === null && <KeepAwake report={report} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.md }}>
        <Badge label={endedAt === null ? '計測中' : '保存待ち'} tone="accent" />
        <AppText variant="label" tone="textMuted" numberOfLines={1} style={{ flex: 1 }}>{state.bean.name}</AppText>
      </View>
      <View style={{ paddingVertical: theme.space.xl }}>
        <Clock startedAt={session.startedAt} endedAt={endedAt} />
      </View>
      {nextPour && endedAt === null && (
        <View style={{ alignItems: 'center', gap: theme.space.xs, padding: theme.space.lg, borderRadius: theme.radius.lg, backgroundColor: theme.colors.accentSurface }}>
          <AppText variant="overline" tone="accent">次は {session.laps.length + 1} 投目</AppText>
          <AppText variant="heading" style={{ textAlign: 'center' }}>{formatClock(nextPour.time)} で累計 {nextPour.water} g まで</AppText>
        </View>
      )}
      <View style={{ gap: theme.space.sm }}>
        <SectionHeading title="ラップ" description={session.laps.length === 0 ? '注ぐタイミングでラップを押すと、時刻が残ります。' : undefined} />
        <View>
          {session.laps.map((lap) => <ListRow key={lap.number} title={`${lap.number} 投目`} detail={formatClock(lap.seconds)} description={lap.water === null ? undefined : `累計 ${lap.water} g`} />)}
        </View>
      </View>
      <ConditionFacts conditions={session} />
    </View>
  );
}
