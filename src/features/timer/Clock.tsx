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
// 計測前も計測中も同じ大きさで、細身の等幅の数字で見せる。「終了」を押したあと（endedAt がある）は、終了時の経過時間で止まる。
// 数字は、終了の保存のあとに替わる総抽出時間の欄と同じ輪郭の幅（見えない輪郭）で囲み、替わっても上下の位置を変えない。
// failed（終了の保存に失敗したとき）だけ、上に小さく「終了時の経過時間」と示す。fixed は、文字の設定によらず標準の大きさで見せる（計測中に投目と同じ画面に入れるため）。
export function Clock({ startedAt, endedAt, failed, fixed }: { startedAt: number | null; endedAt: number | null; failed: boolean; fixed: boolean }) {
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
      {failed && <AppText variant="overline" tone="textMuted">終了時の経過時間</AppText>}
      <View style={{ alignSelf: 'stretch', borderWidth: theme.borderWidth.regular, borderColor: 'transparent' }}>
        <AppText variant="clock" maxScale={fixed ? 1 : undefined} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`経過時間 ${clock.text}`} style={{ textAlign: 'center' }}>{clock.text}</AppText>
      </View>
    </View>
  );
}
