import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { AppText, Fade, Fold } from '@/components';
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
// 上端の行と同じ高さで、左右は、行の丸いボタンに数字が掛からないように空ける。後ろを通る本文が数字に重なって見えないように、行の全体に地を敷く。
// failed（終了の保存に失敗したとき）は「終了時の経過時間」を、時間を計算できなければその理由を、行のすぐ下に場所を開いて出す。
// shown でない間は、行の場所を残して消える。appears なら、部品が現れたときに薄く現れる。
export function Clock({ shown, appears, startedAt, endedAt, failed }: { shown: boolean; appears: boolean; startedAt: number | null; endedAt: number | null; failed: boolean }) {
  const { colors, size, space } = useTheme();
  const [clock, setClock] = useState<Reading>(() => read(startedAt, endedAt));
  useEffect(() => {
    const tick = () => setClock(read(startedAt, endedAt));
    tick();
    if (startedAt === null) return;
    const interval = setInterval(tick, CLOCK_REFRESH_MS);
    const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') tick(); });
    return () => { clearInterval(interval); subscription.remove(); };
  }, [startedAt, endedAt]);
  const height = size.touch + 2 * space.sm;
  const note = clock.error ? <AppText tone="danger" accessibilityRole="alert">{clock.error} 端末の日時を確認してください。</AppText>
    : failed && <AppText variant="caption" tone="textMuted">終了時の経過時間</AppText>;
  return (
    <View style={{ minHeight: height }}>
      <Fade appears={appears}>
        {shown && (
          <View style={{ height, paddingHorizontal: space.edge + size.touch + space.sm, alignItems: 'center', backgroundColor: colors.background }}>
            {/* 文字の枠は行の高さより大きいので、読み上げと指の範囲は、行の高さの枠が受け持つ。 */}
            {clock.error === null && (
              <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={`経過時間 ${clock.text}`} pointerEvents="box-only" style={{ height, justifyContent: 'center' }}>
                <AppText variant="clock" numberOfLines={1} adjustsFontSizeToFit>{clock.text}</AppText>
              </View>
            )}
          </View>
        )}
      </Fade>
      <Fold>{shown && note && <View style={{ alignItems: 'center', paddingHorizontal: space.edge, paddingBottom: space.sm, backgroundColor: colors.background }}>{note}</View>}</Fold>
    </View>
  );
}
