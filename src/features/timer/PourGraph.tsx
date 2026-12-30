import { Fragment, useState, type ReactNode } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { AppText, useTextScale } from '@/components';
import type { Pour } from '@/domain/types';
import { useTheme } from '@/theme';
import { currentBand, currentPath, graphHeight, graphParts, graphSeconds, isCurve, LAYERS, spokenPours, type GraphLabel, type GraphPlace } from './graph';
import { useElapsed } from './useElapsed';

type Path = readonly { x: number; y: number }[];

// 点を順に結ぶ線。角と両端が丸くつながるように、端を丸めた面を、線の太さの半分ずつ点の外まで伸ばして重ねる。水平と縦の線がぼやけないように、点は画素に合わせる。
function Line({ path, width, color }: { path: Path; width: number; color: string }) {
  const [first, ...rest] = path.map(({ x, y }) => ({ x: PixelRatio.roundToNearestPixel(x), y: PixelRatio.roundToNearestPixel(y) }));
  return rest.map((to, index) => {
    const from = index === 0 ? first : rest[index - 1];
    const [x, y] = [to.x - from.x, to.y - from.y];
    const length = Math.hypot(x, y);
    if (length === 0) return null;
    return (
      <View key={index} style={{
        position: 'absolute', left: (from.x + to.x - length - width) / 2, top: (from.y + to.y - width) / 2, width: length + width, height: width, borderRadius: width / 2,
        backgroundColor: color, transform: [{ rotate: `${Math.atan2(y, x)}rad` }],
      }} />
    );
  });
}

// 数字。over は線に重なりうる数字で、線が文字を横切って見えないように、後ろに地の色を敷く。地の下の端は、数字のすぐ下の線を欠かない所で止める。
function Labels({ labels, scale, over = false }: { labels: readonly GraphLabel[]; scale: number; over?: boolean }) {
  const { colors, pourGraph: { label, labelScale, mark } } = useTheme();
  return labels.map(({ text, left, top, width }, index) => (
    <View key={index} style={{ position: 'absolute', left, top, width, height: label * scale }}>
      {over && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: mark, backgroundColor: colors.background }} />}
      <AppText variant="caption" tone="textMuted" numberOfLines={1} maxScale={labelScale} style={{ textAlign: 'center' }}>{text}</AppText>
    </View>
  ));
}

// 注いだ間の帯の並び。top は帯の上端。
function Bars({ bands, top, color }: { bands: readonly { left: number; width: number }[]; top: number; color: string }) {
  const { pourGraph: { band, mark } } = useTheme();
  return bands.map(({ left, width }, index) => <View key={index} style={{ position: 'absolute', left, top, width, height: band, borderRadius: mark, backgroundColor: color }} />);
}

type GraphProps = { plan: readonly Pour[]; pours: readonly Pour[]; startedAt: number | null; endedAt: number | null };

type LiveProps = GraphProps & { place: GraphPlace };

// 毎秒動く部分。折れ線では、注いでいる線の先と、いまの位置から時間の軸までの縦の線、帯では、注いでいる投目の帯。経過時間を計算できないときは出さない。
function Current({ plan, pours, startedAt, endedAt, place }: LiveProps) {
  const { colors, pourGraph } = useTheme();
  const elapsed = useElapsed(startedAt, endedAt, (value) => value);
  if (typeof elapsed !== 'number') return null;
  const { label, line } = pourGraph;
  if (!isCurve(plan)) {
    const band = currentBand(pourGraph, place, pours, elapsed);
    return band && <Bars bands={[band]} top={label * place.scale} color={colors.accent} />;
  }
  const path = currentPath(pourGraph, place, plan, pours, elapsed);
  const { x, y } = path[path.length - 1];
  return (
    <>
      <Line path={path} width={line.poured} color={colors.accent} />
      <Line path={[{ x, y }, { x, y: place.height - label * place.scale }]} width={line.now} color={colors.accent} />
    </>
  );
}

// 折れ線の、いまの位置の点。
function Dot({ plan, pours, startedAt, endedAt, place }: LiveProps) {
  const { colors, pourGraph } = useTheme();
  const { dot } = pourGraph;
  const elapsed = useElapsed(startedAt, endedAt, (value) => value);
  if (typeof elapsed !== 'number' || !isCurve(plan)) return null;
  const { x, y } = currentPath(pourGraph, place, plan, pours, elapsed).slice(-1)[0];
  return <View style={{ position: 'absolute', left: x - dot / 2, top: y - dot / 2, width: dot, height: dot, borderRadius: dot / 2, backgroundColor: colors.accent }} />;
}

// 投目のグラフ。横は時間で、予定の時刻と累計湯量がそろっていれば縦は累計湯量の折れ線、そうでなければ注いだ間の帯。予定を先に描き、進んだ所を銅色で重ねる。
// 折れ線は、置いた場所の高さに合わせて伸び縮みする。面を持たず、地に直接描く。計測前（startedAt が null）は予定だけを描く。
// 毎秒描き直すのは Current と Dot だけで、ほかは投目か、時間の軸の長さが変わったときに描き直す。
export function PourGraph(props: GraphProps) {
  const { plan, pours, startedAt, endedAt } = props;
  const { colors, pourGraph } = useTheme();
  const scale = useTextScale('caption', pourGraph.labelScale);
  const seconds = useElapsed(startedAt, endedAt, (elapsed) => graphSeconds(plan, pours, typeof elapsed === 'number' ? elapsed : 0));
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const curve = isCurve(plan);
  const minHeight = graphHeight(pourGraph, curve, scale);
  const place = size && { width: size.width, height: curve ? size.height : minHeight, scale, seconds };
  const draw = (at: GraphPlace) => {
    const parts = graphParts(pourGraph, at, plan, pours);
    const { label, line } = pourGraph;
    const live = startedAt !== null && { ...props, place: at };
    const layers: Record<(typeof LAYERS)[number], ReactNode> = {
      planned: parts.kind === 'curve' ? <Line path={parts.planned} width={line.planned} color={colors.tickMajor} /> : <Bars bands={parts.planned} top={label * scale} color={colors.tickMajor} />,
      poured: parts.kind === 'bands' ? <Bars bands={parts.poured} top={label * scale} color={colors.accent} /> : live && <Line path={parts.poured} width={line.poured} color={colors.accent} />,
      current: live && <Current {...live} />,
      labels: <><Labels labels={parts.times} scale={scale} /><Labels labels={parts.labels} scale={scale} over={parts.kind === 'curve'} /></>,
      dot: live && <Dot {...live} />,
    };
    return LAYERS.map((layer) => <Fragment key={layer}>{layers[layer]}</Fragment>);
  };
  return (
    <View style={{ flex: 1, minHeight }} onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
      {/* 測った高さで描いた中身が、場所の高さを支えないように重ねる。本文の枠が縮むと、グラフも縮む。 */}
      {place && (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>{draw(place)}</View>
      )}
      {/* 同じ秒に押した投目も選べるように、幅を時間の長さではなく投目の数で等分する。 */}
      <View style={{ position: 'absolute', inset: 0, flexDirection: 'row' }}>
        {spokenPours(plan, pours, startedAt !== null && endedAt === null).map(({ label, value }, index) => (
          <View key={index} accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} accessibilityValue={{ text: value }} style={{ flex: 1 }} />
        ))}
      </View>
    </View>
  );
}
