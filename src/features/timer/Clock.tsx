import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { AppText } from '@/components';
import { elapsedSeconds, formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';

const CLOCK_REFRESH_MS = 250;

type Reading = { text: string; error: string | null };

function read(startedAt: number | null, endedAt: number | null): Reading {
  if (startedAt === null) return { text: formatClock(0), error: null };
  try { return { text: formatClock(elapsedSeconds(startedAt, endedAt ?? Date.now())), error: null }; }
  catch (cause) { return { text: '', error: cause instanceof Error ? cause.message : '経過時間を計算できませんでした。' }; }
}

// タイマー画面の主役の数字。計測前（startedAt が null）は 0:00 で止まり、計測中は開始からの経過時間を進める。
// 計測前も計測中も同じ部品・同じ大きさで、細身の等幅の数字で見せる。終了したあと（保存に失敗したとき）は、終了時の経過時間で止まり、上に小さくそう示す。
export function Clock({ startedAt, endedAt }: { startedAt: number | null; endedAt: number | null }) {
  const theme = useTheme();
  const [clock, setClock] = useState<Reading>(() => read(startedAt, endedAt));
  useEffect(() => {
    const tick = () => setClock(read(startedAt, endedAt));
    tick();
    if (startedAt === null) return;
    const interval = setInterval(tick, CLOCK_REFRESH_MS);
    const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') tick(); });
    return () => { clearInterval(interval); subscription.remove(); };
  }, [startedAt, endedAt]);
  if (clock.error) return <AppText tone="danger" accessibilityRole="alert">{clock.error} 端末の日時を確認してください。</AppText>;
  return (
    <View style={{ alignItems: 'center', gap: theme.space.xs }}>
      {endedAt !== null && <AppText variant="overline" tone="textMuted">終了時の経過時間</AppText>}
      <AppText variant="clock" numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`経過時間 ${clock.text}`} style={{ textAlign: 'center', alignSelf: 'stretch' }}>{clock.text}</AppText>
    </View>
  );
}
