import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme';
import { arcShape, type RingArc, type TimerRing } from './progress';

// タイマーの円。白い面のふちの内側に、輪の空きと、その上を走る 1 本の線を描く。diameter は円の直径で、輪の太さと内側の余白はそれに比例する。
// line は線（用意では渡さない）で、arc は区間（出さなければ null）、phase は色を決める。children は円の中心に置く中身。輪は飾りで、読み上げない。
export function Ring({ diameter, line, children }: { diameter: number; line?: RingLine | null; children?: ReactNode }) {
  const { colors, radius, ring, shadows } = useTheme();
  const scale = diameter / ring.diameter;
  const inset = ring.inset * scale;
  const size = diameter - 2 * inset;
  return (
    <View style={{ width: diameter, height: diameter, borderRadius: radius.full, backgroundColor: colors.surface, boxShadow: shadows.surface, alignItems: 'center', justifyContent: 'center' }}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: inset, left: inset, width: size, height: size }}>
        <Circle size={size} width={ring.width * scale} color={colors.ringTrack} />
        {line?.arc && line.arc.to > line.arc.from && <Line arc={line.arc} size={size} width={ring.width * scale} color={line.phase === 'pour' ? colors.primary : colors.ringWait} />}
      </View>
      {children}
    </View>
  );
}

export type RingLine = Pick<TimerRing, 'phase' | 'arc'>;

type Stroke = { size: number; width: number; color: string };

function Circle({ size, width, color, style }: Stroke & { style?: ViewStyle }) {
  return <View style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: width, borderColor: color }, style]} />;
}

// 輪の区間を線にする。左右の半分で切り抜いた中で、反対側の半円を回して、角度の分だけを見せる。丸い点で、両端を丸め、半分どうしの切り口を隠す。
function Line({ arc, size, width, color }: Stroke & { arc: RingArc }) {
  if (arc.to - arc.from >= 1) return <Circle size={size} width={width} color={color} />;
  const { turn, first, second, caps } = arcShape(arc);
  const stroke = { size, width, color };
  return (
    <>
      <View style={{ position: 'absolute', width: size, height: size, transform: [{ rotate: `${turn}deg` }] }}>
        <Half side="right" angle={first} {...stroke} />
        {second > 0 && <Half side="left" angle={second} {...stroke} />}
      </View>
      {/* 丸は真上に置いて回す。座標で置くと画素に丸められ、線からはみ出す。 */}
      {caps.map((angle, index) => (
        <View key={index} style={{ position: 'absolute', width: size, height: size, alignItems: 'center', transform: [{ rotate: `${angle}deg` }] }}>
          <View style={{ width, height: width, borderRadius: width / 2, backgroundColor: color }} />
        </View>
      ))}
    </>
  );
}

// 円の side の半分に、真上（右半分）か真下（左半分）から時計回りに angle 度（180 まで）の線を見せる。
// 切り抜く枠は、円の外側に余白を取る。円に接していると、接した所の線のふちが欠ける。
function Half({ side, angle, size, width, color }: Stroke & { side: 'left' | 'right'; angle: number }) {
  const half = size / 2;
  const right = side === 'right';
  const margin = 1;
  const clip: ViewStyle = { position: 'absolute', top: -margin, width: half + margin, height: size + 2 * margin, overflow: 'hidden' };
  return (
    <View style={[clip, { left: right ? half : -margin }]}>
      <View style={{ position: 'absolute', top: margin, left: right ? -half : margin, width: size, height: size, transform: [{ rotate: `${angle}deg` }] }}>
        <View style={[clip, { left: right ? -margin : half }]}>
          <Circle size={size} width={width} color={color} style={{ top: margin, left: right ? margin : -half }} />
        </View>
      </View>
    </View>
  );
}
