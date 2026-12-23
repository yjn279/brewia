import { Children, createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { Fade } from './Fade';

// 面を並べた組。2pt のすき間で割り、組の外側の角だけを大きく丸める。面が 1 つだけでも組に入れる。
export function CellGroup({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={{ borderRadius: theme.radius.outer, overflow: 'hidden', gap: theme.space.hair }}>{children}</View>;
}

// 組の中で、面を同じ幅と高さで左右に並べる行。大きな文字では 1 列に積む。
export function CellRow({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', gap: theme.space.hair }}>
      {Children.map(children, (cell) => <View style={stacked ? undefined : { flex: 1 }}>{cell}</View>)}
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
