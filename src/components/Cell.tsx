import { Children, createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions, type PressableProps } from 'react-native';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { Fade } from './Fade';
import { Icon } from './Icon';

// 面を並べた組。2pt のすき間で割り、組の外側の角だけを大きく丸める。面が 1 つだけでも組に入れる。
export function CellGroup({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={{ borderRadius: theme.radius.outer, overflow: 'hidden', gap: theme.space.hair }}>{children}</View>;
}

// 組の中で、面を同じ幅と高さで左右に並べる行。出さない面（false）は場所も空けない。大きな文字では 1 列に積む。
export function CellRow({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', gap: theme.space.hair }}>
      {Children.map(children, (cell) => cell && <View style={stacked ? undefined : { flex: 1 }}>{cell}</View>)}
    </View>
  );
}

// 値が写真から入ったままの欄の、読み上げのヒント。
export const FROM_PHOTO = '写真から読み取った内容です';

// 欄の面の上に出す名前。missing は埋める必要のある空の欄で、本文の色で太く出す。selected は濃い面の上のとき。fromPhoto は値が写真から入ったままの欄で、右にカメラの印を添える。
export function FieldName({ label, missing = false, selected = false, fromPhoto = false }: { label: string; missing?: boolean; selected?: boolean; fromPhoto?: boolean }) {
  const theme = useTheme();
  const scale = useTextScale('caption');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.xs }}>
      <AppText variant={missing ? 'overline' : 'caption'} tone={missing ? 'text' : selected ? 'selectedMuted' : 'textMuted'}>{label}</AppText>
      {fromPhoto && <Icon name="photo" size="mark" scale={scale} />}
    </View>
  );
}

// 中の面が、現れたときに薄く現れるか。計測を終えて、読むだけだった数字と同じ位置に面が戻るときに使う。
export const SurfaceAppears = createContext(false);

// 面の地。文字の後ろに重ね、押せるとき（shown）だけ出す。押せなくなると、文字を残して地だけが薄れて消える。
export function CellSurface({ shown = true, tone = 'surface' }: { shown?: boolean; tone?: 'surface' | 'primary' | 'danger' }) {
  const theme = useTheme();
  const appears = useContext(SurfaceAppears);
  return (
    <Fade appears={appears} style={StyleSheet.absoluteFill}>
      {shown && <View style={{ flex: 1, borderRadius: theme.radius.inner, backgroundColor: theme.colors[tone] }} />}
    </Fade>
  );
}

// 押しているあいだだけ面の色が変わる、押せる範囲。look は変わり方で、cell は面の色を濃くし、row は面のない一覧の行の後ろに左右へ少し広い面を出し、
// none は変えない（選んでいる濃い面と、読むだけのとき）。
export function SurfacePressable({ look, children, ...props }: Omit<PressableProps, 'children'> & { look: 'cell' | 'row' | 'none'; children?: ReactNode }) {
  return <Pressable {...props}>{({ pressed }) => <>{look !== 'none' && <PressedSurface pressed={pressed} look={look} />}{children}</>}</Pressable>;
}

// 文字の後ろに敷く面。押すとすぐに出て、離すと薄れて消える。
function PressedSurface({ pressed, look }: { pressed: boolean; look: 'cell' | 'row' }) {
  const { colors, motion, opacity, radius, space } = useTheme();
  const [shown] = useState(() => new Animated.Value(opacity.hidden));
  useLayoutEffect(() => {
    if (pressed) { shown.setValue(opacity.resting); return; }
    const animation = Animated.timing(shown, { toValue: opacity.hidden, duration: motion.fade, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [pressed, shown, motion, opacity]);
  const surface = look === 'cell' ? { borderRadius: radius.inner, backgroundColor: colors.surfacePressed }
    : { left: -space.md, right: -space.md, borderRadius: radius.outer, backgroundColor: colors.surface };
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, surface, { opacity: shown }]} />;
}
