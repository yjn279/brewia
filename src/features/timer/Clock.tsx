import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { AppText } from '@/components';
import { CellSurface } from '@/components/Cell';
import { elapsedSeconds, formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';

const CLOCK_REFRESH_MS = 250;

type Reading = { text: string; error: string | null };

function read(startedAt: number | null, endedAt: number | null): Reading {
  if (startedAt === null) return { text: formatClock(0), error: null };
  try { return { text: formatClock(elapsedSeconds(startedAt, endedAt ?? Date.now())), error: null }; }
  catch (cause) { return { text: '', error: cause instanceof Error ? cause.message : '経過時間を計算できませんでした。' }; }
}

// タイマー画面の主役の数字。計測前（startedAt が null）は 0:00 で止まり、計測中は開始からの経過時間を進める。「終了」を押したあと（endedAt がある）は、終了時の経過時間で止まる。
// 高さと数字の位置は、終了の保存のあとに替わる総抽出時間の面と同じ。failed（終了の保存に失敗したとき）は、数字の上に小さく「終了時の経過時間」と示す。
// uncovers は、総抽出時間の面から時計に戻ったこと。面が薄れて消えるところから始める。
export function Clock({ startedAt, endedAt, failed, uncovers = false }: { startedAt: number | null; endedAt: number | null; failed: boolean; uncovers?: boolean }) {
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
  const [covered, setCovered] = useState(uncovers);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setCovered(false));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <View style={{ minHeight: theme.size.clock, justifyContent: 'center', alignItems: 'center' }}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.outer, overflow: 'hidden' }]}><CellSurface shown={covered} /></View>
      {clock.error
        ? <AppText tone="danger" accessibilityRole="alert">{clock.error} 端末の日時を確認してください。</AppText>
        : <AppText variant="clock" numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`経過時間 ${clock.text}`}>{clock.text}</AppText>}
      {failed && <AppText variant="caption" tone="textMuted" style={{ position: 'absolute', bottom: theme.size.clock - theme.space.sm }}>終了時の経過時間</AppText>}
    </View>
  );
}
