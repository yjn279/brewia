import { View } from 'react-native';
import { AppText } from '@/components';
import { CellSurface } from '@/components/Cell';
import { dialSpecs, spokenDial } from '@/logic/dial';
import { formatClock } from '@/logic/timer';
import { useTheme, type TextTone } from '@/theme';
import { remainingSeconds, type TimerRing } from './progress';
import { useElapsed } from './useElapsed';

type AmountProps = Pick<TimerRing, 'phase' | 'water' | 'target'> & { startedAt: number; endedAt: number | null };

// 計測中の下の面。左にいま目安にする累計の湯量 water、右に行き先の秒 target までの時間を、同じ幅で並べる。片方だけならそれを面の幅で出す。
// 注いでいる間は本文の色、待っている間は控えめな色。現在時刻が開始より前なら時間を出さない（理由は時計が出す）。毎秒の描き直しはここに閉じる。
export function Amount({ phase, water, target, startedAt, endedAt }: AmountProps) {
  const { borderWidth, colors, size, space } = useTheme();
  const { seconds } = useElapsed(startedAt, endedAt);
  const pouring = phase === 'pour';
  const tone = pouring ? 'text' : 'textMuted';
  const left = target === null || seconds === null ? null : remainingSeconds(target, seconds);
  if (water === null && left === null) return null;
  const until = pouring ? '残り' : '注ぐまで';
  const time = left === null ? null : spokenDial(dialSpecs.pourTime, left);
  const label = water !== null ? '目安の累計湯量' : pouring ? '残り時間' : until;
  const spoken = water === null ? [time] : [`${pouring ? '' : '次は '}${water} グラム`, time && `${until} ${time}`];
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} accessibilityValue={{ text: spoken.filter(Boolean).join('、') }}
      style={{ height: size.card, flexDirection: 'row', paddingVertical: space.lg }}>
      <CellSurface />
      {water !== null && <Reading name={pouring ? '累計湯量' : '次の累計湯量'} value={String(water)} unit="g" tone={tone} />}
      {water !== null && left !== null && <View style={{ width: borderWidth.regular, backgroundColor: colors.faint }} />}
      {left !== null && <Reading name={until} value={formatClock(left)} tone={tone} />}
    </View>
  );
}

// 名前の下に数字を大きく出す。
function Reading({ name, value, unit, tone }: { name: string; value: string; unit?: string; tone: TextTone }) {
  const { space } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: space.face }}>
      <AppText variant="field" tone="textMuted" numberOfLines={1} adjustsFontSizeToFit>{name}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs }}>
        <AppText variant="readout" tone={tone}>{value}</AppText>
        {unit !== undefined && <AppText variant="label" tone={tone} maxScale={1}>{unit}</AppText>}
      </View>
    </View>
  );
}
