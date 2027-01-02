import { View } from 'react-native';
import { AppText } from '@/components';
import { CellSurface } from '@/components/Cell';
import { dialSpecs, spokenDial } from '@/logic/dial';
import { formatClock } from '@/logic/timer';
import { useTheme, type TextTone } from '@/theme';
import { remainingSeconds, type TimerRing } from './progress';
import { useElapsed } from './useElapsed';

type AmountProps = Pick<TimerRing, 'phase' | 'water' | 'target'> & { startedAt: number; endedAt: number | null; height: number };

// 計測中の下の面。左の端の列に「注ぐ」か「待つ」、右の列に、上の段でいま目安にする累計の湯量 water、下の段で行き先の秒 target までの時間を出す。片方だけならその 1 段を面の中央に置く。
// 1 段の高さは condition を上限に、面の高さに収まるまで縮め、段と区切り線をまとめて面の上下の中央に置く。
// 注いでいる間は本文の色、待っている間は控えめな色。現在時刻が開始より前なら時間を出さない（理由は時計が出す）。height は面の高さ。毎秒の描き直しはここに閉じる。
export function Amount({ phase, water, target, startedAt, endedAt, height }: AmountProps) {
  const { borderWidth, colors, space } = useTheme();
  const { seconds } = useElapsed(startedAt, endedAt);
  const pouring = phase === 'pour';
  const tone = pouring ? 'text' : 'textMuted';
  const left = target === null || seconds === null ? null : remainingSeconds(target, seconds);
  if (water === null && left === null) return null;
  const doing = pouring ? '注ぐ' : '待つ';
  const until = pouring ? '残り' : '注ぐまで';
  const time = left === null ? null : spokenDial(dialSpecs.pourTime, left);
  const label = water !== null ? '目安の累計湯量' : pouring ? '残り時間' : until;
  const spoken = water === null ? [time] : [`${pouring ? '' : '次は '}${water} グラム`, time && `${until} ${time}`];
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={`${doing}、${label}`} accessibilityValue={{ text: spoken.filter(Boolean).join('、') }}
      style={{ height, flexDirection: 'row', gap: space.lg, paddingVertical: space.md, paddingHorizontal: space.face }}>
      <CellSurface />
      <View style={{ justifyContent: 'center' }}>
        <AppText variant="figure" tone={tone} maxScale={1}>{doing}</AppText>
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        {water !== null && <Reading name={pouring ? '累計湯量' : '次の累計湯量'} value={String(water)} unit="g" tone={tone} />}
        {water !== null && left !== null && <View style={{ height: borderWidth.regular, backgroundColor: colors.faint }} />}
        {left !== null && <Reading name={until} value={formatClock(left)} tone={tone} />}
      </View>
    </View>
  );
}

// 左に名前、右に大きな数字を出す 1 段。
function Reading({ name, value, unit, tone }: { name: string; value: string; unit?: string; tone: TextTone }) {
  const { maxFontScale, size, space } = useTheme();
  return (
    <View style={{ height: size.condition, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <AppText variant="label" tone="textMuted" maxScale={maxFontScale.field} numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1 }}>{name}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs }}>
        <AppText variant="readout" tone={tone}>{value}</AppText>
        {unit !== undefined && <AppText variant="label" tone={tone} maxScale={1}>{unit}</AppText>}
      </View>
    </View>
  );
}
