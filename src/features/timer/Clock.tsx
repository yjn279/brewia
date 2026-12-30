import { View } from 'react-native';
import { AppText } from '@/components';
import { formatClock } from '@/logic/timer';
import { useTheme } from '@/theme';
import { useElapsed } from './useElapsed';

// タイマー画面の主役の数字。計測前（startedAt が null）は 0:00 で止まり、計測中は開始からの経過時間を進める。「終了」を押したあと（endedAt がある）は、終了時の経過時間で止まる。
// 高さと数字の位置は、終了したあとに替わる総抽出時間の面と同じ。左右は、重ねて置く丸いボタンに数字が掛からないように空ける。後ろを通る本文が数字に重なって見えないように、上端の行の余白から時計の下端まで地を敷く。
// failed（終了の保存に失敗したとき）は、数字の下に小さく「終了時の経過時間」と示す。時間を計算できなければ、時計の代わりにその理由を出す。
export function Clock({ startedAt, endedAt, failed }: { startedAt: number | null; endedAt: number | null; failed: boolean }) {
  const { colors, size, space } = useTheme();
  const elapsed = useElapsed(startedAt, endedAt, (value) => value);
  const text = typeof elapsed === 'number' ? formatClock(elapsed) : null;
  return (
    <View style={{ marginTop: -space.sm, paddingTop: space.sm, paddingHorizontal: space.edge + size.clockInset, backgroundColor: colors.background }}>
      <View style={{ minHeight: size.clock, alignItems: 'center', justifyContent: 'center' }}>
        {text === null ? <AppText tone="danger" accessibilityRole="alert">{elapsed} 端末の日時を確認してください。</AppText> : (
          // 文字の枠は面の高さより大きいので、読み上げと指の範囲は、面の高さの枠が受け持つ。
          <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={`経過時間 ${text}`} pointerEvents="box-only" style={{ height: size.clock, justifyContent: 'center' }}>
            <AppText variant="clock" numberOfLines={1} adjustsFontSizeToFit>{text}</AppText>
          </View>
        )}
        {failed && text !== null && <AppText variant="caption" tone="textMuted" style={{ position: 'absolute', bottom: space.xs }}>終了時の経過時間</AppText>}
      </View>
    </View>
  );
}
