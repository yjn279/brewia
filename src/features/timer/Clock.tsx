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

// 円の中身。真ん中に経過時間、その下に「経過」、上に「注ぐ」か「待つ」（phase。用意では渡さない）を出す。計測前（startedAt が null）は 0:00 で止まる。
// 「落ち切り」を押したあと（endedAt がある）は、そのときの経過時間で止まる。failed（終了の保存に失敗したとき）は、「経過」の代わりに「落ち切り時の経過時間」と示す。
// 「経過」は数字の読み上げが告げるので読まない。diameter は円の直径で、文字の大きさと位置はそれに比例する。
// 「注ぐ」「待つ」は caption の大きさより小さくせず、下の行は caption のまま。端末の文字の大きさでは変えない。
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
  const labelScale = Math.max(scale, typography.caption.fontSize / typography.label.fontSize);
  // 中心から offset だけずれた高さに置く行。
  const line = (offset: number, lineHeight: number) => ({ position: 'absolute', top: diameter / 2 + offset * scale - lineHeight / 2 }) as const;
  const label = { fontSize: typography.label.fontSize * labelScale, lineHeight: typography.label.lineHeight * labelScale };
  return (
    <View style={{ width: diameter, height: diameter, justifyContent: 'center', alignItems: 'center' }}>
      {phase && <AppText variant="label" tone={phase === 'pour' ? 'text' : 'textMuted'} maxScale={1} style={[label, line(-ring.phase, label.lineHeight)]}>{phase === 'pour' ? '注ぐ' : '待つ'}</AppText>}
      {clock.error
        ? <AppText tone="danger" accessibilityRole="alert" style={{ textAlign: 'center', paddingHorizontal: space.xl }}>{clock.error} 端末の日時を確認してください。</AppText>
        : (
          <AppText variant="clock" numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`経過時間 ${clock.text}`}
            style={{ fontSize: typography.clock.fontSize * scale, lineHeight: typography.clock.lineHeight * scale, letterSpacing: typography.clock.letterSpacing * scale, maxWidth: diameter - 2 * space.xl }}>{clock.text}</AppText>
        )}
      {!clock.error && (
        <View accessibilityElementsHidden={!failed} importantForAccessibility={failed ? 'auto' : 'no-hide-descendants'} style={line(ring.phase, typography.caption.lineHeight)}>
          <AppText variant="caption" tone="textMuted" maxScale={1}>{failed ? '落ち切り時の経過時間' : '経過'}</AppText>
        </View>
      )}
    </View>
  );
}
