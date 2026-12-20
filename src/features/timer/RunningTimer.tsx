import { useEffect, useState } from 'react';
import { AppState, ScrollView, View, useWindowDimensions } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AppText, Badge, ListRow, SectionHeading } from '@/components';
import { elapsedSeconds, formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';
import { describeConditions } from '@/components/conditions';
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
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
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
  return (
    <View style={{ gap: theme.space.sm, paddingVertical: theme.space.xxl }}>
      <AppText variant="caption" tone="textMuted" style={{ textAlign: 'center' }}>{endedAt === null ? '経過時間' : '終了時の経過時間'}</AppText>
      {clock.error ? <AppText tone="danger" accessibilityRole="alert">{clock.error} 端末の日時を確認してください。</AppText> : (
        <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          <AppText variant={fontScale >= theme.layout.stackFontScale ? 'number' : 'timer'} accessibilityLabel={`経過時間 ${clock.text}`}>{clock.text}</AppText>
        </ScrollView>
      )}
    </View>
  );
}

export function RunningTimer({ state, report }: { state: RunningState; report: (message: string, cause: unknown) => void }) {
  const theme = useTheme();
  const nextPour = state.session.pours[state.session.laps.length];
  return (
    <View style={{ gap: theme.space.xl }}>
      {state.endedAt === null && <KeepAwake report={report} />}
      <View style={{ gap: theme.space.sm }}>
        <Badge label={state.endedAt === null ? '計測中' : '保存待ち'} tone="accent" />
        <AppText variant="heading">{state.bean.name}</AppText>
        <AppText tone="textMuted">{state.bean.roaster}</AppText>
      </View>
      <Clock startedAt={state.session.startedAt} endedAt={state.endedAt} />
      {nextPour && state.endedAt === null && (
        <View style={{ gap: theme.space.sm }}>
          <AppText variant="label">次は {state.session.laps.length + 1} 投目</AppText>
          <AppText variant="heading">{formatClock(nextPour.time)} で {nextPour.water} g まで</AppText>
          <AppText variant="caption" tone="textMuted">湯量は注ぎ始めからの合計です。</AppText>
        </View>
      )}
      <SectionHeading title="ラップ" description={state.session.laps.length === 0 ? '注ぐタイミングでラップを押すと、時刻が残ります。' : undefined} />
      <View>
        {state.session.laps.map((lap) => <ListRow key={lap.number} title={`${lap.number} 投目`} detail={formatClock(lap.seconds)} description={lap.water === null ? undefined : `累計 ${lap.water} g`} />)}
      </View>
      <AppText variant="caption" tone="textMuted">{describeConditions(state.session)}</AppText>
    </View>
  );
}
