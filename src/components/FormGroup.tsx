import { createContext, Children, useContext, type ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';

const RowContext = createContext(false);

// 欄が 2 列の行の中にあるか。行の中の欄は、列の高さいっぱいに枠を伸ばし、左右の欄の上端と下端をそろえる。
export function useInFieldRow() {
  return useContext(RowContext);
}

// フォームのまとまり。見出しの文字は置かず、surface の地と角丸の面で囲み、まとまりどうしは本文の余白で区切る。
// 面は本文の左右の余白へ少し（sm）張り出し、2 列の欄に名前の入る幅を残す。
// 大きな文字では、面の内側の余白（lg）まで張り出し、欄を本文と同じ幅に保つ（拡大した数字と単位が欄に収まる）。
export function FormGroup({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= theme.layout.stackFontScale;
  return (
    <View style={{
      backgroundColor: theme.colors.surface, borderRadius: theme.radius.md, padding: theme.space.lg, gap: theme.space.lg,
      marginHorizontal: large ? -theme.space.lg : -theme.space.sm,
    }}>
      {children}
    </View>
  );
}

// 欄を左右 2 列に同じ幅で並べる行。欄が 1 つなら左の列だけを使う（半分の幅）。大きな文字では 1 列に積む。
export function FieldRow({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const columns = Children.toArray(children);
  if (columns.length < 1 || columns.length > 2) throw new Error('2 列の行には欄を 1 つか 2 つ置いてください。');
  if (stacked) return <View style={{ gap: theme.space.lg }}>{columns}</View>;
  return (
    <RowContext value>
      <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: theme.space.lg }}>
        {columns.map((column, index) => <View key={index} style={{ flex: 1 }}>{column}</View>)}
        {columns.length === 1 && <View style={{ flex: 1 }} />}
      </View>
    </RowContext>
  );
}
