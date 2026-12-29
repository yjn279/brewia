import { Children, createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions, type PressableProps } from 'react-native';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { Fade } from './Fade';
import { Icon } from './Icon';

// 置かれたまとまりの面（CellGroup）が出ているか。まとまりの面の外では null。
const GroupContext = createContext<boolean | null>(null);

// 何行かを 1 枚に収めた、まとまりの面。children の 1 つずつを行とし、間を線で分ける。shown は中のどれかを押せること。どれも押せなくなると、文字を残して面と線だけが薄れて消える。
export function CellGroup({ shown = true, children }: { shown?: boolean; children: ReactNode }) {
  return (
    <View>
      <CellSurface shown={shown} />
      <GroupContext value={shown}>
        {Children.map(children, (row, index) => <View>{index > 0 && <Divider />}{row}</View>)}
      </GroupContext>
    </View>
  );
}

// まとまりの面の中から開く面（Sheet）を包み、その中身を、まとまりの面の外として描く。
export function OutsideGroup({ children }: { children: ReactNode }) {
  return <GroupContext value={null}>{children}</GroupContext>;
}

// まとまりの面の行を分ける線。行の先頭に置くと、行の上端に、文字の左端から面の右端まで重ねて引く。場所は取らない。vertical は、左右に並べた行の左端に引く縦の線。
export function Divider({ vertical = false }: { vertical?: boolean }) {
  const { colors, space } = useTheme();
  const appears = useContext(SurfaceAppears);
  const shown = useContext(GroupContext) === true;
  const line = StyleSheet.hairlineWidth;
  return (
    <Fade appears={appears} style={vertical ? { position: 'absolute', top: 0, bottom: 0, left: 0, width: line } : { position: 'absolute', top: 0, left: space.lg, right: 0, height: line }}>
      {shown && <View style={{ flex: 1, backgroundColor: colors.separator }} />}
    </Fade>
  );
}

// 同じ幅と高さで左右に並べる行。まとまりの面の中では線で分け、外では面どうしの間を空ける。大きな文字では 1 列に積む。
export function CellRow({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const grouped = useContext(GroupContext) !== null;
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', gap: grouped ? theme.space.none : theme.space.sm }}>
      {Children.map(children, (cell, index) => <View style={!stacked && { flex: 1 }}>{grouped && index > 0 && <Divider vertical={!stacked} />}{cell}</View>)}
    </View>
  );
}

// 値が写真から入ったままの欄の、読み上げのヒント。
export const FROM_PHOTO = '写真から読み取った内容です';

// 欄の面の上に出す名前。missing は埋める必要のある空の欄で、本文の色で太く出す。selected は茶色の面の上のとき。fromPhoto は値が写真から入ったままの欄で、右にカメラの印を添える。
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

// 文字の後ろの塗りの形。1 枚の面では全体に、まとまりの面の中では、行の四方から少し内側に塗る。
function useFill() {
  const { radius, space } = useTheme();
  return useContext(GroupContext) === null
    ? { position: 'absolute', inset: 0, borderRadius: radius.surface } as const
    : { position: 'absolute', inset: space.xs, borderRadius: radius.fill } as const;
}

// 1 枚の面の地。文字の後ろに重ね、押せるとき（shown）だけ出す。押せなくなると、文字を残して地だけが薄れて消える。
// まとまりの面の中の行は地を持たず、選択と誤りの色（tone）だけを塗る。
export function CellSurface({ shown = true, tone = 'surface' }: { shown?: boolean; tone?: 'surface' | 'primary' | 'danger' }) {
  const theme = useTheme();
  const appears = useContext(SurfaceAppears);
  const grouped = useContext(GroupContext) !== null;
  const fill = useFill();
  return (
    <Fade appears={appears} style={StyleSheet.absoluteFill}>
      {shown && <View style={[fill, { backgroundColor: grouped && tone === 'surface' ? undefined : theme.colors[tone] }]} />}
    </Fade>
  );
}

// 押しているあいだだけ面の色が変わる、押せる範囲。look は変わり方で、cell は面（まとまりの面の中では行の塗り）の色を濃くし、row は面のない一覧の行の後ろに左右へ少し広い面を出し、
// none は変えない（選んでいる茶色の面と、読むだけのとき）。
export function SurfacePressable({ look, children, ...props }: Omit<PressableProps, 'children'> & { look: 'cell' | 'row' | 'none'; children?: ReactNode }) {
  return <Pressable {...props}>{({ pressed }) => <>{look !== 'none' && <PressedSurface pressed={pressed} look={look} />}{children}</>}</Pressable>;
}

// 文字の後ろに敷く面。押すとすぐに出て、離すと薄れて消える。
function PressedSurface({ pressed, look }: { pressed: boolean; look: 'cell' | 'row' }) {
  const { colors, motion, opacity, radius, space } = useTheme();
  const fill = useFill();
  const [shown] = useState(() => new Animated.Value(opacity.hidden));
  useLayoutEffect(() => {
    if (pressed) { shown.setValue(opacity.resting); return; }
    const animation = Animated.timing(shown, { toValue: opacity.hidden, duration: motion.fade, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [pressed, shown, motion, opacity]);
  const surface = look === 'cell' ? [fill, { backgroundColor: colors.surfacePressed }]
    : [StyleSheet.absoluteFill, { left: -space.md, right: -space.md, borderRadius: radius.surface, backgroundColor: colors.surface }];
  return <Animated.View pointerEvents="none" style={[surface, { opacity: shown }]} />;
}
