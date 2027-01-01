import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { AppText } from '@/components';
import { elapsedSeconds, formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';
import type { TimerRing } from './progress';

const CLOCK_REFRESH_MS = 250;

type Reading = { text: string; error: string | null };

function read(startedAt: number | null, endedAt: number | null): Reading {
  if (startedAt === null) return { text: formatClock(0), error: null };
  try { return { text: formatClock(elapsedSeconds(startedAt, endedAt ?? Date.now())), error: null }; }
  catch (cause) { return { text: '', error: cause instanceof Error ? cause.message : '経過時間を計算できませんでした。' }; }
}

// 円の中身。真ん中に経過時間、その上に「注ぐ」か「待つ」（phase。用意では渡さない）を出す。計測前（startedAt が null）は 0:00 で止まる。
// 「終了」を押したあと（endedAt がある）は、終了時の経過時間で止まる。failed（終了の保存に失敗したとき）は、数字の下に「終了時の経過時間」と示す。
// diameter は円の直径で、文字の大きさと位置はそれに比例する。端末の文字の大きさでは変えない。
export function Clock({ diameter, startedAt, endedAt, phase, failed = false }: {
  diameter: number; startedAt: number | null; endedAt: number | null; phase?: TimerRing['phase']; failed?: boolean;
}) {
  const { ring, space, typography } = useTheme();
  const [clock, setClock] = useState<Reading>(() => read(startedAt, endedAt));
  useEffect(() => {
    const tick = () => setClock(read(startedAt, endedAt));
    tick();
    if (startedAt === null || endedAt !== null) return;
    const interval = setInterval(tick, CLOCK_REFRESH_MS);
    const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') tick(); });
    return () => { clearInterval(interval); subscription.remove(); };
  }, [startedAt, endedAt]);
  const scale = diameter / ring.diameter;
  const scaled = (variant: 'clock' | 'label' | 'caption') => ({ fontSize: typography[variant].fontSize * scale, lineHeight: typography[variant].lineHeight * scale });
  // 中心から offset だけずれた高さに置く行。
  const line = (variant: 'label' | 'caption', offset: number) => ({
    ...scaled(variant), position: 'absolute', top: diameter / 2 + offset * scale - scaled(variant).lineHeight / 2,
  }) as const;
  return (
    <View style={{ width: diameter, height: diameter, justifyContent: 'center', alignItems: 'center' }}>
      {phase && <AppText variant="label" tone={phase === 'pour' ? 'text' : 'textMuted'} maxScale={1} style={line('label', -ring.phase)}>{phase === 'pour' ? '注ぐ' : '待つ'}</AppText>}
      {clock.error
        ? <AppText tone="danger" accessibilityRole="alert" style={{ textAlign: 'center', paddingHorizontal: space.xl }}>{clock.error} 端末の日時を確認してください。</AppText>
        : (
          <AppText variant="clock" numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`経過時間 ${clock.text}`}
            style={{ ...scaled('clock'), letterSpacing: typography.clock.letterSpacing * scale, maxWidth: diameter - 2 * space.xl }}>{clock.text}</AppText>
        )}
      {failed && <AppText variant="caption" tone="textMuted" maxScale={1} style={line('caption', ring.phase)}>終了時の経過時間</AppText>}
    </View>
  );
}
